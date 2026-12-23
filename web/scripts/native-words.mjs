// Writes the dictionary and labels the native applications share with the web.
// Run after changing lib/id.ts or lib/labels.ts: node scripts/native-words.mjs
import { writeFileSync } from "node:fs";
import { id, idPatterns } from "../lib/id.ts";
import * as labels from "../lib/labels.ts";

const q = (s) => JSON.stringify(s).replaceAll("$", "\\$");
const names = { STAGE: "stages", BAND: "bands", PART: "parts", LEVEL: "levels", SIGNAL: "signals", NEED: "needs", CATEGORY: "categories", RUN: "runStates", DELIVERY: "deliveries", CHECK: "checks", ROLE: "roles", EVENT: "events", MODE: "modes" };
const maps = Object.entries(names).map(([from, to]) =>
  `val ${to} = mapOf(\n${Object.entries(labels[from]).map(([k, v]) => `    ${q(k)} to ${q(Array.isArray(v) ? v[0] : v)},`).join("\n")}\n)\n`);
const out = `// Written by web/scripts/native-words.mjs. Do not edit here.
package id.lestari.prospectra

${maps.join("\n")}
internal val indonesian: Map<String, String> = mapOf(
${Object.entries(id).map(([k, v]) => `    ${q(k)} to ${q(v)},`).join("\n")}
)

internal val patterns: List<Pair<Regex, String>> = listOf(
${idPatterns.map(([re, to]) => `    Regex(${q(re.source)}) to ${q(to)},`).join("\n")}
)
`;
writeFileSync(new URL("../../native/shared/src/commonMain/kotlin/id/lestari/prospectra/Dictionary.kt", import.meta.url), out);
