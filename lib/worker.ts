import { work } from "./runtime";
import { publish } from "./gateway";
import { setTimeout as wait } from "node:timers/promises";
if (process.getuid?.() === 0) throw Error("Use an unprivileged worker account");
let published = 0;
for (;;) {
  try {
    if (Date.now() - published > 30000) {
      await publish();
      published = Date.now();
    }
    if (!(await work())) await wait(800);
  } catch {
    console.error(
      "Worker unavailable. Check PostgreSQL configuration and migration permissions.",
    );
    await wait(5000);
  }
}
