// Builds every web brand asset from one geometry. Run through: npm run brand
//
// Continuum D sits on an 8-unit grid inside a 128-unit square, so at 16 px each
// grid step is exactly one pixel. The bar is the next step of the line.
import sharp from "sharp";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const { light, dark } = JSON.parse(readFileSync("design/tokens.json", "utf8"));
const word = JSON.parse(readFileSync("design/wordmark.json", "utf8"));
const body =
  "M16 16H64A48 48 0 0 1 64 112H16V88H64A24 24 0 0 0 64 40H40V64H16Z";
const green = "#" + light.primary,
  maroon = "#" + light.maroon,
  ivory = "#" + light.canvas,
  rose = "#" + dark.maroon;
const symbol = (ink, bar) =>
  `<path fill="${ink}" d="${body}"/><path fill="${bar}" d="M16 72H40V88H16Z"/>`;
const svg = (w, h, inner, label = "Devanira") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${inner}</svg>\n`;
// The wordmark at a scale where its x-height is given in units.
const letters = (ink, bar, x, y, scale) => {
  const b = word.bar,
    h = b.width * 0.8;
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path fill="${ink}" d="${word.path}"/><path fill="${bar}" d="M${b.x} ${-word.ascender}h${b.width}v${h}h-${b.width}Z"/></g>`;
};
const wide = (scale) => (word.width - word.left) * scale;

mkdirSync("public/brand", { recursive: true });
const write = (name, data) => writeFileSync("public/" + name, data);
// Clear space around every lockup is 16 units, two grid steps.
const horizontal = (ink, bar) =>
  svg(
    Math.ceil(132 + wide(0.048) + 16),
    128,
    symbol(ink, bar) + letters(ink, bar, 132 - word.left * 0.048, 94, 0.048),
  );
const vertical = (ink, bar) => {
  const w = Math.ceil(wide(0.036) + 32);
  return svg(
    w,
    204,
    `<g transform="translate(${(w - 128) / 2} 0)">${symbol(ink, bar)}</g>` +
      letters(ink, bar, 16 - word.left * 0.036, 188, 0.036),
  );
};
for (const [name, ink, bar] of [
  ["light", green, maroon],
  ["dark", ivory, rose],
  ["mono-black", "#000000", "#000000"],
  ["mono-white", "#FFFFFF", "#FFFFFF"],
]) {
  write(`brand/symbol-${name}.svg`, svg(128, 128, symbol(ink, bar)));
  write(`brand/horizontal-${name}.svg`, horizontal(ink, bar));
  write(`brand/vertical-${name}.svg`, vertical(ink, bar));
  write(
    `brand/wordmark-${name}.svg`,
    svg(
      Math.ceil(wide(0.1) + 8),
      Math.ceil(word.ascender * 0.1 + 12),
      letters(ink, bar, 4 - word.left * 0.1, word.ascender * 0.1 + 4, 0.1),
    ),
  );
}
// The browser picks the ink for its own light or dark tab bar.
const adaptive = `<style>.i{fill:${green}}.b{fill:${maroon}}@media(prefers-color-scheme:dark){.i{fill:${ivory}}.b{fill:${rose}}}</style><path class="i" d="${body}"/><path class="b" d="M16 72H40V88H16Z"/>`;
write("favicon.svg", svg(128, 128, adaptive));
// Icon tile: `inset` is the share of the tile the symbol's 96 units cover.
const tile = (cover, { bg = ivory, ink = green, bar = maroon, r = 0 } = {}) => {
  const s = (cover * 128) / 96,
    o = 64 - 64 * s;
  return svg(
    128,
    128,
    (bg ? `<rect width="128" height="128" rx="${r}" fill="${bg}"/>` : "") +
      `<g transform="translate(${o} ${o}) scale(${s})">${symbol(ink, bar)}</g>`,
  );
};
write("mark.svg", tile(0.56, { r: 28 }));
write("mono.svg", tile(0.75, { bg: "", ink: "#FFFFFF", bar: "#FFFFFF" }));
const png = (source, size, file) =>
  sharp(Buffer.from(source), { density: Math.min(2400, (72 * size) / 100) })
    .resize(size, size)
    .png()
    .toFile("public/" + file);
await png(tile(0.56, { r: 28 }), 1024, "mark.png");
await png(
  tile(0.75, { bg: "", ink: "#FFFFFF", bar: "#FFFFFF" }),
  1024,
  "mono.png",
);
await sharp("public/fox.svg", { density: 500 })
  .resize(1024)
  .png()
  .toFile("public/fox.png");
for (const size of [180, 192, 512, 1024])
  await png(tile(0.56), size, `icon-${size}.png`);
// Android masks keep only the middle 80 percent.
await png(tile(0.46), 512, "icon-maskable-512.png");
await png(tile(0.5), 1024, "brand/social-profile.png");
await png(
  tile(0.5, { bg: green, ink: ivory, bar: rose }),
  1024,
  "brand/social-profile-green.png",
);
// Foreground, monochrome and splash layers for the native apps.
await png(tile(0.75, { bg: "" }), 1024, "brand/symbol-light.png");
await png(
  tile(0.75, { bg: "", ink: ivory, bar: rose }),
  1024,
  "brand/symbol-dark.png",
);

const og = svg(
  1200,
  630,
  `<rect width="1200" height="630" fill="${ivory}"/><g transform="translate(96 176) scale(1.55)">${symbol(green, maroon)}</g>` +
    letters(green, maroon, 322, 322, 0.085) +
    `<rect x="122" y="452" width="956" height="2" fill="#${light.border}"/>`,
  "Devanira. Intelligence that works.",
);
const tagline = await sharp({
  text: {
    text: `<span foreground="#${light.muted}">Intelligence that works.</span>`,
    font: "Manrope 30",
    fontfile: "mobile/assets/Manrope.ttf",
    rgba: true,
    dpi: 96,
  },
})
  .png()
  .toBuffer();
await sharp(Buffer.from(og))
  .composite([{ input: tagline, left: 122, top: 490 }])
  .png()
  .toFile("public/og.png");

// favicon.ico and the Windows icon: PNG images inside an ICO container.
const ico = async (sizes, source, file) => {
  const images = await Promise.all(
    sizes.map((s) =>
      sharp(Buffer.from(source(s)), { density: 300 })
        .resize(s, s)
        .png()
        .toBuffer(),
    ),
  );
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  images.forEach((image, i) => {
    const at = 6 + 16 * i;
    head[at] = head[at + 1] = sizes[i] % 256;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(image.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += image.length;
  });
  writeFileSync(file, Buffer.concat([head, ...images]));
};
await ico(
  [16, 32, 48],
  () => svg(128, 128, symbol(green, maroon)),
  "public/favicon.ico",
);
await ico(
  [16, 32, 48, 256],
  () => tile(0.6, { r: 24 }),
  "mobile/windows/runner/resources/app_icon.ico",
);
