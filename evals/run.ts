// npm run eval              checks the rules against the fixtures. No cost.
// npm run eval -- --live    asks the configured model. This spends money from
//                           the same budget, so it also needs EVAL_SPEND=yes.
import { randomUUID } from "node:crypto";
import { cases } from "./cases";
import { judge } from "./check";
import { complete, loadConfig, settings } from "../lib/gateway";
import { create } from "../lib/tasks";
import { migrate } from "../lib/db";
async function main() {
  let failed = 0;
  if (!process.argv.includes("--live")) {
    for (const c of cases) {
      const good = judge(c, c.good),
        bad = judge(c, c.bad);
      const ok = !good.length && bad.length > 0;
      if (!ok) failed++;
      console.log(
        (ok ? "PASS " : "FAIL ") + c.id,
        ok ? "" : good.join("; ") || "bad example was accepted",
      );
    }
    console.log(
      `${cases.length - failed}/${cases.length} rule sets work. No model was called.`,
    );
  } else {
    if (process.env.EVAL_SPEND !== "yes")
      throw Error(
        "Live evaluation spends money. Set EVAL_SPEND=yes to allow it.",
      );
    await loadConfig();
    if (!settings().open) throw Error("The AI gateway is closed.");
    for (const c of cases) {
      const id = await create("evaluation", {
        requestId: randomUUID(),
        prompt: c.prompt,
        ...(c.role ? { role: c.role } : {}),
      });
      // Taken out of the queue so the worker does not answer it a second time.
      const sql = await migrate();
      const [free] =
        await sql`update tasks set state='cancelled' where id=${id} and state='queued' returning id`;
      if (!free) throw Error("Stop the worker before a live evaluation.");
      const out = await complete(
        "evaluation",
        id,
        randomUUID(),
        1,
        c.prompt,
        c.attachment ?? null,
        AbortSignal.timeout(90000),
        c.role,
      );
      const why = judge(c, out.text);
      if (why.length) failed++;
      console.log(
        (why.length ? "FAIL " : "PASS ") + c.id,
        out.model,
        why.join("; "),
      );
    }
    console.log(`${cases.length - failed}/${cases.length} live cases passed.`);
  }
  process.exit(failed ? 1 : 0);
}
void main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
