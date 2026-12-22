// The owner's archive of earlier AI work (ChatGPT, Claude, Gemini exports).
// Staff use it by retrieval: for each AI request the three closest excerpts
// are attached as reference material. Nothing is used to train a model, and
// nothing is sent unless the owner turns "use for AI" on.
import { createHash } from "node:crypto";
import { z } from "zod";
import type postgres from "postgres";
import { migrate } from "./db";

type Sql = postgres.Sql;

export const items = z
  .array(
    z
      .object({
        source: z.enum(["chatgpt", "claude", "gemini", "other"]),
        title: z.string().trim().max(200).default(""),
        created: z.iso.datetime().nullable().default(null),
        text: z.string().trim().min(1).max(8000),
      })
      .strict(),
  )
  .min(1)
  .max(200);
const SETTINGS_ID = "00000000-0000-4000-8000-0000000000a1";

export async function addArchive(owner: string, input: unknown) {
  const list = items.parse(input);
  const sql = await migrate();
  let added = 0;
  await sql.begin(async (q) => {
    for (const i of list) {
      if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(i.text + i.title)) continue;
      const hash = createHash("sha256")
        .update(i.source + "\n" + i.title + "\n" + i.text)
        .digest("hex");
      const rows =
        await q`insert into archive(owner,source,title,created,text,hash)
          values(${owner},${i.source},${i.title},${i.created},${i.text},${hash})
          on conflict(owner,hash) do nothing returning id`;
      added += rows.length;
    }
    if (added)
      await q`insert into audit(owner,action) values(${owner},${"archive_import " + added})`;
  });
  return { added, skipped: list.length - added };
}

export async function archiveForAi(q: Sql, owner: string) {
  const [row] =
    await q`select data from records where owner=${owner} and collection='settings' and id=${SETTINGS_ID}`;
  return row?.data?.archiveForAi === true;
}
export async function setUseForAi(owner: string, on: boolean) {
  const sql = await migrate();
  await sql`insert into records(owner,collection,id,data) values(${owner},'settings',${SETTINGS_ID},${sql.json({ archiveForAi: on })})
    on conflict(owner,collection,id) do update set data=records.data||excluded.data`;
  await sql`insert into audit(owner,action) values(${owner},${on ? "archive_ai_on" : "archive_ai_off"})`;
}
export async function archiveStats(owner: string) {
  const sql = await migrate();
  const rows =
    await sql`select source, count(*)::int as n from archive where owner=${owner} group by source`;
  return {
    total: rows.reduce((a, r) => a + r.n, 0),
    bySource: Object.fromEntries(rows.map((r) => [r.source, r.n])),
    useForAi: await archiveForAi(sql, owner),
  };
}
export async function clearArchive(owner: string) {
  const sql = await migrate();
  const rows = await sql`delete from archive where owner=${owner} returning id`;
  await sql`insert into audit(owner,action) values(${owner},${"archive_clear " + rows.length})`;
  return { removed: rows.length };
}

// Up to n excerpts whose words best match the request. Only letters and digits
// reach the full-text query, so user text cannot change its syntax.
export async function relevant(
  q: Sql,
  owner: string,
  prompt: string,
  n = 3,
): Promise<{ source: string; title: string; text: string }[]> {
  const words = [
    ...new Set(
      (prompt.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).slice(0, 40),
    ),
  ].slice(0, 12);
  if (!words.length) return [];
  const query = words.join(" | ");
  const rows =
    await q`select source, title, left(text, 1500) as text from archive
    where owner=${owner} and tsv @@ to_tsquery('simple', ${query})
    order by ts_rank(tsv, to_tsquery('simple', ${query})) desc, added desc
    limit ${n}`;
  return rows.map((r) => ({ source: r.source, title: r.title, text: r.text }));
}
