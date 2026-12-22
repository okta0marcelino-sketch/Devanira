// Runs simulated customers in real browser sessions against a DISPOSABLE local
// workspace. Used by the MCP server in customers/mcp.ts.
import { chromium, type Browser } from "playwright-core";
import { randomUUID } from "node:crypto";
import { customers, devices, type Customer, type Visit } from "./people";
import { migrate } from "../lib/db";

export type Feedback = {
  id: number;
  name: string;
  device: string;
  wish: string;
  satisfied: boolean;
  feedback: string;
  ms: number;
};
const base = process.env.BASE_URL || "http://127.0.0.1:3199";
const agents: Record<string, string> = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  android:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  tablet:
    "Mozilla/5.0 (Linux; Android 15; Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
};
let browser: Promise<Browser> | undefined;
let seed: Promise<Visit["seed"]> | undefined;
export const results = new Map<number, Feedback>();

async function api(path: string, body?: unknown) {
  const r = await fetch(base + "/api/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Error(`${path} answered ${r.status}`);
  return r.json();
}
async function prepare(): Promise<Visit["seed"]> {
  if (!/^(127\.0\.0\.1|localhost)$/.test(new URL(base).hostname))
    throw Error("Customers only visit a disposable workspace on this machine");
  if ((await api("gateway")).open)
    throw Error("Turn AI off first: customers must never spend money");
  const add = async (prompt: string, extra = {}) =>
    (await api("tasks", { requestId: randomUUID(), prompt, ...extra }))
      .id as string;
  const made = {
    list: await add("Checklist: Pesan tempat, Undang tamu, Cetak menu"),
    csv: await add("CSV: Barang,Harga | Buku,8000 | Pena,2000"),
    web: await add("Website: Toko Sari | Kue rumahan"),
    blocked: await add("Promosikan kue lapis", { role: "marketing" }),
    staff: await add("Pelanggan tanya jam buka", { role: "cs" }),
  };
  for (let i = 0; i < 60; i++) {
    const { tasks } = await api("workspace");
    const open = tasks.filter((t: { state: string }) =>
      ["queued", "planning", "running", "validating"].includes(t.state),
    );
    if (!open.length) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  // A sample staff answer, because AI is off in this workspace.
  const sql = await migrate();
  await sql`update tasks set state='completed',detail='model' where id=${made.staff}`;
  await sql`insert into files(owner,task,name,mime,body) values('owner',${made.staff},'answer.md','text/markdown',${Buffer.from("## Versi singkat\n\nHalo kak, toko kami buka **[jam buka]** setiap hari.\n")})`;
  return made;
}

export async function run(c: Customer): Promise<Feedback> {
  browser ??= chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--disable-dev-shm-usage", "--no-sandbox"],
  });
  seed ??= prepare();
  const made = await seed;
  const d = devices[c.device];
  const context = await (
    await browser
  ).newContext({
    viewport: { width: d.width, height: d.height },
    deviceScaleFactor: d.scale,
    hasTouch: d.touch,
    isMobile: d.touch,
    userAgent: agents[d.ua],
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    permissions: ["clipboard-read", "clipboard-write"],
    serviceWorkers: "block",
  });
  await context.addInitScript(() => {
    if (window.top === window && !sessionStorage.getItem("visited")) {
      sessionStorage.setItem("visited", "1");
      localStorage.setItem("language", "id");
    }
  });
  // tsx wraps functions with a helper that browser sessions do not have.
  await context.addInitScript("globalThis.__name = (f) => f");
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const problems: string[] = [];
  const requests: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("request", (r) => requests.push(r.url()));
  const visit: Visit = {
    page,
    context,
    base,
    seed: made,
    problems,
    requests,
    go: async (hash) => {
      await page.goto(base + "/#" + hash);
      const root = hash.split("/")[0];
      await page
        .locator(root === "home" ? ".today" : ".content h1, .content h2")
        .first()
        .waitFor();
      await page.waitForTimeout(150);
    },
    must(ok, problem) {
      if (!ok) throw Error(problem);
    },
  };
  const start = Date.now();
  let feedback = "";
  try {
    await c.check(visit);
  } catch (e) {
    feedback = (e instanceof Error ? e.message : String(e)).split("\n")[0];
  } finally {
    await context.close();
  }
  const result: Feedback = {
    id: c.id,
    name: c.name,
    device: c.device,
    wish: c.wish,
    satisfied: !feedback,
    feedback: feedback || "Terpenuhi",
    ms: Date.now() - start,
  };
  results.set(c.id, result);
  return result;
}
// A few visits at a time: enough to be quick, few enough to stay reliable.
export async function runMany(list: Customer[], at = 6) {
  const queue = [...list];
  const out: Feedback[] = [];
  await Promise.all(
    Array.from({ length: at }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) out.push(await run(c));
    }),
  );
  return out.sort((a, b) => a.id - b.id);
}
export async function close() {
  await (await browser)?.close();
  await (await migrate()).end();
}
export { customers };
