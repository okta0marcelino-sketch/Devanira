// MCP server: lets Claude or any MCP client send 100 simulated customers to a
// disposable Devanira workspace and read their feedback.
//   BASE_URL=http://127.0.0.1:3199 npx tsx customers/mcp.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { devices, type Device } from "./people";
import { close, customers, results, run, runMany } from "./lab";

const server = new McpServer({ name: "devanira-customers", version: "1.0.0" });
const reply = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data) }],
});
const names = Object.keys(devices) as [Device, ...Device[]];

server.registerTool(
  "list_customers",
  {
    description:
      "List the 100 simulated customers with their device and what they expect. They are test personas, not real people.",
    inputSchema: { device: z.enum(names).optional() },
  },
  async ({ device }) =>
    reply(
      customers
        .filter((c) => !device || c.device === device)
        .map(({ id, name, device, wish }) => ({ id, name, device, wish })),
    ),
);
server.registerTool(
  "visit",
  {
    description:
      "Let one customer use the app in a real browser session. Returns whether the expectation was met and the feedback.",
    inputSchema: { id: z.number().int().min(1).max(customers.length) },
  },
  async ({ id }) => reply(await run(customers[id - 1])),
);
server.registerTool(
  "visit_many",
  {
    description:
      "Let several customers visit, by ID range or device. Without filters all 100 visit, which takes a few minutes.",
    inputSchema: {
      from: z.number().int().min(1).default(1),
      to: z.number().int().max(customers.length).default(customers.length),
      device: z.enum(names).optional(),
    },
  },
  async ({ from, to, device }) =>
    reply(
      await runMany(
        customers.filter(
          (c) => c.id >= from && c.id <= to && (!device || c.device === device),
        ),
      ),
    ),
);
server.registerTool(
  "feedback",
  {
    description: "Summarize the feedback collected since this server started.",
    inputSchema: { onlyProblems: z.boolean().default(false) },
  },
  async ({ onlyProblems }) => {
    const all = [...results.values()].sort((a, b) => a.id - b.id);
    return reply({
      visited: all.length,
      satisfied: all.filter((r) => r.satisfied).length,
      feedback: all.filter((r) => !onlyProblems || !r.satisfied),
    });
  },
);
const stop = async () => {
  await close().catch(() => {});
  process.exit(0);
};
process.stdin.on("close", stop);
process.on("SIGTERM", stop);
await server.connect(new StdioServerTransport());
