// Deleting, keeping and checking the owner's data.
import { z } from "zod";
import { migrate, type Tx } from "./db";
import { Problem } from "./tasks";

const SETTINGS_ID = "00000000-0000-4000-8000-0000000000a1";
const active = ["queued", "planning", "running", "validating"];

// Removes tasks with their files and history. A task that AI money was reserved
// for this month keeps an empty shell, because the spending limit counts it:
// deleting work must never reset the budget.
async function erase(q: Tx, owner: string, ids: string[]) {
  if (!ids.length) return 0;
  await q`delete from files where owner=${owner} and task=any(${ids}::uuid[])`;
  await q`delete from events where owner=${owner} and task=any(${ids}::uuid[])`;
  await q`delete from ledger where owner=${owner} and task=any(${ids}::uuid[])
    and actual is not null and coalesce(settled_month,month) < date_trunc('month',now() at time zone 'UTC')::date
    and month < date_trunc('month',now() at time zone 'UTC')::date`;
  await q`update tasks set prompt='', attachment=null, project=null, source=null, detail='erased', state='cancelled', rating=null, review=null, pinned=false, erased=true, lease=null, deadline=null
    where owner=${owner} and id=any(${ids}::uuid[])`;
  await q`delete from tasks t where owner=${owner} and id=any(${ids}::uuid[])
    and not exists(select 1 from ledger l where l.owner=t.owner and l.task=t.id)`;
  return ids.length;
}
export async function eraseTask(owner: string, id: string) {
  const sql = await migrate();
  await sql.begin(async (q) => {
    const [task] =
      await q`select state from tasks where owner=${owner} and id=${id} and not erased for update`;
    if (!task) throw new Problem("Not found", 404);
    if (active.includes(task.state))
      throw new Problem("Cancel the task first", 409);
    await erase(q, owner, [id]);
    await q`insert into audit(owner,subject,action) values(${owner},${id},'task_erased')`;
  });
  return { ok: true };
}
export const eraseInput = z
  .object({ confirm: z.enum(["HAPUS", "DELETE"]) })
  .strict();
export async function eraseAll(owner: string, input: unknown) {
  eraseInput.parse(input);
  const sql = await migrate();
  await sql.begin(async (q) => {
    // Stop the worker from claiming anything while the workspace is emptied.
    await q`select pg_advisory_xact_lock(410274)`;
    const rows =
      await q`select id from tasks where owner=${owner} and not erased for update`;
    await erase(
      q,
      owner,
      rows.map((r) => r.id),
    );
    await q`delete from records where owner=${owner}`;
    await q`delete from profile_versions where owner=${owner}`;
    await q`delete from archive where owner=${owner}`;
    await q`delete from runtime where name='gateway-config'`;
    // The activity log holds no content. It stays, so the deletion is on record.
    await q`insert into audit(owner,action) values(${owner},'workspace_erased')`;
  });
  return { ok: true };
}

export const retentionInput = z
  .object({
    days: z.union([
      z.literal(0),
      z.literal(30),
      z.literal(90),
      z.literal(180),
      z.literal(365),
    ]),
  })
  .strict();
export async function retention(owner: string) {
  const sql = await migrate();
  const [row] =
    await sql`select (data->>'retention')::int as days from records where owner=${owner} and collection='settings' and id=${SETTINGS_ID}`;
  return { days: (row?.days as number | null) ?? 0 };
}
export async function setRetention(owner: string, input: unknown) {
  const { days } = retentionInput.parse(input);
  const sql = await migrate();
  await sql.begin(async (q) => {
    await q`insert into records(owner,collection,id,data) values(${owner},'settings',${SETTINGS_ID},${q.json({ retention: days })})
      on conflict(owner,collection,id) do update set data=records.data||excluded.data`;
    await q`insert into audit(owner,action) values(${owner},${"retention_" + days})`;
  });
  return { days };
}
// Run by the worker. Favourites and unfinished work are always kept.
export async function applyRetention() {
  const sql = await migrate();
  const owners =
    await sql`select owner,(data->>'retention')::int as days from records where collection='settings' and (data->>'retention')::int>0`;
  let removed = 0;
  for (const { owner, days } of owners)
    removed += await sql.begin(async (q) => {
      const rows =
        await q`select id from tasks where owner=${owner} and not erased and not pinned
          and state in ('completed','failed','cancelled') and created<now()-make_interval(days=>${days}) limit 500 for update skip locked`;
      const n = await erase(
        q,
        owner,
        rows.map((r) => r.id),
      );
      if (n)
        await q`insert into audit(owner,action) values(${owner},'retention_applied')`;
      return n;
    });
  return removed;
}

// Recomputes the activity log chain. A changed, removed or reordered entry
// breaks it. The database owner could rebuild the whole chain, so this shows
// tampering but cannot prevent it; `head` can be kept elsewhere to compare.
export async function verifyAudit() {
  const sql = await migrate();
  const [r] = await sql`
    with c as (
      select link, hash, lag(hash,1,'') over w as before, lag(link,1,0) over w as prior,
        encode(sha256(convert_to(lag(hash,1,'') over w || audit_line(owner,action,subject,created),'UTF8')),'hex') as expected
      from audit where link is not null window w as (order by link))
    select count(*)::int as entries,
      count(*) filter(where hash<>expected or link<>prior+1)::int as broken,
      (select hash from audit where link is not null order by link desc limit 1) as head from c`;
  const [{ n }] =
    await sql`select count(*)::int as n from audit where link is null`;
  return { ok: !r.broken, entries: r.entries, unsealed: n, head: r.head ?? "" };
}

// ---- Bug reports and requests, kept in the workspace ----

export const feedbackInput = z
  .object({
    kind: z.enum(["bug", "idea"]),
    text: z.string().trim().min(3).max(4000),
    about: z.string().max(600).default(""),
  })
  .strict();

// ---- One search over everything ----

export async function search(owner: string, query: string) {
  const term = query.trim().slice(0, 100);
  if (term.length < 2) return [];
  const like = "%" + term.replace(/[\\%_]/g, "\\$&") + "%";
  const sql = await migrate();
  return sql`
    (select 'task' as type, id, prompt as title, state as note, created from tasks
      where owner=${owner} and not erased and prompt ilike ${like} order by created desc limit 8)
    union all (select 'result', f.task, t.prompt, f.name, f.created from files f join tasks t on t.owner=f.owner and t.id=f.task
      where f.owner=${owner} and (f.name ilike ${like} or (f.mime in ('text/markdown','text/csv','text/plain') and length(f.body)<200000 and convert_from(f.body,'UTF8') ilike ${like}))
      and t.prompt not ilike ${like} order by f.created desc limit 6)
    union all (select case collection when 'projects' then 'project' when 'memory' then 'memory' else 'agent' end, id, coalesce(data->>'name',data->>'note'), '', created from records
      where owner=${owner} and collection in ('projects','memory','agents') and coalesce(data->>'name',data->>'note') ilike ${like} order by created desc limit 6)
    union all (select 'archive', id, title, source, added from archive
      where owner=${owner} and (title ilike ${like} or tsv @@ plainto_tsquery('simple',${term})) order by added desc limit 4)`;
}
