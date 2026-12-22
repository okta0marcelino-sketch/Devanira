import { randomUUID } from "node:crypto";
import { migrate, type Tx } from "./db";
import { classify, render, Unsupported } from "./skills";
import { brief, briefLanguage } from "./brief";
import { complete, GatewayClosed, loadConfig, settings } from "./gateway";
import { archiveForAi, relevant as archiveExcerpts } from "./archive";
import { businessProfile } from "./office";
import { notify, recapNotice, summary, type Message } from "./push";
import { card, recapLanguage, stats } from "./recap";
import { zoneOf } from "./brief";
import { event, enqueue, Problem } from "./tasks";
import { review } from "./review";
import type { Task } from "./contracts";
const bounded = (name: string, fallback: number, min: number) => {
  const v = Number(process.env[name]);
  return Number.isInteger(v) && v >= min && v <= fallback ? v : fallback;
};
export const retries = bounded("TASK_RETRIES", 2, 0);
export const steps = bounded("TASK_STEPS", 8, 1);
// The next occurrence keeps the owner's wall-clock time across DST changes
// and skips occurrences missed while the worker was stopped.
async function advance(q: Tx, owner: string, id: string, repeat: string) {
  const [next] = await q`with s as (
      select (data->>'when')::timestamptz as w, data->>'zone' as z from records
      where owner=${owner} and collection='automations' and id=${id}),
    c as (
      select ((w at time zone z) + make_interval(days => d)) at time zone z as at, d, z
      from s, generate_series(1, greatest(1, ceil(extract(epoch from now() - w) / 86400)::int + 8)) d)
    select min(at) as next from c where at > now()
      and (${repeat} <> 'weekdays' or extract(isodow from at at time zone z) between 1 and 5)
      and (${repeat} <> 'weekly' or d % 7 = 0)`;
  return next.next as Date;
}
async function schedules(q: Tx) {
  const rows =
    await q`select s.id, s.owner, s.data as schedule, a.data as profile
      from records s left join records a on a.owner=s.owner and a.collection='agents' and a.id::text=s.data->>'agent'
      where s.collection='automations' and not s.data?'run' and not s.data?'error'
        and (s.data->>'when')::timestamptz<=now()
        and (s.data?'routine' or (a.data->>'active'='true'
          and coalesce(s.data->>'approvedVersion',a.version::text)=a.version::text))
      order by (s.data->>'when')::timestamptz limit 1 for update of s skip locked`;
  for (const row of rows) {
    // Lock the approved profile too, so a revision or deletion cannot race the dispatch.
    if (
      !row.schedule.routine &&
      !(
        await q`select id from records where owner=${row.owner} and collection='agents' and id=${row.schedule.agent} and data->>'active'='true' for update skip locked`
      ).length
    )
      continue;
    // The schedule row lock and atomic run marker guarantee one dispatch per occurrence.
    // A client submitting the public schedule ID must not reserve our request ID.
    let id: string;
    try {
      id = await enqueue(
        q,
        row.owner,
        row.schedule.routine
          ? {
              requestId: randomUUID(),
              prompt: {
                brief: ["Daily brief", "Ringkasan harian"],
                recap: ["Weekly recap", "Rekap mingguan"],
              }[row.schedule.routine as "brief" | "recap"][
                row.schedule.language === "id" ? 1 : 0
              ],
              kind: row.schedule.routine,
            }
          : {
              requestId: randomUUID(),
              prompt: row.profile.instructions,
              kind: row.profile.tool,
            },
      );
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      await q`update records set data=data||'{"error":"invalid_input"}'::jsonb where owner=${row.owner} and collection='automations' and id=${row.id}`;
      await q`insert into audit(owner,subject,action) values(${row.owner},${row.id},'schedule_input_rejected')`;
      continue;
    }
    const repeat = row.schedule.repeat ?? "once";
    if (repeat === "once")
      await q`update records set data=data||jsonb_build_object('run',${id}::text) where owner=${row.owner} and collection='automations' and id=${row.id}`;
    else {
      const next = await advance(q, row.owner, row.id, repeat);
      await q`update records set data=data||jsonb_build_object('last',${id}::text,'when',to_char(${next}::timestamptz at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'count',coalesce((data->>'count')::int,0)+1) where owner=${row.owner} and collection='automations' and id=${row.id}`;
    }
  }
}
export async function claim() {
  const sql = await migrate();
  return sql.begin(async (q) => {
    await q`select pg_advisory_xact_lock(410274)`;
    await schedules(q);
    const stale =
      await q`select id,owner,attempt from tasks where lease is not null and deadline<=now() for update`;
    for (const r of stale) {
      await q`update tasks set lease=null,deadline=null where id=${r.id}`;
      await event(
        q,
        r.owner,
        r.id,
        r.attempt > retries ? "failed" : "queued",
        "expired",
      );
    }
    if ((await q`select id from tasks where lease is not null limit 1`).length)
      return;
    const [task] =
      await q`update tasks set lease=gen_random_uuid(),deadline=now()+interval '100 seconds',attempt=attempt+1 where id=(select id from tasks where state='queued' order by created limit 1 for update skip locked) returning *`;
    if (!task) return;
    await event(q, task.owner, task.id, "planning");
    return task as Task & { owner: string; lease: string; attempt: number };
  });
}
export async function work() {
  const task = await claim();
  if (!task) return false;
  const { id, owner, lease, project, prompt, attachment } = task;
  const sql = await migrate();
  const signal = new AbortController();
  const timeout = setTimeout(() => signal.abort(), 90000);
  const check = setInterval(async () => {
    try {
      if (
        !(await sql`select id from tasks where id=${id} and lease=${lease}`)
          .length
      )
        signal.abort();
    } catch {
      signal.abort();
    }
  }, 500);
  const record = async (
    state: string,
    detail = "",
    commit?: (q: Tx) => Promise<void>,
  ) =>
    sql.begin(async (q) => {
      const held =
        await q`select id from tasks where owner=${owner} and id=${id} and lease=${lease} and deadline>now() for update`;
      if (!held.length) return false;
      if (commit) await commit(q);
      if (!["running", "validating"].includes(state))
        await q`update tasks set lease=null,deadline=null where id=${id}`;
      await event(q, owner, id, state, detail);
      return true;
    });
  let dispatched = false;
  try {
    const kind = task.kind === "auto" ? classify(prompt) : task.kind;
    if (steps < 4) throw new Unsupported("steps");
    if (task.role || task.mode === "expert" || kind === "unknown") {
      // Economy never leaves the host. Other modes use the metered gateway when open.
      if (task.mode !== "economy") await loadConfig();
      if (task.mode === "economy" || !settings().open)
        throw new Unsupported("gateway");
      if (!(await record("running", "model"))) return true;
      dispatched = true;
      // Staff work from the text results of the source task (owner-checked at enqueue).
      let context = attachment ?? null;
      if (task.source) {
        const parts =
          await sql`select f.name, f.body from files f join tasks t on t.owner=f.owner and t.id=f.task
            where f.owner=${owner} and f.task=${task.source} and t.state='completed'
              and f.mime in ('text/markdown','text/plain','text/csv','text/html','application/x-subrip')
            order by f.name`;
        const [origin] =
          await sql`select prompt from tasks where owner=${owner} and id=${task.source}`;
        context = [
          origin ? "Permintaan asal: " + origin.prompt : "",
          ...parts.map((f) => `--- ${f.name} ---\n${f.body.toString("utf8")}`),
        ]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 32000);
      }
      // With the owner's consent, attach up to three excerpts of their earlier work.
      const excerpts = (await archiveForAi(sql, owner))
        ? await archiveExcerpts(sql, owner, prompt)
        : [];
      if (excerpts.length) {
        const refs = excerpts
          .map((e) => `--- Arsip ${e.source}: ${e.title} ---\n${e.text}`)
          .join("\n\n");
        context = [
          context,
          "Contoh karya pemilik sebelumnya (referensi gaya dan preferensi):\n" +
            refs,
        ]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 32000);
        for (let i = 0; i < excerpts.length; i++)
          await sql`insert into audit(owner,subject,action) values(${owner},${id},'archive_shared')`;
      }
      const profile = task.role ? await businessProfile(owner) : "";
      const out = await complete(
        owner,
        id,
        lease,
        task.attempt,
        prompt,
        context,
        signal.signal,
        task.role ?? null,
        profile,
        task.mode,
      );
      if (!(await record("validating", "model"))) return true;
      await record(
        "completed",
        out.settled ? "model" : "modelHold",
        async (q) => {
          await q`update tasks set review=${q.json(review(out.text, [prompt, context, profile].join("\n")))} where owner=${owner} and id=${id}`;
          await q`insert into files(owner,task,name,mime,body) values(${owner},${id},${task.role === "marketing" ? "promosi.md" : task.role === "office" ? "dokumen.md" : "answer.md"},'text/markdown',${Buffer.from(out.text + (out.truncated ? "\n\n…\n" : "\n"))})`;
        },
      );
      // Staff work can take a while: tell the owner's devices when it is ready.
      if (task.role)
        await notify(owner, {
          title:
            task.role === "marketing"
              ? "Materi promosi siap"
              : task.role === "qa"
                ? "Rencana tes siap"
                : "Jawaban staf siap",
          body: "Ketuk untuk membuka hasilnya.",
          task: id,
          kind: "staff",
        }).catch(() => {});
      return true;
    }
    const memories =
      task.kind !== "auto"
        ? []
        : await sql`select data->>'note' as note from records where owner=${owner} and collection='memory' and (data->>'project' is null or data->>'project'=${project}) order by created desc limit 20`;
    const relevant = memories
      .map((r) => r.note as string)
      .filter((note) =>
        note
          .toLowerCase()
          .split(/\s+/)
          .some((w) => w.length > 3 && prompt.toLowerCase().includes(w)),
      )
      .slice(0, 3);
    if (!(await record("running", kind))) return true;
    let recapMessage: Message | undefined;
    const files =
      kind === "recap"
        ? await sql.begin(async (q) => {
            const language = recapLanguage(prompt);
            const zone = await zoneOf(q, owner, id);
            const s = await stats(q, owner, id, zone);
            const out = await card(s, language, zone);
            recapMessage = recapNotice(s, language, id);
            return [
              { name: "recap.png", mime: "image/png", body: out.png },
              {
                name: "recap.md",
                mime: "text/markdown",
                body: Buffer.from(out.text),
              },
            ];
          })
        : kind === "brief"
          ? [
              {
                name: "brief.md",
                mime: "text/markdown",
                body: Buffer.from(
                  await sql.begin((q) =>
                    brief(q, owner, id, project, briefLanguage(prompt)),
                  ),
                ),
              },
            ]
          : await render(
              kind,
              prompt,
              attachment ?? null,
              relevant,
              signal.signal,
            );
    if (!(await record("validating", kind))) return true;
    if (
      !files.length ||
      files.some((f) => !f.body.length || f.body.length > 16000000)
    )
      throw Error("Invalid output");
    let message: Message | undefined;
    const done = await record("completed", kind, async (q) => {
      for (const f of files)
        await q`insert into files(owner,task,name,mime,body) values(${owner},${id},${f.name},${f.mime},${f.body})`;
      if (kind === "brief")
        message = await summary(q, owner, id, briefLanguage(prompt));
      if (kind === "recap") message = recapMessage;
    });
    // Delivery happens after the commit and can never undo or fail the task.
    if (done && message) await notify(owner, message).catch(() => {});
  } catch (error) {
    if (error instanceof Unsupported) await record("blocked", error.message);
    else if (error instanceof GatewayClosed)
      await record("blocked", "gateway_" + error.message.split(",")[0]);
    // A dispatched model call is never retried automatically: each attempt can spend.
    else if (dispatched)
      await record(
        "failed",
        signal.signal.aborted ? "timeout" : "gatewayError",
      );
    else
      await record(
        task.attempt > retries ? "failed" : "queued",
        signal.signal.aborted ? "timeout" : "renderError",
      );
  } finally {
    clearTimeout(timeout);
    clearInterval(check);
  }
  return true;
}
