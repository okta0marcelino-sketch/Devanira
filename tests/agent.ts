// Release test agent. It walks through Devanira the way a customer would, on a
// phone and a desktop, in both languages and themes, and fails the release on
// any broken journey, script error, sideways scrolling or accessibility issue.
//
// Run against a DISPOSABLE local workspace with the worker running:
//   BASE_URL=http://127.0.0.1:3111 CHROMIUM=/usr/bin/chromium npm run test:agent
import { chromium, type Page } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.BASE_URL || "http://127.0.0.1:3110";
const pages = [
  "home",
  "office",
  "tasks",
  "projects",
  "agents",
  "studio",
  "automations",
  "files",
  "usage",
  "settings",
  "help",
];
const devices = [
  { name: "phone", width: 390, height: 844, theme: "light", language: "id" },
  { name: "phone", width: 320, height: 640, theme: "dark", language: "en" },
  { name: "desktop", width: 1440, height: 900, theme: "dark", language: "id" },
  { name: "desktop", width: 1024, height: 768, theme: "light", language: "en" },
];
type Finding = { where: string; problem: string };
const findings: Finding[] = [];
const passed: string[] = [];
const fail = (where: string, problem: string) =>
  findings.push({ where, problem: problem.slice(0, 400) });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  args: ["--disable-dev-shm-usage", "--no-sandbox"],
});
async function open(d: (typeof devices)[number], where: string) {
  const context = await browser.newContext({
    viewport: { width: d.width, height: d.height },
    permissions: ["clipboard-read", "clipboard-write"],
    serviceWorkers: "block",
  });
  await context.addInitScript(
    ([theme, language]) => {
      // Sandboxed result previews have no storage; only the app itself does.
      if (window.top !== window) return;
      localStorage.setItem("theme", theme);
      localStorage.setItem("language", language);
    },
    [d.theme, d.language],
  );
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => fail(where, "Script error: " + e.message));
  return page;
}
async function journey(name: string, run: () => Promise<void>) {
  try {
    await run();
    passed.push(name);
  } catch (e) {
    fail(name, e instanceof Error ? e.message.split("\n")[0] : String(e));
  }
}
const must = (ok: unknown, message: string) => {
  if (!ok) throw Error(message);
};
async function newTask(page: Page, prompt: string) {
  await page.goto(base + "/#home");
  await page.locator(".composer textarea").fill(prompt);
  await page.locator(".composer .send").click();
  await page.locator(".detail > .status.completed").waitFor();
}

// 1. Journeys: what a customer does in the first ten minutes.
const phone = devices[0];
const p = await open(phone, "journeys");
await journey(
  "A checklist is readable and copyable without a download",
  async () => {
    await newTask(p, "Daftar tugas: Pesan tempat, Undang tamu, Cetak menu");
    await p.locator(".markdown li.check").first().waitFor();
    must(
      (await p.locator(".markdown li.check").count()) === 3,
      "Expected 3 items",
    );
    await p.locator("button.copy").first().click();
    const text = await p.evaluate(() => navigator.clipboard.readText());
    must(text.includes("- [ ] Undang tamu"), "Clipboard lacks the result");
  },
);
await journey("A table result shows as a table", async () => {
  await newTask(p, "CSV: Barang,Harga | Buku,8000");
  must((await p.locator(".tablewrap td").count()) === 2, "Table is missing");
});
await journey("A website result shows without running scripts", async () => {
  await newTask(p, "Website: Toko Sari | Kue rumahan");
  const frame = p.locator("iframe.sitepreview");
  await frame.waitFor();
  must(
    (await frame.getAttribute("sandbox")) === "",
    "Preview is not sandboxed",
  );
});
await journey("The weekly recap card renders and can be shared", async () => {
  await p.goto(base + "/#home");
  await p.locator(".today .recap").click();
  await p.locator("img.preview").first().waitFor();
  await p.locator("button.share").first().waitFor();
});
await journey("Staff explain clearly when AI is off", async () => {
  const status = await (await p.request.get(base + "/api/v1/gateway")).json();
  must(!status.open, "Run this agent with AI off so that it cannot spend");
  for (const role of ["it", "cs", "marketing", "qa"]) {
    await p.goto(base + "/#office");
    const card = p.locator(".staff.r-" + role);
    await card.locator("textarea").fill("Tes " + role);
    await card.locator("button.primary").click();
    // The Office page has a status line too: wait for the task's own page.
    await p.locator(".detail > .rolebadge.r-" + role).waitFor();
    await p.locator(".detail > .status.blocked").waitFor();
  }
});
await journey("Search finds a task and says when nothing matches", async () => {
  await p.goto(base + "/#tasks");
  const search = p.locator(".search input");
  await search.fill("undang tamu");
  await p.waitForFunction(
    () => document.querySelectorAll(".tasklist > button.row").length === 1,
  );
  await search.fill("zzzz");
  await p.getByText("Tidak ada tugas yang cocok.").waitFor();
});
await journey(
  "The business profile is kept, even on a slow connection",
  async () => {
    // Typing must not be overwritten by the saved text arriving late.
    await p.route("**/api/v1/profile", async (r) => {
      if (r.request().method() === "GET")
        await new Promise((f) => setTimeout(f, 1500));
      await r.continue();
    });
    await p.goto(base + "/#settings");
    const field = p.locator("textarea[maxlength='2000']");
    await field.fill("Toko Kue Sari, ramah");
    await field
      .locator("xpath=ancestor::form")
      .locator("button.primary")
      .click();
    await p.getByText("Profil bisnis tersimpan.").waitFor();
    await p.reload();
    await p.waitForFunction(() =>
      document
        .querySelector<HTMLTextAreaElement>("textarea[maxlength='2000']")
        ?.value.includes("Kue Sari"),
    );
    await p.unroute("**/api/v1/profile");
  },
);
await journey("A chat export imports once, without duplicates", async () => {
  const file = {
    name: "conversations.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify([
        {
          name: "Agen rilis",
          created_at: "2026-12-01T00:00:00Z",
          chat_messages: [{ sender: "human", text: "Contoh " + Date.now() }],
        },
      ]),
    ),
  };
  for (const expected of ["1 baru, 0 sudah ada", "0 baru, 1 sudah ada"]) {
    await p.goto(base + "/#settings");
    await p.locator("input[type=file][accept*=json]").setInputFiles(file);
    await p.getByRole("button", { name: "Impor ke arsip" }).click();
    await p.getByText(expected).waitFor();
  }
});
await journey("A routine can be scheduled and removed", async () => {
  await p.goto(base + "/#automations");
  await p.locator("form button.primary").click();
  const row = p.locator(".content > div.row").first();
  await row.waitFor();
  p.once("dialog", (d) => d.accept());
  await row.locator("button").last().click();
  await p.waitForFunction(() => !document.querySelector(".content > div.row"));
});
await journey("A wrong key is explained at sign-in", async () => {
  const q = await open(phone, "sign-in");
  const deny = { status: 401, contentType: "application/json", body: "{}" };
  await q.route("**/api/v1/workspace", (r) => r.fulfill(deny));
  await q.route("**/api/v1/session", (r) => r.fulfill(deny));
  await q.goto(base);
  await q.locator("input[name=key]").fill("salah");
  await q.locator("button.primary").click();
  await q.getByText("Kunci tidak cocok").waitFor();
  await q.context().close();
});
await journey("All data downloads as one file without secrets", async () => {
  await p.goto(base + "/#settings");
  const download = p.waitForEvent("download");
  await p.locator("a.export").click();
  must(
    /^devanira-.*\.json$/.test((await download).suggestedFilename()),
    "Wrong name",
  );
  const text = await (await p.request.get(base + "/api/v1/export")).text();
  must(JSON.parse(text).tasks.length > 0, "Tasks are missing");
  must(!/sk-kilat-|p256dh/.test(text), "A secret was exported");
});
await journey("Health reports the database and worker", async () => {
  const h = await (await p.request.get(base + "/api/v1/health")).json();
  must(h.ok && h.db && h.worker, "Unhealthy: " + JSON.stringify(h));
});
await p.context().close();

// 2. Sweep: every page on every device.
await Promise.all(
  devices.map(async (d) => {
    const label = `${d.name} ${d.width}px ${d.theme} ${d.language}`;
    const page = await open(d, label);
    for (const name of pages) {
      const where = `${name} · ${label}`;
      await journey(where, async () => {
        await page.goto(base + "/#" + name);
        await page
          .locator(name === "home" ? ".today" : ".content h1")
          .first()
          .waitFor();
        await page.waitForTimeout(500);
        const wide = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        must(wide <= 1, `Scrolls sideways by ${wide}px`);
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        must(
          !violations.length,
          violations
            .map((v) => `${v.id}: ${v.nodes[0].target.join(" ")}`)
            .join("; "),
        );
      });
    }
    await page.context().close();
  }),
);
await browser.close();

mkdirSync("reports", { recursive: true });
writeFileSync(
  "reports/agent.json",
  JSON.stringify({ passed: passed.length, findings }, null, 2) + "\n",
);
for (const f of findings) console.log("FAIL", f.where, "→", f.problem);
console.log(
  `${findings.length ? "NO-GO" : "GO"}: ${passed.length} checks passed, ${findings.length} findings`,
);
process.exit(findings.length ? 1 : 0);
