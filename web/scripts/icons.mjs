// Draws the PNG icons from icon.svg with the browser used for the tests.
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const svg = await readFile("public/icons/icon.svg", "utf8");
const full = svg.replace(' rx="14"', "").replace('viewBox="0 0 64 64"', 'viewBox="0 0 64 64"').replace(/<path/, '<g transform="translate(9.6 9.6) scale(.7)"><path').replace("</svg>", "</g></svg>");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium" });
const page = await browser.newPage();
for (const [name, size, art] of [["192", 192, svg], ["512", 512, svg], ["maskable-512", 512, full], ["apple-180", 180, full]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`);
  await writeFile(`public/icons/${name}.png`, await page.screenshot({ omitBackground: true }));
}
await browser.close();
