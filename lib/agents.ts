import { randomUUID } from "node:crypto";
import { agent, id } from "./contracts";
import { migrate } from "./db";
import { Problem } from "./tasks";
import { render, Unsupported } from "./skills";

export async function saveProfile(
  owner: string,
  body: unknown,
  previous?: string,
) {
  const config = agent.parse(body);
  if (previous) id.parse(previous);
  // Exercise the test case and the exact content intended for scheduled execution.
  // The schema admits only single, local, non-network tools without memory.
  let example: string[];
  try {
    const trial = await render(config.tool, config.test, null, []);
    const output = await render(config.tool, config.instructions, null, []);
    if (
      !trial.length ||
      !output.length ||
      [...trial, ...output].some((f) => !f.body.length)
    )
      throw new Problem("Dry run failed");
    example = output.map((f) => f.name);
    if (trial.map((f) => f.name).join() !== example.join())
      throw new Problem("Unexpected format");
  } catch (error) {
    if (error instanceof Unsupported) throw new Problem("Dry run failed");
    throw error;
  }
  const sql = await migrate();
  return sql.begin(async (q) => {
    const next = randomUUID();
    let family: string = next;
    let version = 1;
    if (previous) {
      const [parent] =
        await q`select version,coalesce(data->>'family', id::text) as family from records where collection='agents' and owner=${owner} and id=${previous} for update`;
      if (!parent) throw new Problem("Agent not found", 404);
      family = parent.family;
      await q`select pg_advisory_xact_lock(hashtextextended(${family},2))`;
      const [last] =
        await q`select max(version) as current from records where owner=${owner} and collection='agents' and coalesce(data->>'family', id::text)=${family}`;
      version = Number(last.current) + 1;
    }
    const profile = {
      ...config,
      family,
      previous: previous ?? null,
      active: false,
      example,
    };
    const [row] =
      await q`insert into records(id,owner,collection,data,version) values(${next},${owner},'agents',${q.json(profile)},${version}) returning id,data,version`;
    await q`insert into audit(owner,subject,action) values(${owner},${next},'agent_dry_run_passed')`;
    return row;
  });
}
