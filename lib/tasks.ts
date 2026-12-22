import { migrate, type Tx } from "./db";
import { request } from "./contracts";
import { usage } from "./budget";
export class Problem extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function event(
  q: Tx,
  owner: string,
  id: string,
  state: string,
  detail = "",
) {
  const result =
    await q`update tasks set state=${state},detail=${detail} where owner=${owner} and id=${id} returning id`;
  if (!result.length) throw new Problem("Not found", 404);
  await q`insert into events(owner,task,state,detail) values(${owner},${id},${state},${detail})`;
  await q`insert into audit(owner,subject,action) values(${owner},${id},${state})`;
}
export async function enqueue(q: Tx, owner: string, input: unknown) {
  const t = request.parse(input);
  if (
    [t.prompt, t.attachment].some(
      (s) => s && /[\x00-\x08\x0b\x0c\x0e-\x1f\uFFFD]/.test(s),
    )
  )
    throw new Problem("Use UTF-8 plain text");
  if (
    t.project &&
    !(
      await q`select id from records where owner=${owner} and collection='projects' and id=${t.project}`
    ).length
  )
    throw new Problem("Project unavailable");
  if (t.source && !t.role) throw new Problem("Choose a staff role");
  if (
    t.source &&
    !(
      await q`select id from tasks where owner=${owner} and id=${t.source} and state='completed'`
    ).length
  )
    throw new Problem("Source unavailable");
  const [added] =
    await q`insert into tasks(owner,request_id,prompt,kind,mode,project,attachment,role,source) values(${owner},${t.requestId},${t.prompt},${t.kind},${t.mode},${t.project},${t.attachment},${t.role},${t.source}) on conflict do nothing returning id`;
  if (added) {
    await event(q, owner, added.id, "queued");
    return added.id as string;
  }
  const [same] =
    await q`select id from tasks where owner=${owner} and request_id=${t.requestId} and prompt=${t.prompt} and mode=${t.mode} and kind=${t.kind} and project is not distinct from ${t.project} and attachment is not distinct from ${t.attachment} and role is not distinct from ${t.role} and source is not distinct from ${t.source}`;
  if (!same) throw new Problem("Request ID already used", 409);
  return same.id as string;
}
// Open work the queue accepts before asking the owner to wait.
const backlog = 100;
export async function create(owner: string, input: unknown) {
  const sql = await migrate();
  const [{ n }] =
    await sql`select count(*)::int as n from tasks where owner=${owner} and state in ('queued','planning','running','validating')`;
  if (n >= backlog) throw new Problem("Queue full", 429);
  return sql.begin((q) => enqueue(q, owner, input));
}
const active = ["queued", "planning", "running", "validating"];
export async function transition(owner: string, id: string, action: string) {
  const sql = await migrate();
  return sql.begin(async (q) => {
    const [task] =
      await q`select state from tasks where owner=${owner} and id=${id} and not erased for update`;
    if (!task) throw new Problem("Not found", 404);
    const allowed: Record<string, [string[], string]> = {
      pause: [active, "paused"],
      cancel: [[...active, "paused", "blocked"], "cancelled"],
      resume: [["paused"], "queued"],
      retry: [["failed", "blocked", "cancelled"], "queued"],
    };
    const rule = Object.hasOwn(allowed, action) && allowed[action];
    if (!rule || !rule[0].includes(task.state))
      throw new Problem("Action unavailable", 409);
    await q`update tasks set lease=null,deadline=null,attempt=0 where owner=${owner} and id=${id}`;
    await event(q, owner, id, rule[1]);
  });
}
export async function snapshot(owner: string) {
  const sql = await migrate();
  const tasks =
    await sql`select id,prompt,kind,state,detail,mode,project,role,source,pinned,created from tasks where owner=${owner} and not erased order by pinned desc, created desc limit 100`;
  const files =
    await sql`select id,task,name,created,mime from files where owner=${owner} order by created desc limit 250`;
  const rows =
    await sql`select collection,id,data,version from records where owner=${owner} order by created desc`;
  // Push endpoints and keys stay on the server; clients see labels only.
  const devices = rows
    .filter((r) => r.collection === "devices")
    .map((r) => ({
      id: r.id,
      version: r.version,
      data: {
        label: r.data.label,
        endpoint:
          r.data.kind === "fcm"
            ? r.data.platform
            : new URL(r.data.endpoint).host,
      },
    }));
  const byStaff =
    await sql`select coalesce(t.role,'') as role, sum(coalesce(l.actual,l.reserved))::int as cost, count(*)::int as requests
      from ledger l join tasks t on t.owner=l.owner and t.id=l.task
      where l.owner=${owner} and (l.actual is null or date_trunc('month',now() at time zone 'UTC')::date in (l.month,l.settled_month))
      group by 1 order by cost desc`;
  return {
    byStaff,
    profileSet: rows.some((r) => r.collection === "settings" && r.data.profile),
    // Newest first for every client; favourites are only marked.
    tasks: [...tasks].sort(
      (a, b) => +new Date(b.created) - +new Date(a.created),
    ),
    files,
    devices,
    usage: await usage(owner),
    ...Object.fromEntries(
      ["projects", "agents", "memory", "automations"].map((key) => [
        key,
        rows.filter((r) => r.collection === key),
      ]),
    ),
  };
}
