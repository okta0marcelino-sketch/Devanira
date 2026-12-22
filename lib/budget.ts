import { migrate } from "./db";
import { z } from "zod";
export const ceiling = 5_000_000;
const count = z.number().int().min(0).max(100_000_000);
const metrics = z
  .object({ input: count, output: count, tools: count, media: count })
  .strict();
type Metrics = z.infer<typeof metrics>;
// Integer micro-USD per million tokens, per tool invocation, per media unit and per request.
export type Rate = Metrics & { flat: number; validUntil: number };
export type Registry = ReadonlyMap<string, Rate>;
export const kilatin: Registry = new Map();
export function charge(rate: Rate, usage: Metrics) {
  const n = metrics.parse(usage),
    r = metrics
      .extend({ flat: count, validUntil: z.number().int() })
      .parse(rate);
  if (r.validUntil <= Date.now()) throw Error("Expired price");
  const value =
    (BigInt(r.input) * BigInt(n.input) +
      BigInt(r.output) * BigInt(n.output) +
      999999n) /
      1000000n +
    BigInt(r.tools) * BigInt(n.tools) +
    BigInt(r.media) * BigInt(n.media) +
    BigInt(r.flat);
  if (value > BigInt(ceiling)) throw Error("Monthly limit");
  return Number(value);
}
export async function reserve(
  owner: string,
  task: string,
  call: string,
  sku: string,
  max: Metrics,
  taskCap: number,
  registry = kilatin,
  dailyCap = ceiling,
) {
  const rate = registry.get(sku);
  if (!rate) throw Error("Unknown price");
  const cost = charge(rate, max);
  if (
    !cost ||
    !Number.isSafeInteger(taskCap) ||
    taskCap <= 0 ||
    taskCap > ceiling
  )
    throw Error("Invalid limit");
  const sql = await migrate();
  return sql.begin(async (q) => {
    await q`select pg_advisory_xact_lock(hashtextextended(${owner},1))`;
    if (Date.now() >= rate.validUntil) throw Error("Expired price");
    // A retry cannot silently raise the cap selected for the task's first call.
    const [limit] =
      await q`update tasks set cost_limit=coalesce(cost_limit,${taskCap})
      where owner=${owner} and id=${task} returning cost_limit`;
    if (!limit) throw Error("Task unavailable");
    const [existing] =
      await q`select * from ledger where owner=${owner} and call=${call}`;
    if (existing) {
      if (
        existing.task !== task ||
        existing.sku !== sku ||
        Number(existing.reserved) !== cost
      )
        throw Error("Call conflict");
      return false; // Never dispatch a duplicate, including after a crash.
    }
    // Capture one UTC accounting month under the lock for both check and insert.
    const [clock] =
      await q`select date_trunc('month',clock_timestamp() at time zone 'UTC')::date::text as month`;
    const [totals] =
      await q`select coalesce(sum(coalesce(actual,reserved)) filter(where actual is null or month=${clock.month}::date or settled_month=${clock.month}::date),0) as monthly,coalesce(sum(coalesce(actual,reserved)) filter(where task=${task}),0) as total from ledger where owner=${owner}`;
    if (
      BigInt(totals.total) + BigInt(cost) >
      Math.min(taskCap, Number(limit.cost_limit))
    )
      throw Error("Task limit");
    if (BigInt(totals.monthly) + BigInt(cost) > ceiling)
      throw Error("Monthly limit");
    const [today] =
      await q`select coalesce(sum(coalesce(actual,reserved)),0) as total from ledger
        where owner=${owner} and created>=date_trunc('day',clock_timestamp() at time zone 'UTC') at time zone 'UTC'`;
    if (BigInt(today.total) + BigInt(cost) > dailyCap)
      throw Error("Daily limit");
    await q`insert into ledger(owner,task,call,month,sku,reserved) values(${owner},${task},${call},${clock.month}::date,${sku},${cost})`;
    return true;
  });
}
export async function settle(owner: string, call: string, actual: number) {
  if (!Number.isSafeInteger(actual) || actual < 0)
    throw Error("Invalid amount");
  const sql = await migrate();
  const rows = await sql`update ledger set actual=${actual},
       settled_month=coalesce(settled_month,date_trunc('month',clock_timestamp() at time zone 'UTC')::date)
       where owner=${owner} and call=${call} and reserved>=${actual} and (actual is null or actual=${actual}) returning call`;
  if (!rows.length) throw Error("Reconcile manually. Hold retained.");
}
export async function usage(owner: string) {
  const sql = await migrate();
  const [row] =
    await sql`select coalesce(sum(actual),0)::int as spent,coalesce(sum(reserved) filter(where actual is null),0)::int as held from ledger where owner=${owner} and (actual is null or date_trunc('month',now() at time zone 'UTC')::date in (month,settled_month))`;
  return { ...row, limit: ceiling } as {
    spent: number;
    held: number;
    limit: number;
  };
}
