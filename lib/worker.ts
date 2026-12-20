import { work } from "./runtime";
import { setTimeout as wait } from "node:timers/promises";
if (process.getuid?.() === 0) throw Error("Use an unprivileged worker account");
for (;;) {
  try {
    if (!(await work())) await wait(800);
  } catch {
    console.error(
      "Worker unavailable. Check PostgreSQL configuration and migration permissions.",
    );
    await wait(5000);
  }
}
