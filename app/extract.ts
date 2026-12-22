// Reads text out of a chosen file on this device. The file itself is never
// uploaded; only the text the owner sends with a task leaves the browser.
const limit = 32000;
export const accepted = ".txt,.csv,.md,.pdf,.docx,.xlsx,.pptx";
export type Extracted = { name: string; text: string; cut: boolean };

const xmlText = (xml: string) => {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw Error("fileError");
  return doc;
};
const all = (node: Document | Element, name: string) => [
  ...node.getElementsByTagNameNS("*", name),
];
async function office(data: Uint8Array, kind: string) {
  const { unzip, strFromU8 } = await import("fflate");
  let total = 0;
  const parts = await new Promise<Record<string, Uint8Array>>((done, fail) =>
    unzip(
      data,
      {
        // Only the text parts, and never more than 40 MB unpacked.
        filter: (f) => {
          const wanted =
            /^(word\/document|xl\/sharedStrings|xl\/worksheets\/sheet\d+|ppt\/slides\/slide\d+)\.xml$/.test(
              f.name,
            );
          if (wanted) total += f.originalSize;
          return wanted && total < 40e6;
        },
      },
      (e, files) =>
        e || total >= 40e6 ? fail(Error("fileError")) : done(files),
    ),
  );
  const names = Object.keys(parts).sort((a, b) =>
    a.localeCompare(b, "en", { numeric: true }),
  );
  const read = (n: string) => xmlText(strFromU8(parts[n]));
  if (kind === "docx")
    return all(read("word/document.xml"), "p")
      .map((p) =>
        all(p, "t")
          .map((x) => x.textContent)
          .join(""),
      )
      .join("\n");
  if (kind === "pptx")
    return names
      .filter((n) => n.startsWith("ppt/"))
      .map(
        (n, i) =>
          `# Slide ${i + 1}\n` +
          all(read(n), "p")
            .map((p) =>
              all(p, "t")
                .map((x) => x.textContent)
                .join(""),
            )
            .filter(Boolean)
            .join("\n"),
      )
      .join("\n\n");
  const shared = parts["xl/sharedStrings.xml"]
    ? all(read("xl/sharedStrings.xml"), "si").map((s) =>
        all(s, "t")
          .map((x) => x.textContent)
          .join(""),
      )
    : [];
  return names
    .filter((n) => n.startsWith("xl/worksheets/"))
    .map((n) =>
      all(read(n), "row")
        .map((r) => {
          const cells: string[] = [];
          for (const c of all(r, "c")) {
            const letters = c.getAttribute("r")?.replace(/\d/g, "") ?? "A";
            const at =
              [...letters].reduce((s, x) => s * 26 + x.charCodeAt(0) - 64, 0) -
              1;
            const v = all(c, "v")[0]?.textContent ?? "";
            const value =
              c.getAttribute("t") === "s"
                ? (shared[Number(v)] ?? "")
                : v || all(c, "t")[0]?.textContent || "";
            if (at < 200) cells[at] = value;
          }
          return Array.from(cells, (v = "") =>
            /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v,
          ).join(",");
        })
        .join("\n"),
    )
    .join("\n\n");
}
export async function extract(f: File): Promise<Extracted> {
  const kind = f.name
    .toLowerCase()
    .match(/\.(txt|md|csv|pdf|docx|xlsx|pptx)$/)?.[1];
  if (!kind || !f.size) throw Error("fileError");
  if (f.size > 15e6) throw Error("fileLarge");
  const data = new Uint8Array(await f.arrayBuffer());
  let text: string;
  if (["txt", "md", "csv"].includes(kind)) {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
      throw Error("fileError");
    }
    if (text.includes("\0")) throw Error("fileError");
  } else if (kind === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const doc = await getDocumentProxy(data).catch(() => {
      throw Error("fileError");
    });
    if (doc.numPages > 300) throw Error("fileLarge");
    text = (await extractText(doc, { mergePages: false })).text.join("\n\n");
  } else
    text = await office(data, kind).catch(() => {
      throw Error("fileError");
    });
  text = text
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\uFFFD]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  // A scanned PDF holds pictures of text, not text.
  if (!text) throw Error("fileNoText");
  return { name: f.name, text: text.slice(0, limit), cut: text.length > limit };
}
