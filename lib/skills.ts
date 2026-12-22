import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
const run = promisify(execFile);
const xml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
const file = (name: string, mime: string, text: string | Buffer) => ({
  name,
  mime,
  body: Buffer.from(text),
});
export class Unsupported extends Error {}
export function classify(prompt: string) {
  const rules: Record<string, RegExp> = {
    recap:
      /\b(weekly recap|my week|week in review|wrapped|rekap mingguan|rekap minggu|jejak rubah)\b/i,
    brief:
      /\b(daily brief|briefing|brief me|morning brief|ringkasan harian|brifing|rangkuman hari ini)\b/i,
    video: /\b(video|clip)\b/i,
    poster: /\b(poster|flyer|banner)\b/i,
    website: /\b(landing page|website|halaman web)\b/i,
    checklist:
      /\b(checklist|to-do|packing list|daftar tugas|daftar periksa)\b/i,
    table: /\b(csv|table|tabel)\b/i,
    notes: /\b(notes|summari[sz]e|ringkas|catatan)\b/i,
  };
  return Object.keys(rules).find((key) => rules[key].test(prompt)) ?? "unknown";
}
function wrap(text: string, length: number) {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    if (word.length > length) throw new Unsupported("shorten");
    if (!lines.length || lines.at(-1)!.length + 1 + word.length > length)
      lines.push(word);
    else lines[lines.length - 1] += " " + word;
  }
  return lines;
}
function poster(title: string, footer: string, wide = false) {
  const rows = wrap(title, wide ? 22 : 16);
  if (rows.length > (wide ? 5 : 8) || footer.length > 44)
    throw new Unsupported("shorten");
  const [w, h] = wide ? [1280, 720] : [1080, 1350];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
 <rect width="100%" height="100%" fill="#194638"/><circle cx="${w}" cy="0" r="295" fill="#803347"/>
 <g transform="translate(58 34) scale(.8)"><path fill="#F7F6F2" d="M16 16H64A48 48 0 0 1 64 112H16V88H64A24 24 0 0 0 64 40H40V64H16Z"/><path fill="#D898A8" d="M16 72H40V88H16Z"/></g>
 <path d="M70 ${h - 135}H${w - 70}" stroke="#9CC3B0" stroke-width="2"/>
 <g font-family="DejaVu Serif" fill="#F7F6F2">
 ${rows.map((line, i) => `<text x="70" y="${h / 2 + (i - (rows.length - 1) / 2) * (wide ? 78 : 110)}" font-size="${wide ? 65 : 84}" textLength="${Math.min(w - 140, line.length * (wide ? 39 : 55))}" lengthAdjust="spacingAndGlyphs">${xml(line)}</text>`).join("")}
 <text x="70" y="${h - 65}" font-family="DejaVu Sans" font-size="30">${xml(footer)}</text></g></svg>`;
}
async function video(scenes: string[], signal: AbortSignal) {
  if (
    scenes.length > 5 ||
    scenes.some((s) => s.length > 70 || !/^[\x20-\x7e]+$/.test(s))
  )
    throw new Unsupported("videoLimit");
  const dir = await mkdtemp(join(tmpdir(), "devanira-"));
  const opts = { cwd: dir, signal, timeout: 60000, maxBuffer: 1024 * 1024 };
  const stamp = (t: number) =>
    new Date(Math.round(t * 1000))
      .toISOString()
      .slice(11, 23)
      .replace(".", ",");
  try {
    let time = 0,
      captions = "",
      manifest = "";
    for (const [i, line] of scenes.entries()) {
      await sharp(
        Buffer.from(poster(line, `${i + 1} / ${scenes.length}`, true)),
      )
        .png()
        .toFile(join(dir, "frame.png"));
      await writeFile(join(dir, "speech.txt"), line);
      await run(
        "ffmpeg",
        [
          "-nostdin",
          "-loglevel",
          "error",
          "-loop",
          "1",
          "-framerate",
          "24",
          "-i",
          "frame.png",
          "-f",
          "lavfi",
          "-i",
          "flite=textfile=speech.txt:voice=slt,apad=pad_dur=1",
          "-shortest",
          "-threads",
          "1",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          i + ".mp4",
        ],
        opts,
      );
      const duration = Number(
        (
          await run(
            "ffprobe",
            [
              "-v",
              "error",
              "-show_entries",
              "format=duration",
              "-of",
              "csv=p=0",
              i + ".mp4",
            ],
            opts,
          )
        ).stdout,
      );
      captions += `${i + 1}\n${stamp(time)} --> ${stamp(time + duration)}\n${line}\n\n`;
      time += duration;
      manifest += "file " + i + ".mp4\n";
    }
    await writeFile(join(dir, "list.txt"), manifest);
    await run(
      "ffmpeg",
      [
        "-nostdin",
        "-loglevel",
        "error",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        "list.txt",
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        "film.mp4",
      ],
      opts,
    );
    const report = JSON.parse(
      (
        await run(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-of",
            "json",
            "film.mp4",
          ],
          opts,
        )
      ).stdout,
    );
    if (
      !report.streams.some(
        (s: { width: number; height: number }) =>
          s.width === 1280 && s.height === 720,
      ) ||
      !report.streams.some(
        (s: { codec_type: string }) => s.codec_type === "audio",
      ) ||
      !(time > 0 && Math.abs(time - Number(report.format.duration)) < 0.5)
    )
      throw Error("Invalid video");
    return [
      file("film.mp4", "video/mp4", await readFile(join(dir, "film.mp4"))),
      file("captions.srt", "application/x-subrip", captions),
      file("storyboard.txt", "text/plain", scenes.join("\n")),
    ];
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
export async function render(
  kind: string,
  prompt: string,
  attachment: string | null,
  memory: string[],
  signal = new AbortController().signal,
) {
  const body = attachment?.trim() || prompt.replace(/^.{1,85}?:\s*/, "").trim();
  if (!body) throw new Unsupported("content");
  const lines = body
    .split(/[\n|]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!lines.length) throw new Unsupported("content");
  const [title, ...details] = lines;
  if (kind === "poster") {
    const art = poster(title, details.join(" · "));
    const { data, info } = await sharp(Buffer.from(art))
      .png()
      .toBuffer({ resolveWithObject: true });
    if (info.width !== 1080 || info.height !== 1350) throw Error("Dimensions");
    return [
      file("poster.png", "image/png", data),
      file("poster.svg", "image/svg+xml", art),
    ];
  }
  if (kind === "video") return video(lines, signal);
  if (kind === "website") {
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'"><title>${xml(title)}</title><style>body{margin:0;background:#F7F6F2;color:#194638;font:1.3rem/1.6 system-ui;overflow-wrap:anywhere}main{max-width:52rem;margin:12vh auto;padding:2rem;border-top:5px solid #803347}h1{font:clamp(2.4rem,8vw,6rem)/1.1 system-ui,sans-serif;letter-spacing:-.02em}</style><main><h1>${xml(title)}</h1>${details.map((s) => "<p>" + xml(s) + "</p>").join("")}</main></html>`;
    return [file("index.html", "text/html", html)];
  }
  if (kind === "table") {
    const rows = lines.map((x) => x.split(/[,\t]/).map((s) => s.trim()));
    if (
      rows.some(
        (row) =>
          row.length !== rows[0].length || row.some((x) => x.includes('"')),
      )
    )
      throw new Unsupported("tableLimit");
    const csv = rows
      .map((row) =>
        row
          .map((x) => '"' + (/^[=+@-]/.test(x) ? "'" : "") + x + '"')
          .join(","),
      )
      .join("\r\n");
    return [file("table.csv", "text/csv", "\uFEFF" + csv)];
  }
  const context = memory.length
    ? "\n\n## Context\n" + memory.map((s) => "- " + s).join("\n")
    : "";
  if (kind === "checklist") {
    const items = [
      ...new Set(
        body
          .split(/[,;\n|]+/)
          .map((x) => x.trim().replace(/^[-*] /, ""))
          .filter(Boolean),
      ),
    ];
    if (!items.length) throw new Unsupported("content");
    return [
      file(
        "checklist.md",
        "text/markdown",
        "# Checklist\n\n" +
          items.map((x) => "- [ ] " + x).join("\n") +
          context +
          "\n",
      ),
    ];
  }
  if (kind === "notes") {
    const sentences = body.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
    const words = (s: string) => s.toLowerCase().match(/[\p{L}\d]{4,}/gu) || [];
    const freq = new Map<string, number>();
    for (const word of words(body)) freq.set(word, (freq.get(word) || 0) + 1);
    const points = sentences
      .map((s, i) => ({
        s,
        i,
        rank:
          words(s).reduce((n, w) => n + freq.get(w)!, 0) / Math.sqrt(s.length),
      }))
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 5)
      .sort((a, b) => a.i - b.i);
    return [
      file(
        "notes.md",
        "text/markdown",
        "# Highlights\n\n" +
          points.map((p) => "- " + p.s).join("\n") +
          context +
          "\n",
      ),
    ];
  }
  throw new Unsupported("gateway");
}
