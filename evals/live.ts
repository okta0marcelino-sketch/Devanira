// Asks the configured model for real. Every case is an ordinary task of the
// workspace owner, answered by the running worker, so it counts toward the
// owner's own limits and the answers can be read under Tasks.
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { cases, type Case } from "./cases";
import { judge } from "./check";
import { archiveForAi } from "../lib/archive";
import { usage } from "../lib/budget";
import { migrate } from "../lib/db";
import { estimate } from "../lib/gateway";
import { businessProfile } from "../lib/office";
import { classify } from "../lib/skills";
import { create, transition } from "../lib/tasks";
import type { Finding } from "../lib/review";
const usd = (micro: number) => "US$" + (micro / 1e6).toFixed(4);
// A local tool would answer some requests for free; those need Expert mode.
const mode = (c: Case) =>
  !c.role && classify(c.prompt) !== "unknown" ? "expert" : "auto";
type Say = (line: string) => void;

// What the run may cost. Sends nothing. Returns false when it cannot start.
export async function plan(owner: string, say: Say) {
  const profile = await businessProfile(owner);
  // Up to three excerpts of 1,500 characters join each request when allowed.
  const extra = (await archiveForAi(await migrate(), owner))
    ? "x".repeat(4800)
    : "";
  const models = new Set<string>();
  let max = 0,
    calls = 0;
  for (const c of cases) {
    const e = await estimate(
      {
        prompt: c.prompt,
        attachment: (c.attachment ?? "") + extra || null,
        role: c.role,
        mode: mode(c),
      },
      profile,
    );
    if (!e.open) {
      say("AI Kilatin belum aktif. Buka Pengaturan > AI Kilatin.");
      return false;
    }
    models.add(e.model);
    if (e.backup) models.add(e.backup);
    calls += e.backup ? 2 : 1;
    max += e.max + e.backupMax;
  }
  const u = await usage(owner);
  say(`Model: ${[...models].join(", ")}`);
  say(`Kasus: ${cases.length}, paling banyak ${calls} panggilan`);
  say(`Perkiraan biaya tertinggi: ${usd(max)}`);
  say(`Terpakai atau ditahan bulan ini: ${usd(u.spent + u.held)} dari US$5`);
  if (extra) say("Arsip aktif: cuplikannya bisa ikut terkirim ke AI.");
  return true;
}

export async function live(
  owner: string,
  say: Say,
  patience = 200_000,
  pause = 1000,
) {
  const sql = await migrate();
  let passed = 0,
    asked = 0,
    cost = 0;
  for (const c of cases) {
    const id = await create(owner, {
      requestId: randomUUID(),
      prompt: c.prompt,
      attachment: c.attachment ?? null,
      role: c.role,
      mode: mode(c),
    });
    const until = Date.now() + patience;
    const look = async () =>
      (
        await sql`select state,detail,review from tasks where owner=${owner} and id=${id}`
      )[0];
    let task = await look();
    while (
      !["completed", "failed", "blocked", "cancelled", "paused"].includes(
        task.state,
      ) &&
      Date.now() < until
    ) {
      await wait(pause);
      task = await look();
    }
    const calls =
      await sql`select sku,actual,reserved from ledger where owner=${owner} and task=${id} order by created`;
    const spent = calls.reduce((n, r) => n + Number(r.actual ?? r.reserved), 0);
    const held = calls.some((r) => r.actual === null);
    cost += spent;
    if (task.state !== "completed") {
      // Stop at the first technical failure: every further call would cost
      // money without saying anything about the answers.
      if (!["failed", "blocked", "cancelled"].includes(task.state))
        await transition(owner, id, "cancel").catch(() => {});
      say(`BERHENTI ${c.id}: ${task.state} ${task.detail} ${usd(spent)}`);
      break;
    }
    asked++;
    const files =
      await sql`select body from files where owner=${owner} and task=${id} order by name`;
    const why = judge(
      c,
      files.map((f) => f.body.toString("utf8")).join("\n"),
      (task.review ?? []) as Finding[],
    );
    if (!why.length) passed++;
    say(
      `${why.length ? "PERIKSA" : "LULUS  "} ${c.id} ${calls.at(-1)?.sku} ${usd(spent)}${held ? " ditahan" : ""}`,
    );
    for (const w of why) say("        " + w.slice(0, 150));
  }
  say(
    `Hasil: ${passed} lulus dari ${asked} dijawab, ${cases.length} kasus. Biaya ${usd(cost)}`,
  );
  return { passed, asked, cost };
}
