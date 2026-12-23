// Every sentence the interface or the API can show must exist in Indonesian.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { translate } from "../lib/i18n.ts";
import { id } from "../lib/id.ts";
import * as labels from "../lib/labels.ts";

const code = [...readdirSync("components").map((f) => "components/" + f), "lib/api.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
const S = String.raw`"((?:[^"\\]|\\.)*)"`;
const find = (re, s) => [...s.matchAll(new RegExp(re, "g"))].flatMap((m) => m.slice(1)).filter((x) => x !== undefined).map((x) => JSON.parse(`"${x}"`));
// The same in every language, or not text at all.
const NAMES = new Set(["GET", "PUT", "Bahasa Indonesia", "English", "App Store", "Google Play", "Stripe", "Lestari Informatika Indonesia", "Hot", "Warm"]);
const missing = (words) => [...new Set(words)].filter((w) => !NAMES.has(w) && !/^[A-Z ]+$/.test(w) && !(w in id)).sort();

test("interface sentences", () => {
  const words = [
    ...find(String.raw`\bt\(${S}`, code),
    ...find(String.raw`(?:\?|:|one:|many:) "((?:[A-Z]|\{n\} )[^"\\]*)"`, code),
    ...find(String.raw`\["[a-z/_]*", "([A-Z][^"]*)"`, code),
    ...find(String.raw`\[(?:true|false), ${S}`, code),
    ...find(String.raw`\["([A-Z][a-z][^"]*)", ?["a-z(]`, code),
    ...find(S, (code.match(/const STEPS = .*/) ?? [""])[0]),
    ...find(S, (code.match(/\{\["Plan", "Price.*?\]\.map/) ?? [""])[0].replace(', ""', "")),
  ];
  assert.ok(words.length > 500, `only ${words.length} found, so the search is broken`);
  assert.deepEqual(missing(words), []);
});

test("labels", () => {
  const words = [];
  const walk = (v) => (typeof v === "string" ? /^[A-Z]/.test(v) && words.push(v) : v && typeof v === "object" && Object.values(v).forEach(walk));
  for (const v of Object.values(labels)) walk(v);
  assert.deepEqual(missing(words), []);
});

test("API sentences", () => {
  const dir = "../backend/app/";
  const py = [dir, dir + "routes/"].flatMap((d) => readdirSync(d).filter((f) => f.endsWith(".py")).map((f) => readFileSync(d + f, "utf8"))).join("\n");
  const plain = [...find(String.raw`Problem\(\s*\d+,\s*"[a-z_]+",\s*${S}`, py), ...find(String.raw`(?:problem|JSONResponse)\(request, \d+, "[a-z_]+", ${S}`, py), ...find(String.raw`@agent\(\d+, "\w+", ${S}`, py)];
  const policy = readFileSync(dir + "policy.py", "utf8").split("def evaluate")[1];
  const reasons = find(S, policy).filter((x) => /^[A-Z].*\.$/.test(x));
  assert.ok(plain.length > 80 && reasons.length > 20);
  assert.deepEqual(missing([...plain, ...reasons]), []);
  const built = find(String.raw`Problem\(\s*\d+,\s*"[a-z_]+",\s*f${S}`, py).map((x) => x.replace(/\{[^}]*(?:top|code)[^}]*\}/g, "3").replace(/\{[^}]*\}/g, "x"));
  assert.ok(built.length >= 8);
  assert.deepEqual(built.filter((b) => translate("id", b) === b), []);
});

test("placeholders survive translation", () => {
  const names = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  assert.deepEqual(Object.entries(id).filter(([k, v]) => names(k) !== names(v)), []);
  assert.equal(translate("id", "{n} days", { n: 7 }), "7 hari");
});
