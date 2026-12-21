import { chromium } from "playwright-core";
import { strict as assert } from "node:assert";
import { mkdir, writeFile } from "node:fs/promises";
import { AxeBuilder } from "@axe-core/playwright";
const base = process.env.BASE_URL || "http://127.0.0.1:3100";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  timeout: 240000,
  args: ["--disable-dev-shm-usage", "--no-sandbox"],
});
try {
  const context = await browser.newContext({
    colorScheme: "light",
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(180000);
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 350));
  });
  await mkdir("reports", { recursive: true });
  await page.goto(base, { timeout: 480000 });
  await page.waitForSelector(".composer");
  await page
    .waitForResponse((r) => r.url().includes("/api/v1/workspace"), {
      timeout: 20000,
    })
    .catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  const axe = [];
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.waitForFunction(
      (s) => document.documentElement.dataset.theme === s,
      scheme,
    );
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: width >= 768 ? 900 : 844 });
      await page.screenshot({
        path: "reports/" + scheme + width + ".png",
        fullPage: true,
        animations: "disabled",
      });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      console.log(scheme, width);
    }
    if (!process.env.SKIP_AXE) {
      const result = await new AxeBuilder({ page: page as never })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      axe.push(
        result.violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
      );
    }
  }
  await writeFile("reports/axe.json", JSON.stringify(axe));
  const draft = page.locator(".composer textarea");
  await page.getByText("Plan a checklist").click();
  const text = await draft.inputValue();
  assert.match(text, /Confirm the venue/);
  await page.reload();
  await page.waitForFunction(() =>
    document.querySelector("textarea")?.value.includes("Confirm"),
  );
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole("button", { name: "Start task" }).click();
  await page.locator(".content > .status.completed").waitFor();
  // Markdown results render as a checklist, not raw text.
  await page
    .locator(".markdown li.check")
    .filter({ hasText: "Invite speakers" })
    .first()
    .waitFor();
  assert.equal(
    await page.locator(".markdown li.check input[type=checkbox]").count(),
    4,
  );
  const download = page.waitForEvent("download");
  await page.locator("a[download]").first().click();
  assert.equal((await download).suggestedFilename(), "checklist.md");
  await page.getByText("Revise", { exact: true }).click();
  assert.equal(await draft.inputValue(), text);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator(".content select").nth(1).selectOption("id");
  await page.locator(".content select").nth(2).selectOption("rtl");
  await page.locator("aside nav button").first().click();
  await page.locator("h1").filter({ hasText: "Apa yang" }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addStyleTag({ content: "html{font-size:200%!important}" });
  await page.screenshot({ path: "reports/scaled.png", fullPage: true });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  assert.deepEqual(errors, []);
  console.log("Browser flow passed", JSON.stringify(axe));
  assert.equal(axe.flat().length, 0);
} finally {
  await browser.close();
}
