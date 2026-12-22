import { work } from "./runtime";
import { publish } from "./gateway";
import { applyRetention } from "./privacy";
import { setTimeout as wait } from "node:timers/promises";
if (process.getuid?.() === 0) throw Error("Use an unprivileged worker account");
let published = 0;
let cleaned = 0;
for (;;) {
  try {
    if (Date.now() - published > 30000) {
      await publish();
      published = Date.now();
    }
    if (Date.now() - cleaned > 3600000) {
      await applyRetention();
      cleaned = Date.now();
    }
    if (!(await work())) await wait(800);
  } catch {
    console.error(
      "Worker unavailable. Check PostgreSQL configuration and migration permissions.",
    );
    await wait(5000);
  }
}
