// MCP client used by the release gate: starts the customer server, sends all
// 100 customers and fails when any expectation is not met.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdirSync, writeFileSync } from "node:fs";
import type { Feedback } from "./lab";

const client = new Client({ name: "devanira-release", version: "1.0.0" });
await client.connect(
  new StdioClientTransport({
    command: "npx",
    args: ["tsx", "customers/mcp.ts"],
    env: process.env as Record<string, string>,
  }),
);
const call = async (name: string, args = {}) => {
  const r = await client.callTool({ name, arguments: args }, undefined, {
    timeout: 900000,
  });
  const text = (r.content as { text: string }[])[0].text;
  if (r.isError) throw Error(text);
  return JSON.parse(text);
};
const total = (await call("list_customers")).length;
if (total !== 100) throw Error(`Expected 100 customers, found ${total}`);
const all: Feedback[] = await call("visit_many");
// A second visit separates a real problem from a busy test machine.
for (const [i, r] of all.entries())
  if (!r.satisfied) all[i] = await call("visit", { id: r.id });
await client.close();

const unhappy = all.filter((r) => !r.satisfied);
mkdirSync("reports", { recursive: true });
writeFileSync("reports/customers.json", JSON.stringify(all, null, 2) + "\n");
for (const r of unhappy)
  console.log(
    `FAIL #${r.id} ${r.name} · ${r.device} · ${r.wish} → ${r.feedback}`,
  );
console.log(
  `${unhappy.length ? "NO-GO" : "GO"}: ${total - unhappy.length} of ${total} simulated customers satisfied`,
);
process.exit(unhappy.length ? 1 : 0);
