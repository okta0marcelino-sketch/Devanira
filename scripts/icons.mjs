import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
const mark = readFileSync("public/mark.svg", "utf8");
const mono = mark
  .replace(/<rect[^>]+\/>/, "")
  .replace(/fill="#\w+"/g, 'fill="#103D32"');
writeFileSync("public/mono.svg", mono);
for (const name of ["mark", "mono", "fox"])
  await sharp("public/" + name + ".svg", { density: 500 })
    .resize(1024)
    .png()
    .toFile("public/" + name + ".png");
for (const size of [192, 512, 1024])
  await sharp(Buffer.from(mark.replace('rx="25"', 'rx="0"')), { density: 900 })
    .resize(size)
    .flatten({ background: "#103D32" })
    .png()
    .toFile("public/icon-" + size + ".png");
