"use client";
import { useState } from "react";
import { FileDown } from "lucide-react";
import { url, type T } from "./api";
const names = {
  docx: "Word",
  pdf: "PDF",
  pptx: "PowerPoint",
  xlsx: "Excel",
} as const;
// Saves a text result as an Office file. Built by this server, without AI.
export function ExportButtons({
  id,
  name,
  table,
  text,
  t,
}: {
  id: string;
  name: string;
  table: boolean;
  text: boolean;
  t: T;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const kinds = [
    ...(text ? (["docx", "pdf", "pptx"] as const) : []),
    ...(table ? (["xlsx"] as const) : []),
    ...(text ? [] : (["pdf"] as const)),
  ];
  async function save(kind: keyof typeof names) {
    setBusy(kind);
    setNote("");
    try {
      const r = await fetch(url + "artifacts/" + id + "?as=" + kind);
      if (!r.ok)
        throw Error(r.status === 422 ? "exportLanguage" : "exportFailed");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = name.replace(/\.[^.]+$/, "") + "." + kind;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (e) {
      setNote(
        e instanceof Error && e.message === "exportLanguage"
          ? e.message
          : "exportFailed",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="textactions" role="group" aria-label={t("saveAs")}>
      {kinds.map((k) => (
        <button
          key={k}
          type="button"
          className="secondary"
          disabled={!!busy}
          onClick={() => save(k)}
        >
          <FileDown />
          {busy === k ? t("loading") : names[k]}
        </button>
      ))}
      {note && <p role="alert">{t(note)}</p>}
    </div>
  );
}
