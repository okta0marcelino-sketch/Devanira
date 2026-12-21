import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { readFileSync } from "node:fs";
const origin = process.env.BASE_URL || "http://127.0.0.1:3110";
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  throw Error("Use an isolated local server");
const spec = JSON.parse(readFileSync("docs/openapi.json", "utf8"));
const endpoint = (p: string) => origin + "/api/v1/" + p;
async function call(
  path: string,
  data?: unknown,
  code = 200,
  method = data ? "POST" : "GET",
) {
  const route = "/api/v1/" + path.replace(/[0-9a-f-]{36}/g, "{id}");
  assert.ok(spec.paths[route]?.[method.toLowerCase()], method + route);
  const r = await fetch(endpoint(path), {
    method,
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  assert.equal(r.status, code, path);
  return r.json();
}
const task = {
  requestId: randomUUID(),
  prompt: "Checklist: Sample item, Measure twice",
};
assert.equal(
  (
    await fetch(endpoint("tasks"), {
      method: "POST",
      headers: {
        Origin: "https://invalid.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(task),
    })
  ).status,
  403,
);
assert.equal(
  (
    await fetch(endpoint("tasks"), {
      method: "POST",
      body: JSON.stringify(task),
    })
  ).status,
  415,
);
await call("tasks", { ...task, unexpected: "no" }, 400);
await call("tasks", { ...task, attachment: "a".repeat(160000) }, 413);
const { id } = await call("tasks", task, 202);
assert.equal((await call("tasks", task, 202)).id, id);
await call("tasks", { ...task, prompt: "Conflict" }, 409);
const sse = await fetch(endpoint("tasks/" + id + "/events"), {
  signal: AbortSignal.timeout(95000),
});
assert.match(sse.headers.get("content-type")!, /text\/event-stream/);
const text = await sse.text();
assert.match(text, /"state":"completed"/);
const messages = text
  .split("\n")
  .filter((s) => s.startsWith("id:"))
  .map((s) => Number(s.substring(4)));
assert.equal(messages.length, 5);
const replay = await fetch(endpoint("tasks/" + id + "/events"), {
  headers: { "Last-Event-ID": String(messages[3]) },
});
assert.equal((await replay.text()).split("id: ").length, 2);
const detail = await call("tasks/" + id);
const f = await fetch(endpoint("artifacts/" + detail.files[0].id));
assert.match(f.headers.get("content-disposition")!, /attachment/);
assert.match(await f.text(), /Measure twice/);
await call("artifacts/" + randomUUID(), undefined, 404);
const config = {
  name: "Packing",
  objective: "Reusable packing list",
  instructions: "Hat, Water",
  scope: "none",
  budget: 0,
  tool: "checklist",
  test: "Coat",
};
await call("agents", { ...config, tool: "shell" }, 400);
await call("agents", { ...config, instructions: "a\u0001b" }, 400);
const a = await call("agents", config, 201);
assert.equal(a.data.active, false);
const schedule = () => ({
  agent: a.id,
  when: new Date(Date.now() + 2500).toISOString(),
  zone: "Asia/Jakarta",
});
await call("automations", schedule(), 400);
await call("agents/" + a.id + "/activate", { version: 99 }, 409);
await call("agents/" + a.id + "/activate", { version: a.version });
const event = await call("automations", schedule(), 201);
const collision = await call(
  "tasks",
  { requestId: event.id, prompt: "Checklist: unrelated" },
  202,
);
const revision = await call(
  "agents/" + a.id + "/versions",
  { ...config, instructions: "Map, umbrella" },
  201,
);
assert.equal(revision.version, 2);
assert.equal(revision.data.active, false);
assert.equal(revision.data.previous, a.id);
await call("automations", { ...schedule(), agent: revision.id }, 400);
await call("agents/" + revision.id + "/activate", { version: 1 }, 409);
await call("agents/" + revision.id + "/activate", { version: 2 });
await call("agents/" + revision.id, undefined, 200, "DELETE");
const nextVersions = await Promise.all(
  [1, 2].map(() => call("agents/" + a.id + "/versions", config, 201)),
);
assert.deepEqual(nextVersions.map((v) => v.version).sort(), [3, 4]);
for (const v of nextVersions)
  await call("agents/" + v.id, undefined, 200, "DELETE");
let run;
for (let i = 0; i < 40 && !run; i++) {
  await sleep(1000);
  run = (await call("automations")).find(
    (e: { id: string }) => e.id === event.id,
  ).data.run;
}
assert.ok(run);
assert.notEqual(run, collision.id);
assert.equal((await call("tasks/" + run)).prompt, config.instructions);
await call("automations/" + event.id, undefined, 200, "DELETE");
const later = new Date(Date.now() + 86400000).toISOString();
await call(
  "automations",
  { routine: "brief", agent: a.id, when: later, zone: "UTC" },
  400,
);
await call(
  "automations",
  { routine: "brief", when: later, zone: "Mars/Base" },
  400,
);
await call(
  "automations",
  { routine: "brief", when: later, zone: "UTC", repeat: "hourly" },
  400,
);
const routine = await call(
  "automations",
  { routine: "brief", when: later, zone: "Asia/Jakarta", repeat: "weekly" },
  201,
);
assert.equal(routine.data.repeat, "weekly");
assert.equal(routine.data.approvedVersion, undefined);
await call("automations/" + routine.id, undefined, 200, "DELETE");
await call("agents/" + a.id, undefined, 200, "DELETE");
assert.deepEqual(await call("models"), []);
await call(
  "devices",
  {
    endpoint: "https://evil.example/x",
    keys: { p256dh: "A".repeat(87), auth: "B".repeat(22) },
  },
  400,
);
const phone = await call(
  "devices",
  {
    endpoint: "https://fcm.googleapis.com/fcm/send/http-check",
    keys: { p256dh: "A".repeat(87), auth: "B".repeat(22) },
    label: "Test phone",
  },
  201,
);
const listed = await call("devices");
assert.deepEqual(listed.find((d: { id: string }) => d.id === phone.id).data, {
  label: "Test phone",
  endpoint: "fcm.googleapis.com",
});
assert.ok(!JSON.stringify(await call("workspace")).includes("http-check"));
await call("devices/" + phone.id, undefined, 200, "DELETE");
console.log(
  "PASS origin, upload, schema, idempotency, SSE replay, download, tool scope, activation, one-time schedule",
);
