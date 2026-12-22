import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { migrate } from "../lib/db";
import { create, snapshot, transition } from "../lib/tasks";
import { work, claim } from "../lib/runtime";
import { charge, reserve, settle, usage } from "../lib/budget";
import { render, Unsupported } from "../lib/skills";
import { startRun } from "../lib/hermes";
import { agent } from "../lib/contracts";
import tokens from "../design/tokens.json";
if (process.env.TEST_DATABASE !== "isolated")
  throw Error("Use a dedicated test database");
const sql = await migrate();
const owner = randomUUID();
const job = (prompt = "Checklist: one, two", requestId = randomUUID()) =>
  create(owner, { prompt, requestId });
after(async () => {
  await sql.end();
});
test("concurrent duplicate request IDs, conflicting payloads and ownership", async () => {
  const key = randomUUID();
  const jobs = await Promise.all(
    Array.from({ length: 10 }, () => job("Checklist: one, two", key)),
  );
  assert.equal(new Set(jobs).size, 1);
  await assert.rejects(job("Notes: changed", key), /already used/);
  await assert.rejects(transition("stranger", jobs[0], "cancel"), /Not found/);
  assert.equal((await snapshot("stranger")).tasks.length, 0);
  await transition(owner, jobs[0], "pause");
  assert.equal(await work(), false);
  await transition(owner, jobs[0], "resume");
  const results = await Promise.all([work(), work()]);
  assert.equal(results.filter(Boolean).length, 1);
  const [f] = await sql`select body from files where task=${jobs[0]}`;
  assert.match(f.body.toString(), /- \[ \] one\n- \[ \] two/);
});
test("expired lease, retry bound, cancellation and restart", async () => {
  const id = await job();
  for (let i = 1; i <= 3; i++) {
    const lease = await claim();
    assert.equal(lease?.attempt, i);
    await sql`update tasks set deadline=now()-interval '1 hour' where id=${id}`;
  }
  assert.equal(await claim(), undefined);
  assert.equal((await snapshot(owner)).tasks[0].state, "failed");
  await transition(owner, id, "retry");
  await claim();
  await transition(owner, id, "cancel");
  assert.equal(await work(), false);
  assert.equal((await snapshot(owner)).tasks[0].state, "cancelled");
  await transition(owner, id, "retry");
  await work();
  assert.equal((await snapshot(owner)).tasks[0].state, "completed");
});
test("scoped memory stays inside its project", async () => {
  const key = randomUUID();
  await sql`insert into records(owner,collection,data) values(${owner},'memory',${sql.json({ note: "projects private", project: key })}),(${owner},'memory',${sql.json({ note: "projects public", project: null })})`;
  const id = await job("Notes: projects");
  await work();
  const [f] = await sql`select body from files where task=${id}`;
  assert.match(f.body.toString(), /projects public/);
  assert.doesNotMatch(f.body.toString(), /private/);
});
test("synthetic rates, concurrency, duplicate calls, retries, unknown outcomes and exhaustion", async () => {
  const id = await job("unknown");
  await work();
  assert.equal((await snapshot(owner)).tasks[0].state, "blocked");
  const max = { input: 1, output: 1, tools: 1, media: 1 };
  const rate = {
    input: 1,
    output: 1,
    tools: 49999,
    media: 100000,
    flat: 100000,
    validUntil: Date.now() + 60000,
  };
  const prices = new Map([["test", rate]]);
  assert.equal(charge(rate, max), 250000);
  assert.throws(() => charge({ ...rate, validUntil: 0 }, max));
  assert.throws(() => startRun("test"));
  await assert.rejects(
    reserve(owner, id, randomUUID(), "test", max, 5000000),
    /Unknown price/,
  );
  await assert.rejects(
    reserve(owner, id, randomUUID(), "test", max, 200000, prices),
    /Task limit/,
  );
  const call = randomUUID();
  const hold = (key: string) =>
    reserve(owner, id, key, "test", max, 5000000, prices);
  assert.equal(
    (await Promise.all([hold(call), hold(call)])).filter(Boolean).length,
    1,
  );
  const attempts = await Promise.allSettled(
    Array.from({ length: 40 }, () => hold(randomUUID())),
  );
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 19);
  assert.equal((await usage(owner)).held, 5000000);
  await assert.rejects(settle(owner, call, 250001));
  assert.equal((await usage(owner)).held, 5000000);
  const another = await job();
  await assert.rejects(
    reserve(owner, another, randomUUID(), "test", max, 5000000, prices),
    /Monthly limit/,
  );
  await settle(owner, call, 0);
  await settle(owner, call, 0);
  await assert.rejects(settle(owner, call, 1));
  await hold(randomUUID());
  assert.equal((await usage(owner)).held, 5000000);
  await transition(owner, another, "cancel");
});
test("deny binary text, invalid tools and oversized posters, escape code and formulas", async () => {
  await assert.rejects(job("text\u0000"));
  assert.equal(agent.safeParse({ tool: "shell" }).success, false);
  await assert.rejects(
    render("poster", "x".repeat(500), null, []),
    Unsupported,
  );
  const [site] = await render(
    "website",
    "Site: <script>alert()</script>",
    null,
    [],
  );
  assert.doesNotMatch(site.body.toString(), /<script>/);
  const [csv] = await render("table", "CSV: =SUM(A1),+cmd", null, []);
  assert.match(csv.body.toString(), /"'=SUM/);
  const [png] = await render("poster", "Poster: Book Club | Monday", null, []);
  assert.equal(png.body.readUInt32BE(16), 1080);
  assert.equal(png.body.readUInt32BE(20), 1350);
});
test("local film includes video, audio and timed captions", async () => {
  const [video, captions, story] = await render(
    "video",
    "Video: Hi there. | Welcome home.",
    null,
    [],
  );
  assert.ok(video.body.length > 1000);
  assert.match(captions.body.toString(), /00:00:00,000 -->/);
  assert.equal(story.body.toString(), "Hi there.\nWelcome home.");
});
test("theme text contrast", () => {
  function L(s: string) {
    return s.match(/../g)!.reduce((a, h, i) => {
      const v = parseInt(h, 16) / 255;
      return (
        a +
        [0.2126, 0.7152, 0.0722][i] *
          (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      );
    }, 0);
  }
  for (const p of Object.values(tokens))
    for (const [fg, bg] of [
      [p.onPrimary, p.primary],
      ...[p.canvas, p.surface].flatMap((b) =>
        [
          p.text,
          p.primary,
          p.muted,
          p.maroon,
          p.error,
          p.success,
          p.warning,
        ].map((c) => [c, b]),
      ),
    ]) {
      const a = L(fg),
        b = L(bg);
      assert.ok(
        (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5,
        fg + " / " + bg,
      );
    }
});

test("prior-month holds survive rollover and an approved task cap cannot be raised on retry", async () => {
  const account = randomUUID();
  const id = await create(account, {
    prompt: "unknown",
    requestId: randomUUID(),
  });
  const fees = {
    input: 0,
    output: 0,
    tools: 0,
    media: 0,
    flat: 250000,
    validUntil: Date.now() + 300000,
  };
  const registry = new Map([["sample", fees]]);
  const hold = (task: string, call: string, limit: number) =>
    reserve(
      account,
      task,
      call,
      "sample",
      { input: 1, output: 1, tools: 0, media: 0 },
      limit,
      registry,
    );
  const original = randomUUID();
  assert.equal(await hold(id, original, 250000), true);
  await sql`update ledger set month=(month - interval '1 month')::date where owner=${account}`;
  assert.equal((await usage(account)).held, 250000);
  await assert.rejects(hold(id, randomUUID(), 5000000), /Task limit/);
  const another = await create(account, {
    requestId: randomUUID(),
    prompt: "unknown",
  });
  await sql`update ledger set reserved=4900000 where owner=${account} and call=${original}`;
  await assert.rejects(hold(another, randomUUID(), 5000000), /Monthly limit/);
  await settle(account, original, 125000);
  assert.deepEqual(await usage(account), {
    spent: 125000,
    held: 0,
    limit: 5000000,
  });
  await assert.rejects(hold(id, randomUUID(), 5000000), /Task limit/);
  await transition(account, id, "cancel");
  await transition(account, another, "cancel");
});
test("recurring routines keep local wall-clock time across DST and dispatch once per occurrence", async () => {
  const me = randomUUID();
  // 09:00 in New York, two days before the 2026 November DST change, two days overdue.
  const insert = async (data: object) =>
    (
      await sql`insert into records(owner,collection,data) values(${me},'automations',${sql.json(data)}) returning id`
    )[0].id as string;
  const daily = await insert({
    routine: "brief",
    when: new Date(Date.now() - 2 * 86400000 - 60000).toISOString(),
    zone: "America/New_York",
    repeat: "daily",
    language: "en",
  });
  const results = await Promise.all([claim(), claim()]);
  assert.equal(results.filter(Boolean).length, 1);
  const [row] =
    await sql`select data from records where owner=${me} and id=${daily}`;
  assert.equal(row.data.count, 1);
  assert.ok(row.data.last && !row.data.run);
  // The missed occurrences are skipped, the next one is in the future and within a day.
  const next = Date.parse(row.data.when);
  assert.ok(next > Date.now() && next <= Date.now() + 86400000);
  // Only one task was created for the overdue routine.
  assert.equal(
    (await sql`select id from tasks where owner=${me} and kind='brief'`).length,
    1,
  );
  await sql`delete from records where owner=${me}`;
  // Explicit DST check: 09:00 local on 31 Oct 2026 stays 09:00 after 1 Nov.
  const [dst] =
    await sql`select (((${"2026-10-31T13:00:00Z"}::timestamptz at time zone 'America/New_York') + make_interval(days => 2)) at time zone 'America/New_York') as at`;
  assert.equal(new Date(dst.at).toISOString(), "2026-11-02T14:00:00.000Z");
  // Weekday routines skip Saturday and Sunday.
  const weekday = await insert({
    routine: "brief",
    when: new Date(Date.now() - 60000).toISOString(),
    zone: "Asia/Jakarta",
    repeat: "weekdays",
  });
  await claim();
  const [w] =
    await sql`select extract(isodow from (data->>'when')::timestamptz at time zone 'Asia/Jakarta') as dow from records where id=${weekday}`;
  assert.ok(Number(w.dow) >= 1 && Number(w.dow) <= 5);
  await sql`update tasks set state='cancelled',lease=null,deadline=null where owner=${me}`;
});
test("daily brief summarizes only the owner's workspace without network or cost", async () => {
  const me = randomUUID();
  const make = (prompt: string) =>
    create(me, { prompt, requestId: randomUUID() });
  const stuck = await make("Website: " + "x".repeat(120));
  await sql`update tasks set state='blocked' where id=${stuck}`;
  await sql`insert into records(owner,collection,data) values(${me},'memory',${sql.json({ note: "Team standup is at *10*", project: null })})`;
  await create("intruder", {
    prompt: "Checklist: secret plan",
    requestId: randomUUID(),
  });
  const id = await create(me, {
    prompt: "Brief me on today",
    requestId: randomUUID(),
  });
  while (await work());
  const [f] =
    await sql`select f.body from files f join tasks t on t.id=f.task where t.id=${id}`;
  const text = f.body.toString();
  assert.match(text, /^# Daily brief/);
  assert.match(
    text,
    /## Needs your attention\n\n- Website: x+… \(needs review\)/,
  );
  assert.match(text, /Team standup is at \\\*10\\\*/);
  assert.match(text, /\$0\.00 spent/);
  assert.doesNotMatch(text, /secret plan/);
  const [usageRow] =
    await sql`select count(*)::int as n from ledger where owner=${me}`;
  assert.equal(usageRow.n, 0);
  const local = await create(me, {
    prompt: "Ringkasan harian",
    requestId: randomUUID(),
    kind: "brief",
  });
  while (await work());
  const [g] = await sql`select body from files where task=${local}`;
  assert.match(g.body.toString(), /^# Ringkasan harian/);
});
test("Kilatin gateway stays closed by default, reserves before every call and keeps ambiguous holds", async (t) => {
  const keys = [
    "KILATIN_ENABLED",
    "KILATIN_API_KEY",
    "KILATIN_PRICES",
    "KILATIN_MODEL",
    "KILATIN_SETTLE",
    "KILATIN_TASK_CAP",
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of keys)
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  });
  for (const k of keys) delete process.env[k];
  const me = randomUUID();
  const ledger = async (task: string) =>
    (
      await sql`select reserved, actual from ledger where owner=${me} and task=${task}`
    ).map((r) => [
      Number(r.reserved),
      r.actual === null ? null : Number(r.actual),
    ]);
  const state = async (task: string) =>
    (await sql`select state, detail from tasks where id=${task}`)[0];
  let reply: (model: string) => Response = () =>
    Response.json({ error: "unused" }, { status: 500 });
  const seen: { model: string; max: number; held: number }[] = [];
  const api = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, opts: RequestInit) => {
      assert.equal(url, "https://api.kilatin.store/v1/chat/completions");
      assert.equal(opts.redirect, "error");
      assert.equal(
        new Headers(opts.headers).get("authorization"),
        "Bearer sk-kilat-synthetic-fixture",
      );
      const body = JSON.parse(String(opts.body));
      assert.equal(body.tools, undefined);
      assert.equal(body.stream, false);
      // The reservation must exist before the request leaves the host.
      const [{ n }] =
        await sql`select count(*)::int as n from ledger where owner=${me} and actual is null`;
      seen.push({ model: body.model, max: body.max_tokens, held: n });
      return reply(body.model);
    },
  );
  const ask = async (prompt: string, mode = "auto") => {
    const id = await create(me, { prompt, mode, requestId: randomUUID() });
    while (await work());
    return id;
  };
  // 1. Closed by default: no request, no ledger.
  let id = await ask("Write a haiku about rain");
  assert.deepEqual(await state(id), { state: "blocked", detail: "gateway" });
  process.env.KILATIN_ENABLED = "1";
  process.env.KILATIN_API_KEY = "sk-kilat-synthetic-fixture";
  id = await ask("Write a haiku about rain");
  assert.equal((await state(id)).detail, "gateway");
  // Expired prices keep it closed.
  process.env.KILATIN_PRICES = JSON.stringify({
    "gpt-4o-mini": {
      input: 300000,
      output: 1200000,
      validUntil: Date.now() - 1,
    },
  });
  id = await ask("Write a haiku about rain");
  assert.equal((await state(id)).detail, "gateway");
  assert.equal(api.mock.callCount(), 0);
  // 2. Open with synthetic prices. Default policy keeps the full hold.
  process.env.KILATIN_PRICES = JSON.stringify({
    "gpt-4o-mini": {
      input: 300000,
      output: 1200000,
      validUntil: "2099-01-01T00:00:00Z",
    },
  });
  reply = (model) =>
    Response.json({
      model,
      choices: [
        { message: { content: "Rain on the roof." }, finish_reason: "stop" },
      ],
      usage: { prompt_tokens: 40, completion_tokens: 8 },
    });
  id = await ask("Write a haiku about rain");
  assert.deepEqual(await state(id), {
    state: "completed",
    detail: "modelHold",
  });
  const [held] = await ledger(id);
  assert.ok(Number(held[0]) > 0 && held[1] === null);
  assert.deepEqual(seen.at(-1), { model: "gpt-4o-mini", max: 1200, held: 1 });
  const [answer] = await sql`select name, body from files where task=${id}`;
  assert.equal(answer.name, "answer.md");
  assert.equal(answer.body.toString(), "Rain on the roof.\n");
  // Economy never calls the model.
  id = await ask("Write a haiku about snow", "economy");
  assert.equal((await state(id)).detail, "gateway");
  // 3. Opted-in settlement from reported usage: 40 * 0.3 + 8 * 1.2 rounded up = 22 micro-USD.
  process.env.KILATIN_SETTLE = "reported";
  id = await ask("Explain tides", "expert");
  assert.deepEqual(await state(id), { state: "completed", detail: "model" });
  assert.equal((await ledger(id))[0][1], 22);
  // 4. Model substitution keeps the hold.
  reply = () =>
    Response.json({
      model: "gemini-flash",
      choices: [{ message: { content: "Fallback." } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
  id = await ask("Explain tides again", "expert");
  assert.equal((await state(id)).detail, "modelHold");
  assert.equal((await ledger(id))[0][1], null);
  // 5. Provider errors fail once, keep the hold and are never retried automatically.
  const before = api.mock.callCount();
  reply = () => Response.json({ error: "busy" }, { status: 503 });
  id = await ask("Explain the moon", "expert");
  assert.deepEqual(await state(id), {
    state: "failed",
    detail: "gatewayError",
  });
  assert.equal(api.mock.callCount(), before + 1);
  assert.equal((await ledger(id))[0][1], null);
  // A manual retry gets a fresh call ID and a new reservation.
  reply = (model) =>
    Response.json({
      model,
      choices: [{ message: { content: "Moon." } }],
      usage: { prompt_tokens: 10, completion_tokens: 2 },
    });
  await transition(me, id, "retry");
  while (await work());
  assert.equal((await state(id)).detail, "model");
  assert.equal((await ledger(id)).length, 2);
  // A crash after dispatch leaves a hold; the automatic re-claim is blocked, not resent.
  reply = () => {
    throw Error("simulated crash");
  };
  id = await create(me, {
    prompt: "Explain eclipses",
    mode: "expert",
    requestId: randomUUID(),
  });
  const lease = await claim();
  assert.equal(lease?.id, id);
  const { complete } = await import("../lib/gateway");
  await assert.rejects(
    complete(
      me,
      id,
      lease!.lease,
      1,
      "Explain eclipses",
      null,
      new AbortController().signal,
    ),
  );
  await sql`update tasks set deadline=now()-interval '1 hour' where id=${id}`;
  const calls = api.mock.callCount();
  while (await work());
  assert.deepEqual(await state(id), {
    state: "blocked",
    detail: "gateway_unresolved",
  });
  assert.equal(api.mock.callCount(), calls);
  // 6. A task cap below the worst case blocks before any request.
  process.env.KILATIN_TASK_CAP = "1";
  id = await ask("Explain the sun", "expert");
  assert.equal((await state(id)).detail, "gateway_budget");
  assert.equal(api.mock.callCount(), calls);
  assert.deepEqual(await ledger(id), []);
  // The worker publishes only non-secret status; a stale report reads as closed.
  const { publish, reported } = await import("../lib/gateway");
  await publish();
  const live = await reported();
  assert.equal(live.open, true);
  assert.ok(!JSON.stringify(live).includes("sk-kilat"));
  await sql`update runtime set updated=now()-interval '3 minutes' where name='gateway'`;
  assert.deepEqual((await reported()).reasons, ["worker"]);
});
test("daily brief push is encrypted, carries counts only, ignores unknown hosts and drops revoked devices", async (t) => {
  const { createECDH, randomBytes } = await import("node:crypto");
  const webpush = (await import("web-push")).default;
  const ece = (await import("http_ece")).default;
  const { device, notify } = await import("../lib/push");
  const keys = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of keys)
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  });
  for (const k of keys) delete process.env[k];
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = randomBytes(16);
  const sub = (endpoint: string) => ({
    endpoint,
    keys: {
      p256dh: ecdh.getPublicKey().toString("base64url"),
      auth: auth.toString("base64url"),
    },
    label: "Phone",
  });
  // Only HTTPS endpoints of known push services are accepted.
  for (const bad of [
    "http://fcm.googleapis.com/fcm/send/x",
    "https://169.254.169.254/latest",
    "https://fcm.googleapis.com.evil.example/x",
    "https://fcm.googleapis.com:8443/x",
    "https://user@web.push.apple.com/x",
  ])
    assert.equal(device.safeParse(sub(bad)).success, false, bad);
  assert.ok(device.safeParse(sub("https://web.push.apple.com/QGx")).success);
  const me = randomUUID();
  const good = "https://fcm.googleapis.com/fcm/send/device-1";
  const gone = "https://updates.push.services.mozilla.com/wpush/v2/gone";
  await sql`insert into records(owner,collection,data) values(${me},'devices',${sql.json(sub(good))}),(${me},'devices',${sql.json(sub(gone))})`;
  const posts: { url: string; headers: Headers; body: Buffer }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    assert.equal(opts.redirect, "error");
    posts.push({
      url,
      headers: new Headers(opts.headers),
      body: Buffer.from(opts.body as Uint8Array),
    });
    return new Response(null, { status: url === gone ? 410 : 201 });
  });
  // Without VAPID keys nothing is sent.
  assert.deepEqual(
    await notify(me, { title: "x", body: "y", task: randomUUID() }),
    {
      sent: 0,
      removed: 0,
      failed: 0,
    },
  );
  const v = webpush.generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = v.publicKey;
  process.env.VAPID_PRIVATE_KEY = v.privateKey;
  process.env.VAPID_SUBJECT = "mailto:owner@example.invalid";
  const stuck = await create(me, {
    prompt: "Website: private launch plan",
    requestId: randomUUID(),
  });
  await sql`update tasks set state='blocked' where id=${stuck}`;
  const id = await create(me, {
    prompt: "Ringkasan harian",
    kind: "brief",
    requestId: randomUUID(),
  });
  while (await work());
  assert.equal(
    (await sql`select state from tasks where id=${id}`)[0].state,
    "completed",
  );
  assert.deepEqual(posts.map((p) => p.url).sort(), [good, gone].sort());
  const post = posts.find((p) => p.url === good)!;
  assert.equal(post.headers.get("content-encoding"), "aes128gcm");
  assert.match(post.headers.get("authorization") ?? "", /^vapid t=.+, k=/);
  assert.equal(post.headers.get("ttl"), "43200");
  assert.ok(!post.body.toString("latin1").includes("Ringkasan"));
  const payload = JSON.parse(
    ece
      .decrypt(post.body, {
        version: "aes128gcm",
        privateKey: ecdh,
        authSecret: auth,
      })
      .toString(),
  );
  assert.deepEqual(payload, {
    title: "Ringkasan harian siap",
    body: "1 perlu ditinjau",
    task: id,
  });
  assert.ok(!JSON.stringify(payload).includes("launch plan"));
  // The revoked subscription is removed; the other stays.
  const left =
    await sql`select data->>'endpoint' as e from records where owner=${me} and collection='devices'`;
  assert.deepEqual(
    left.map((r) => r.e),
    [good],
  );
  // A delivery failure never fails the brief.
  t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  const again = await create(me, {
    prompt: "Daily brief",
    kind: "brief",
    requestId: randomUUID(),
  });
  while (await work());
  assert.equal(
    (await sql`select state from tasks where id=${again}`)[0].state,
    "completed",
  );
});
test("native push signs a service-account token once, sends counts-only FCM messages and drops uninstalled apps", async (t) => {
  const { generateKeyPairSync, createVerify } = await import("node:crypto");
  const { nativeDevice, notify, fcmMessage } = await import("../lib/push");
  const keys = [
    "FCM_PROJECT_ID",
    "FCM_CLIENT_EMAIL",
    "FCM_PRIVATE_KEY",
    "VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_SUBJECT",
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of keys)
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  });
  for (const k of keys) delete process.env[k];
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const token = (n: string) => n + ":APA91b" + "x".repeat(140);
  assert.equal(
    nativeDevice.safeParse({
      kind: "fcm",
      token: "bad token!",
      platform: "android",
    }).success,
    false,
  );
  assert.equal(
    nativeDevice.safeParse({
      kind: "fcm",
      token: token("a"),
      platform: "watchos",
    }).success,
    false,
  );
  const me = randomUUID();
  await sql`insert into records(owner,collection,data) values
    (${me},'devices',${sql.json({ kind: "fcm", token: token("phone"), platform: "android", label: "Pixel" })}),
    (${me},'devices',${sql.json({ kind: "fcm", token: token("ipad"), platform: "ipados", label: "iPad" })}),
    (${me},'devices',${sql.json({ kind: "fcm", token: token("gone"), platform: "ios", label: "Old" })})`;
  const calls: { url: string; body: string; auth: string | null }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    assert.equal(opts.redirect, "error");
    const body = String(opts.body);
    calls.push({
      url,
      body,
      auth: new Headers(opts.headers).get("authorization"),
    });
    if (url === "https://oauth2.googleapis.com/token") {
      const jwt = new URLSearchParams(body).get("assertion")!;
      const [h, p, sig] = jwt.split(".");
      assert.ok(
        createVerify("RSA-SHA256")
          .update(h + "." + p)
          .verify(publicKey, sig, "base64url"),
      );
      const claims = JSON.parse(Buffer.from(p, "base64url").toString());
      assert.equal(
        claims.scope,
        "https://www.googleapis.com/auth/firebase.messaging",
      );
      assert.equal(claims.iss, "devanira@demo-project.iam.gserviceaccount.com");
      return Response.json({
        access_token: "ya29.synthetic-access",
        expires_in: 3599,
      });
    }
    const message = JSON.parse(body).message;
    if (message.token.startsWith("gone:"))
      return Response.json(
        {
          error: {
            status: "NOT_FOUND",
            details: [{ errorCode: "UNREGISTERED" }],
          },
        },
        { status: 404 },
      );
    return Response.json({ name: "projects/demo-project/messages/1" });
  });
  const msg = {
    title: "Your daily brief is ready",
    body: "2 need review",
    task: randomUUID(),
  };
  // Without Firebase credentials native devices are skipped, not removed.
  assert.deepEqual(await notify(me, msg), { sent: 0, removed: 0, failed: 0 });
  assert.equal(calls.length, 0);
  process.env.FCM_PROJECT_ID = "demo-project";
  process.env.FCM_CLIENT_EMAIL =
    "devanira@demo-project.iam.gserviceaccount.com";
  process.env.FCM_PRIVATE_KEY = privateKey
    .export({ type: "pkcs8", format: "pem" })
    .toString()
    .replaceAll("\n", "\\n");
  assert.deepEqual(await notify(me, msg), { sent: 2, removed: 1, failed: 0 });
  assert.deepEqual(await notify(me, msg), { sent: 2, removed: 0, failed: 0 });
  // One OAuth exchange serves every send while the token is valid.
  assert.equal(calls.filter((c) => c.url.includes("oauth2")).length, 1);
  const sends = calls.filter((c) => c.url.includes("messages:send"));
  assert.ok(
    sends.every(
      (c) =>
        c.url ===
        "https://fcm.googleapis.com/v1/projects/demo-project/messages:send",
    ),
  );
  assert.ok(sends.every((c) => c.auth === "Bearer ya29.synthetic-access"));
  const sample = fcmMessage("t", msg).message;
  assert.deepEqual(sample.notification, { title: msg.title, body: msg.body });
  assert.deepEqual(sample.data, { task: msg.task, kind: "brief" });
  assert.equal(sample.apns.payload.aps["thread-id"], "brief");
  assert.equal(sample.android.collapse_key, "brief");
  const left =
    await sql`select data->>'label' as l from records where owner=${me} and collection='devices' order by l`;
  assert.deepEqual(left.map((r) => r.l).sort(), ["Pixel", "iPad"]);
});
test("weekly recap card counts streaks in the owner's zone, ranks the fox and never prints task text", async () => {
  const sharp = (await import("sharp")).default;
  const { stats, rank } = await import("../lib/recap");
  const me = randomUUID();
  const done = async (prompt: string, daysAgo: number, kind = "checklist") => {
    const id = await create(me, { prompt, kind, requestId: randomUUID() });
    await sql`update tasks set state='completed', created=now()-make_interval(days => ${daysAgo}) where id=${id}`;
    return id;
  };
  // Finished today, yesterday and two days ago, then a gap, then an old one.
  await done("Checklist: secret merger plan", 0);
  await done("Checklist: b", 1);
  await done("Poster: c | d", 2, "poster");
  await done("Checklist: e", 5);
  await done("Checklist: f", 30);
  const id = await create(me, {
    prompt: "Rekap mingguan",
    requestId: randomUUID(),
  });
  while (await work());
  const [task] = await sql`select state, detail from tasks where id=${id}`;
  assert.deepEqual(task, { state: "completed", detail: "recap" });
  const files =
    await sql`select name, mime, body from files where task=${id} order by name`;
  assert.deepEqual(
    files.map((f) => f.name),
    ["recap.md", "recap.png"],
  );
  const meta = await sharp(files[1].body).metadata();
  assert.deepEqual([meta.width, meta.height], [1080, 1920]);
  const text = files[0].body.toString();
  assert.match(text, /^# Mingguku bersama Devanira/);
  assert.match(text, /- 4 tugas selesai · Rubah Penjelajah/);
  assert.match(text, /- 3 hari beruntun/);
  assert.match(text, /- Daftar tugas: 3\n- Poster: 1/);
  assert.match(text, /Cuplikan arsip ke AI: 0/);
  assert.doesNotMatch(text, /secret merger/);
  // A streak survives an empty today but not an empty yesterday.
  const s = await sql.begin((q) => stats(q, me, randomUUID(), "UTC"));
  assert.equal(s.streak, 3);
  await sql`update tasks set created=created-interval '2 days' where owner=${me}`;
  assert.equal(
    (await sql.begin((q) => stats(q, me, randomUUID(), "UTC"))).streak,
    0,
  );
  assert.deepEqual([0, 1, 4, 5, 14, 15].map(rank), [0, 1, 1, 2, 2, 3]);
});
test("owner-saved Kilatin settings open the gateway, keep the key write-only and price from the public catalog", async (t) => {
  const { saveConfig, configSummary, loadConfig, settings, toMicroUsd } =
    await import("../lib/gateway");
  const keys = [
    "KILATIN_ENABLED",
    "KILATIN_API_KEY",
    "KILATIN_PRICES",
    "KILATIN_MODEL",
    "KILATIN_SETTLE",
    "KILATIN_TASK_CAP",
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(async () => {
    for (const k of keys)
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    await sql`delete from runtime where name='gateway-config'`;
    await loadConfig();
  });
  for (const k of keys) delete process.env[k];
  await sql`delete from runtime where name='gateway-config'`;
  const secret = "sk-kilat-OwnerFormKey123";
  const auths: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, opts: RequestInit = {}) => {
      assert.equal(opts.redirect, "error");
      if (url === "https://api.kilatin.store/api/models") {
        assert.equal(new Headers(opts.headers).get("authorization"), null);
        return Response.json({
          models: [
            {
              name: "gpt-4o-mini",
              label: "GPT-4o Mini",
              capabilities: ["chat"],
              input_idr_per_m: 4200,
              output_idr_per_m: 16800,
            },
            {
              name: "jev-router",
              capabilities: ["chat"],
              input_idr_per_m: 111800,
              output_idr_per_m: 419000,
              price_variable: true,
            },
          ],
        });
      }
      auths.push(new Headers(opts.headers).get("authorization") ?? "");
      const body = JSON.parse(String(opts.body));
      return Response.json({
        model: body.model,
        choices: [{ message: { content: "Hai." } }],
        usage: { prompt_tokens: 10, completion_tokens: 2 },
      });
    },
  );
  await assert.rejects(
    saveConfig({ enabled: true, model: "gpt-4o-mini", idrPerUsd: 16000 }),
    /Key required/,
  );
  await assert.rejects(
    saveConfig({
      enabled: true,
      key: secret,
      model: "jev-router",
      idrPerUsd: 16000,
    }),
    /Unknown model/,
  );
  await assert.rejects(
    saveConfig({
      enabled: true,
      key: "not-a-key",
      model: "gpt-4o-mini",
      idrPerUsd: 16000,
    }),
  );
  await assert.rejects(
    saveConfig({
      enabled: true,
      key: secret,
      model: "gpt-4o-mini",
      idrPerUsd: 100,
    }),
  );
  const first = await saveConfig({
    enabled: true,
    key: " " + secret + " ",
    model: "gpt-4o-mini",
    idrPerUsd: 16000,
    settle: true,
  });
  assert.equal(JSON.stringify(first).includes(secret), false);
  assert.equal(first?.keyHint, "y123");
  // Leaving the key empty keeps the saved one.
  const second = await saveConfig({
    enabled: true,
    key: "",
    model: "gpt-4o-mini",
    idrPerUsd: 16000,
    settle: true,
  });
  assert.equal(second?.keyHint, "y123");
  assert.equal(JSON.stringify(await configSummary()).includes(secret), false);
  await loadConfig();
  const s = settings();
  assert.equal(s.open, true);
  assert.equal(s.settleReported, true);
  assert.equal(s.registry.get("gpt-4o-mini")?.input, toMicroUsd(4200, 16000));
  assert.equal(toMicroUsd(4200, 16000), 328125);
  // A task uses the stored key and settles from reported usage.
  const me = randomUUID();
  const id = await create(me, {
    prompt: "Sapa saya",
    mode: "expert",
    requestId: randomUUID(),
  });
  while (await work());
  assert.deepEqual(
    (await sql`select state, detail from tasks where id=${id}`)[0],
    { state: "completed", detail: "model" },
  );
  assert.deepEqual(auths, ["Bearer " + secret]);
  // Turning it off closes the gate without another request.
  await saveConfig({ enabled: false, model: "gpt-4o-mini", idrPerUsd: 16000 });
  const off = await create(me, {
    prompt: "Lagi",
    mode: "expert",
    requestId: randomUUID(),
  });
  while (await work());
  assert.equal(
    (await sql`select detail from tasks where id=${off}`)[0].detail,
    "gateway",
  );
  assert.equal(auths.length, 1);
});
test("office staff use their brief, marketing promotes an owned result and stays closed without AI", async (t) => {
  const keys = [
    "KILATIN_ENABLED",
    "KILATIN_API_KEY",
    "KILATIN_PRICES",
    "KILATIN_MODEL",
    "KILATIN_SETTLE",
    "KILATIN_TASK_CAP",
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of keys)
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  });
  for (const k of keys) delete process.env[k];
  const me = randomUUID();
  const source = await create(me, {
    prompt: "Checklist: Kue lapis legit, Bolu pandan, Pesan H-2",
    requestId: randomUUID(),
  });
  while (await work());
  const pending = await create(me, {
    prompt: "Checklist: belum jalan",
    requestId: randomUUID(),
  });
  const stranger = await create("someone-else", {
    prompt: "Checklist: rahasia",
    requestId: randomUUID(),
  });
  while (await work());
  await sql`update tasks set state='queued' where id=${pending}`;
  const promote = (src: string, role: string | null = "marketing") =>
    create(me, {
      prompt: "Buat promosi soft selling",
      role,
      source: src,
      requestId: randomUUID(),
    });
  await assert.rejects(promote(stranger), /Source unavailable/);
  await assert.rejects(promote(pending), /Source unavailable/);
  await assert.rejects(promote(source, null), /Choose a staff role/);
  await assert.rejects(
    create(me, { prompt: "x", role: "hr", requestId: randomUUID() }),
  );
  // Without AI the staff task is blocked, not answered locally.
  const closed = await promote(source);
  while (await work());
  assert.deepEqual(
    (await sql`select state, detail from tasks where id=${closed}`)[0],
    { state: "blocked", detail: "gateway" },
  );
  process.env.KILATIN_ENABLED = "1";
  process.env.KILATIN_API_KEY = "sk-kilat-synthetic-fixture";
  process.env.KILATIN_PRICES = JSON.stringify({
    "gpt-4o-mini": {
      input: 300000,
      output: 1200000,
      validUntil: "2099-01-01T00:00:00Z",
    },
  });
  const bodies: { system: string; user: string }[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, opts: RequestInit) => {
      const b = JSON.parse(String(opts.body));
      bodies.push({
        system: b.messages[0].content,
        user: b.messages[1].content,
      });
      return Response.json({
        model: b.model,
        choices: [{ message: { content: "## Caption Instagram\nHalo." } }],
        usage: { prompt_tokens: 5, completion_tokens: 2 },
      });
    },
  );
  const id = await promote(source);
  while (await work());
  assert.deepEqual((await sql`select state from tasks where id=${id}`)[0], {
    state: "completed",
  });
  const [file] = await sql`select name, body from files where task=${id}`;
  assert.equal(file.name, "promosi.md");
  assert.match(bodies[0].system, /soft selling/);
  assert.match(bodies[0].system, /Never invent prices/);
  assert.match(
    bodies[0].user,
    /<attachment>[\s\S]*Permintaan asal: Checklist: Kue lapis legit[\s\S]*- \[ \] Bolu pandan/,
  );
  assert.doesNotMatch(bodies[0].user, /rahasia/);
  // IT and CS use their own briefs and write answer.md.
  const it = await create(me, {
    prompt: "Wi-Fi kantor putus-putus",
    role: "it",
    requestId: randomUUID(),
  });
  const cs = await create(me, {
    prompt: "Pelanggan komplain pesanan telat",
    role: "cs",
    requestId: randomUUID(),
  });
  while (await work());
  assert.match(
    bodies[1].system + bodies[2].system,
    /IT support specialist[\s\S]*customer service specialist|customer service specialist[\s\S]*IT support specialist/,
  );
  for (const x of [it, cs])
    assert.equal(
      (await sql`select name from files where task=${x}`)[0].name,
      "answer.md",
    );
});
test("chat exports from ChatGPT, Claude and Gemini parse into archive items", async () => {
  const { parseExport } = await import("../lib/archive-parse");
  const chatgpt = [
    {
      title: "Caption kue",
      create_time: 1734000000,
      mapping: {
        b: {
          message: {
            author: { role: "assistant" },
            create_time: 2,
            content: { content_type: "text", parts: ["Ini caption hangat."] },
          },
        },
        a: {
          message: {
            author: { role: "user" },
            create_time: 1,
            content: {
              content_type: "text",
              parts: ["Buat caption kue lapis"],
            },
          },
        },
        s: {
          message: {
            author: { role: "system" },
            create_time: 0,
            content: { parts: ["hidden system"] },
          },
        },
        r: { message: null },
      },
    },
  ];
  const [g] = parseExport(chatgpt);
  assert.equal(g.source, "chatgpt");
  assert.equal(g.title, "Caption kue");
  assert.equal(
    g.text,
    "Saya: Buat caption kue lapis\n\nAI: Ini caption hangat.",
  );
  assert.equal(g.created, "2024-12-12T10:40:00.000Z");
  const claude = [
    {
      name: "Balasan CS",
      created_at: "2026-11-01T08:00:00Z",
      chat_messages: [
        { sender: "human", text: "Pelanggan marah" },
        {
          sender: "assistant",
          text: "",
          content: [{ type: "text", text: "Mohon maaf kak" }],
        },
      ],
    },
  ];
  assert.deepEqual(parseExport(claude)[0], {
    source: "claude",
    title: "Balasan CS",
    created: "2026-11-01T08:00:00.000Z",
    text: "Saya: Pelanggan marah\n\nAI: Mohon maaf kak",
  });
  const gemini = [
    {
      header: "Gemini Apps",
      title: "Prompted ide konten Natal",
      time: "2026-12-01T01:00:00Z",
      safeHtmlItem: [{ html: "<p>Ide 1 &amp; 2</p><p>Ide 3</p>" }],
    },
  ];
  const [ge] = parseExport(gemini);
  assert.equal(ge.source, "gemini");
  assert.equal(ge.title, "ide konten Natal");
  assert.match(ge.text, /AI: Ide 1 & 2\nIde 3/);
  assert.equal(parseExport({ conversations: claude }).length, 1);
  assert.deepEqual(
    parseExport([{ prompt: "Tulis slogan", response: "Manis setiap hari" }])[0]
      .text,
    "Saya: Tulis slogan\n\nAI: Manis setiap hari",
  );
  assert.equal(parseExport([{ unrelated: 1 }, 5, null]).length, 0);
  const long = parseExport([{ prompt: "x".repeat(9000), response: "y" }])[0];
  assert.ok(long.text.length <= 6000);
});
test("the owner's archive is attached to AI requests only with consent, counted, isolated and erasable", async (t) => {
  const { addArchive, archiveStats, setUseForAi, clearArchive } =
    await import("../lib/archive");
  const { stats } = await import("../lib/recap");
  const keys = [
    "KILATIN_ENABLED",
    "KILATIN_API_KEY",
    "KILATIN_PRICES",
    "KILATIN_MODEL",
    "KILATIN_SETTLE",
    "KILATIN_TASK_CAP",
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of keys)
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  });
  process.env.KILATIN_ENABLED = "1";
  process.env.KILATIN_API_KEY = "sk-kilat-synthetic-fixture";
  process.env.KILATIN_PRICES = JSON.stringify({
    "gpt-4o-mini": {
      input: 300000,
      output: 1200000,
      validUntil: "2099-01-01T00:00:00Z",
    },
  });
  const me = randomUUID();
  const items = [
    {
      source: "chatgpt",
      title: "Caption lapis legit",
      text: "Saya: Buat caption lapis legit\n\nAI: Gaya santai, pakai emoji secukupnya, sapa dengan kak.",
    },
    {
      source: "claude",
      title: "Laporan keuangan",
      text: "Saya: Ringkas laporan laba rugi\n\nAI: Pakai tabel.",
    },
  ];
  assert.deepEqual(await addArchive(me, items), { added: 2, skipped: 0 });
  assert.deepEqual(await addArchive(me, items), { added: 0, skipped: 2 });
  await assert.rejects(
    addArchive(me, [{ source: "bing", title: "x", text: "y" }]),
  );
  await assert.rejects(addArchive(me, []));
  await addArchive("intruder", [
    {
      source: "other",
      title: "Lapis rahasia",
      text: "lapis legit resep rahasia pesaing",
    },
  ]);
  assert.deepEqual(await archiveStats(me), {
    total: 2,
    bySource: { chatgpt: 1, claude: 1 },
    useForAi: false,
  });
  const users: string[] = [];
  t.mock.method(globalThis, "fetch", async (_u: string, opts: RequestInit) => {
    const b = JSON.parse(String(opts.body));
    users.push(b.messages[1].content);
    return Response.json({
      model: b.model,
      choices: [{ message: { content: "ok" } }],
      usage: { prompt_tokens: 3, completion_tokens: 1 },
    });
  });
  const ask = async () => {
    await create(me, {
      prompt: "Promosikan lapis legit untuk Natal",
      role: "marketing",
      requestId: randomUUID(),
    });
    while (await work());
  };
  // Off by default: nothing from the archive leaves the server.
  await ask();
  assert.doesNotMatch(users[0], /Arsip/);
  await setUseForAi(me, true);
  await ask();
  assert.match(
    users[1],
    /Contoh karya pemilik sebelumnya[\s\S]*Arsip chatgpt: Caption lapis legit[\s\S]*sapa dengan kak/,
  );
  assert.doesNotMatch(users[1], /Laporan keuangan|resep rahasia pesaing/);
  const s = await sql.begin((q) => stats(q, me, randomUUID(), "UTC"));
  assert.equal(s.shared, 1);
  // A request with no matching words attaches nothing.
  await create(me, { prompt: "Halo", role: "cs", requestId: randomUUID() });
  while (await work());
  assert.doesNotMatch(users[2], /Arsip/);
  assert.deepEqual(await clearArchive(me), { removed: 2 });
  await ask();
  assert.doesNotMatch(users[3], /Arsip/);
});
test("staff read the business profile, reserve for every byte sent, notify when done and learn from ratings", async (t) => {
  const { saveBusinessProfile, businessProfile, rate, health } =
    await import("../lib/office");
  const { setUseForAi, archiveStats } = await import("../lib/archive");
  const { publish } = await import("../lib/gateway");
  const keys = [
    "KILATIN_ENABLED",
    "KILATIN_API_KEY",
    "KILATIN_PRICES",
    "KILATIN_MODEL",
    "KILATIN_SETTLE",
    "KILATIN_TASK_CAP",
    "FCM_PROJECT_ID",
    "FCM_CLIENT_EMAIL",
    "FCM_PRIVATE_KEY",
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of keys)
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  });
  for (const k of keys) delete process.env[k];
  process.env.KILATIN_ENABLED = "1";
  process.env.KILATIN_API_KEY = "sk-kilat-synthetic-fixture";
  // One micro-USD per token, so the reservation equals the token ceiling.
  process.env.KILATIN_PRICES = JSON.stringify({
    "gpt-4o-mini": {
      input: 1_000_000,
      output: 1_000_000,
      validUntil: "2099-01-01T00:00:00Z",
    },
  });
  const { generateKeyPairSync } = await import("node:crypto");
  process.env.FCM_PROJECT_ID = "demo-project";
  process.env.FCM_CLIENT_EMAIL = "office@demo-project.iam.gserviceaccount.com";
  process.env.FCM_PRIVATE_KEY = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  })
    .privateKey.export({ type: "pkcs8", format: "pem" })
    .toString();
  const me = randomUUID();
  await sql`insert into records(owner,collection,data) values(${me},'devices',${sql.json({ kind: "fcm", token: "phone:" + "x".repeat(140), platform: "android", label: "HP" })})`;
  const profile = "Toko Kue Sari, kue rumahan di Bandung, gaya bahasa ramah.";
  await saveBusinessProfile(me, { text: "  " + profile + " " });
  assert.equal(await businessProfile(me), profile);
  await assert.rejects(saveBusinessProfile(me, { text: "x".repeat(2001) }));
  // Saving one setting keeps the others.
  await setUseForAi(me, true);
  assert.equal(await businessProfile(me), profile);
  const sent: { system: string; user: string; max: number }[] = [];
  const pushes: { title: string; body: string; tag: string }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    if (url.includes("oauth2"))
      return Response.json({
        access_token: "ya29.synthetic",
        expires_in: 3600,
      });
    const b = JSON.parse(String(opts.body));
    if (url.includes("messages:send")) {
      pushes.push({
        ...b.message.notification,
        tag: b.message.android.notification.tag,
      });
      return Response.json({ name: "1" });
    }
    sent.push({
      system: b.messages[0].content,
      user: b.messages[1].content,
      max: b.max_tokens,
    });
    return Response.json({
      model: b.model,
      choices: [{ message: { content: "Jawaban ramah." } }],
      usage: { prompt_tokens: 3, completion_tokens: 1 },
    });
  });
  const run = async (role: string, prompt: string) => {
    const id = await create(me, { prompt, role, requestId: randomUUID() });
    while (await work());
    return id;
  };
  const cs = await run("cs", "Pelanggan tanya jam buka");
  assert.ok(sent[0].system.includes(profile));
  // The ledger holds at least one token per byte of everything that was sent.
  const [hold] =
    await sql`select reserved from ledger where owner=${me} and task=${cs}`;
  assert.ok(
    Number(hold.reserved) >=
      Buffer.byteLength(sent[0].system) +
        Buffer.byteLength(sent[0].user) +
        sent[0].max,
  );
  assert.deepEqual(pushes[0], {
    title: "Jawaban staf siap",
    body: "Ketuk untuk membuka hasilnya.",
    tag: cs,
  });
  // QA designs tests and never claims to have run them.
  const qa = await run("qa", "Uji halaman checkout");
  assert.match(
    sent[1].system,
    /senior QA tester[\s\S]*Never claim you ran a test/,
  );
  assert.equal(pushes[1].title, "Rencana tes siap");
  // Thumbs up teaches the archive once; thumbs down only records the rating.
  const before = (await archiveStats(me)).total;
  assert.deepEqual(await rate(me, cs, { good: true }), { learned: true });
  assert.deepEqual(await rate(me, cs, { good: true }), { learned: true });
  assert.equal((await archiveStats(me)).total, before + 1);
  assert.deepEqual(await rate(me, qa, { good: false }), { learned: false });
  assert.equal((await archiveStats(me)).total, before + 1);
  await assert.rejects(
    rate("stranger", cs, { good: true }),
    /finished staff answers/,
  );
  const local = await create(me, {
    prompt: "Checklist: a, b",
    requestId: randomUUID(),
  });
  while (await work());
  await assert.rejects(
    rate(me, local, { good: true }),
    /finished staff answers/,
  );
  await publish();
  const h = await health();
  assert.equal(h.ok && h.db && h.worker, true);
  await sql`update runtime set updated=now()-interval '5 minutes' where name='gateway'`;
  assert.equal((await health()).worker, false);
});
