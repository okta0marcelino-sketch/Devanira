import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const origin = process.env.BASE_URL || "http://127.0.0.1:3111";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  timeout: 240000,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000);
  await page.goto(origin);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await page.getByText("Plan a checklist").click();
  const input = page.locator(".composer textarea");
  assert.match(await input.inputValue(), /Checklist/);
  await page.keyboard.press("Tab");
  assert.equal(
    await page.evaluate(() =>
      document.activeElement?.getAttribute("aria-label"),
    ),
    "Attach a text file",
  );
  await page.getByRole("button", { name: "More" }).click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog")?.open);
  await page.evaluate(() => {
    localStorage.setItem("language", "id");
    localStorage.setItem("dir", "rtl");
  });
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForFunction(() =>
    document.querySelector("textarea")?.value.includes("Confirm"),
  );
  await page.waitForSelector(".notice[role=alert]");
  await ctx.setOffline(false);
  await page.waitForSelector(".notice[role=alert]", { state: "hidden" });
  await page.addStyleTag({ content: "html{font-size:200%!important}" });
  await page.screenshot({
    path: "reports/keyboard-scaled.png",
    fullPage: true,
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  console.log(
    "PASS keyboard tab and Escape, offline reload, text draft, reconnect, 200% RTL",
  );
} finally {
  await browser.close();
}
