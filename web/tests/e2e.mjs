// The whole product in a real browser: start tests/stack.sh first.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright-core";

const base = process.env.BASE ?? "http://127.0.0.1:3100";
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium" });
const context = await browser.newContext({ baseURL: base, locale: "en-GB", viewport: { width: 1280, height: 900 } });
context.setDefaultTimeout(15_000);
const page = await context.newPage();
const faults = [];
const listen = (p) => {
  p.on("pageerror", (e) => faults.push(`${p.url()} ${e.message}`));
  p.on("console", (m) => m.type() === "error" && !/status of (401|402|403|404|409|422)|ERR_INTERNET_DISCONNECTED/.test(m.text()) && faults.push(`${p.url()} ${m.text()}`));
};
listen(page);
let passed = 0;
async function step(name, run) {
  try {
    await run();
    passed++;
    console.log("ok   " + name);
  } catch (e) {
    console.log("FAIL " + name);
    await page.screenshot({ path: (shots ?? "/tmp") + "/failure.png", fullPage: true });
    console.log((await page.locator("body").innerText()).slice(0, 1500));
    await browser.close();
    throw e;
  }
}
const button = (name, p = page) => p.getByRole("button", { name, exact: true });
const field = (name, p = page) => p.getByLabel(name, { exact: true });
const see = (text, p = page) => p.getByText(text).first().waitFor();
const call = (path, body, method = "POST") => page.evaluate(async ([p, b, m]) => {
  const r = await fetch("/v1" + p, { method: m, headers: { "Content-Type": "application/json", "X-Workspace": localStorage.getItem("workspace") }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, data: await r.json() };
}, [path, body, method]);

const stamp = Date.now();
const email = `owner-${stamp}@example.com`;

await step("a visitor is sent to sign in", async () => {
  await page.goto("/pipeline");
  await page.waitForURL(/\/login\?next=%2Fpipeline/);
});
await step("register, confirm the address and describe the business", async () => {
  await page.getByRole("link", { name: "Create an account" }).click();
  await field("Your name").fill("Rani Pratama");
  await field("Work email address").fill(email);
  await field("Password").fill("a-long-password-1");
  await button("Create an account").click();
  await page.getByRole("link", { name: "Confirm the address here" }).click();
  await see("Tell us about your business");
  await page.getByLabel(/Start with the Lestari/).check();
  await field("What you do").fill("We build booking systems and dashboards for small and mid-sized companies.");
  await field("Time zone").selectOption("Asia/Jakarta");
  await button("Continue").click();
  await page.waitForURL("**/agents/new");
});
let campaign;
await step("activate a product from the Lestari catalog", async () => {
  await page.goto("/settings#products");
  const edits = page.getByRole("button", { name: /^Edit / });
  await edits.first().waitFor();
  const n = await edits.count();
  assert.ok(n > 5, `only ${n} products`);
  // Switching all of them on by hand proves nothing more than one does.
  await edits.first().click();
  await page.getByRole("checkbox", { name: /^Active/ }).check();
  await field("Lowest price").fill("15000000");
  await page.getByLabel(/This price is approved/).check();
  await button("Save").click();
  await see("from IDR 15,000,000");
  const { items } = (await call("/products", null, "GET")).data;
  for (const p of items.filter((x) => !x.active)) {
    const { id, ...body } = p;
    for (const k of ["created_at", "tenant_id"]) delete body[k];
    assert.equal((await call(`/products/${id}`, { ...body, active: true }, "PUT")).status, 200);
  }
});
await step("legal identity, draft mode and a campaign", async () => {
  await page.goto("/settings#business");
  await field("Legal name").fill("PT Lestari Informatika Indonesia");
  await field("Postal address").fill("Jalan Contoh 1, Jakarta");
  await button("Save").click();
  await see("Saved.");
  await page.goto("/settings#control");
  await page.getByRole("radio", { name: /^Draft/ }).check();
  await button("Save").first().click();
  await see("Saved.");
  await page.goto("/campaigns");
  await button("New campaign").first().click();
  await field("Name").fill("Demo campaign");
  await button("Create campaign").click();
  await page.waitForURL(/campaigns\/[0-9a-f-]+/);
  campaign = page.url();
  await button("Start campaign").click();
  await see("Running");
});
await step("the wizard creates an agent, and it runs through the real queue", async () => {
  await page.goto("/agents/new");
  await field("Name").fill("Demo agent");
  await button("Next").click();
  await page.getByRole("checkbox", { name: /Demo country/ }).waitFor();
  assert.ok(await page.getByRole("checkbox", { name: /Demo country/ }).isChecked());
  await button("Next").click();
  await field("Search industries").fill("hotel");
  await page.getByRole("checkbox").first().waitFor();
  await field("Search industries").fill("");
  // Choosing everything must work: this once stopped at 60 industries.
  for (const g of await page.locator("main details").all()) {
    await g.locator("summary").click();
    await g.getByRole("checkbox").first().check();
  }
  assert.ok(await page.locator("main details").first().getByRole("checkbox").nth(1).isDisabled());
  await page.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + "/wizard-everything.png" : "/dev/null", type: "png" });
  await button("Next").click();
  await field("Campaign for the drafts").selectOption({ label: "Demo campaign" });
  await button("Next").click();
  await see("Demo campaign");
  await button("Save only").click();
  await page.waitForURL(/agents\/[0-9a-f-]{36}/);
  await button("Activate").click();
  await see("Active. It runs every day");
  await button("Run now").click();
  await page.locator("main").getByText("Done", { exact: true }).first().waitFor({ timeout: 60_000 });
  // The daily schedule may run beside ours: wait for every run, not for the first.
  await page.waitForFunction(() => !/^(Waiting|Working)$/m.test(document.querySelector("main").innerText), null, { timeout: 60_000 });
});
await step("leads show score, evidence and unknowns", async () => {
  await page.goto("/discover");
  await page.locator("main li a").first().waitFor();
  assert.ok((await page.locator("main li").count()) >= 4);
  await page.locator("main li a").first().click();
  await see("What we know");
  await see("of 100");
  await see("Unknown");
});
await step("a draft is read, edited, approved and delivered to the sandbox", async () => {
  await page.goto("/campaigns");
  // The clinic is regulated and needs a review first; the hotel does not.
  await page.locator('a[href^="/review/"]', { hasText: "Rimba" }).click();
  await see("Why we write this");
  await see("Every rule allows it");
  await button("Edit").click();
  const body = field("Message");
  await body.fill((await body.inputValue()) + "\nThank you for reading.");
  await button("Save").click();
  await see("Saved. It needs approval again.");
  await button("Approve this text").click();
  await button("Send to the sandbox").click();
  await page.locator("main").getByText("Sent", { exact: true }).first().waitFor({ timeout: 40_000 });
});
await step("the reply arrives in the inbox and opens the pipeline", async () => {
  await page.getByRole("link", { name: /^Everything about/ }).click();
  await button("Answer as the company").click();
  await field("Message").fill("Hello, this is interesting. How much does it cost? Can we meet next week?");
  await button("Add the answer").click();
  await see("The answer is in the inbox.");
  await page.goto("/inbox");
  await page.locator("main li a").first().click();
  await see("Suggested answer");
  await button("Mark as handled").click();
  await see("Handled");
  await page.goto("/pipeline");
  await page.getByRole("button", { name: "Set a value" }).click();
  await field("Amount").fill("15000000");
  await button("Save").click();
  await see("IDR 15,000,000");
  await page.getByLabel(/^Stage of/).selectOption({ label: "Won" });
  await see(/moved to Won/);
  await page.goto("/customers");
  await see("Customer since");
});
await step("proposal and meeting from the company page", async () => {
  await page.goto("/customers");
  await page.locator("main h2 a").first().click();
  await button("Plan a meeting").click();
  await field("Date and time").fill("2030-01-10T10:00");
  await button("Save meeting").click();
  await see("Meeting saved.");
  await button("Prepare a proposal").click();
  await field("Valid until").fill("2030-02-01");
  await button("Save as draft").click();
  await see("Proposal saved as a draft.");
});
await step("the emergency stop blocks work and is shown everywhere", async () => {
  await page.goto("/settings#control");
  await button("Stop everything").click();
  await see("Everything is stopped. No agent works and no email leaves.");
  await page.goto("/agents");
  await page.locator('main a[href^="/agents/"]').first().click();
  assert.ok(await button("Run now").isDisabled());
  await button("Allow work again").first().click();
  await page.getByText("Everything is stopped. No agent works").waitFor({ state: "hidden" });
});
await step("real email cannot be turned on", async () => {
  await page.goto("/settings#email");
  await see("Some steps are not done.");
  assert.equal(await page.getByLabel("Type SEND REAL EMAIL to confirm").count(), 0);
  const r = await call("/workspace/live-email", { on: true, confirm: "SEND REAL EMAIL" });
  assert.equal(r.status, 409);
});
await step("seats are limited, and another account in Indonesian sees nothing of this one", async () => {
  assert.equal((await call("/members/invite", { email: `x-${stamp}@example.com`, role: "viewer" })).status, 402);
  const other = await browser.newContext({ baseURL: base, locale: "id-ID" });
  const p = await other.newPage();
  listen(p);
  await p.goto("/login");
  await see("Lupa kata sandi?", p);
  await p.goto("/register");
  await field("Nama Anda", p).fill("Budi");
  await field("Alamat email kerja", p).fill(`other-${stamp}@example.com`);
  await field("Kata sandi", p).fill("a-long-password-2");
  await button("Buat akun", p).click();
  await p.getByRole("link", { name: "Konfirmasi alamat di sini" }).click();
  await field("Nama bisnis", p).fill("Toko Budi");
  await button("Lanjut", p).click();
  await p.waitForURL("**/agents/new");
  await p.goto(new URL(page.url()).pathname);
  await p.goto(campaign);
  await p.getByRole("alert").waitFor();
  await p.goto("/discover");
  await see("Belum ada perusahaan", p);
  await other.close();
});
await step("offline shows a notice, and the offline page after a reload", async () => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.keys()).length > 0);
  await context.setOffline(true);
  await see(/You are offline/);
  await page.reload();
  await see("Nothing can be approved or sent until you are connected again.");
  const stored = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat());
  assert.ok(stored.length && !stored.some((u) => u.includes("/v1/")), stored.join());
  await context.setOffline(false);
});
await step("the keyboard reaches the content and dialogs", async () => {
  await page.goto("/discover");
  await page.locator("main li a").first().waitFor();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Skip to content");
  await button("Add companies").focus();
  await page.keyboard.press("Enter");
  await field("Company name").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" }).catch(() => {});
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Add companies");
});

await step("the platform owner connects AI and tests it", async () => {
  execFileSync("psql", ["-qh", process.env.TEST_PGHOST ?? "/home/pg", "-U", process.env.TEST_PGUSER ?? "root", "-d", "prospectra_e2e", "-c", `update users set is_admin = true where email = '${email}'`]);
  await page.goto("/admin");
  await field("Kilatin key").fill("sk-kilat-wrong");
  await button("Save").first().click();
  await button("Test the connection").click();
  await see(/Kilatin refused the key/);
  await field("Kilatin key").fill("sk-kilat-good");
  await button("Save").first().click();
  await page.getByPlaceholder("•••• good").waitFor();
  await button("Test the connection").click();
  await see("AI works.");
  await see(/^Dear Rimba/);
  assert.ok(!(await page.content()).includes("sk-kilat-good"));
});

await step("the platform owner saves, tests and removes a search key", async () => {
  // The real Brave is never reached with a real key, so the test must fail in words.
  await field("Brave key").fill("not-a-real-key-4321");
  await field("Searches per month, at most").fill("50");
  await button("Save").nth(1).click();
  await page.getByPlaceholder("•••• 4321").waitFor();
  await button("Test the search").click();
  await see("The test did not succeed.");
  await see(/^1 used this month/);
  await button("Remove the key").click();
  await page.getByPlaceholder("•••• 4321").waitFor({ state: "detached" });
});

const first = async (path, link) => { await page.goto(path); const a = page.locator(link).first(); await a.waitFor(); return a.getAttribute("href"); };
const screens = {
  home: "/", discover: "/discover", company: await first("/customers", "main h2 a"), agents: "/agents", wizard: "/agents/new", agent: await first("/agents", 'main li a[href^="/agents/"]'),
  campaigns: "/campaigns", campaign: new URL(campaign).pathname, review: await first("/campaigns", 'a[href^="/review/"]'), inbox: "/inbox", pipeline: "/pipeline", customers: "/customers", reports: "/reports", billing: "/billing",
  settings: "/settings#business", products: "/settings#products", email: "/settings#email", team: "/settings#team", control: "/settings#control", data: "/settings#data", privacy: "/privacy", platform: "/admin", you: "/you",
};
const state = await context.storageState();
const looks = [["phone", 390, 844, "light", "id"], ["narrow", 320, 640, "dark", "en"], ["tablet", 820, 1180, "light", "en"], ["desktop", 1440, 900, "dark", "id"], ["desktop-light", 1440, 900, "light", "en"]];
const problems = [];
await step(`${Object.keys(screens).length} screens in ${looks.length} sizes and themes: accessibility and overflow`, async () => {
  const workspace = await page.evaluate(() => localStorage.getItem("workspace"));
  const pages = Object.entries(screens);
  // Two halves per look at the same time.
  const jobs = looks.flatMap((l) => [[...l, pages.filter((_, i) => i % 2)], [...l, pages.filter((_, i) => !(i % 2))]]);
  await Promise.all(jobs.map(async ([look, width, height, theme, locale, mine]) => {
    const c = await browser.newContext({ baseURL: base, storageState: state, viewport: { width, height }, deviceScaleFactor: shots ? 2 : 1, reducedMotion: "reduce", serviceWorkers: "block" });
    await c.addCookies([{ name: "theme", value: theme, url: base }, { name: "locale", value: locale, url: base }]);
    await c.addInitScript((w) => location.protocol === "about:" || localStorage.setItem("workspace", w), workspace);
    const p = await c.newPage();
    listen(p);
    for (const [name, path] of mine) {
      await p.goto("about:blank");
      await p.goto(path);
      await p.waitForLoadState("networkidle");
      await p.locator("main .pulse").first().waitFor({ state: "detached" });
      if (await p.locator('main [role=alert]').count()) problems.push(`${look} ${name}: shows an error`);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 0) problems.push(`${look} ${name}: ${wide}px too wide`);
      const { violations } = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      for (const v of violations) problems.push(`${look} ${name}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target + " " + (n.any[0]?.message ?? "")).join(" | ")}`);
      if (shots) await p.screenshot({ path: `${shots}/${name}-${look}.png` });
    }
    await c.close();
  }));
  assert.deepEqual(problems, []);
});
await step("nothing was reported in the browser console", async () => assert.deepEqual([...new Set(faults)], []));
await browser.close();
console.log(`${passed} steps passed`);
