import { readFileSync, readdirSync, existsSync } from "node:fs";
import sharp from "sharp";
const output = async (file, size, alpha = true) => {
  let img = sharp("public/" + (alpha ? "mark" : "icon-1024") + ".png").resize(
    size,
  );
  if (!alpha) img = img.removeAlpha();
  await img.png().toFile(file);
};
for (const platform of ["ios", "macos"]) {
  const dir =
    "mobile/" + platform + "/Runner/Assets.xcassets/AppIcon.appiconset/";
  if (!existsSync(dir)) continue;
  const listing = JSON.parse(readFileSync(dir + "Contents.json", "utf8"));
  for (const item of listing.images) {
    if (item.filename)
      await output(
        dir + item.filename,
        Number(item.size.split("x")[0]) * Number(item.scale?.[0] ?? 1),
        platform === "macos",
      );
  }
}
const root = "mobile/android/app/src/main/res/";
for (const name of readdirSync(root).filter((x) => x.startsWith("mipmap-"))) {
  const path = root + name + "/ic_launcher.png";
  if (existsSync(path))
    await output(path, (await sharp(path).metadata()).width);
}
const launch = "mobile/ios/Runner/Assets.xcassets/LaunchImage.imageset/";
if (existsSync(launch))
  for (const file of readdirSync(launch).filter((x) => x.endsWith(".png")))
    await sharp("public/brand/symbol-light.png")
      .resize(96 * Number(file.match(/@(\d)x/)?.[1] ?? 1))
      .png()
      .toFile(launch + file);
// Adaptive icon layers: 108 dp canvas whose middle 66 dp is always visible.
for (const [source, name] of [
  ["brand/symbol-light", "continuum_foreground"],
  ["mono", "continuum_mono"],
])
  await sharp("public/" + source + ".png")
    .resize(212)
    .extend({
      top: 110,
      bottom: 110,
      left: 110,
      right: 110,
      background: "#0000",
    })
    .png()
    .toFile(root + "drawable-nodpi/" + name + ".png");
await sharp("public/mono.png")
  .resize(96)
  .png()
  .toFile(root + "drawable-nodpi/ic_notification.png");
await sharp("public/brand/symbol-light.png")
  .resize(288)
  .png()
  .toFile(root + "drawable-nodpi/launch_mark.png");
if (existsSync(root + "drawable-night-nodpi"))
  await sharp("public/brand/symbol-dark.png")
    .resize(288)
    .png()
    .toFile(root + "drawable-night-nodpi/launch_mark.png");
await sharp("public/brand/symbol-light.png")
  .resize(512)
  .png()
  .toFile("mobile/assets/mark.png");
await output(
  "watch/Assets.xcassets/AppIcon.appiconset/WatchIcon.png",
  1024,
  false,
);
