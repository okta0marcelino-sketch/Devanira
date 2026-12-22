// Matching reserved AI cost with the provider's bill. A hold without a bill
// stays forever, also across months, so the owner needs a way to close it.
import { z } from "zod";
import { ceiling } from "./budget";
import { migrate } from "./db";
import { Problem } from "./tasks";

// A call may still be answered and settled by the worker for up to 90 seconds.
const quiet = "2 minutes";
export const reconcileInput = z
  .object({
    calls: z.array(z.uuid()).min(1).max(200),
    // What Kilatin charged for these calls together, in micro-USD.
    total: z.number().int().min(0).max(ceiling),
  })
  .strict();

// Oldest first, at most as many as one bill entry can cover.
export async function holds(owner: string) {
  const sql = await migrate();
  const calls =
    await sql`select l.call,l.task,l.sku,l.reserved::int as reserved,l.created,left(t.prompt,120) as prompt
      from ledger l join tasks t on t.owner=l.owner and t.id=l.task
      where l.owner=${owner} and l.actual is null and l.created<now()-${quiet}::interval
      order by l.created, l.call limit 200`;
  const [{ count }] =
    await sql`select count(*)::int as count from ledger where owner=${owner} and actual is null`;
  const [rate] =
    await sql`select (data->>'idrPerUsd')::float as idr from runtime where name='gateway-config'`;
  return { calls, count, idrPerUsd: (rate?.idr as number | null) ?? null };
}

// Spreads one billed total over the chosen calls in proportion to what was
// held, so the parts add up exactly and none exceeds its reservation.
export function spread(held: number[], total: number) {
  const sum = held.reduce((a, b) => a + b, 0);
  const parts = held.map((h) =>
    sum ? Number((BigInt(total) * BigInt(h)) / BigInt(sum)) : 0,
  );
  let rest = total - parts.reduce((a, b) => a + b, 0);
  for (let i = 0; rest > 0 && i < parts.length; i++)
    if (parts[i] < held[i]) {
      parts[i]++;
      rest--;
    }
  return parts;
}

export async function reconcile(owner: string, raw: unknown) {
  const input = reconcileInput.parse(raw);
  const calls = [...new Set(input.calls)];
  const sql = await migrate();
  return sql.begin(async (q) => {
    // The same lock as a new reservation, so the limit is never read halfway.
    await q`select pg_advisory_xact_lock(hashtextextended(${owner},1))`;
    const rows = await q`select call,task,reserved::int as reserved from ledger
        where owner=${owner} and call=any(${calls}::uuid[]) and actual is null
          and created<now()-${quiet}::interval order by created, call for update`;
    if (rows.length !== calls.length)
      throw new Problem("The list has changed", 409);
    const held = rows.map((r) => r.reserved as number);
    const sum = held.reduce((a, b) => a + b, 0);
    if (input.total > sum) throw new Problem("More than was reserved", 422);
    const parts = spread(held, input.total);
    for (const [i, r] of rows.entries()) {
      await q`update ledger set actual=${parts[i]},
          settled_month=date_trunc('month',clock_timestamp() at time zone 'UTC')::date
        where owner=${owner} and call=${r.call}`;
      await q`insert into audit(owner,subject,action) values(${owner},${r.task},'cost_reconciled')`;
    }
    return {
      matched: rows.length,
      spent: input.total,
      released: sum - input.total,
    };
  });
}
