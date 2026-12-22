// npm run eval              checks the rules against the fixtures. No cost.
// npm run eval -- --live    shows what asking the real model may cost.
//                           With EVAL_SPEND=yes it asks, through the running
//                           worker and within the owner's limits.
import { cases } from "./cases";
import { judge } from "./check";
import { live, plan } from "./live";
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
    const owner = "owner";
    const ready = await plan(owner, console.log);
    if (!ready) failed = 1;
    else if (process.env.EVAL_SPEND !== "yes")
      console.log("Belum ada yang dikirim. EVAL_SPEND=yes menjalankannya.");
    else {
      const { passed } = await live(owner, console.log);
      failed = cases.length - passed;
    }
  }
  process.exit(failed ? 1 : 0);
}
void main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
