import { test } from "node:test";
import assert from "node:assert/strict";
import { capabilities, runStatus, startRun } from "../lib/hermes";

test("Hermes adapter only sends control requests to loopback, fails closed on missing auth and cannot start paid work", async (t) => {
  const original = process.env.HERMES_API_KEY;
  t.after(() => {
    if (original === undefined) delete process.env.HERMES_API_KEY;
    else process.env.HERMES_API_KEY = original;
  });
  const requests: string[] = [];
  const api = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, opts: RequestInit) => {
      assert.equal(opts.redirect, "error");
      assert.equal(
        new Headers(opts.headers).get("authorization"),
        "Bearer synthetic-fixture",
      );
      assert.ok(opts.signal);
      requests.push(opts.method + " " + url);
      return Response.json({ accepted: true });
    },
  );
  delete process.env.HERMES_API_KEY;
  await assert.rejects(capabilities, /not configured/);
  process.env.HERMES_API_KEY = "synthetic-fixture";
  assert.throws(() => runStatus("../../external"), /Invalid run/);
  assert.throws(() => startRun("unverified"), /Unknown price/);
  assert.equal(api.mock.callCount(), 0);
  assert.deepEqual(await capabilities(), { accepted: true });
  await runStatus("run_12");
  await runStatus("run_12", true);
  assert.deepEqual(requests, [
    "GET http://127.0.0.1:8642/v1/capabilities",
    "GET http://127.0.0.1:8642/v1/runs/run_12",
    "POST http://127.0.0.1:8642/v1/runs/run_12/stop",
  ]);
});
