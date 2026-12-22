// Release test agent. It walks through Devanira the way a customer would, on a
// phone and a desktop, in both languages and themes, and fails the release on
// any broken journey, script error, sideways scrolling or accessibility issue.
//
// Run against a DISPOSABLE local workspace with the worker running:
//   BASE_URL=http://127.0.0.1:3111 CHROMIUM=/usr/bin/chromium npm run test:agent
import { migrate } from "../lib/db";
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
// Needs the database behind the site, to hold a cost without calling a model.
if (process.env.PGDATABASE)
  await journey("Reserved AI cost can be matched with the bill", async () => {
    const sql = await migrate();
    await sql`insert into ledger(owner,task,call,month,sku,reserved,created)
      select 'owner',id,gen_random_uuid(),date_trunc('month',now())::date,'demo/model',6300,now()-interval '1 hour'
      from tasks where owner='owner' and state='completed' limit 2`;
    await sql.end();
    await p.goto(base + "/#usage");
    await p.reload();
    await p.getByRole("button", { name: "Cocokkan 2 permintaan" }).click();
    if (process.env.HOLDS_SHOT)
      await p.screenshot({ path: process.env.HOLDS_SHOT, fullPage: true });
    await p.locator("[name=billed]").fill("9");
    await p.getByRole("button", { name: "Catat biaya" }).click();
    await p.getByRole("alert").filter({ hasText: "lebih besar" }).waitFor();
    p.once("dialog", (d) => void d.accept());
    await p.locator("[name=billed]").fill("0,005");
    await p.getByRole("button", { name: "Catat biaya" }).click();
    await p.getByText("Biaya sudah dicatat.").waitFor();
    const usage = await (await p.request.get(base + "/api/v1/usage")).json();
    must(
      usage.spent === 5000 && usage.held === 0,
      "Unexpected usage " + JSON.stringify(usage),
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
await journey(
  "Search everywhere opens a result with the keyboard",
  async () => {
    await p.goto(base + "/#home");
    await p.locator(".composer").waitFor();
    await p.keyboard.press("Control+k");
    const box = p.locator(".palette input");
    await box.fill("undang tamu");
    await p
      .locator(".palette [role=option] small", { hasText: /^Tugas$/ })
      .first()
      .waitFor();
    await p.keyboard.press("Enter");
    await p.locator(".detail h1", { hasText: /undang tamu/i }).waitFor();
  },
);
await journey(
  "A Word file is read on the device and exported again",
  async () => {
    const { convert } = await import("../lib/documents");
    const file = await convert(
      {
        name: "menu.md",
        mime: "text/markdown",
        body: Buffer.from("Nasi kuning\n\nAyam bakar"),
      },
      "docx",
    );
    await p.goto(base + "/#home");
    await p.locator(".composer input[type=file]").setInputFiles({
      name: file.name,
      mimeType: file.mime,
      buffer: file.body,
    });
    await p.locator(".composer .chip", { hasText: "menu.docx" }).waitFor();
    await p.locator(".composer textarea").fill("Checklist: dari lampiran");
    await p.locator(".composer .send").click();
    await p.locator(".detail > .status.completed").waitFor();
    await p.locator(".detail .markdown", { hasText: "Ayam bakar" }).waitFor();
    for (const [name, ext] of [
      ["Word", "docx"],
      ["PDF", "pdf"],
      ["PowerPoint", "pptx"],
    ]) {
      const saved = p.waitForEvent("download");
      await p.getByRole("button", { name, exact: true }).click();
      must((await saved).suggestedFilename().endsWith("." + ext), name);
    }
  },
);
await journey(
  "A memory can be corrected, deleted and brought back",
  async () => {
    await p.goto(base + "/#settings");
    const form = p.locator("form", { has: p.locator("input[name=note]") });
    await form.locator("input[name=note]").fill("Tutup hari Senin");
    await form.locator("button.primary").click();
    const row = p.locator(".row", { hasText: "Tutup hari Senin" });
    await row.getByRole("button", { name: "Ubah" }).click();
    await p.locator("input[name=note]").last().fill("Tutup hari Selasa");
    await p.getByRole("button", { name: "Simpan", exact: true }).last().click();
    const changed = p.locator(".row", { hasText: "Tutup hari Selasa" });
    await changed.waitFor();
    p.once("dialog", (d) => d.accept());
    await changed.getByRole("button", { name: "Hapus" }).click();
    await changed.waitFor({ state: "detached" });
    await p.getByRole("button", { name: "Batalkan" }).click();
    await changed.waitFor();
  },
);
await journey("A finished task can be deleted with its files", async () => {
  await newTask(p, "Checklist: hapus saya");
  const id = new URL(p.url()).hash.split("/")[1];
  p.once("dialog", (d) => d.accept());
  await p.getByRole("button", { name: "Hapus tugas dan hasilnya" }).click();
  await p.locator(".detail").waitFor({ state: "detached" });
  const r = await p.request.get(base + "/api/v1/tasks/" + id);
  must(r.status() === 404, "The task is still there");
});
await journey("Two-step verification turns on and off", async () => {
  await p.goto(base + "/#settings");
  await p.getByRole("button", { name: "Siapkan" }).click();
  await p.locator("img.qr").waitFor();
  const secret = (await p.locator("form code").first().innerText()).replace(
    /\s/g,
    "",
  );
  const { totp } = await import("../lib/auth");
  const bits = [...secret]
    .map((c) =>
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
        .indexOf(c)
        .toString(2)
        .padStart(5, "0"),
    )
    .join("");
  const raw = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  await p
    .locator("input[name=code]")
    .fill(totp(raw, Math.floor(Date.now() / 30000)));
  await p.getByRole("button", { name: "Aktifkan", exact: true }).click();
  const codes = (await p.locator("pre.codes").innerText()).split("\n");
  must(codes.length === 8, "Expected eight recovery codes");
  await p.getByRole("button", { name: "Sudah saya simpan" }).click();
  await p.getByText("Matikan verifikasi dua langkah").first().click();
  await p.locator("input[name=code]").fill(codes[0]);
  await p.locator("details form button", { hasText: "Matikan" }).click();
  await p.getByText("Verifikasi dua langkah belum aktif.").waitFor();
});
await journey(
  "Simple view hides the building pages and keeps them reachable",
  async () => {
    const q = await open({ ...phone, width: 1280 }, "simple view");
    await q.goto(base + "/#settings");
    await q.locator("select[name=view]").selectOption("simple");
    must(
      (await q.locator("aside nav button").count()) === 5,
      "Expected five pages",
    );
    await q.goto(base + "/#projects");
    await q.locator(".content h1", { hasText: "Proyek" }).waitFor();
    await q.context().close();
  },
);
await journey("The public pages and sign-in page are accessible", async () => {
  const q = await open(phone, "public pages");
  await q.route("**/api/v1/workspace", (r) =>
    r.fulfill({ status: 401, contentType: "application/json", body: "{}" }),
  );
  for (const path of ["/", "/privacy", "/terms", "/changelog", "/status"]) {
    await q.goto(base + path);
    await q.locator(path === "/" ? "input[name=key]" : "article h1").waitFor();
    const { violations } = await new AxeBuilder({ page: q })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    must(
      !violations.length,
      path + " " + violations.map((v) => v.id + " " + v.nodes[0].target).join(),
    );
    must(
      await q.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      path + " scrolls sideways",
    );
  }
  await q.context().close();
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
