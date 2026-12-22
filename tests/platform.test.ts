import { after, test } from "node:test";
import { cases } from "../evals/cases";
import { live, plan } from "../evals/live";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { strFromU8, unzipSync } from "fflate";
import { migrate } from "../lib/db";
import { create, snapshot } from "../lib/tasks";
import { work } from "../lib/runtime";
import { reserve, settle, usage } from "../lib/budget";
import { complexity, estimate, resting } from "../lib/gateway";
import { convert, parse } from "../lib/documents";
import { holds, reconcile, spread } from "../lib/holds";
import { amount } from "../app/holds";
import { review } from "../lib/review";
import {
  applyRetention,
  eraseAll,
  eraseTask,
  retention,
  search,
  setRetention,
  verifyAudit,
} from "../lib/privacy";
if (process.env.TEST_DATABASE !== "isolated")
  throw Error("Set TEST_DATABASE=isolated and PGDATABASE for this suite");
const sql = await migrate();
after(() => sql.end());
const ask = async (owner: string, prompt: string, extra = {}) => {
  const id = await create(owner, { requestId: randomUUID(), prompt, ...extra });
  while (await work());
  return id;
};
const env = (
  t: { after(fn: () => void): void },
  values: Record<string, string>,
) => {
  const saved = Object.fromEntries(
    Object.keys(values).map((k) => [k, process.env[k]]),
  );
  Object.assign(process.env, values);
  t.after(() => {
    for (const [k, v] of Object.entries(saved))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  });
};
const price = { input: 1000000, output: 1000000, validUntil: Date.now() + 1e7 };

test("activity log entries are chained, append-only and reveal tampering", async () => {
  const me = randomUUID();
  await ask(me, "Checklist: a, b");
  await Promise.all(
    Array.from({ length: 12 }, () => ask(me, "Checklist: c, d")),
  );
  const before = await verifyAudit();
  assert.ok(before.ok && before.entries > 12);
  assert.equal(before.unsealed, 0);
  await assert.rejects(sql`delete from audit where owner=${me}`, /append-only/);
  await assert.rejects(
    sql`update audit set action='nothing' where owner=${me}`,
    /append-only/,
  );
  // Someone with database rights bypasses the trigger: the chain still shows it.
  await sql`alter table audit disable trigger audit_append_only`;
  const [row] =
    await sql`select seq,action from audit where owner=${me} order by seq limit 1`;
  await sql`update audit set action='changed' where seq=${row.seq}`;
  assert.equal((await verifyAudit()).ok, false);
  await sql`update audit set action=${row.action} where seq=${row.seq}`;
  await sql`alter table audit enable trigger audit_append_only`;
  assert.equal((await verifyAudit()).ok, true);
});

test("erasing work removes its content, keeps the budget and leaves other owners alone", async () => {
  const me = randomUUID(),
    other = randomUUID();
  const paid = await ask(me, "Checklist: rahasia, lain");
  const free = await ask(me, "Checklist: biasa");
  const theirs = await ask(other, "Checklist: milik orang lain");
  const registry = new Map([["m", { ...price, tools: 0, media: 0, flat: 0 }]]);
  await reserve(
    me,
    paid,
    randomUUID(),
    "m",
    { input: 5, output: 5, tools: 0, media: 0 },
    1000,
    registry,
  );
  const held = (await usage(me)).held;
  assert.equal(held, 10);
  await assert.rejects(eraseTask(other, paid), /Not found/);
  await eraseTask(me, free);
  assert.equal((await sql`select 1 from tasks where id=${free}`).length, 0);
  await sql`insert into records(owner,collection,data) values(${me},'memory','{"note":"suka teh"}')`;
  await assert.rejects(eraseAll(me, { confirm: "ya" }));
  await eraseAll(me, { confirm: "HAPUS" });
  // The shell only carries the reservation; nothing the owner wrote is left.
  const [shell] = await sql`select * from tasks where id=${paid}`;
  assert.ok(shell.erased && shell.prompt === "" && shell.attachment === null);
  for (const table of ["files", "events", "records"])
    assert.equal(
      (await sql`select 1 from ${sql(table)} where owner=${me}`).length,
      0,
      table,
    );
  assert.equal(
    (await usage(me)).held,
    held,
    "Deleting must not reset the budget",
  );
  assert.equal((await snapshot(me)).tasks.length, 0);
  assert.equal((await snapshot(other)).tasks[0].id, theirs);
});

test("retention removes only old, finished, unmarked work", async () => {
  const me = randomUUID();
  const [old, favourite, fresh, open] = [
    await ask(me, "Checklist: lama"),
    await ask(me, "Checklist: favorit"),
    await ask(me, "Checklist: baru"),
    await ask(me, "Checklist: tertahan"),
  ];
  await sql`update tasks set created=now()-interval '40 days' where id in ${sql([old, favourite, open])}`;
  await sql`update tasks set pinned=true where id=${favourite}`;
  await sql`update tasks set state='blocked' where id=${open}`;
  assert.equal(await applyRetention(), 0, "Off unless the owner chooses it");
  await assert.rejects(setRetention(me, { days: 1 }));
  await setRetention(me, { days: 30 });
  assert.deepEqual(await retention(me), { days: 30 });
  assert.equal(await applyRetention(), 1);
  const left = (await snapshot(me)).tasks.map((x) => x.id).sort();
  assert.deepEqual(left, [favourite, fresh, open].sort());
});

test("search covers requests, results and memory, and never crosses owners", async () => {
  const me = randomUUID();
  const id = await ask(me, "Checklist: Kue lapis, 100% mentega");
  await sql`insert into records(owner,collection,data) values(${me},'memory','{"note":"Pelanggan suka kue"}')`;
  const kinds = (await search(me, "kue")).map((r) => r.type).sort();
  assert.deepEqual(kinds, ["memory", "task"]);
  assert.equal((await search(me, "Checklist\n"))[0].id, id);
  // Wildcards are text, not patterns.
  assert.equal((await search(me, "100%")).length, 1);
  assert.equal((await search(me, "1_0")).length, 0);
  assert.equal((await search(randomUUID(), "kue")).length, 0);
});

test("requests route by difficulty, fall back once with their own reservation, and rest failing models", async (t) => {
  assert.equal(complexity("Balas pelanggan ini", null, "cs"), "simple");
  assert.equal(complexity("Analisis penjualan", null, null), "complex");
  assert.equal(complexity("halo", "x".repeat(7000), null), "complex");
  assert.equal(complexity("halo", null, null, "expert"), "complex");
  env(t, {
    KILATIN_ENABLED: "1",
    KILATIN_API_KEY: "sk-kilat-" + "t".repeat(16),
    KILATIN_MODEL: "small",
    KILATIN_SMART_MODEL: "large",
    KILATIN_BACKUP_MODEL: "spare",
    KILATIN_SETTLE: "reported",
    KILATIN_PRICES: JSON.stringify({
      small: price,
      large: price,
      spare: price,
    }),
  });
  await sql`delete from runtime where name like 'model-health:%'`;
  const seen: string[] = [];
  let down = new Set<string>();
  t.mock.method(globalThis, "fetch", async (_: string, o: RequestInit) => {
    const { model } = JSON.parse(o.body as string);
    seen.push(model);
    return down.has(model)
      ? Response.json({}, { status: 503 })
      : Response.json({
          model,
          choices: [
            { message: { content: "Harga Rp50.000 di www.toko.example" } },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        });
  });
  const me = randomUUID();
  const state = async (id: string) =>
    (await sql`select state,detail,review from tasks where id=${id}`)[0];
  const guess = await estimate({ prompt: "Halo", role: "cs" }, "");
  assert.ok(guess.open && guess.model === "small" && guess.max > 0);
  assert.equal(seen.length, 0, "An estimate sends nothing");
  let id = await ask(me, "Balas pelanggan", { role: "cs" });
  assert.deepEqual(seen, ["small"]);
  const [{ actual, reserved }] =
    await sql`select actual,reserved from ledger where task=${id}`;
  assert.ok(Number(actual) <= Number(reserved));
  // Facts that were not in the request are listed for the owner.
  assert.deepEqual((await state(id)).review, [
    { kind: "link", value: "www.toko.example" },
    { kind: "price", value: "Rp50.000" },
  ]);
  await ask(me, "Analisis penjualan bulan ini", { role: "cs" });
  assert.equal(seen.at(-1), "large");
  // One replacement, separately reserved; the failed call stays on hold.
  down = new Set(["small"]);
  id = await ask(me, "Balas pelanggan dua", { role: "cs" });
  assert.deepEqual(seen.slice(-2), ["small", "spare"]);
  assert.equal((await state(id)).state, "completed");
  const rows =
    await sql`select sku,actual from ledger where task=${id} order by created`;
  assert.deepEqual(
    rows.map((r) => [r.sku, r.actual === null]),
    [
      ["small", true],
      ["spare", false],
    ],
  );
  // After three failures the model rests and is not called at all.
  await ask(me, "Balas pelanggan tiga", { role: "cs" });
  await ask(me, "Balas pelanggan empat", { role: "cs" });
  assert.equal(await resting("small"), true);
  const n = seen.length;
  await ask(me, "Balas pelanggan lima", { role: "cs" });
  assert.deepEqual(seen.slice(n), ["spare"]);
  // Everything down: the task ends clearly and nothing loops.
  down = new Set(["small", "large", "spare"]);
  await sql`delete from runtime where name like 'model-health:%'`;
  id = await ask(me, "Balas pelanggan enam", { role: "cs" });
  assert.equal((await state(id)).detail, "gatewayError");
  await sql`insert into runtime(name,data) select 'model-health:'||m, jsonb_build_object('failures',3,'until',${Date.now() + 60000}::bigint) from unnest(array['small','large','spare']) m on conflict(name) do update set data=excluded.data`;
  id = await ask(me, "Balas pelanggan tujuh", { role: "cs" });
  assert.deepEqual(
    [(await state(id)).state, (await state(id)).detail],
    ["blocked", "gateway_resting"],
  );
  // The daily limit refuses before any request leaves.
  await sql`delete from runtime where name like 'model-health:%'`;
  process.env.KILATIN_DAILY_CAP = "1";
  t.after(() => delete process.env.KILATIN_DAILY_CAP);
  const calls = seen.length;
  id = await ask(randomUUID(), "Balas pelanggan delapan", { role: "cs" });
  assert.equal((await state(id)).detail, "gateway_daily");
  assert.equal(seen.length, calls);
  void settle;
});

test("answers are checked for links, prices and contacts the request never gave", () => {
  assert.deepEqual(
    review("Diskon 20% untuk Kue 8000", "Kue 8000, diskon 20%"),
    [],
  );
  assert.deepEqual(
    review("Hubungi 0812-3456-7890 atau a@b.co", "WA 081234567890").map(
      (f) => f.value,
    ),
    ["a@b.co"],
  );
  assert.deepEqual(review("```\ncurl https://x.dev\n```", ""), []);
  assert.deepEqual(
    review("Lihat https://toko.id/promo.", "Situs: toko.id"),
    [],
  );
  assert.equal(review("Hanya Rp 25 ribu!", "")[0].kind, "price");
});

test("results export to valid Word, Excel, PowerPoint and PDF files", async () => {
  const md =
    "# Penawaran\n\nUntuk **Ibu Sari** & rekan.\n\n## Rincian\n\n- Kue <lapis>\n- [ ] Konfirmasi\n1. Kirim\n\n| Barang | Harga |\n|---|---|\n| Buku | 8000 |\n| Pena | 2000 |\n\n```\nnpm test\n```\n";
  assert.deepEqual(
    parse(md).map((b) => b.type),
    ["heading", "text", "heading", "item", "item", "item", "table", "code"],
  );
  const file = {
    name: "dokumen.md",
    mime: "text/markdown",
    body: Buffer.from(md),
  };
  const open = (b: Buffer) => unzipSync(new Uint8Array(b));
  const word = await convert(file, "docx");
  assert.equal(word.name, "dokumen.docx");
  const doc = strFromU8(open(word.body)["word/document.xml"]);
  assert.ok(doc.includes("Ibu Sari") && doc.includes("Kue &lt;lapis&gt;"));
  const book = open((await convert(file, "xlsx")).body);
  const sheet = strFromU8(book["xl/worksheets/sheet1.xml"]);
  assert.ok(sheet.includes("<f>SUM(B2:B3)</f><v>10000</v>"));
  const deck = open((await convert(file, "pptx")).body);
  assert.equal(
    Object.keys(deck).filter((k) => /slides\/slide\d+\.xml$/.test(k)).length,
    5,
  );
  const pdf = await convert(file, "pdf");
  assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text } = await extractText(
    await getDocumentProxy(new Uint8Array(pdf.body)),
    { mergePages: true },
  );
  for (const word of ["Penawaran", "Ibu Sari", "<lapis>", "8000", "npm test"])
    assert.ok(text.includes(word), word);
  // CSV keeps formulas as text in the typed file, and years are not summed.
  const csv = {
    name: "t.csv",
    mime: "text/csv",
    body: Buffer.from('"Nama","Tahun"\r\n"\'=1+1","2026"\r\n"b","2027"'),
  };
  const cells = strFromU8(
    open((await convert(csv, "xlsx")).body)["xl/worksheets/sheet1.xml"],
  );
  assert.ok(cells.includes("=1+1</t>") && !cells.includes("<f>"));
  await assert.rejects(
    convert({ ...file, body: Buffer.from("مرحبا") }, "pdf"),
    /Word/,
  );
  await convert({ ...file, body: Buffer.from("مرحبا") }, "docx");
  await assert.rejects(
    convert({ ...file, body: Buffer.from("teks") }, "xlsx"),
    /No table/,
  );
  await assert.rejects(convert({ ...file, mime: "image/png" }, "pdf"));
  await assert.rejects(convert(file, "constructor"));
});

test("a live evaluation runs as the owner's own tasks, within the owner's limits", async (t) => {
  env(t, {
    KILATIN_ENABLED: "1",
    KILATIN_API_KEY: "sk-kilat-" + "t".repeat(16),
    KILATIN_MODEL: "small",
    KILATIN_SMART_MODEL: "",
    KILATIN_BACKUP_MODEL: "spare",
    KILATIN_SETTLE: "reported",
    KILATIN_PRICES: JSON.stringify({ small: price, spare: price }),
  });
  await sql`delete from runtime where name like 'model-health:%'`;
  let sent = 0,
    down = false;
  t.mock.method(globalThis, "fetch", async (_: string, o: RequestInit) => {
    sent++;
    if (down) return Response.json({}, { status: 503 });
    const { model, messages } = JSON.parse(o.body as string);
    const c = cases.find((c) => messages[1].content.startsWith(c.prompt))!;
    return Response.json({
      model,
      choices: [
        { message: { content: c.id === "cs-late-order" ? c.bad : c.good } },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
  });
  const me = randomUUID(),
    lines: string[] = [];
  const say = (l: string) => void lines.push(l);
  assert.equal(await plan(me, say), true);
  assert.equal(sent, 0, "The plan sends nothing");
  let on = true;
  const worker = (async () => {
    while (on) if (!(await work())) await new Promise((r) => setTimeout(r, 5));
  })();
  try {
    const r = await live(me, say, 20000, 5);
    assert.deepEqual([r.asked, r.passed, sent], [8, 7, 8], lines.join("\n"));
    const [{ n }] =
      await sql`select count(*)::int as n from ledger where owner=${me}`;
    assert.equal(n, 8);
    // A provider failure ends the run after one case and its replacement.
    down = true;
    const before = sent;
    assert.equal((await live(me, say, 20000, 5)).asked, 0);
    assert.equal(sent - before, 2);
  } finally {
    on = false;
    await worker;
    await sql`delete from runtime where name like 'model-health:%'`;
  }
});

test("reserved cost is matched with the bill exactly once and never above the hold", async () => {
  const me = randomUUID(),
    registry = new Map([["m", { ...price, tools: 0, media: 0, flat: 0 }]]);
  const calls: string[] = [];
  for (const input of [3000, 5000, 7001]) {
    const task = await create(me, { requestId: randomUUID(), prompt: "x" });
    const call = randomUUID();
    await reserve(
      me,
      task,
      call,
      "m",
      { input, output: 0, tools: 0, media: 0 },
      1000000,
      registry,
    );
    calls.push(call);
  }
  // A call that may still be running is not offered and cannot be closed.
  assert.deepEqual((await holds(me)).calls.length, 0);
  assert.equal((await holds(me)).count, 3);
  await assert.rejects(reconcile(me, { calls, total: 1 }), /changed/);
  await sql`update ledger set created=now()-interval '1 hour', month='2020-01-01' where owner=${me}`;
  assert.equal((await holds(me)).calls.length, 3);
  await assert.rejects(reconcile(me, { calls, total: 15002 }), /More than/);
  await assert.rejects(
    reconcile(randomUUID(), { calls, total: 1 }),
    /changed/,
    "Another owner's holds stay closed",
  );
  await assert.rejects(reconcile(me, { calls, total: -1 }));
  assert.equal((await usage(me)).held, 15001);
  // Two devices at once: one wins, the other is told the list changed.
  const two = [calls[0], calls[1]];
  const both = await Promise.allSettled([
    reconcile(me, { calls: two, total: 1000 }),
    reconcile(me, { calls: two, total: 10 }),
  ]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  await sql`update ledger set actual=null, settled_month=null where owner=${me}`;
  assert.deepEqual(await reconcile(me, { calls: two, total: 1000 }), {
    matched: 2,
    spent: 1000,
    released: 7000,
  });
  // An old hold counts in the month it was matched.
  const after = await usage(me);
  assert.deepEqual([after.spent, after.held], [1000, 7001]);
  const total = (a: number[]) => a.reduce((x, y) => x + y, 0);
  for (const [held, sum] of [
    [[1, 1, 1], 2],
    [[3, 5, 7], 14],
    [[6300, 5800, 6400], 777],
    [[5, 5], 10],
    [[5, 5], 0],
  ] as [number[], number][]) {
    const parts = spread(held, sum);
    assert.equal(total(parts), sum);
    assert.ok(parts.every((v, i) => v >= 0 && v <= held[i]));
  }
  assert.equal(amount("Rp 1.250,50", true), 1250.5);
  assert.equal(amount("1250", true), 1250);
  assert.ok(Number.isNaN(amount("12.50", true)));
  assert.equal(amount("0,05", false), 0.05);
  assert.ok(Number.isNaN(amount("", false)));
});
