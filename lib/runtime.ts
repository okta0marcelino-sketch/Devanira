import { randomUUID } from "node:crypto";
import { migrate, type Tx } from "./db";
import { classify, render, Unsupported } from "./skills";
import { event, enqueue, Problem } from "./tasks";
import type { Task } from "./contracts";
const bounded = (name: string, fallback: number, min: number) => {
  const v = Number(process.env[name]);
  return Number.isInteger(v) && v >= min && v <= fallback ? v : fallback;
};
export const retries = bounded("TASK_RETRIES", 2, 0);
export const steps = bounded("TASK_STEPS", 8, 1);
async function schedules(q: Tx) {
  const rows = await q`select s.id, s.owner, a.data as profile
      from records s join records a on a.owner=s.owner and a.id::text=s.data->>'agent'
      where s.collection='automations' and not s.data?'run' and not s.data?'error'
        and a.collection='agents' and a.data->>'active'='true'
        and coalesce(s.data->>'approvedVersion',a.version::text)=a.version::text
        and (s.data->>'when')::timestamptz<=now()
      order by s.created limit 1 for update of a,s skip locked`;
  for (const row of rows) {
    // The schedule row lock and atomic run marker guarantee one dispatch.
    // A client submitting the public schedule ID must not reserve our request ID.
    let id: string;
    try {
      id = await enqueue(q, row.owner, {
        requestId: randomUUID(),
        prompt: row.profile.instructions,
        kind: row.profile.tool,
      });
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      await q`update records set data=data||'{"error":"invalid_input"}'::jsonb where owner=${row.owner} and collection='automations' and id=${row.id}`;
      await q`insert into audit(owner,subject,action) values(${row.owner},${row.id},'schedule_input_rejected')`;
      continue;
    }
    await q`update records set data=data||jsonb_build_object('run',${id}::text) where owner=${row.owner} and collection='automations' and id=${row.id}`;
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
  try {
    const kind = task.kind === "auto" ? classify(prompt) : task.kind;
    if (steps < 4) throw new Unsupported("steps");
    if (task.mode === "expert" || kind === "unknown")
      throw new Unsupported("gateway");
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
    const files = await render(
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
    await record("completed", kind, async (q) => {
      for (const f of files)
        await q`insert into files(owner,task,name,mime,body) values(${owner},${id},${f.name},${f.mime},${f.body})`;
    });
  } catch (error) {
    if (error instanceof Unsupported) await record("blocked", error.message);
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
