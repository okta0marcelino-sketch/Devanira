import { writeFileSync } from "node:fs";
import { z } from "zod";
import { collections, request } from "../lib/contracts";
import { signInput } from "../lib/auth";
import { anyDevice } from "../lib/push";
import { configInput, estimateInput } from "../lib/gateway";
import { eraseInput, feedbackInput, retentionInput } from "../lib/privacy";
import { reconcileInput } from "../lib/holds";
import { profileInput } from "../lib/office";
import { items as archiveItems } from "../lib/archive";
import manifest from "../package.json";
const prefix = "/api/v1";
const operations: Record<string, Record<string, unknown>> = {};
function add(method: string, path: string, status = 200, body?: z.ZodType) {
  const route = prefix + "/" + path;
  operations[route] ??= {};
  operations[route][method] = {
    operationId: method + "_" + path.replaceAll("/", "_").replace(/[{}]/g, ""),
    ...(path.includes("{id}")
      ? {
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string", format: "uuid" },
            },
          ],
        }
      : {}),
    ...(body
      ? {
          requestBody: {
            required: true,
            content: { "application/json": { schema: z.toJSONSchema(body) } },
          },
        }
      : {}),
    responses: {
      [status]: {
        description: "Success",
        content: {
          [path.endsWith("events")
            ? "text/event-stream"
            : path === "artifacts/{id}"
              ? "application/octet-stream"
              : "application/json"]: { schema: {} },
        },
      },
      default: { description: "Request rejected or unavailable" },
    },
  };
}
for (const endpoint of [
  "workspace",
  "tasks",
  "tasks/{id}",
  "tasks/{id}/events",
  "artifacts",
  "artifacts/{id}",
  "models",
  "gateway",
  "budget",
  "usage",
])
  add("get", endpoint);
add("post", "tasks", 202, request);
add("post", "agents/{id}/versions", 201, collections.agents);
for (const a of ["cancel", "pause", "resume", "retry"])
  add("post", "tasks/{id}/" + a);
for (const [key, schema] of Object.entries(collections)) {
  add("get", key);
  add("post", key, 201, schema);
  add("delete", key + "/{id}");
}
add("get", "gateway/catalog");
add("post", "gateway", 201, configInput);
add("get", "health");
add("get", "export");
add("get", "profile");
add("post", "profile", 200, profileInput);
add("post", "tasks/{id}/rate", 200, z.object({ good: z.boolean() }));
add("post", "tasks/{id}/pin", 200, z.object({ pinned: z.boolean() }));
add("post", "session", 200, signInput);
add("delete", "session");
add("post", "gateway/estimate", 200, estimateInput);
add("get", "security");
add("get", "security/log");
add("post", "security/authenticator", 200, z.object({ token: z.string() }));
add("post", "security/enable", 200, z.object({ code: z.string() }));
add("post", "security/disable", 200, z.object({ code: z.string() }));
add("post", "security/erase", 200, eraseInput);
add("get", "security/retention");
add("post", "security/retention", 200, retentionInput);
add("delete", "sessions");
add("delete", "sessions/{id}");
add("get", "search");
add("get", "usage/holds");
add("post", "usage/holds", 200, reconcileInput);
add("get", "feedback");
add("post", "feedback", 201, feedbackInput);
add("delete", "tasks/{id}");
add(
  "post",
  "memory/{id}",
  200,
  z.object({ version: z.number().int(), note: z.string().min(1).max(500) }),
);
add("get", "archive");
add("post", "archive", 201, archiveItems);
add("post", "archive/settings", 200, z.object({ useForAi: z.boolean() }));
add("delete", "archive");
add("get", "devices");
add("post", "devices", 201, anyDevice);
add("delete", "devices/{id}");
add(
  "post",
  "agents/{id}/activate",
  200,
  z.object({ version: z.number().int() }),
);
writeFileSync(
  "docs/openapi.json",
  JSON.stringify(
    {
      openapi: "3.1.0",
      info: { title: "Devanira", version: manifest.version },
      paths: operations,
      security: [{ owner: [] }, { cookie: [] }],
      components: {
        securitySchemes: {
          owner: { type: "http", scheme: "bearer" },
          cookie: { type: "apiKey", in: "cookie", name: "__Host-devanira" },
        },
      },
    },
    null,
    2,
  ) + "\n",
);
const endpoints = ["session", "tasks", "artifacts"].map((name) => [
  name,
  Object.keys(operations).find((path) => path === prefix + "/" + name),
]);
for (const [name, path] of endpoints)
  if (!path) throw Error("No route for " + name);
writeFileSync(
  "mobile/lib/routes.dart",
  "abstract final class Routes {\n" +
    endpoints
      .map(([name, path]) => "  static const " + name + " = '" + path + "';")
      .join("\n") +
    "\n}\n",
);
