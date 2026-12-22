// Customer feedback features for the office: a business profile that staff
// read, ratings that teach the archive, and a public health check.
import { createHash } from "node:crypto";
import { z } from "zod";
import { migrate } from "./db";
import { Problem } from "./tasks";

const SETTINGS_ID = "00000000-0000-4000-8000-0000000000a1";
export const profileInput = z
  .object({ text: z.string().trim().max(2000) })
  .strict();

export async function businessProfile(owner: string) {
  const sql = await migrate();
  const [row] =
    await sql`select data->>'profile' as profile from records where owner=${owner} and collection='settings' and id=${SETTINGS_ID}`;
  return (row?.profile as string | null) ?? "";
}
export async function saveBusinessProfile(owner: string, input: unknown) {
  const { text } = profileInput.parse(input);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))
    throw new Problem("Use UTF-8 plain text");
  const sql = await migrate();
  await sql`insert into records(owner,collection,id,data) values(${owner},'settings',${SETTINGS_ID},${sql.json({ profile: text })})
    on conflict(owner,collection,id) do update set data=records.data||excluded.data`;
  return { text };
}

// A thumbs-up on a staff answer stores it in the archive, so later requests
// can follow what the owner liked. A thumbs-down only records the rating.
export async function rate(owner: string, task: string, input: unknown) {
  const { good } = z.object({ good: z.boolean() }).strict().parse(input);
  const sql = await migrate();
  return sql.begin(async (q) => {
    const [t] =
      await q`update tasks set rating=${good ? 1 : -1} where owner=${owner} and id=${task} and state='completed' and role is not null returning prompt, role`;
    if (!t) throw new Problem("Only finished staff answers can be rated", 409);
    await q`insert into audit(owner,subject,action) values(${owner},${task},${good ? "rated_good" : "rated_bad"})`;
    if (!good) return { learned: false };
    const files =
      await q`select body from files where owner=${owner} and task=${task} and mime='text/markdown' order by name`;
    const answer = files
      .map((f) => f.body.toString("utf8"))
      .join("\n\n")
      .trim();
    if (!answer) return { learned: false };
    const text = (
      "Saya: " +
      t.prompt +
      "\n\nAI (disukai pemilik): " +
      answer
    ).slice(0, 6000);
    const title = ("Disukai · " + t.role + " · " + t.prompt).slice(0, 200);
    const hash = createHash("sha256")
      .update("devanira\n" + task)
      .digest("hex");
    await q`insert into archive(owner,source,title,created,text,hash) values(${owner},'other',${title},now(),${text},${hash})
      on conflict(owner,hash) do update set text=excluded.text`;
    return { learned: true };
  });
}

export async function pin(owner: string, task: string, input: unknown) {
  const { pinned } = z.object({ pinned: z.boolean() }).strict().parse(input);
  const sql = await migrate();
  const rows =
    await sql`update tasks set pinned=${pinned} where owner=${owner} and id=${task} returning id`;
  if (!rows.length) throw new Problem("Not found", 404);
  return { pinned };
}

// Public, unauthenticated, secret-free: for post-deploy smoke tests and uptime checks.
export async function health() {
  const started = Date.now();
  try {
    const sql = await migrate();
    await sql`select 1`;
    const [w] =
      await sql`select extract(epoch from now()-updated)::int as age from runtime where name='gateway'`;
    return {
      ok: true,
      db: true,
      worker: w ? w.age < 120 : false,
      workerAgeSeconds: w?.age ?? null,
      ms: Date.now() - started,
    };
  } catch {
    return {
      ok: false,
      db: false,
      worker: false,
      workerAgeSeconds: null,
      ms: Date.now() - started,
    };
  }
}

// Everything the owner made, in one portable file. Secrets stay out: Kilatin
// settings live elsewhere, and push endpoints and tokens are skipped.
export async function exportAll(owner: string) {
  const sql = await migrate();
  const tasks =
    await sql`select id,prompt,kind,mode,role,source,rating,project,attachment,state,detail,created from tasks where owner=${owner} and not erased order by created`;
  const files = await sql`select task,name,mime,created,length(body) as bytes,
        case when mime like 'text/%' or mime='application/x-subrip' then convert_from(body,'UTF8') end as text
      from files where owner=${owner} order by created`;
  const records =
    await sql`select collection,id,version,data,created from records where owner=${owner} and collection<>'devices' order by created`;
  const archive =
    await sql`select source,title,created,text from archive where owner=${owner} order by added`;
  const activity =
    await sql`select action,subject,created,link,hash from audit where owner=${owner} order by seq`;
  const usage =
    await sql`select task,sku,reserved,actual,created from ledger where owner=${owner} order by created`;
  return {
    activity,
    usage,
    format: "devanira-export-1",
    exported: new Date().toISOString(),
    tasks,
    files,
    records,
    archive,
  };
}
