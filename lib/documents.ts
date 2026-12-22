// Turns a finished text result into Word, PDF, PowerPoint or Excel. Everything
// is built on this server from the stored text: no network, no AI, no cost.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { Problem } from "./tasks";

export const formats = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;
export type Format = keyof typeof formats;
type Run = { text: string; bold?: boolean; code?: boolean };
export type Block =
  | { type: "heading"; level: number; runs: Run[] }
  | { type: "text"; runs: Run[] }
  | { type: "item"; mark: string; runs: Run[] }
  | { type: "code"; text: string }
  | { type: "table"; rows: string[][] };

const unescape = (s: string) => s.replace(/\\([\\`*_[\]<>#|])/g, "$1");
function runs(text: string): Run[] {
  const out: Run[] = [];
  let last = 0;
  for (const m of text.matchAll(/\*\*([^*]+)\*\*|`([^`]+)`/g)) {
    if (m.index > last) out.push({ text: unescape(text.slice(last, m.index)) });
    out.push(
      m[1] ? { text: unescape(m[1]), bold: true } : { text: m[2], code: true },
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: unescape(text.slice(last)) });
  return out;
}
const plain = (r: Run[]) => r.map((x) => x.text).join("");
export function parse(source: string): Block[] {
  const lines = source
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "")
    .split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "text", runs: runs(para.join(" ")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      flush();
      const code = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i]))
        code.push(lines[i]);
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    const task = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/);
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    const number = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      const rows = [];
      for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++)
        if (!/^[\s|:-]+$/.test(lines[i]))
          rows.push(
            lines[i]
              .trim()
              .slice(1, -1)
              .split(/(?<!\\)\|/)
              .map((c) => plain(runs(c.trim()))),
          );
      i--;
      if (rows.length) blocks.push({ type: "table", rows });
    } else if (heading) {
      flush();
      blocks.push({
        type: "heading",
        level: Math.min(3, heading[1].length),
        runs: runs(heading[2]),
      });
    } else if (task || bullet || number) {
      flush();
      blocks.push({
        type: "item",
        mark: task
          ? task[1] === " "
            ? "☐"
            : "☑"
          : number
            ? number[1] + "."
            : "•",
        runs: runs(task ? task[2] : bullet ? bullet[1] : number![2]),
      });
    } else if (!line.trim() || /^\s*([-*_])\1{2,}\s*$/.test(line)) flush();
    else para.push(line.trim());
  }
  flush();
  return blocks;
}
export function csv(text: string) {
  const rows: string[][] = [[]];
  let cell = "",
    quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') cell += src[++i];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === "," || c === "\n") {
      rows.at(-1)!.push(cell);
      cell = "";
      if (c === "\n") rows.push([]);
    } else if (c !== "\r") cell += c;
  }
  rows.at(-1)!.push(cell);
  // The apostrophe that guards CSV files against formulas is not needed in a typed file.
  return rows
    .filter((r) => r.length > 1 || r[0])
    .map((r) => r.map((v) => v.replace(/^'(?=[=+@-])/, "")));
}

// ---- Excel ----

const xml = (s: string) =>
  s
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const column = (n: number): string =>
  (n >= 26 ? column(Math.floor(n / 26) - 1) : "") +
  String.fromCharCode(65 + (n % 26));
const numeric = (s: string) => /^-?\d{1,15}(\.\d+)?$/.test(s.trim());
// Numbers that name something, such as a year or an order number, have no total.
const label =
  /^(no|nomor|id|kode|code|tahun|year|telp|telepon|phone|hp|nik|sku|tanggal|date)\b/i;
function sheet(rows: string[][]) {
  const width = Math.max(...rows.map((r) => r.length));
  const cell = (v: string, r: number, c: number) => {
    const at = column(c) + (r + 1);
    if (r && numeric(v)) return `<c r="${at}" s="2"><v>${Number(v)}</v></c>`;
    return `<c r="${at}" t="inlineStr" s="${r ? 3 : 1}"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const body = rows.map(
    (r, i) =>
      `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join("")}</row>`,
  );
  const sums = Array.from({ length: width }, (_, c) => {
    const values = rows.slice(1).map((r) => r[c] ?? "");
    return (
      values.length > 1 &&
      values.every(numeric) &&
      !label.test(rows[0][c] ?? "")
    );
  });
  if (sums.some(Boolean) && !sums[0]) {
    const n = rows.length + 1;
    body.push(
      `<row r="${n}"><c r="A${n}" t="inlineStr" s="1"><is><t>Total</t></is></c>${sums
        .map((on, c) => {
          if (!on) return "";
          const total = rows.slice(1).reduce((a, r) => a + Number(r[c]), 0);
          return `<c r="${column(c)}${n}" s="4"><f>SUM(${column(c)}2:${column(c)}${n - 1})</f><v>${total}</v></c>`;
        })
        .join("")}</row>`,
    );
  }
  const cols = Array.from({ length: width }, (_, c) => {
    const longest = Math.max(...rows.map((r) => (r[c] ?? "").length));
    return `<col min="${c + 1}" max="${c + 1}" width="${Math.min(60, Math.max(10, longest + 3))}" customWidth="1"/>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols.join("")}</cols><sheetData>${body.join("")}</sheetData></worksheet>`;
}
export function xlsx(tables: string[][][]) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const files: Record<string, string> = {
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tables.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${head}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${tables.map((_, i) => `<sheet name="${tables.length > 1 ? "Tabel " + (i + 1) : "Data"}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    "xl/_rels/workbook.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${tables.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${tables.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${head}<styleSheet xmlns="${main}"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF194638"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="0"/><xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf fontId="2" numFmtId="0" applyFont="1"/></cellXfs></styleSheet>`,
  };
  tables.forEach(
    (t, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheet(t)),
  );
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([k, v]) => [k, strToU8(v)]),
      ),
    ),
  );
}

// ---- Word ----

async function docx(blocks: Block[]) {
  const d = await import("docx");
  const text = (list: Run[]) =>
    list.map(
      (r) =>
        new d.TextRun({
          text: r.text,
          bold: r.bold,
          ...(r.code ? { font: "Consolas" } : {}),
        }),
    );
  const levels = [
    d.HeadingLevel.TITLE,
    d.HeadingLevel.HEADING_1,
    d.HeadingLevel.HEADING_2,
  ];
  const line = { style: d.BorderStyle.SINGLE, size: 4, color: "C9CCC8" };
  const children = blocks.flatMap((b) => {
    if (b.type === "heading")
      return [
        new d.Paragraph({
          heading: levels[b.level - 1],
          children: text(b.runs),
        }),
      ];
    if (b.type === "item")
      return [
        b.mark === "•"
          ? new d.Paragraph({ bullet: { level: 0 }, children: text(b.runs) })
          : new d.Paragraph({
              indent: { left: 420, hanging: 420 },
              children: [new d.TextRun(b.mark + "\t"), ...text(b.runs)],
              tabStops: [{ type: d.TabStopType.LEFT, position: 420 }],
            }),
      ];
    if (b.type === "code")
      return b.text.split("\n").map(
        (s) =>
          new d.Paragraph({
            spacing: { after: 0 },
            children: [new d.TextRun({ text: s, font: "Consolas", size: 19 })],
          }),
      );
    if (b.type === "table") {
      const width = Math.max(...b.rows.map((r) => r.length));
      return [
        new d.Table({
          width: { size: 100, type: d.WidthType.PERCENTAGE },
          borders: {
            top: line,
            bottom: line,
            left: line,
            right: line,
            insideHorizontal: line,
            insideVertical: line,
          },
          rows: b.rows.map(
            (r, i) =>
              new d.TableRow({
                tableHeader: !i,
                children: Array.from(
                  { length: width },
                  (_, c) =>
                    new d.TableCell({
                      margins: { top: 60, bottom: 60, left: 100, right: 100 },
                      children: [
                        new d.Paragraph({
                          spacing: { after: 0 },
                          children: [
                            new d.TextRun({ text: r[c] ?? "", bold: !i }),
                          ],
                        }),
                      ],
                    }),
                ),
              }),
          ),
        }),
        new d.Paragraph(""),
      ];
    }
    return [new d.Paragraph({ children: text(b.runs) })];
  });
  const head = (size: number, before: number) => ({
    run: { size, bold: true, color: "194638", font: "Calibri" },
    paragraph: { spacing: { before, after: 120 } },
  });
  return d.Packer.toBuffer(
    new d.Document({
      creator: "Devanira",
      styles: {
        default: {
          document: {
            run: { font: "Calibri", size: 22 },
            paragraph: { spacing: { after: 140, line: 276 } },
          },
          title: head(40, 0),
          heading1: head(28, 280),
          heading2: head(24, 200),
        },
      },
      sections: [{ children }],
    }),
  );
}

// ---- PDF ----

const fallback = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
async function pdf(blocks: Block[], title: string) {
  const { default: PDFDocument } = await import("pdfkit");
  const { create } = await import("fontkit");
  const load = (f: string) =>
    readFileSync(join(process.cwd(), "assets/fonts", f));
  const files: Record<string, Buffer> = {
    regular: load("Inter-Regular.ttf"),
    bold: load("Inter-Bold.ttf"),
    code: load("JetBrainsMono-Regular.ttf"),
  };
  if (existsSync(fallback)) files.other = readFileSync(fallback);
  const covers = Object.fromEntries(
    Object.entries(files).map(([k, v]) => {
      const font = create(v) as { hasGlyphForCodePoint(n: number): boolean };
      return [k, (c: string) => font.hasGlyphForCodePoint(c.codePointAt(0)!)];
    }),
  );
  // Split text where Inter has no letter and the wide-coverage font does.
  const split = (text: string, font: string) => {
    const out: { font: string; text: string }[] = [];
    for (const c of text.replace(/[\u200d\ufe0e\ufe0f\t]/g, (x) =>
      x === "\t" ? "  " : "",
    )) {
      const use =
        /\s/.test(c) || covers[font](c)
          ? font
          : covers.other?.(c)
            ? "other"
            : "";
      // Emoji have no outline here and are left out; letters must never vanish.
      if (!use) {
        if (/\p{Extended_Pictographic}|\p{Emoji_Component}/u.test(c)) continue;
        throw new Problem("Use Word for this language", 422);
      }
      if (/\s/.test(c) && out.length) out.at(-1)!.text += c;
      else if (out.at(-1)?.font === use) out.at(-1)!.text += c;
      else out.push({ font: use, text: c });
    }
    return out;
  };
  // Complex scripts need shaping this renderer does not do.
  const all = JSON.stringify(blocks);
  if (/[\u0590-\u08ff\u0900-\u0dff\u0e00-\u0eff]/.test(all))
    throw new Problem("Use Word for this language", 422);
  const doc = new PDFDocument({
    size: "A4",
    margin: 56,
    bufferPages: true,
    info: { Title: title, Creator: "Devanira" },
  });
  for (const [k, v] of Object.entries(files)) doc.registerFont(k, v);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const ended = new Promise<Buffer>((done) =>
    doc.on("end", () => done(Buffer.concat(chunks))),
  );
  const left = 56,
    width = doc.page.width - 112;
  const room = (h: number) => {
    if (doc.y + h > doc.page.height - 64) doc.addPage();
  };
  const write = (
    list: Run[],
    size: number,
    x: number,
    w: number,
    bold = false,
  ) => {
    const parts = list.flatMap((r) =>
      split(r.text, r.code ? "code" : r.bold || bold ? "bold" : "regular"),
    );
    if (!parts.length) return;
    parts.forEach((p, i) => {
      doc.font(p.font).fontSize(size);
      const options = {
        width: w,
        lineGap: 3.5,
        continued: i < parts.length - 1,
      };
      if (i) doc.text(p.text, options);
      else doc.text(p.text, x, doc.y, options);
    });
  };
  for (const b of blocks) {
    doc.fillColor("#191D1A");
    if (b.type === "heading") {
      const size = [22, 15, 12.5][b.level - 1];
      room(size * 3);
      if (doc.y > 60) doc.y += [10, 12, 8][b.level - 1];
      doc.fillColor("#194638");
      write(b.runs, size, left, width, true);
      doc.y += 5;
    } else if (b.type === "item") {
      room(20);
      const y = doc.y;
      const mark = split(b.mark, "regular")[0];
      if (mark)
        doc
          .font(mark.font)
          .fontSize(10.5)
          .text(mark.text, left + 2, y);
      doc.y = y;
      write(b.runs, 10.5, left + 22, width - 22);
      doc.y += 3;
    } else if (b.type === "code") {
      doc.fillColor("#3A423C");
      for (const s of b.text.split("\n")) {
        room(14);
        write([{ text: s || " ", code: true }], 9, left + 8, width - 8);
      }
      doc.y += 6;
    } else if (b.type === "table") {
      const n = Math.max(...b.rows.map((r) => r.length));
      const w = width / n;
      b.rows.forEach((r, i) => {
        const cells = Array.from({ length: n }, (_, c) =>
          split(r[c] ?? "", i ? "regular" : "bold"),
        );
        const h =
          Math.max(
            ...cells.map((parts) =>
              parts.length
                ? doc
                    .font(parts[0].font)
                    .fontSize(9.5)
                    .heightOfString(parts.map((p) => p.text).join(""), {
                      width: w - 12,
                    })
                : 12,
            ),
          ) + 10;
        room(h);
        const y = doc.y;
        if (!i) doc.rect(left, y, width, h).fill("#EEF1EC");
        cells.forEach((parts, c) => {
          doc.fillColor("#191D1A");
          parts.forEach((p, k) => {
            doc.font(p.font).fontSize(9.5);
            const o = { width: w - 12, continued: k < parts.length - 1 };
            if (k) doc.text(p.text, o);
            else doc.text(p.text, left + c * w + 6, y + 5, o);
          });
        });
        doc
          .moveTo(left, y + h)
          .lineTo(left + width, y + h)
          .lineWidth(0.5)
          .stroke("#C9CCC8");
        doc.x = left;
        doc.y = y + h;
      });
      doc.y += 10;
    } else {
      room(20);
      write(b.runs, 10.5, left, width);
      doc.y += 7;
    }
  }
  const pages = doc.bufferedPageRange();
  if (pages.count > 1)
    for (let i = 0; i < pages.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc
        .font("regular")
        .fontSize(8.5)
        .fillColor("#656B66")
        .text(`${i + 1} / ${pages.count}`, left, doc.page.height - 40, {
          width,
          align: "right",
        });
    }
  doc.end();
  return ended;
}

// ---- PowerPoint ----

async function pptx(blocks: Block[], title: string) {
  const { default: Pptx } = await import("pptxgenjs");
  // The CommonJS build is wrapped once more under some loaders.
  const Deck = ((Pptx as unknown as { default?: typeof Pptx }).default ??
    Pptx) as typeof Pptx;
  const deck = new Deck();
  deck.layout = "LAYOUT_WIDE";
  deck.author = deck.company = "Devanira";
  deck.title = title;
  const font = "Calibri";
  const first = blocks[0]?.type === "heading" ? plain(blocks[0].runs) : title;
  const cover = deck.addSlide();
  cover.background = { color: "F7F6F2" };
  cover.addShape("rect", {
    x: 0.8,
    y: 2.5,
    w: 0.5,
    h: 0.14,
    fill: { color: "803347" },
  });
  cover.addText(first, {
    x: 0.7,
    y: 2.7,
    w: 11.8,
    h: 2,
    fontFace: font,
    fontSize: 40,
    bold: true,
    color: "194638",
    valign: "top",
    fit: "shrink",
  });
  type Line = { text: string; bullet: boolean };
  const slide = (name: string) => {
    const s = deck.addSlide();
    s.addText(name, {
      x: 0.7,
      y: 0.45,
      w: 11.9,
      h: 0.8,
      fontFace: font,
      fontSize: 28,
      bold: true,
      color: "194638",
      fit: "shrink",
    });
    return s;
  };
  let name = first,
    lines: Line[] = [];
  const flush = () => {
    // About nine lines fit; long lines count for more than one.
    const pages: Line[][] = [[]];
    let used = 0;
    for (const l of lines) {
      const n = Math.ceil(l.text.length / 85);
      if (used + n > 9 && pages.at(-1)!.length) {
        pages.push([]);
        used = 0;
      }
      pages.at(-1)!.push(l);
      used += n;
    }
    for (const p of pages)
      if (p.length)
        slide(name).addText(
          p.map((l) => ({
            text: l.text,
            options: { bullet: l.bullet, breakLine: true, paraSpaceAfter: 8 },
          })),
          {
            x: 0.7,
            y: 1.45,
            w: 11.9,
            h: 5.4,
            fontFace: font,
            fontSize: 18,
            color: "191D1A",
            valign: "top",
            fit: "shrink",
          },
        );
    lines = [];
  };
  blocks.forEach((b, i) => {
    if (b.type === "heading") {
      if (!i) return;
      if (b.level <= 2) {
        flush();
        name = plain(b.runs);
      } else lines.push({ text: plain(b.runs), bullet: false });
    } else if (b.type === "table") {
      flush();
      const n = Math.max(...b.rows.map((r) => r.length));
      for (let k = 1; k === 1 || k < b.rows.length; k += 10)
        slide(name).addTable(
          [b.rows[0], ...b.rows.slice(k, k + 10)].map((r, y) =>
            Array.from({ length: n }, (_, c) => ({
              text: r[c] ?? "",
              options: y
                ? {}
                : { bold: true, color: "FFFFFF", fill: { color: "194638" } },
            })),
          ),
          {
            x: 0.7,
            y: 1.5,
            w: 11.9,
            fontFace: font,
            fontSize: 14,
            border: { type: "solid", pt: 0.5, color: "C9CCC8" },
          },
        );
    } else if (b.type === "code")
      lines.push(
        ...b.text.split("\n").map((text) => ({ text, bullet: false })),
      );
    else
      lines.push({
        text:
          (b.type === "item" && b.mark !== "•" ? b.mark + " " : "") +
          plain(b.runs),
        bullet: b.type === "item" && b.mark === "•",
      });
  });
  flush();
  return Buffer.from(
    (await deck.write({ outputType: "nodebuffer" })) as Uint8Array,
  );
}

// ---- Entry point ----

export async function convert(
  file: { name: string; mime: string; body: Buffer },
  format: string,
) {
  if (!Object.hasOwn(formats, format)) throw new Problem("Unknown format", 400);
  if (!["text/markdown", "text/plain", "text/csv"].includes(file.mime))
    throw new Problem("Only text results can be converted", 409);
  if (file.body.length > 400000) throw new Problem("File too large", 413);
  const text = file.body.toString("utf8");
  const blocks: Block[] =
    file.mime === "text/csv"
      ? [{ type: "table", rows: csv(text) }]
      : parse(text);
  if (!blocks.length) throw new Problem("Nothing to convert", 409);
  const head = blocks.find((b) => b.type === "heading");
  const base = file.name.replace(/\.[^.]+$/, "");
  const title =
    head?.type === "heading" ? plain(head.runs).slice(0, 120) : base;
  let body: Buffer;
  if (format === "xlsx") {
    const tables = blocks.flatMap((b) => (b.type === "table" ? [b.rows] : []));
    if (!tables.length) throw new Problem("No table in this result", 409);
    body = xlsx(tables);
  } else if (format === "docx") body = await docx(blocks);
  else if (format === "pptx") body = await pptx(blocks, title);
  else body = await pdf(blocks, title);
  return {
    name: base + "." + format,
    mime: formats[format as Format],
    body,
  };
}
