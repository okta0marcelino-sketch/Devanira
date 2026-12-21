// Checks the gateway configuration without spending: it lists models with your key
// and compares them with the registered prices. It never sends a completion.
import { endpoint, status } from "../lib/gateway";
const s = status();
console.log(JSON.stringify(s, null, 2));
const key = process.env.KILATIN_API_KEY;
if (!key) throw Error("Set KILATIN_API_KEY in the worker environment first");
const r = await fetch(endpoint + "/models", {
  redirect: "error",
  signal: AbortSignal.timeout(15000),
  headers: { Authorization: "Bearer " + key },
});
if (!r.ok) throw Error("Kilatin rejected the key (HTTP " + r.status + ")");
const { data } = (await r.json()) as { data?: { id: string }[] };
const listed = new Set((data ?? []).map((m) => m.id));
for (const model of [s.model, ...s.models])
  console.log(model, listed.has(model) ? "listed" : "NOT LISTED for this key");
console.log(
  s.open ? "Gateway open." : "Gateway closed: " + s.reasons.join(", "),
);
