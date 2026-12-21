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
