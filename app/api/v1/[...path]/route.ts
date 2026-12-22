import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticate,
  beginFactor,
  disableFactor,
  enableFactor,
  login,
  logout,
  origin,
  revoke,
  security,
} from "../../../../lib/auth";
import { convert } from "../../../../lib/documents";
import {
  eraseAll,
  eraseTask,
  feedbackInput,
  retention,
  search,
  setRetention,
  verifyAudit,
} from "../../../../lib/privacy";
import { migrate } from "../../../../lib/db";
import { id, collections } from "../../../../lib/contracts";
import { create, Problem, snapshot, transition } from "../../../../lib/tasks";
import { usage } from "../../../../lib/budget";
import { holds, reconcile } from "../../../../lib/holds";
import { saveProfile } from "../../../../lib/agents";
import {
  catalog,
  configSummary,
  estimate,
  reported,
  saveConfig,
} from "../../../../lib/gateway";
import { anyDevice, publicKey } from "../../../../lib/push";
import {
  businessProfile,
  exportAll,
  health,
  pin,
  rate,
  saveBusinessProfile,
} from "../../../../lib/office";
import {
  addArchive,
  archiveStats,
  clearArchive,
  setUseForAi,
} from "../../../../lib/archive";
export const dynamic = "force-dynamic";
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private,no-store" },
  });
async function body(req: NextRequest) {
  const reader = req.body?.getReader();
  if (!reader) throw new Problem("Missing input");
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((size += value.length) > 160000) {
      await reader.cancel();
      throw new Problem("File too large", 413);
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
// A runaway script or a stuck client must not flood the workspace.
const recent: number[] = [];
const perMinute = Number(process.env.API_WRITES_PER_MINUTE) || 240;
function throttle() {
  const now = Date.now();
  while (recent.length && recent[0] < now - 60000) recent.shift();
  if (recent.length >= perMinute) throw new Problem("Too many requests", 429);
  recent.push(now);
}
async function route(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  try {
    const local = origin(req);
    const { path } = await ctx.params;
    const [resource, key, action] = path;
    const post = req.method === "POST",
      get = req.method === "GET";
    // Health is public and carries no data, so deploy scripts can check it.
    if (get && resource === "health" && !key) {
      const h = await health();
      return json(h, h.ok ? 200 : 503);
    }
    if (post && resource === "session") {
      const input = await body(req);
      const { value, age } = await login(input);
      if (input.app) return json({ ok: true, session: value });
      const res = json({ ok: true });
      res.cookies.set("__Host-devanira", value, {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        path: "/",
        maxAge: age,
      });
      return res;
    }
    const { owner, session } = await authenticate(req, local);
    if (!get) throttle();
    if (resource === "session" && req.method === "DELETE") {
      await logout(session);
      const res = json({ ok: true });
      res.cookies.set("__Host-devanira", "", {
        secure: true,
        httpOnly: true,
        maxAge: 0,
        path: "/",
      });
      return res;
    }
    const sql = await migrate();
    if (get && resource === "export" && !key) {
      const name =
        "devanira-" + new Date().toISOString().slice(0, 10) + ".json";
      return new Response(JSON.stringify(await exportAll(owner), null, 2), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "private,no-store",
          "Content-Disposition": 'attachment; filename="' + name + '"',
        },
      });
    }
    if (resource === "security") {
      if (get && !key) return json(await security(session));
      if (get && key === "log") return json(await verifyAudit());
      if (post && key === "authenticator")
        return json(await beginFactor(await body(req), local));
      if (post && key === "enable")
        return json(await enableFactor(await body(req)));
      if (post && key === "disable")
        return json(await disableFactor(await body(req)));
      if (post && key === "erase")
        return json(await eraseAll(owner, await body(req)));
      if (get && key === "retention") return json(await retention(owner));
      if (post && key === "retention")
        return json(await setRetention(owner, await body(req)));
    }
    if (resource === "sessions" && req.method === "DELETE")
      return json(await revoke(key ? id.parse(key) : null, session));
    if (get && resource === "search" && !key)
      return json(await search(owner, req.nextUrl.searchParams.get("q") ?? ""));
    if (resource === "feedback" && !key) {
      if (get)
        return json(
          await sql`select id,data,created from records where owner=${owner} and collection='feedback' order by created desc limit 50`,
        );
      if (post) {
        const input = feedbackInput.parse(await body(req));
        const [row] =
          await sql`insert into records(owner,collection,data) values(${owner},'feedback',${sql.json(input)}) returning id,data,created`;
        return json(row, 201);
      }
    }
    if (resource === "profile") {
      if (get && !key) return json({ text: await businessProfile(owner) });
      if (post && !key)
        return json(await saveBusinessProfile(owner, await body(req)));
    }
    if (resource === "archive") {
      if (get && !key) return json(await archiveStats(owner));
      if (post && !key)
        return json(await addArchive(owner, await body(req)), 201);
      if (post && key === "settings") {
        const { useForAi } = z
          .object({ useForAi: z.boolean() })
          .strict()
          .parse(await body(req));
        await setUseForAi(owner, useForAi);
        return json(await archiveStats(owner));
      }
      if (!key && req.method === "DELETE")
        return json(await clearArchive(owner));
    }
    if (resource === "usage" && key === "holds") {
      if (get) return json(await holds(owner));
      if (post) return json(await reconcile(owner, await body(req)));
    }
    if (resource === "gateway") {
      if (get && !key)
        return json({ ...(await reported()), config: await configSummary() });
      if (get && key === "catalog") {
        try {
          return json(await catalog());
        } catch {
          throw new Problem("Catalog unavailable", 409);
        }
      }
      if (post && key === "estimate")
        return json(
          await estimate(await body(req), await businessProfile(owner)),
        );
      if (post && !key) {
        try {
          return json(await saveConfig(await body(req)), 201);
        } catch (e) {
          if (e instanceof Problem) throw e;
          if (e instanceof z.ZodError)
            throw new Problem("Invalid settings", 400);
          const m = e instanceof Error ? e.message : "";
          if (m === "Key required") throw new Problem(m, 422);
          if (m === "Unknown model") throw new Problem(m, 404);
          throw new Problem("Catalog unavailable", 409);
        }
      }
    }
    if (get && !key) {
      if (resource === "workspace")
        return json({
          ...(await snapshot(owner)),
          local,
          gateway: await reported(),
          push: publicKey(),
        });
      if (resource === "budget" || resource === "usage")
        return json(await usage(owner));
      if (resource === "models") return json((await reported()).models);
      if (
        [
          "tasks",
          "artifacts",
          "agents",
          "automations",
          "projects",
          "memory",
          "devices",
        ].includes(resource)
      )
        return json(
          Reflect.get(
            await snapshot(owner),
            resource === "artifacts" ? "files" : resource,
          ),
        );
    }
    if (key) id.parse(key);
    if (resource === "tasks") {
      if (post && !key)
        return json({ id: await create(owner, await body(req)) }, 202);
      if (key && !action && req.method === "DELETE")
        return json(await eraseTask(owner, key));
      if (key && post && action === "pin")
        return json(await pin(owner, key, await body(req)));
      if (key && post && action === "rate")
        return json(await rate(owner, key, await body(req)));
      if (key && post && action) {
        await transition(owner, key, action);
        return json({ ok: true });
      }
      if (key && get) {
        const [task] =
          await sql`select id,prompt,kind,project,attachment,role,source,rating,pinned,review,state,detail,mode,created from tasks where owner=${owner} and id=${key} and not erased`;
        if (!task) throw new Problem("Not found", 404);
        if (action === "events") {
          let seq = z.coerce
            .number()
            .int()
            .nonnegative()
            .parse(req.headers.get("last-event-id") || 0);
          const encoder = new TextEncoder();
          let stopped = false;
          const stream = new ReadableStream({
            cancel() {
              stopped = true;
            },
            async start(controller) {
              try {
                for (
                  let i = 0;
                  i < 45 && !req.signal.aborted && !stopped;
                  i++
                ) {
                  const rows =
                    await sql`select seq,state,detail,created from events where owner=${owner} and task=${key} and seq>${seq} order by seq`;
                  for (const row of rows) {
                    seq = Number(row.seq);
                    controller.enqueue(
                      encoder.encode(
                        "id: " +
                          seq +
                          "\ndata: " +
                          JSON.stringify(row) +
                          "\n\n",
                      ),
                    );
                    if (
                      [
                        "completed",
                        "cancelled",
                        "failed",
                        "paused",
                        "blocked",
                      ].includes(row.state)
                    )
                      return;
                  }
                  if (i % 10 === 0)
                    controller.enqueue(encoder.encode(": keep-alive\n\n"));
                  await new Promise((r) => setTimeout(r, 750));
                }
              } finally {
                if (!stopped) controller.close();
              }
            },
          });
          return new Response(stream, {
            headers: {
              "Content-Type": "text/event-stream",
              "Cache-Control": "no-store",
              "X-Accel-Buffering": "no",
            },
          });
        }
        return json({
          ...task,
          events:
            await sql`select seq,state,detail,created from events where owner=${owner} and task=${key} order by seq`,
          files:
            await sql`select id,task,name,mime,created from files where owner=${owner} and task=${key}`,
          cost: (
            await sql`select coalesce(sum(actual),0)::int as spent, coalesce(sum(reserved) filter(where actual is null),0)::int as held from ledger where owner=${owner} and task=${key}`
          )[0],
        });
      }
    }
    if (get && resource === "artifacts" && key) {
      const [f] =
        await sql`select body,mime,name from files where owner=${owner} and id=${key}`;
      if (!f) throw new Problem("Not found", 404);
      const as = req.nextUrl.searchParams.get("as");
      if (as) {
        const out = await convert(f as Parameters<typeof convert>[0], as);
        return new Response(new Uint8Array(out.body), {
          headers: {
            "Content-Type": out.mime,
            "Cache-Control": "private,no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": 'attachment; filename="' + out.name + '"',
          },
        });
      }
      const inline =
        ["video/mp4", "image/png", "text/markdown", "text/plain"].includes(
          f.mime,
        ) && req.nextUrl.searchParams.has("preview");
      return new Response(new Uint8Array(f.body), {
        headers: {
          "Content-Type": f.mime,
          "Cache-Control": "private,no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "sandbox; default-src 'none'",
          "Content-Disposition":
            (inline ? "inline" : "attachment") + '; filename="' + f.name + '"',
        },
      });
    }
    if (resource === "devices" && post && !key) {
      const sub = anyDevice.parse(await body(req));
      const unique = "kind" in sub ? sub.token : sub.endpoint;
      const entry = await sql.begin(async (q) => {
        // One record per browser subscription; resubscribing replaces it.
        await q`delete from records where owner=${owner} and collection='devices' and (data->>'endpoint'=${unique} or data->>'token'=${unique})`;
        const [count] =
          await q`select count(*)::int as n from records where owner=${owner} and collection='devices'`;
        if (count.n >= 20) throw new Problem("Too many devices", 409);
        const [row] =
          await q`insert into records(owner,collection,data) values(${owner},'devices',${q.json(sub)}) returning id,version`;
        await q`insert into audit(owner,subject,action) values(${owner},${row.id},'push_subscribe')`;
        return row;
      });
      return json({ ...entry, data: { label: sub.label } }, 201);
    }
    if (resource === "devices" && key && req.method === "DELETE") {
      const rows =
        await sql`delete from records where owner=${owner} and collection='devices' and id=${key} returning id`;
      if (!rows.length) throw new Problem("Not found", 404);
      return json({ ok: true });
    }
    if (resource === "agents" && post && (!key || action === "versions")) {
      return json(await saveProfile(owner, await body(req), key), 201);
    }
    if (Object.hasOwn(collections, resource)) {
      if (post && !key) {
        const input = collections[resource as keyof typeof collections].parse(
          await body(req),
        );
        if (
          "project" in input &&
          input.project &&
          !(
            await sql`select 1 from records where owner=${owner} and collection='projects' and id=${input.project}`
          ).length
        )
          throw new Problem("Unknown project");
        if (resource === "automations") {
          const schedule = collections.automations.parse(input);
          new Intl.DateTimeFormat("en", { timeZone: schedule.zone });
          if (Date.parse(schedule.when) <= Date.now())
            throw new Problem("Choose a future time");
          return await sql.begin(async (q) => {
            let approved: number | undefined;
            if (schedule.agent) {
              const [profile] =
                await q`select version from records where owner=${owner} and collection='agents' and id=${schedule.agent} and data->>'active'='true' for update`;
              if (!profile) throw new Problem("Choose an active agent");
              approved = profile.version;
            }
            const data = {
              ...schedule,
              ...(approved === undefined ? {} : { approvedVersion: approved }),
            };
            const [entry] =
              await q`insert into records(owner,collection,data) values(${owner},'automations',${q.json(data)}) returning id,data,version`;
            await q`insert into audit(owner,subject,action) values(${owner},${entry.id},${schedule.repeat === "once" ? "schedule_once" : "schedule_" + schedule.repeat})`;
            return json(entry, 201);
          });
        }
        const [row] =
          await sql`insert into records(owner,collection,data) values(${owner},${resource},${sql.json(input)}) returning id,data,version`;
        return json(row, 201);
      }
      // Correct a memory in place. The version stops two devices overwriting each other.
      if (post && resource === "memory" && !action) {
        const { version, note } = z
          .object({
            version: z.number().int(),
            note: collections.memory.shape.note,
          })
          .strict()
          .parse(await body(req));
        const [row] =
          await sql`update records set data=data||${sql.json({ note })}, version=version+1 where owner=${owner} and collection='memory' and id=${key} and version=${version} returning id,data,version`;
        if (!row) throw new Problem("Changed elsewhere", 409);
        return json(row);
      }
      if (post && resource === "agents" && action === "activate") {
        const { version } = z
          .object({ version: z.number().int() })
          .parse(await body(req));
        await sql.begin(async (q) => {
          const rows =
            await q`update records set data=data||'{"active":true}'::jsonb where owner=${owner} and collection='agents' and id=${key} and version=${version} and data?'example' returning id`;
          if (!rows.length) throw new Problem("Dry run required", 409);
          await q`insert into audit(owner,action,subject) values(${owner},'activate',${key})`;
        });
        return json({ ok: true });
      }
      if (key && req.method === "DELETE") {
        await sql.begin(async (q) => {
          if (resource === "agents") {
            await q`select id from records where owner=${owner} and collection='agents' and id=${key} for update`;
            await q`delete from records where owner=${owner} and collection='automations' and data->>'agent'=${key} and not data?'run'`;
          }
          if (
            resource === "projects" &&
            (
              await q`select id from tasks where owner=${owner} and project=${key}`
            ).length
          )
            throw new Problem("Project has tasks", 409);
          const rows =
            await q`delete from records where owner=${owner} and collection=${resource} and id=${key} returning id`;
          if (!rows.length) throw new Problem("Not found", 404);
          await q`insert into audit(owner,action,subject) values(${owner},${"delete " + resource},${key})`;
        });
        return json({ ok: true });
      }
    }
    throw new Problem("Not found", 404);
  } catch (e) {
    if (e instanceof Problem) return json({ error: e.message }, e.status);
    if (
      e instanceof z.ZodError ||
      e instanceof SyntaxError ||
      e instanceof RangeError
    )
      return json({ error: "Invalid input" }, 400);
    return json({ error: "Service unavailable" }, 503);
  }
}
export { route as GET, route as POST, route as DELETE };
