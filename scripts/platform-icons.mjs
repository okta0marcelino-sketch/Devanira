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
    await output(launch + file, 72 * Number(file.match(/@(\d)x/)?.[1] ?? 1));
for (const [source, name] of [['mark','fox_foreground'],['mono','fox_mono']]) {
  const bg = {r:16,g:61,b:50,alpha:source==='mark'?1:0};
  await sharp('public/'+source+'.png').resize(280).extend({top:76,bottom:76,left:76,right:76,background:bg}).png().toFile(root+'drawable-nodpi/'+name+'.png')
}
await output(root+'drawable-nodpi/launch_fox.png',192)
await output('watch/Assets.xcassets/AppIcon.appiconset/WatchIcon.png',1024,false)
