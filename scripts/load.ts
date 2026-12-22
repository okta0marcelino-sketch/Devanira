// Small load check against a throwaway local workspace. It measures this
// machine; it does not prove capacity for a number of users on a real server.
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:3199";
assert.ok(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "Only run this against a local throwaway workspace",
);
const api = (path: string, body?: unknown) =>
  fetch(base + "/api/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
async function run(
  name: string,
  total: number,
  at: number,
  one: () => Promise<Response>,
  ok: (s: number) => boolean,
) {
  const times: number[] = [];
  let bad = 0,
    left = total;
  const begin = performance.now();
  await Promise.all(
    Array.from({ length: at }, async () => {
      while (left-- > 0) {
        const t = performance.now();
        const r = await one().catch(() => null);
        await r?.arrayBuffer();
        times.push(performance.now() - t);
        if (!r || !ok(r.status)) bad++;
      }
    }),
  );
  times.sort((a, b) => a - b);
  const p = (q: number) =>
    Math.round(times[Math.floor((times.length - 1) * q)]);
  console.log(
    `${name}: ${total} requests, ${at} at once, ${Math.round((total / (performance.now() - begin)) * 1000)}/s, p50 ${p(0.5)} ms, p95 ${p(0.95)} ms, failed ${bad}`,
  );
  assert.equal(bad, 0, name + " had failures");
  assert.ok(p(0.95) < 2000, name + " p95 is over 2 seconds");
}
const good = (s: number) => s === 200;
await run("Workspace", 600, 30, () => api("workspace"), good);
await run("Search", 300, 20, () => api("search?q=checklist"), good);
await run(
  "New tasks",
  80,
  20,
  () =>
    api("tasks", {
      requestId: crypto.randomUUID(),
      prompt: "Checklist: satu, dua",
    }),
  // A full queue answers 429 instead of growing without limit.
  (s) => s === 202 || s === 201 || s === 200 || s === 429,
);
const end = Date.now() + 40000;
for (;;) {
  const { tasks } = await (await api("workspace")).json();
  const open = tasks.filter((t: { state: string }) =>
    ["queued", "planning", "running", "validating"].includes(t.state),
  ).length;
  if (!open) break;
  assert.ok(Date.now() < end, open + " tasks still open after 40 seconds");
  await new Promise((r) => setTimeout(r, 300));
}
console.log("PASS every accepted task finished");
