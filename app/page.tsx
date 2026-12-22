"use client";
import { useState, useRef, useEffect, useCallback, Fragment } from "react";
import type { FormEvent, KeyboardEvent as KeyPress, ReactNode } from "react";
import {
  House,
  ListChecks,
  FolderClosed,
  Bot,
  Palette,
  Clock3,
  Files,
  ChartPie,
  Settings2,
  PanelLeft,
  Moon,
  Sun,
  ChevronDown,
  ArrowUp,
  Paperclip,
  Mic,
  ArrowUpRight,
  ArrowLeft,
  FileText,
  CodeXml,
  Image as ImageIcon,
  Table2,
  Clapperboard,
  Download,
  Trash2,
  Check,
  RefreshCw,
  Ellipsis,
  Menu,
  X,
  CircleHelp,
  ChevronRight,
  Plus,
  TriangleAlert,
  Info,
  ShieldAlert,
  LayoutGrid,
  Bell,
  Flame,
  Share2,
  Briefcase,
  Megaphone,
  Headset,
  Wrench,
  FlaskConical,
  Copy,
  MessageCircle,
  Printer,
  Star,
  RotateCcw,
  Smartphone,
  WifiOff,
  ThumbsUp,
  ThumbsDown,
  Search,
} from "lucide-react";
import type { Entry, FileInfo, Snapshot, Task } from "../lib/contracts";
import { labels, examples } from "./strings";
import { api, signIn, url } from "./api";
import { Symbol, Wordmark } from "./brand";
import { Estimate } from "./estimate";
import { Holds } from "./holds";
import { ExportButtons } from "./exports";
import { accepted, extract } from "./extract";
import { CommandPalette } from "./palette";
import { DataSettings, Feedback, SecuritySettings } from "./security";
import { Landing } from "./landing";
import { parseExport, type ArchiveItem } from "../lib/archive-parse";
const nav = {
  home: House,
  office: Briefcase,
  tasks: ListChecks,
  projects: FolderClosed,
  agents: Bot,
  studio: Palette,
  automations: Clock3,
  files: Files,
  usage: ChartPie,
  settings: Settings2,
};
const pages = Object.keys(nav);
const icons = [ListChecks, ImageIcon, CodeXml, FileText, Table2, Clapperboard];
const terminal = ["completed", "failed", "cancelled", "blocked", "paused"];
// Simple view keeps the everyday pages; Advanced adds building and automation.
const simplePages = ["home", "office", "tasks", "files", "settings"];
type Detail = Task & {
  events: { seq: string; state: string; detail: string; created: string }[];
  files: FileInfo[];
  cost?: { spent: number; held: number };
  rating?: number | null;
};
function submit(fn: (data: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    fn(new FormData(e.currentTarget));
  };
}
function usePref(key: string, initial: string, guess?: () => string) {
  const [value, set] = useState(initial);
  const first = useRef(guess);
  useEffect(() => {
    set(localStorage.getItem(key) ?? first.current?.() ?? initial);
  }, [key, initial]);
  return [
    value,
    (v: string) => {
      set(v);
      try {
        localStorage.setItem(key, v);
      } catch {}
    },
  ] as const;
}
// Inline Markdown without HTML injection: headings, lists, checkboxes, bold and code.
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const plain = (s: string) => s.replace(/\\([\\`*_[\]<>#|])/g, "$1");
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(plain(text.slice(last, m.index)));
    out.push(
      m[1] ? (
        <strong key={m.index}>{plain(m[1])}</strong>
      ) : (
        <code key={m.index}>{m[2]}</code>
      ),
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(plain(text.slice(last)));
  return out;
}
// With an ID, checkboxes can be ticked and stay ticked on this device.
function Markdown({ text, id }: { text: string; id?: string }) {
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try {
      setTicks(JSON.parse(localStorage.getItem("ticks:" + id) ?? "{}"));
    } catch {}
  }, [id]);
  let nth = 0;
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: ReactNode[] } | null = null;
  let para: string[] = [];
  const flush = () => {
    if (para.length) {
      blocks.push(<p key={blocks.length}>{inline(para.join(" "))}</p>);
      para = [];
    }
    if (list) {
      const Tag = list.ordered ? "ol" : "ul";
      blocks.push(<Tag key={blocks.length}>{list.items}</Tag>);
      list = null;
    }
  };
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const task = /^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const number = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (!line.trim()) flush();
    else if (heading) {
      flush();
      const H = (["h2", "h3", "h4", "h4"] as const)[heading[1].length - 1];
      blocks.push(<H key={blocks.length}>{inline(heading[2])}</H>);
    } else if (task || bullet || number) {
      const box = String(task ? nth++ : 0);
      if (para.length) flush();
      const ordered = !!number && !bullet;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push(
        <li key={list.items.length} className={task ? "check" : undefined}>
          {task && (
            <input
              type="checkbox"
              disabled={!id}
              checked={ticks[box] ?? task[1] !== " "}
              onChange={(e) => {
                const next = { ...ticks, [box]: e.target.checked };
                setTicks(next);
                try {
                  localStorage.setItem("ticks:" + id, JSON.stringify(next));
                } catch {}
              }}
              aria-label={task[2]}
            />
          )}
          {inline(task ? task[2] : bullet ? bullet[1] : number![1])}
        </li>,
      );
    } else {
      if (list) flush();
      para.push(line.trim());
    }
  }
  flush();
  return (
    <div className="markdown" dir="auto">
      {blocks}
    </div>
  );
}
// RFC 4180 style: quoted fields, doubled quotes, leading BOM.
function csvRows(text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.slice(0, 200);
}
// Markdown rewritten for chat apps: *bold*, bullets and checkbox symbols.
const chatText = (text: string) =>
  text
    .replace(/\r/g, "")
    .replace(/^#{1,4}\s+(.*)$/gm, (_, h) => "*" + h.replace(/\*\*/g, "") + "*")
    .replace(/^\s*[-*]\s+\[ \]\s+/gm, "☐ ")
    .replace(/^\s*[-*]\s+\[[xX]\]\s+/gm, "☑ ")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\*\*([^*]+)\*\*/g, "*$1*")
    .replace(/\\([\\`*_[\]<>#|])/g, "$1")
    .trim();
function TextActions({ text, t }: { text: string; t: (k: string) => string }) {
  const chat = chatText(text);
  return (
    <div className="textactions">
      <CopyButton text={text} t={t} />
      {/* Opens WhatsApp with the text filled in. The person picks the contact and sends. */}
      <a
        className="secondary"
        target="_blank"
        rel="noopener noreferrer"
        href={"https://wa.me/?text=" + encodeURIComponent(chat.slice(0, 3000))}
      >
        <MessageCircle />
        {t("toWhatsapp")}
      </a>
      <button
        type="button"
        className="secondary"
        onClick={() =>
          navigator.share
            ? navigator.share({ text: chat }).catch(() => {})
            : navigator.clipboard?.writeText(chat)
        }
      >
        <Share2 />
        {t("share")}
      </button>
      <button
        type="button"
        className="secondary"
        onClick={() => window.print()}
      >
        <Printer />
        {t("print")}
      </button>
    </div>
  );
}
// Copies a text result for WhatsApp, Instagram or email.
function CopyButton({
  text,
  t,
  label = "copy",
}: {
  text: string;
  t: (k: string) => string;
  label?: string;
}) {
  const [done, setDone] = useState("");
  return (
    <button
      type="button"
      className="secondary copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text.trim());
          setDone("copied");
        } catch {
          setDone("copyFailed");
        }
        setTimeout(() => setDone(""), 2500);
      }}
    >
      {done === "copied" ? <Check /> : <Copy />}
      <span aria-live="polite">{t(done || label)}</span>
    </button>
  );
}
function Preview({
  id,
  name,
  mime,
  t,
}: {
  id: string;
  name: string;
  mime: string;
  t: (k: string) => string;
}) {
  const [text, set] = useState("");
  useEffect(() => {
    fetch(url + "artifacts/" + id + "?preview")
      .then((r) => (r.ok ? r.text() : ""))
      .then(set)
      .catch(() => set(""));
  }, [id]);
  if (!text) return null;
  if (mime === "text/markdown")
    return (
      <>
        <Markdown text={text} id={id} />
        <TextActions text={text} t={t} />
        <ExportButtons
          id={id}
          name={name}
          text
          table={/^\s*\|.*\|\s*$/m.test(text)}
          t={t}
        />
      </>
    );
  if (mime === "text/csv") {
    const [head, ...body] = csvRows(text);
    return (
      <>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                {head?.map((h, i) => (
                  <th key={i}>{h.replace(/^'/, "")}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{c.replace(/^'/, "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Tabs keep the columns apart in Excel and Google Sheets. The leading
            apostrophe stays, so a pasted cell can never run as a formula. */}
        <CopyButton
          text={[head ?? [], ...body].map((r) => r.join("\t")).join("\n")}
          t={t}
          label="copyTable"
        />
        <ExportButtons id={id} name={name} text={false} table t={t} />
      </>
    );
  }
  // No scripts, no same-origin access, no forms: the page is shown, never run.
  if (mime === "text/html")
    return (
      <iframe
        className="sitepreview"
        sandbox=""
        srcDoc={text}
        title="Website preview"
      />
    );
  return <pre dir="auto">{text}</pre>;
}
type KilatinModel = {
  name: string;
  label: string;
  input: number;
  output: number;
};
type KilatinConfig = {
  smart?: string;
  backup?: string;
  dailyCents?: number;
  enabled: boolean;
  keyHint: string;
  model: string;
  idrPerUsd: number;
  validUntil: string;
  settle: boolean;
} | null;
// Settings › AI Kilatin. The key is write-only: only its last four characters return.
function KilatinSettings({
  t,
  status,
  date,
  onSaved,
}: {
  t: (k: string) => string;
  status?: Snapshot["gateway"];
  date: (s: string) => string;
  onSaved: () => void;
}) {
  const [config, setConfig] = useState<KilatinConfig>(null);
  const [models, setModels] = useState<KilatinModel[]>([]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  // The form opens only after the saved settings arrive, so they never reset
  // fields that are already being filled in.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    fetch(url + "gateway", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        setConfig(d.config ?? null);
        setReady(true);
      })
      .catch(() => setNote("offline"));
    fetch(url + "gateway/catalog", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((list: KilatinModel[]) =>
        setModels([...list].sort((a, b) => a.input - b.input)),
      )
      .catch(() => setNote("aiCatalogError"));
  }, []);
  const idr = (n: number) =>
    new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(n);
  async function save(f: FormData) {
    setSaving(true);
    setNote("");
    try {
      const r = await fetch(url + "gateway", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: f.get("enabled") === "on",
          key: String(f.get("key") ?? "").trim(),
          model: String(f.get("model") ?? ""),
          smart: String(f.get("smart") ?? ""),
          backup: String(f.get("backup") ?? ""),
          dailyCents: Math.round(Number(f.get("daily")) * 100),
          idrPerUsd: Number(f.get("idrPerUsd")),
          settle: f.get("settle") === "on",
        }),
      });
      const notes: Record<number, string> = {
        201: "aiSaved",
        400: "aiInvalid",
        404: "aiUnknownModel",
        409: "aiCatalogError",
        422: "aiKeyRequired",
      };
      setNote(notes[r.status] ?? "error");
      if (r.status === 201) {
        setConfig(await r.json());
        onSaved();
      }
    } catch {
      setNote("offline");
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <p>{t("aiAbout")}</p>
      <p
        role="status"
        className={"status " + (status?.open ? "completed" : "blocked")}
      >
        {status?.open
          ? t("aiStatusOn").replace("{model}", status.model)
          : t("aiStatusOff") +
            " " +
            (status?.reasons ?? ["worker"])
              .map((r) => t("aiReason_" + r))
              .join(" · ")}
      </p>
      <fieldset className="plain" disabled={!ready}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(new FormData(e.currentTarget));
          }}
        >
          <label className="reveal">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={config?.enabled ?? false}
              key={"enabled" + (config?.enabled ?? "")}
            />
            {t("aiEnable")}
          </label>
          <label>
            {t("aiKey")}
            <input
              name="key"
              type="password"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={
                config?.keyHint
                  ? t("aiKeyKeep").replace("{hint}", config.keyHint)
                  : "sk-kilat-…"
              }
            />
          </label>
          <label>
            {t("aiModel")}
            <select
              name="model"
              required
              key={"model" + (config?.model ?? "") + models.length}
              defaultValue={config?.model ?? "gpt-4o-mini"}
            >
              {models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.label} · Rp{idr(m.input)} / Rp{idr(m.output)}
                </option>
              ))}
            </select>
          </label>
          {(["smart", "backup"] as const).map((k) => (
            <label key={k}>
              {t("ai_" + k)}
              <select
                name={k}
                key={k + (config?.[k] ?? "") + models.length}
                defaultValue={config?.[k] ?? ""}
              >
                <option value="">{t("aiNone")}</option>
                {models.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.label} · Rp{idr(m.input)} / Rp{idr(m.output)}
                  </option>
                ))}
              </select>
              <small>{t("aiAbout_" + k)}</small>
            </label>
          ))}
          <label>
            {t("aiDaily")}
            <input
              name="daily"
              type="number"
              inputMode="decimal"
              min={0.01}
              max={5}
              step={0.01}
              required
              key={"daily" + (config?.dailyCents ?? "")}
              defaultValue={(config?.dailyCents ?? 500) / 100}
            />
          </label>
          <label>
            {t("aiRate")}
            <input
              name="idrPerUsd"
              type="number"
              inputMode="numeric"
              min={5000}
              max={50000}
              step={1}
              required
              key={"rate" + (config?.idrPerUsd ?? "")}
              defaultValue={config?.idrPerUsd}
            />
          </label>
          <label className="reveal">
            <input
              type="checkbox"
              name="settle"
              defaultChecked={config?.settle ?? false}
              key={"settle" + (config?.settle ?? "")}
            />
            {t("aiSettle")}
          </label>
          <button
            className="primary"
            disabled={saving || !ready || !models.length}
          >
            {t("aiSave")}
          </button>
        </form>
      </fieldset>
      {note && <p role="status">{t(note)}</p>}
      {config?.validUntil && (
        <p>{t("aiValid").replace("{date}", date(config.validUntil))}</p>
      )}
    </>
  );
}
type ArchiveStats = {
  total: number;
  bySource: Record<string, number>;
  useForAi: boolean;
};
// Settings › Archive. Exports are parsed on this device and uploaded in small batches.
function ArchiveSettings({ t }: { t: (k: string) => string }) {
  const [stats, setStats] = useState<ArchiveStats>();
  const [found, setFound] = useState<ArchiveItem[]>([]);
  const [note, setNote] = useState("");
  const [working, setWorking] = useState(false);
  const [pasted, setPasted] = useState("");
  const load = useCallback(() => {
    fetch(url + "archive", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : undefined))
      .then(setStats)
      .catch(() => {});
  }, []);
  useEffect(load, [load]);
  function read(texts: string[]) {
    const all: ArchiveItem[] = [];
    for (const text of texts) {
      try {
        all.push(...parseExport(JSON.parse(text)));
      } catch {
        setNote("archiveBadJson");
        return;
      }
    }
    setFound(all);
    setNote(all.length ? "" : "archiveNothing");
  }
  async function upload() {
    setWorking(true);
    let added = 0,
      skipped = 0;
    try {
      // Batches stay well under the server's 160 KB request limit.
      let batch: ArchiveItem[] = [];
      let size = 0;
      const send = async () => {
        if (!batch.length) return;
        const r = await fetch(url + "archive", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(batch),
        });
        if (!r.ok) throw Error();
        const res = await r.json();
        added += res.added;
        skipped += res.skipped;
        setNote(t("archiveProgress").replace("{n}", String(added + skipped)));
        batch = [];
        size = 0;
      };
      for (const i of found) {
        const bytes = JSON.stringify(i).length * 2;
        if (size + bytes > 120000 || batch.length >= 200) await send();
        batch.push(i);
        size += bytes;
      }
      await send();
      setNote(
        t("archiveDone")
          .replace("{added}", String(added))
          .replace("{skipped}", String(skipped)),
      );
      setFound([]);
      setPasted("");
      load();
    } catch {
      setNote("error");
    } finally {
      setWorking(false);
    }
  }
  async function toggle(on: boolean) {
    const before = stats;
    if (stats) setStats({ ...stats, useForAi: on });
    const r = await fetch(url + "archive/settings", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ useForAi: on }),
    });
    if (r.ok) setStats(await r.json());
    else {
      setStats(before);
      setNote("error");
    }
  }
  const count = (src: string) => found.filter((i) => i.source === src).length;
  return (
    <>
      <p>{t("archiveAbout")}</p>
      <details>
        <summary>{t("archiveHow")}</summary>
        <ul>
          <li>{t("archiveHowChatgpt")}</li>
          <li>{t("archiveHowClaude")}</li>
          <li>{t("archiveHowGemini")}</li>
        </ul>
      </details>
      <form onSubmit={(e) => e.preventDefault()}>
        <label>
          {t("archiveFiles")}
          <input
            type="file"
            accept=".json,application/json"
            multiple
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              Promise.all(files.map((f) => f.text())).then(read);
              e.target.value = "";
            }}
          />
        </label>
        <label>
          {t("archivePaste")}
          <textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder='[{"prompt": "…", "response": "…"}]'
          />
        </label>
        {pasted.trim() && (
          <button
            type="button"
            className="secondary"
            onClick={() => read([pasted])}
          >
            {t("archiveRead")}
          </button>
        )}
        {found.length > 0 && (
          <>
            <p role="status">
              {t("archiveFound")
                .replace("{n}", String(found.length))
                .replace(
                  "{detail}",
                  ["chatgpt", "claude", "gemini", "other"]
                    .filter((s) => count(s))
                    .map((s) => t("src_" + s) + " " + count(s))
                    .join(" · "),
                )}
            </p>
            <button
              type="button"
              className="primary"
              disabled={working}
              onClick={upload}
            >
              {t("archiveImport")}
            </button>
          </>
        )}
      </form>
      {note && <p role="status">{t(note)}</p>}
      {stats && (
        <>
          <div className="row">
            {t("archiveStored")}
            <strong>{stats.total}</strong>
          </div>
          <label className="reveal row">
            <input
              type="checkbox"
              checked={stats.useForAi}
              onChange={(e) => toggle(e.target.checked)}
            />
            {t("archiveUse")}
          </label>
          <p>{t("archiveUseNote")}</p>
          {stats.total > 0 && (
            <button
              type="button"
              className="secondary"
              onClick={async () => {
                if (!confirm(t("confirm"))) return;
                await fetch(url + "archive", {
                  method: "DELETE",
                  headers: { "Content-Type": "application/json" },
                });
                load();
              }}
            >
              {t("archiveClear")}
            </button>
          )}
        </>
      )}
    </>
  );
}
// Settings › Business profile. Staff read this text with every request.
function BusinessProfile({ t }: { t: (k: string) => string }) {
  // Undefined until the saved text arrives. An editable empty field would let a
  // slow response overwrite what the person has already typed.
  const [text, setText] = useState<string>();
  const [note, setNote] = useState("");
  useEffect(() => {
    fetch(url + "profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setText(d.text))
      .catch(() => setNote("offline"));
  }, []);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await fetch(url + "profile", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        }).catch(() => undefined);
        setNote(r?.ok ? "profileSaved" : "error");
      }}
    >
      <label>
        {t("profileLabel")}
        <textarea
          maxLength={2000}
          disabled={text === undefined}
          value={text ?? ""}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("profileHint")}
        />
      </label>
      <button className="primary" disabled={text === undefined}>
        {t("aiSave")}
      </button>
      {note && <p role="status">{t(note)}</p>}
    </form>
  );
}
// Settings › System status, from the same public check the release gate uses.
function SystemStatus({
  t,
  ai,
}: {
  t: (k: string) => string;
  ai?: Snapshot["gateway"];
}) {
  const [h, setH] = useState<{ db: boolean; worker: boolean }>();
  useEffect(() => {
    fetch(url + "health", { cache: "no-store" })
      .then((r) => r.json())
      .then(setH)
      .catch(() => setH({ db: false, worker: false }));
  }, []);
  const line = (label: string, ok?: boolean) => (
    <div className="row" key={label}>
      {t(label)}
      <span className={"status " + (ok ? "completed" : "blocked")}>
        {ok ? <Check /> : <TriangleAlert />}
        {t(ok === undefined ? "loading" : ok ? "statusOk" : "statusBad")}
      </span>
    </div>
  );
  return (
    <>
      {line("statusDb", h?.db)}
      {line("statusWorker", h?.worker)}
      {line("statusAi", ai?.open ?? false)}
    </>
  );
}
export default function Workspace() {
  const [editing, setEditing] = useState<Entry>();
  const [page, setPage] = useState("home"),
    [drawer, setDrawer] = useState(false);
  const [narrow, setNarrow] = usePref("slim", ""),
    slim = narrow === "1",
    [textSize, setTextSize] = usePref("textsize", ""),
    [shortcuts, setShortcuts] = usePref("shortcuts", "on"),
    [started, setStarted] = usePref("started", ""),
    [view, setView] = usePref("view", ""),
    [saver, setSaver] = usePref("saver", "");
  const [palette, setPalette] = useState(false),
    [codeNeeded, setCodeNeeded] = useState(false),
    [correcting, setCorrecting] = useState(""),
    [undo, setUndo] = useState<() => Promise<unknown>>();
  const [online, setOnline] = useState(true),
    [filter, setFilter] = useState(""),
    [install, setInstall] = useState<{ prompt: () => Promise<unknown> }>(),
    [apple, setApple] = useState(false),
    [installed, setInstalled] = useState(false);
  const [theme, setTheme] = usePref("theme", "system"),
    [language, setLanguage] = usePref("language", "en", () =>
      /^(id|ms)\b/i.test(navigator.language) ? "id" : "en",
    ),
    [dir, setDir] = usePref("dir", "ltr");
  const [dark, setDark] = useState(false),
    [draft, write] = usePref("draft", ""),
    [mode, setMode] = usePref("mode", "auto");
  const [project, setProject] = useState(""),
    [offset, setOffset] = useState(0),
    [upload, setUpload] = useState<{ name: string; text: string }>();
  const [locked, lock] = useState(false),
    [reveal, setReveal] = useState(false),
    [query, setQuery] = useState(""),
    [rated, setRated] = useState({ task: "", note: "" });
  const [message, msg] = useState(""),
    [busy, setBusy] = useState(false),
    [store, save] = useState<Snapshot & { local: boolean }>();
  const [task, select] = useState<Detail>(),
    [tool, setTool] = useState("poster"),
    [art, setArt] = useState(""),
    [recording, listen] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null),
    file = useRef<HTMLInputElement>(null),
    menu = useRef<HTMLDialogElement>(null);
  const key = useRef(""),
    action = useRef(false);
  const lang = language === "id" ? 1 : 0,
    t = (k: string) => labels[k]?.[lang] ?? k;
  const money = (n: number) =>
    new Intl.NumberFormat(language, {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(n / 1e6);
  const date = (s: string) =>
    new Intl.DateTimeFormat(language, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(s));
  const ago = (s: string) => {
    const seconds = Math.round((Date.parse(s) - Date.now()) / 1000);
    const rtf = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
    if (seconds > -60) return rtf.format(0, "second");
    if (seconds > -3600) return rtf.format(Math.trunc(seconds / 60), "minute");
    if (seconds > -86400) return rtf.format(Math.trunc(seconds / 3600), "hour");
    if (seconds > -604800)
      return rtf.format(Math.trunc(seconds / 86400), "day");
    return date(s);
  };
  const shown = view === "simple" ? simplePages : pages;
  const report = useCallback((e: unknown) => {
    if (e instanceof Error && e.message === "signIn") lock(true);
    msg(
      e instanceof Error && Object.hasOwn(labels, e.message)
        ? e.message
        : "offline",
    );
  }, []);
  const refresh = useCallback(async () => {
    save(await api("workspace"));
  }, []);
  const load = useCallback(async () => {
    try {
      await refresh();
      lock(false);
      // A missing task is still missing after the workspace has loaded.
      msg((m) => (m === "taskMissing" ? m : ""));
    } catch (e) {
      report(e);
    }
  }, [refresh, report]);
  useEffect(() => {
    load();
    if (process.env.NODE_ENV === "production" && navigator.serviceWorker)
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((r) =>
          r.active?.postMessage({
            assets: performance.getEntriesByType("resource").map((e) => e.name),
          }),
        )
        .catch(() => {});
    const reconnect = () => {
      load();
      if (location.hash.startsWith("#tasks/"))
        window.dispatchEvent(new Event("hashchange"));
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [load]);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      const pref = localStorage.getItem("theme") || theme;
      const night = pref === "system" ? mq.matches : pref === "dark";
      setDark(night);
      document.documentElement.dataset.theme = night ? "dark" : "light";
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [theme]);
  // Someone who already works here keeps every page; a new workspace starts simple.
  const loaded = !!store,
    used = !!store && store.tasks.length + store.agents.length > 0;
  useEffect(() => {
    if (loaded && !localStorage.getItem("view"))
      setView(used ? "advanced" : "simple");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);
  useEffect(() => {
    let token = 0;
    function route() {
      const [section, id] = location.hash.slice(1).split("/");
      const next = [...pages, "help"].includes(section) ? section : "home";
      const current = ++token;
      setPage(next);
      select(undefined);
      setDrawer(false);
      window.scrollTo(0, 0);
      if (next === "tasks" && id && /^[a-f0-9-]{36}$/.test(id))
        api("tasks/" + id)
          .then((data) => {
            if (current === token) select(data);
          })
          .catch((e) =>
            e instanceof Error && e.message === "notFound"
              ? msg("taskMissing")
              : report(e),
          );
      if (next !== "home") refresh().catch(report);
    }
    route();
    window.addEventListener("hashchange", route);
    return () => {
      token++;
      window.removeEventListener("hashchange", route);
    };
  }, [refresh, report]);
  useEffect(() => {
    document.documentElement.style.fontSize = textSize;
  }, [textSize]);
  useEffect(() => {
    const net = () => setOnline(navigator.onLine);
    const offer = (e: Event) => {
      e.preventDefault();
      setInstall(e as Event & { prompt: () => Promise<unknown> });
    };
    const done = () => {
      setInstalled(true);
      setInstall(undefined);
    };
    net();
    setApple(
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1),
    );
    setInstalled(matchMedia("(display-mode: standalone)").matches);
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  // "/" writes a new task, Ctrl or Cmd+K searches everything. Can be turned off in Settings.
  useEffect(() => {
    if (shortcuts !== "on") return;
    const press = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.(
        "input, textarea, select, [contenteditable]",
      );
      const search = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k";
      const write = e.key === "/" && !typing && !e.ctrlKey && !e.metaKey;
      if ((!search && !write) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      if (search) return setPalette(true);
      const field = () =>
        document.querySelector<HTMLElement>(".composer textarea");
      // Already on screen: focus at once. Otherwise wait for the page to open.
      const now = field();
      if (now?.offsetParent) return now.focus();
      location.hash = "home";
      let tries = 0;
      const wait = setInterval(() => {
        const next = field();
        if (next?.offsetParent) next.focus();
        if (next?.offsetParent || ++tries > 40) clearInterval(wait);
      }, 50);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [shortcuts]);
  const taskId = task?.id,
    state = task?.state;
  useEffect(() => {
    if (!taskId || terminal.includes(state || "")) return;
    const events = new EventSource(url + "tasks/" + taskId + "/events");
    let active = true;
    const update = async () => {
      try {
        const detail = await api("tasks/" + taskId);
        if (active) {
          select(detail);
          if (terminal.includes(detail.state)) await refresh();
        }
      } catch (e) {
        report(e);
      }
    };
    events.onmessage = update;
    const timer = setInterval(update, saver ? 20000 : 6500);
    return () => {
      active = false;
      events.close();
      clearInterval(timer);
    };
  }, [taskId, state, refresh, report, saver]);
  useEffect(() => {
    if (drawer) menu.current?.showModal();
    else menu.current?.close();
  }, [drawer]);
  function go(next: string) {
    setDrawer(false);
    if (message !== "signIn") msg("");
    setUndo(undefined);
    if (location.hash === "#" + next)
      window.dispatchEvent(new Event("hashchange"));
    else location.hash = next;
  }
  async function perform(fn: () => Promise<void>) {
    if (action.current) return;
    action.current = true;
    setBusy(true);
    msg("");
    try {
      await fn();
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
      action.current = false;
    }
  }
  function send(
    prompt = draft,
    kind = "auto",
    agent = false,
    role: string | null = null,
    source: string | null = null,
  ) {
    if (!prompt.trim()) return;
    perform(async () => {
      const payload = {
        prompt,
        kind,
        mode: kind === "auto" && !role ? mode : "auto",
        attachment: kind === "auto" && !role ? upload?.text : null,
        project: agent || role ? null : project || null,
        ...(role ? { role, source } : {}),
      };
      const content = JSON.stringify(payload);
      if (!key.current.startsWith(content))
        key.current = content + crypto.randomUUID();
      const result = await api("tasks", {
        ...payload,
        requestId: key.current.slice(-36),
      });
      key.current = "";
      if (kind === "auto") {
        write("");
        setUpload(undefined);
      }
      go("tasks/" + result.id);
    });
  }
  function dictate(
    put = (words: string) => write((draft + " " + words).trim()),
  ) {
    type Speech = {
      lang: string;
      start: () => void;
      onresult: (e: { results: { transcript: string }[][] }) => void;
      onerror: () => void;
      onend: () => void;
    };
    const w = window as unknown as Record<string, new () => Speech>;
    const S = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!S) {
      msg("unsupported");
      return;
    }
    if (!confirm(t("consent"))) return;
    const s = new S();
    s.lang = lang ? "id-ID" : "en-US";
    s.onresult = (e) => put(e.results[0][0].transcript);
    s.onerror = () => msg("unsupported");
    s.onend = () => listen(false);
    listen(true);
    s.start();
  }
  // Ctrl or Cmd+Enter sends a staff request; Enter alone starts a new line.
  function quickSend(e: KeyPress<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    e.currentTarget.form?.requestSubmit();
  }
  function attach(f?: File) {
    if (!f) return;
    msg("fileReading");
    extract(f)
      .then(({ name, text, cut }) => {
        setUpload({ name, text });
        msg(cut ? "fileCut" : "");
      })
      .catch((e) =>
        msg(
          e instanceof Error && Object.hasOwn(labels, e.message)
            ? e.message
            : "fileError",
        ),
      );
  }
  function button(
    label: string,
    icon: ReactNode,
    onClick: () => void,
    cls = "icon",
  ) {
    return (
      <button
        type="button"
        className={cls}
        title={t(label)}
        aria-label={t(label)}
        onClick={onClick}
      >
        {icon}
      </button>
    );
  }
  function navigation() {
    return (
      <>
        <div className="brand">
          <Symbol size={28} />
          <Wordmark height={20} />
          {drawer && button("close", <X />, () => setDrawer(false))}
        </div>
        <nav aria-label={t("workspace")}>
          {shown.map((k) => {
            const Icon = nav[k as keyof typeof nav];
            return (
              <Fragment key={k}>
                {k === "agents" && (
                  <div className="groupLabel">{t("workspace")}</div>
                )}
                {k === (view === "simple" ? "settings" : "usage") && (
                  <div className="push" />
                )}
                <button
                  aria-current={k === page ? "page" : undefined}
                  onClick={() => go(k)}
                >
                  <Icon />
                  {t(k)}
                </button>
              </Fragment>
            );
          })}
        </nav>
        <button className="profile" onClick={() => go("settings")}>
          <span className="avatar">
            <LayoutGrid aria-hidden />
          </span>
          <span>
            {t("myWorkspace")}
            <small>
              {t(view === "simple" ? "viewSimple" : "viewAdvanced")}
            </small>
          </span>
          <ChevronRight />
        </button>
      </>
    );
  }
  function home() {
    return (
      <section className="welcome">
        <h1 dir="auto">{t("question")}</h1>
        <div
          className="composer"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            attach(e.dataTransfer.files[0]);
          }}
        >
          {upload && (
            <button className="chip" onClick={() => setUpload(undefined)}>
              {upload.name}
              <X />
            </button>
          )}
          <textarea
            dir="auto"
            aria-label={t("placeholder")}
            placeholder={t("placeholder")}
            ref={input}
            maxLength={8000}
            disabled={busy}
            value={draft}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                matchMedia("(pointer:fine)").matches
              ) {
                e.preventDefault();
                send();
              }
            }}
          />
          {draft.length >= 6000 && (
            <p className="counter">
              {new Intl.NumberFormat(language).format(draft.length)} /{" "}
              {new Intl.NumberFormat(language).format(8000)}
            </p>
          )}
          <div className="toolbar">
            <input
              hidden
              type="file"
              accept={accepted}
              ref={file}
              onChange={(e) => {
                attach(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {button("attach", <Paperclip />, () => file.current?.click())}
            <span className="divider" />
            <label className="mode">
              <select
                aria-label={t("mode")}
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                {["auto", "economy", "expert"].map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </label>
            <span className="spacer" />
            {button(
              "voice",
              <Mic />,
              () => dictate(),
              recording ? "icon active" : "icon",
            )}
            <button
              className="send"
              aria-label={t("send")}
              title={t("send")}
              disabled={!draft.trim() || busy}
              onClick={() => send()}
            >
              <ArrowUp />
            </button>
          </div>
        </div>
        {recording && <p role="status">{t("listen")}</p>}
        {(mode === "expert" ||
          (store?.gateway?.open && mode !== "economy")) && <p>{aiNote()}</p>}
        {store?.gateway?.open && mode !== "economy" && (
          <Estimate
            prompt={draft}
            attachment={upload?.text ?? null}
            mode={mode}
            label={t("estimate")}
            money={money}
          />
        )}
        {project && (
          <button className="chip" onClick={() => setProject("")}>
            <FolderClosed />
            {store?.projects.find((p) => p.id === project)?.data.name}
            <X />
          </button>
        )}
        {store && start(store)}
        {store && today(store)}
        {store && recent(store)}
        {/* Waits for the rest, so nothing jumps while the page is being used. */}
        {(store || message) && (
          <div className="suggest">
            <div className="subhead">
              {t("examples")}
              {button("refresh", <RefreshCw />, () =>
                setOffset((offset + 2) % 6),
              )}
            </div>
            <div className="examples">
              {[0, 1, 2, 3].map((i) => {
                const n = (i + offset) % 6,
                  Icon = icons[n];
                return (
                  <button
                    key={n}
                    onClick={() => {
                      write(examples[n][lang + 3]);
                      setMode("auto");
                      input.current?.focus();
                    }}
                  >
                    <span className={"tile c" + n}>
                      <Icon />
                    </span>
                    {examples[n][lang + 1]}
                    <ArrowUpRight />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    );
  }
  function notifications(data: Snapshot) {
    const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua);
    const supported =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    const installed =
      typeof window !== "undefined" &&
      matchMedia("(display-mode: standalone)").matches;
    async function enable(label: string) {
      if ((await Notification.requestPermission()) !== "granted")
        throw Error("pushDenied");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const raw = atob(data.push!.replace(/-/g, "+").replace(/_/g, "/"));
      const key = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        }));
      const { endpoint, keys } = sub.toJSON();
      await api("devices", { endpoint, keys, label });
      await refresh();
    }
    return (
      <>
        <p>{t("pushAbout")}</p>
        {!data.push ? (
          <p>{t("pushOff")}</p>
        ) : !supported ? (
          <p>{t(ios && !installed ? "pushInstall" : "pushUnsupported")}</p>
        ) : (
          <form
            onSubmit={submit((f) =>
              perform(() => enable(String(f.get("label")))),
            )}
          >
            <label>
              {t("deviceName")}
              <input
                name="label"
                required
                maxLength={60}
                defaultValue={
                  ios ? "iPhone" : /Android/.test(ua) ? "Android" : "Desktop"
                }
              />
            </label>
            <button className="primary" disabled={busy}>
              <Bell />
              {t("pushOn")}
            </button>
          </form>
        )}
        {data.devices?.map((e) => (
          <div key={e.id} className="row">
            <span>
              {e.data.label}
              <small>{e.data.endpoint}</small>
            </span>
            {button("delete", <Trash2 />, () => {
              if (confirm(t("confirm")))
                perform(async () => {
                  await api("devices/" + e.id, {}, "DELETE");
                  await refresh();
                });
            })}
          </div>
        ))}
        {data.devices?.length > 0 && <p>{t("pushTest")}</p>}
      </>
    );
  }
  function aiNote() {
    const g = store?.gateway;
    return g?.open
      ? t("aiOn").replace("{model}", g.model).replace("{cap}", money(g.taskCap))
      : t("gateway");
  }
  // First steps for a new workspace. Hidden when all are done or dismissed.
  function start(data: Snapshot) {
    const steps: [string, boolean, string][] = [
      ["startTask", data.tasks.length > 0, "home"],
      ["startProfile", data.profileSet, "settings"],
      ["startAi", !!data.gateway?.open, "settings"],
      ["startRoutine", data.automations.length > 0, "automations"],
    ];
    if (started || steps.every(([, ok]) => ok)) return null;
    return (
      <section className="start" aria-labelledby="start">
        <div className="subhead">
          <span id="start">{t("startTitle")}</span>
          {button("startHide", <X />, () => setStarted("1"))}
        </div>
        <ol>
          {steps.map(([k, ok, where]) => (
            <li key={k} className={ok ? "done" : undefined}>
              {ok ? (
                <span>
                  <Check aria-label={t("completed")} />
                  {t(k)}
                </span>
              ) : (
                <button
                  className="link"
                  onClick={() =>
                    where === "home" ? input.current?.focus() : go(where)
                  }
                >
                  {t(k)}
                  <ArrowUpRight />
                </button>
              )}
            </li>
          ))}
        </ol>
      </section>
    );
  }
  function recent(data: Snapshot) {
    const list = data.tasks
      .filter(
        (r) => r.state === "completed" && !["brief", "recap"].includes(r.kind),
      )
      .slice(0, 3);
    if (!list.length) return null;
    return (
      <section className="recent" aria-labelledby="recent">
        <div className="subhead">
          <span id="recent">{t("recent")}</span>
        </div>
        {list.map((r) => (
          <button
            key={r.id}
            className="row"
            onClick={() => go("tasks/" + r.id)}
          >
            <span className="title">
              {r.prompt.slice(0, 80)}
              <small>{ago(r.created)}</small>
            </span>
            <ArrowUpRight />
          </button>
        ))}
      </section>
    );
  }
  function today(data: Snapshot) {
    const isBrief = (r: Task) =>
      ["brief", "recap"].includes(r.kind) ||
      ["brief", "recap"].includes(r.detail);
    // Consecutive local days with at least one finished task. Today may still be empty.
    const days = new Set(
      data.tasks
        .filter((r) => r.state === "completed" && !isBrief(r))
        .map((r) => new Date(r.created).toDateString()),
    );
    const cursor = new Date();
    if (!days.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1);
    let streak = 0;
    while (days.has(cursor.toDateString())) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    const count = (states: string[]) =>
      data.tasks.filter((r) => states.includes(r.state) && !isBrief(r)).length;
    const review = count(["blocked", "failed", "paused"]);
    const working = count(["queued", "planning", "running", "validating"]);
    const finished = data.tasks.filter(
      (r) =>
        r.state === "completed" &&
        !isBrief(r) &&
        Date.now() - Date.parse(r.created) < 86400000,
    ).length;
    const next = data.automations
      .filter((e) => !e.data.run && !e.data.error && e.data.when)
      .sort((a, b) => Date.parse(a.data.when!) - Date.parse(b.data.when!))[0];
    const routine = data.automations.some((e) => e.data.routine === "brief");
    const latest = data.tasks.find(
      (r) =>
        (r.kind === "brief" || r.detail === "brief") && r.state === "completed",
    );
    return (
      <section className="today" aria-labelledby="today">
        <div className="subhead">
          <span id="today">{t("today")}</span>
          <button
            className="link"
            disabled={busy}
            onClick={() => send(t("brief"), "brief", true)}
          >
            {t("briefNow")}
          </button>
        </div>
        <button
          className="recap"
          disabled={busy}
          onClick={() => send(t("recap"), "recap", true)}
        >
          <span className="tile c1">
            <Share2 />
          </span>
          <span>
            {t("myWeek")}
            <small>{t("myWeekHint")}</small>
          </span>
          <ArrowUpRight />
        </button>
        {review + working + finished + streak ? (
          <div className="stats">
            {streak > 0 && (
              <span className="stat streak">
                <Flame aria-hidden />
                <strong>{streak}</strong>
                {t("streakDays")}
              </span>
            )}
            {review > 0 && (
              <button className="stat attention" onClick={() => go("tasks")}>
                <strong>{review}</strong>
                {t("needsYou")}
              </button>
            )}
            {working > 0 && (
              <button className="stat" onClick={() => go("tasks")}>
                <strong>{working}</strong>
                {t("working")}
              </button>
            )}
            {finished > 0 && (
              <button className="stat" onClick={() => go("files")}>
                <strong>{finished}</strong>
                {t("doneToday")}
              </button>
            )}
          </div>
        ) : (
          !routine && <p>{t("allClear")}</p>
        )}
        <div className="actions">
          {next && (
            <button className="row" onClick={() => go("automations")}>
              <Clock3 />
              <span>
                {t("nextUp")} ·{" "}
                {next.data.routine
                  ? t(next.data.routine)
                  : data.agents.find((a) => a.id === next.data.agent)?.data
                      .name}
                <small>
                  {date(next.data.when!)} · {t(next.data.repeat ?? "once")}
                </small>
              </span>
            </button>
          )}
          {latest && (
            <button className="row" onClick={() => go("tasks/" + latest.id)}>
              <FileText />
              <span>
                {t("latest")}
                <small>{date(latest.created)}</small>
              </span>
              <ArrowUpRight />
            </button>
          )}
          {!routine && (
            <button className="secondary" onClick={() => go("automations")}>
              <Plus />
              {t("setupBrief")}
            </button>
          )}
        </div>
      </section>
    );
  }
  // Opens the phone's share sheet (Instagram, WhatsApp, TikTok…) with the file
  // itself. Browsers without file sharing fall back to a download.
  function share(f: FileInfo) {
    perform(async () => {
      const blob = await (await fetch(url + "artifacts/" + f.id)).blob();
      const file = new File([blob], f.name, { type: f.mime });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: t("shareText") });
        } catch (e) {
          if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
        }
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = f.name;
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }
  // With data saver on, a picture loads only when it is opened.
  const light = (media: ReactNode) =>
    saver ? (
      <details>
        <summary>{t("showImage")}</summary>
        {media}
      </details>
    ) : (
      media
    );
  function files(list: FileInfo[], preview = false) {
    return list.map((f) => (
      <div className="file" key={f.id}>
        {preview &&
          f.mime === "image/png" &&
          light(
            <img
              className="preview"
              loading={saver ? "lazy" : undefined}
              src={url + "artifacts/" + f.id + "?preview"}
              alt={t(f.name === "recap.png" ? "recapAlt" : "poster")}
            />,
          )}
        {preview && f.mime === "video/mp4" && (
          <video
            controls
            preload={saver ? "none" : "metadata"}
            src={url + "artifacts/" + f.id + "?preview"}
          />
        )}
        {preview && f.mime === "image/svg+xml" && f.name !== "poster.svg" && (
          <img
            className="preview"
            src={url + "artifacts/" + f.id + "?preview"}
            alt={f.name}
          />
        )}
        {preview &&
          ["text/markdown", "text/plain", "text/csv", "text/html"].includes(
            f.mime,
          ) && <Preview id={f.id} name={f.name} mime={f.mime} t={t} />}
        <a className="row" download href={url + "artifacts/" + f.id}>
          <FileText />
          <span>
            {f.name}
            <small>{date(f.created)}</small>
          </span>
          <Download />
        </a>
        {preview && ["image/png", "video/mp4"].includes(f.mime) && (
          <button className="secondary share" onClick={() => share(f)}>
            <Share2 />
            {t("share")}
          </button>
        )}
      </div>
    ));
  }
  function status(state: string) {
    return (
      <span className={"status " + state}>
        {state === "completed" ? (
          <Check />
        ) : state === "blocked" || state === "failed" ? (
          <TriangleAlert />
        ) : (
          <Clock3 />
        )}
        {t(state)}
      </span>
    );
  }
  function tasks(data: Snapshot) {
    const needle = query.trim().toLowerCase();
    const found = data.tasks.filter(
      (r) =>
        (!filter ||
          (filter === "pinned"
            ? r.pinned
            : [r.state, r.role].includes(filter))) &&
        (!needle ||
          r.prompt.toLowerCase().includes(needle) ||
          t(r.state).toLowerCase().includes(needle) ||
          (r.role &&
            t("staff_" + r.role)
              .toLowerCase()
              .includes(needle))),
    );
    const filters = [
      ["", t("filterAll")],
      ["pinned", t("favorite")],
      ["blocked", t("blocked")],
      ["completed", t("completed")],
      ...["it", "cs", "marketing", "qa", "office", "dev"]
        .filter((r) => data.tasks.some((x) => x.role === r))
        .map((r) => [r, t("staff_" + r)]),
    ];
    const list = (
      <>
        <button className="primary" onClick={() => go("home")}>
          <Plus />
          {t("new")}
        </button>
        {!data.tasks.length && <p>{t("empty")}</p>}
        {data.tasks.length > 0 && (
          <>
            <label className="search">
              <Search aria-hidden />
              <input
                type="search"
                aria-label={t("searchTasks")}
                placeholder={t("searchTasks")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="filters" role="group" aria-label={t("filterLabel")}>
              {filters.map(([k, label]) => (
                <button
                  key={k}
                  className="secondary"
                  aria-pressed={filter === k}
                  onClick={() => setFilter(k)}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        {data.tasks.length > 0 && !found.length && <p>{t("noMatch")}</p>}
        <div className="tasklist">
          {found.map((r) => (
            <button
              key={r.id}
              className="row"
              aria-current={r.id === task?.id ? "true" : undefined}
              onClick={() => go("tasks/" + r.id)}
            >
              <span className="title">
                {r.pinned && <Star aria-label={t("favorite")} />}
                {r.prompt.slice(0, 100)}
                <small title={date(r.created)}>{ago(r.created)}</small>
              </span>
              {status(r.state)}
            </button>
          ))}
        </div>
      </>
    );
    if (!task) return list;
    return (
      <div className="panes">
        {/* Shown beside the result on tablets, open foldables and computers. */}
        <div className="list">{list}</div>
        <div className="detail">{detail(task)}</div>
      </div>
    );
  }
  function detail(task: Detail) {
    const actions =
      task.state === "paused"
        ? ["resume", "cancel"]
        : ["failed", "blocked", "cancelled"].includes(task.state)
          ? ["retry"]
          : task.state === "completed"
            ? []
            : ["pause", "cancel"];
    return (
      <>
        <button className="link" onClick={() => go("tasks")}>
          <ArrowLeft />
          {t("tasks")}
        </button>
        {task.role && (
          <span className={"rolebadge r-" + task.role}>
            {t("staff_" + task.role)}
          </span>
        )}
        <h1 dir="auto">{task.prompt}</h1>
        {status(task.state)}
        {task.detail && <p>{t(task.detail)}</p>}
        <div className="actions">
          <button
            className="primary"
            onClick={() => {
              write(task.prompt);
              setMode(task.mode);
              setProject(task.project ?? "");
              setUpload(
                task.attachment
                  ? { name: "attachment.txt", text: task.attachment }
                  : undefined,
              );
              go("home");
            }}
          >
            {t("revise")}
          </button>
          {task.state === "completed" && task.role !== "marketing" && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                send(t("promotePrompt"), "auto", false, "marketing", task.id)
              }
            >
              <Megaphone />
              {t("promote")}
            </button>
          )}
          <button
            className="secondary"
            aria-pressed={!!task.pinned}
            disabled={busy}
            onClick={() =>
              perform(async () => {
                const { pinned } = await api("tasks/" + task.id + "/pin", {
                  pinned: !task.pinned,
                });
                select({ ...task, pinned });
                await refresh();
              })
            }
          >
            <Star />
            {t("favorite")}
          </button>
          {terminal.includes(task.state) && task.state !== "paused" && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                perform(async () => {
                  const { id } = await api("tasks", {
                    requestId: crypto.randomUUID(),
                    prompt: task.prompt,
                    kind: task.kind,
                    mode: task.mode,
                    project: task.project,
                    attachment: task.attachment ?? null,
                    ...(task.role
                      ? { role: task.role, source: task.source ?? null }
                      : {}),
                  });
                  go("tasks/" + id);
                })
              }
            >
              <RotateCcw />
              {t("again")}
            </button>
          )}
          {actions.map((a) => (
            <button
              className="secondary"
              disabled={busy}
              key={a}
              onClick={() =>
                perform(async () => {
                  await api("tasks/" + task.id + "/" + a, {});
                  select(await api("tasks/" + task.id));
                })
              }
            >
              {t(a)}
            </button>
          ))}
        </div>
        {!!task.review?.length && (
          <section className="review" aria-labelledby="review">
            <h2 id="review">
              <ShieldAlert aria-hidden />
              {t("reviewTitle")}
            </h2>
            <p>{t("reviewAbout")}</p>
            <ul>
              {task.review.map((r) => (
                <li key={r.value}>
                  {t("review_" + r.kind)}: <strong>{r.value}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}
        {files(task.files, true)}
        {task.role && task.state === "completed" && (
          <section className="staffnext">
            <div className="actions" role="group" aria-label={t("rateLabel")}>
              <span>{t("rateLabel")}</span>
              {([true, false] as const).map((good) => (
                <button
                  key={String(good)}
                  className="secondary"
                  aria-pressed={task.rating === (good ? 1 : -1)}
                  disabled={busy}
                  onClick={() =>
                    perform(async () => {
                      const r = await api("tasks/" + task.id + "/rate", {
                        good,
                      });
                      select({ ...task, rating: good ? 1 : -1 });
                      setRated({
                        task: task.id,
                        note: r.learned ? "rateLearned" : "rateThanks",
                      });
                    })
                  }
                >
                  {good ? <ThumbsUp /> : <ThumbsDown />}
                  {t(good ? "rateGood" : "rateBad")}
                </button>
              ))}
            </div>
            {rated.task === task.id && <p role="status">{t(rated.note)}</p>}
            <form
              key={task.id}
              onSubmit={submit((f) =>
                send(
                  String(f.get("follow") ?? ""),
                  "auto",
                  false,
                  task.role!,
                  task.id,
                ),
              )}
            >
              <label>
                {t("followUp").replace("{staff}", t("staff_" + task.role))}
                <textarea
                  name="follow"
                  required
                  maxLength={8000}
                  placeholder={t("followHint")}
                  onKeyDown={quickSend}
                />
              </label>
              <button className="primary" disabled={busy}>
                {t("sendStaff")}
              </button>
            </form>
          </section>
        )}
        <h2>{t("history")}</h2>
        <ol aria-live="polite">
          {task.events.map((e) => (
            <li key={e.seq}>
              {t(e.state)} <small>{date(e.created)}</small>
            </li>
          ))}
        </ol>
        {terminal.includes(task.state) && (
          <button
            className="link destructive"
            disabled={busy}
            onClick={() =>
              confirm(t("deleteTaskAsk")) &&
              perform(async () => {
                await api("tasks/" + task.id, {}, "DELETE");
                await refresh();
                go("tasks");
              })
            }
          >
            <Trash2 />
            {t("deleteTask")}
          </button>
        )}
        <p>
          {t("cost")} · {money(task.cost?.spent ?? 0)}
          {task.cost?.held
            ? " · " + money(task.cost.held) + " " + t("heldTask")
            : ""}
        </p>
      </>
    );
  }
  function panel(data: Snapshot & { local: boolean }) {
    function mutate(path: string, body?: unknown, method?: string) {
      perform(async () => {
        await api(path, body, method);
        await refresh();
      });
    }
    function remove(collection: string, e: Entry) {
      return button("delete", <Trash2 />, () => {
        if (!confirm(t("confirm"))) return;
        const { note, project, routine, agent, when, zone, repeat, language } =
          e.data as Record<string, unknown>;
        const again =
          collection === "memory"
            ? { note, project: project ?? null }
            : collection === "automations" &&
                Date.parse(String(when)) > Date.now()
              ? {
                  ...(routine ? { routine } : { agent }),
                  when,
                  zone,
                  repeat,
                  language,
                }
              : null;
        perform(async () => {
          await api(collection + "/" + e.id, {}, "DELETE");
          setUndo(again ? () => () => api(collection, again) : undefined);
          await refresh();
        });
      });
    }
    function projectList() {
      return (
        <select
          aria-label={t("projects")}
          value={project}
          onChange={(e) => setProject(e.target.value)}
        >
          <option value="">{t("all")}</option>
          {data.projects.map((e) => (
            <option key={e.id} value={e.id}>
              {e.data.name}
            </option>
          ))}
        </select>
      );
    }
    function field(k: string, max = 80, initial?: string) {
      return (
        <label>
          {t(k)}
          <input name={k} required maxLength={max} defaultValue={initial} />
        </label>
      );
    }
    const active = data.agents.filter((e) => e.data.active);
    switch (page) {
      case "office": {
        const staff = [
          ["it", Wrench],
          ["cs", Headset],
          ["marketing", Megaphone],
          ["qa", FlaskConical],
          ["office", FileText],
          ["dev", CodeXml],
        ] as const;
        return (
          <>
            <p>{t("officeAbout")}</p>
            <p>
              {t("officeLimit").replace("{limit}", money(data.usage.limit))}
              {data.gateway?.taskCap
                ? " " +
                  t("officeTaskCap").replace(
                    "{cap}",
                    money(data.gateway.taskCap),
                  )
                : ""}
            </p>
            {!data.gateway?.open && (
              <p role="status" className="status blocked">
                <TriangleAlert aria-hidden />
                {t("officeNeedsAi")}{" "}
                <button className="link" onClick={() => go("settings")}>
                  {t("aiTitle")}
                  <ArrowUpRight />
                </button>
              </p>
            )}
            <div className="stafflist">
              {staff.map(([role, Icon]) => {
                const recent = data.tasks
                  .filter((r) => r.role === role)
                  .slice(0, 3);
                return (
                  <section className={"record staff r-" + role} key={role}>
                    <div className="stafftitle">
                      <span className="tile">
                        <Icon />
                      </span>
                      <span>
                        <strong>{t("staff_" + role)}</strong>
                        <small>{t("staffAbout_" + role)}</small>
                      </span>
                    </div>
                    <form
                      onSubmit={submit((f) =>
                        send(String(f.get("ask") ?? ""), "auto", false, role),
                      )}
                    >
                      <label>
                        {t("askStaff")}
                        <textarea
                          name="ask"
                          required
                          maxLength={8000}
                          placeholder={t("staffHint_" + role)}
                          onKeyDown={quickSend}
                        />
                      </label>
                      <div
                        className="chips"
                        role="group"
                        aria-label={t("examples")}
                      >
                        {[1, 2].map((n) => (
                          <button
                            key={n}
                            type="button"
                            className="chip"
                            onClick={(e) => {
                              const area = e.currentTarget.form!.ask;
                              area.value = t("chip_" + role + n);
                              area.focus();
                            }}
                          >
                            {t("chip_" + role + n)}
                          </button>
                        ))}
                      </div>
                      <div className="actions">
                        <button className="primary" disabled={busy}>
                          {t("sendStaff")}
                        </button>
                        <button
                          type="button"
                          className="icon"
                          title={t("voice")}
                          aria-label={t("voice")}
                          onClick={(e) => {
                            const area = e.currentTarget.form!.ask;
                            dictate((words) => {
                              area.value = (area.value + " " + words).trim();
                            });
                          }}
                        >
                          <Mic />
                        </button>
                      </div>
                    </form>
                    {recent.map((r) => (
                      <button
                        key={r.id}
                        className="row"
                        onClick={() => go("tasks/" + r.id)}
                      >
                        <span className="title">
                          {r.prompt.slice(0, 80)}
                          <small>{date(r.created)}</small>
                        </span>
                        {status(r.state)}
                      </button>
                    ))}
                  </section>
                );
              })}
            </div>
          </>
        );
      }
      case "tasks":
        return tasks(data);
      case "files":
        return data.files.length ? files(data.files) : <p>{t("emptyFiles")}</p>;
      case "projects":
        return (
          <>
            <form
              onSubmit={submit((f) =>
                mutate("projects", Object.fromEntries(f)),
              )}
            >
              {field("name")}
              <button className="primary">{t("add")}</button>
            </form>
            {data.projects.map((e) => (
              <section className="record" key={e.id}>
                <div className="row">
                  <strong>{e.data.name}</strong>
                  {remove("projects", e)}
                </div>
                <button
                  className="link"
                  onClick={() => {
                    setProject(e.id);
                    go("home");
                  }}
                >
                  <Plus />
                  {t("new")}
                </button>
                {data.tasks
                  .filter((r) => r.project === e.id)
                  .map((r) => (
                    <button
                      key={r.id}
                      className="row"
                      onClick={() => go("tasks/" + r.id)}
                    >
                      {r.prompt.slice(0, 75)}
                      {status(r.state)}
                    </button>
                  ))}
              </section>
            ))}
          </>
        );
      case "agents":
        return (
          <>
            <p>{t("permissions")}</p>
            <form
              key={editing?.id || "new-profile"}
              onSubmit={submit((f) =>
                perform(async () => {
                  const path = editing
                    ? "agents/" + editing.id + "/versions"
                    : "agents";
                  await api(path, {
                    ...Object.fromEntries(f),
                    budget: 0,
                    scope: "none",
                  });
                  setEditing(undefined);
                  await refresh();
                }),
              )}
            >
              {editing && (
                <>
                  <strong>
                    {t("revise")} · {editing.data.name} v{editing.version}
                  </strong>
                  <p>{t("newVersion")}</p>
                  <button type="button" onClick={() => setEditing(undefined)}>
                    {t("cancel")}
                  </button>
                </>
              )}
              {field("name", 80, editing?.data.name)}
              {field("objective", 300, editing?.data.objective)}
              <label>
                {t("tools")}
                <select name="tool" defaultValue={editing?.data.tool}>
                  {["checklist", "notes", "poster", "website", "table"].map(
                    (k) => (
                      <option key={k} value={k}>
                        {t(k)}
                      </option>
                    ),
                  )}
                </select>
              </label>
              {field("instructions", 600, editing?.data.instructions)}
              {field("test", 500, editing?.data.test)}
              <button className="primary">{t("dry")}</button>
            </form>
            {data.agents.map((e) => (
              <section className="record" key={e.id}>
                <div className="row">
                  <strong>
                    {e.data.name} · v{e.version}
                  </strong>
                  {remove("agents", e)}
                </div>
                <p>
                  {e.data.objective} · {t(e.data.tool!)}
                </p>
                <pre>{e.data.instructions}</pre>
                <p>
                  {t(e.data.active ? "active" : "tested")} ·{" "}
                  {e.data.example?.join(", ")}
                </p>
                <button
                  className="link"
                  onClick={() => {
                    setEditing(e);
                    window.scrollTo(0, 0);
                  }}
                >
                  {t("revise")}
                </button>
                {e.data.active ? (
                  <button
                    className="secondary"
                    onClick={() => send(e.data.instructions, e.data.tool, true)}
                  >
                    {t("run")}
                  </button>
                ) : (
                  <button
                    className="secondary"
                    onClick={() =>
                      mutate("agents/" + e.id + "/activate", {
                        version: e.version,
                      })
                    }
                  >
                    {t("activate")}
                  </button>
                )}
              </section>
            ))}
          </>
        );
      case "automations": {
        const morning = new Date();
        morning.setDate(morning.getDate() + 1);
        morning.setHours(7, 30, 0, 0);
        const local = new Date(
          morning.getTime() - morning.getTimezoneOffset() * 60000,
        )
          .toISOString()
          .slice(0, 16);
        return (
          <>
            <p>{t("routines")}</p>
            <form
              onSubmit={submit((f) => {
                const source = String(f.get("source"));
                mutate("automations", {
                  ...(source === "brief" || source === "recap"
                    ? { routine: source }
                    : { agent: source }),
                  when: new Date(String(f.get("when"))).toISOString(),
                  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                  repeat: f.get("repeat"),
                  language: lang ? "id" : "en",
                });
              })}
            >
              <label>
                {t("routine")}
                <select name="source">
                  <option value="brief">{t("brief")}</option>
                  <option value="recap">{t("recap")}</option>
                  {active.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.data.name} · v{e.version}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("repeat")}
                <select name="repeat" defaultValue="daily">
                  {["once", "daily", "weekdays", "weekly"].map((k) => (
                    <option key={k} value={k}>
                      {t(k)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {Intl.DateTimeFormat().resolvedOptions().timeZone}
                <input
                  required
                  type="datetime-local"
                  name="when"
                  defaultValue={local}
                />
              </label>
              <button className="primary">{t("schedule")}</button>
            </form>
            {!active.length && (
              <p>
                {t("first")}{" "}
                <button className="link" onClick={() => go("agents")}>
                  {t("agents")}
                  <ArrowUpRight />
                </button>
              </p>
            )}
            {data.automations.map((e) => (
              <div className="row" key={e.id}>
                <span>
                  {e.data.routine
                    ? t(e.data.routine)
                    : data.agents.find((a) => a.id === e.data.agent)?.data.name}
                  <small>
                    {t(e.data.repeat ?? "once")} · {date(e.data.when!)}
                    {e.data.count ? " · " + e.data.count + " " + t("runs") : ""}
                  </small>
                  {e.data.error && <strong role="alert">{t("failed")}</strong>}
                </span>
                {(e.data.run || e.data.last) && (
                  <button
                    onClick={() => go("tasks/" + (e.data.run || e.data.last))}
                  >
                    {t("tasks")}
                    <ArrowUpRight />
                  </button>
                )}
                {!e.data.run && remove("automations", e)}
              </div>
            ))}
          </>
        );
      }
      case "usage": {
        const used = data.usage.held + data.usage.spent;
        const fraction = used / data.usage.limit;
        const warning = [1, 0.9, 0.75, 0.5].find((mark) => fraction >= mark);
        return (
          <>
            <h2>{t("monthly")}</h2>
            <p className="figure">
              {money(data.usage.limit - data.usage.spent - data.usage.held)}{" "}
              {t("left")}
            </p>
            <progress
              aria-label={t("monthly")}
              max={data.usage.limit}
              value={data.usage.held + data.usage.spent}
            />
            <div className="row">
              {t("spent")}
              <strong>{money(data.usage.spent)}</strong>
            </div>
            <div className="row">
              {t("held")}
              <strong>{money(data.usage.held)}</strong>
            </div>
            {warning && (
              <p role="status" className="status blocked">
                <TriangleAlert aria-hidden />
                {new Intl.NumberFormat(language, {
                  style: "percent",
                  maximumFractionDigits: 1,
                }).format(fraction)}{" "}
                {t("budgetUsed")}
              </p>
            )}
            <Holds t={t} date={date} money={money} changed={refresh} />
            <section className="bystaff">
              <h2>{t("byStaff")}</h2>
              {!data.byStaff.length && <p>{t("byStaffEmpty")}</p>}
              {data.byStaff.map((r) => (
                <div className="row" key={r.role}>
                  <span>
                    {r.role ? t("staff_" + r.role) : "Devanira"}
                    <small>
                      {t("requestCount").replace("{n}", String(r.requests))}
                    </small>
                  </span>
                  <strong>{money(r.cost)}</strong>
                </div>
              ))}
            </section>
            <p>{t("notice")}</p>
            <p>{aiNote()}</p>
            {data.gateway?.open && (
              <>
                <div className="row">
                  {t("perTask")}
                  <strong>{money(data.gateway.taskCap)}</strong>
                </div>
                <div className="row">
                  {t("settlement")}
                  <strong>{t("settle_" + data.gateway.settlement)}</strong>
                </div>
              </>
            )}
          </>
        );
      }
      case "studio":
        return (
          <>
            <p>{t("creative")}</p>
            <form onSubmit={submit(() => send(art, tool))}>
              <label>
                {t("tools")}
                <select value={tool} onChange={(e) => setTool(e.target.value)}>
                  {["poster", "video", "website"].map((k) => (
                    <option key={k} value={k}>
                      {t(k)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("story")}
                <textarea
                  required
                  maxLength={8000}
                  value={art}
                  onChange={(e) => setArt(e.target.value)}
                />
              </label>
              <ol>
                {art
                  .split(/[\n|]/)
                  .filter(Boolean)
                  .map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
              </ol>
              <button className="primary">{t("export")}</button>
            </form>
          </>
        );
      case "settings":
        return (
          <>
            <nav className="toc" aria-label={t("tocLabel")}>
              {[
                "securityTitle",
                "dataTitle",
                "statusTitle",
                "installTitle",
                "profileTitle",
                "archiveTitle",
                "exportTitle",
                "aiTitle",
                "notifications",
                "memory",
              ].map((k) => (
                <button
                  key={k}
                  className="chip"
                  onClick={() => {
                    const h = document.getElementById("s-" + k);
                    h?.scrollIntoView();
                    h?.focus({ preventScroll: true });
                  }}
                >
                  {t(k)}
                </button>
              ))}
            </nav>
            <label className="row">
              <span>
                {t("viewLabel")}
                <small>{t("viewAbout")}</small>
              </span>
              <select
                name="view"
                value={view || "advanced"}
                onChange={(e) => setView(e.target.value)}
              >
                <option value="simple">{t("viewSimple")}</option>
                <option value="advanced">{t("viewAdvanced")}</option>
              </select>
            </label>
            <label className="row">
              {t("textSize")}
              <select
                name="textsize"
                value={textSize}
                onChange={(e) => setTextSize(e.target.value)}
              >
                <option value="">{t("sizeNormal")}</option>
                <option value="112.5%">{t("sizeLarge")}</option>
                <option value="125%">{t("sizeLarger")}</option>
              </select>
            </label>
            <label className="row">
              {t("theme")}
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                {["light", "dark", "system"].map((x) => (
                  <option key={x} value={x}>
                    {t(x)}
                  </option>
                ))}
              </select>
            </label>
            <label className="row">
              {t("language")}
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option value="en">English</option>
                <option value="id">Bahasa Indonesia</option>
              </select>
            </label>
            <label className="row">
              {t("direction")}
              <select value={dir} onChange={(e) => setDir(e.target.value)}>
                <option value="ltr">LTR</option>
                <option value="rtl">RTL</option>
              </select>
            </label>
            <label className="reveal">
              <input
                type="checkbox"
                checked={shortcuts === "on"}
                onChange={(e) => setShortcuts(e.target.checked ? "on" : "off")}
              />
              {t("shortcutsLabel")}
            </label>
            <label className="reveal">
              <input
                type="checkbox"
                checked={saver === "1"}
                onChange={(e) => setSaver(e.target.checked ? "1" : "")}
              />
              {t("saverLabel")}
            </label>
            <h2 id="s-securityTitle" tabIndex={-1}>
              {t("securityTitle")}
            </h2>
            <SecuritySettings t={t} date={date} local={data.local} />
            <h2 id="s-dataTitle" tabIndex={-1}>
              {t("dataTitle")}
            </h2>
            <DataSettings t={t} />
            <h2 id="s-statusTitle" tabIndex={-1}>
              {t("statusTitle")}
            </h2>
            <SystemStatus t={t} ai={data.gateway} />
            <p>
              {t("version")} {process.env.APP_VERSION} ·{" "}
              <a href="/changelog">{t("changelog")}</a>
            </p>
            <h2 id="s-installTitle" tabIndex={-1}>
              {t("installTitle")}
            </h2>
            {installed ? (
              <p>{t("installDone")}</p>
            ) : install ? (
              <button
                className="primary"
                onClick={() => {
                  install.prompt().catch(() => {});
                  setInstall(undefined);
                }}
              >
                <Smartphone />
                {t("installButton")}
              </button>
            ) : (
              <p>{t(apple ? "installApple" : "installOther")}</p>
            )}
            <h2 id="s-profileTitle" tabIndex={-1}>
              {t("profileTitle")}
            </h2>
            <p>{t("profileAbout")}</p>
            <BusinessProfile t={t} />
            <h2 id="s-archiveTitle" tabIndex={-1}>
              {t("archiveTitle")}
            </h2>
            <ArchiveSettings t={t} />
            <h2 id="s-exportTitle" tabIndex={-1}>
              {t("exportTitle")}
            </h2>
            <p>{t("exportAbout")}</p>
            <a className="secondary export" download href={url + "export"}>
              <Download />
              {t("exportButton")}
            </a>
            <h2 id="s-aiTitle" tabIndex={-1}>
              {t("aiTitle")}
            </h2>
            <KilatinSettings
              t={t}
              status={data.gateway}
              date={date}
              onSaved={() => setTimeout(() => refresh().catch(report), 31000)}
            />
            <h2 id="s-notifications" tabIndex={-1}>
              {t("notifications")}
            </h2>
            {notifications(data)}
            <h2 id="s-memory" tabIndex={-1}>
              {t("memory")}
            </h2>
            <form
              onSubmit={submit((f) =>
                mutate("memory", {
                  note: f.get("note"),
                  project: project || null,
                }),
              )}
            >
              {projectList()}
              {field("note", 500)}
              <button className="primary">{t("add")}</button>
            </form>
            {data.memory.map((e) =>
              correcting === e.id ? (
                <form
                  key={e.id}
                  onSubmit={submit((f) =>
                    perform(async () => {
                      await api("memory/" + e.id, {
                        version: e.version,
                        note: String(f.get("note")),
                      });
                      setCorrecting("");
                      await refresh();
                    }),
                  )}
                >
                  {field("note", 500, e.data.note)}
                  <div className="actions">
                    <button className="primary">{t("saveNote")}</button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setCorrecting("")}
                    >
                      {t("cancel")}
                    </button>
                  </div>
                </form>
              ) : (
                <div key={e.id} className="row">
                  <span className="title">
                    {e.data.note}
                    <small>
                      {data.projects.find((p) => p.id === e.data.project)?.data
                        .name || t("all")}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="link"
                    onClick={() => setCorrecting(e.id)}
                  >
                    {t("editNote")}
                  </button>
                  {remove("memory", e)}
                </div>
              ),
            )}
            {!data.local && (
              <button
                className="secondary"
                onClick={() =>
                  perform(async () => {
                    await api("session", {}, "DELETE");
                    write("");
                    location.reload();
                  })
                }
              >
                {t("logout")}
              </button>
            )}
          </>
        );
      case "help":
        return (
          <>
            <p>{t("guide")}</p>
            <p>{aiNote()}</p>
            <h2>{t("faqTitle")}</h2>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <details key={n}>
                <summary>{t("faqQ" + n)}</summary>
                <p>{t("faqA" + n)}</p>
              </details>
            ))}
            <h2>{t("reportTitle")}</h2>
            <Feedback
              t={t}
              date={date}
              about={
                typeof navigator === "undefined"
                  ? ""
                  : `v${process.env.APP_VERSION} · ${navigator.userAgent}`.slice(
                      0,
                      600,
                    )
              }
            />
            <p>
              <a href="/privacy">{t("privacy")}</a> ·{" "}
              <a href="/terms">{t("terms")}</a> ·{" "}
              <a href="/changelog">{t("changelog")}</a>
            </p>
            <h2>{t("examples")}</h2>
            {examples.map((e, i) => (
              <button
                className="row"
                key={i}
                onClick={() => {
                  write(e[3 + lang]);
                  setMode("auto");
                  go("home");
                }}
              >
                {e[1 + lang]}
                <ArrowUpRight />
              </button>
            ))}
          </>
        );
    }
  }
  const title = (
    <title>{(task ? task.prompt.slice(0, 60) : t(page)) + " · Devanira"}</title>
  );
  if (locked)
    return (
      <Landing t={t} language={language} setLanguage={setLanguage}>
        <title>Devanira</title>
        <form
          onSubmit={submit((f) =>
            perform(async () => {
              // Pasted keys often carry a trailing space or line break.
              const problem = await signIn(
                String(f.get("key") ?? "").trim(),
                String(f.get("code") ?? "").trim(),
              );
              if (["codeNeeded", "codeWrong"].includes(problem))
                setCodeNeeded(true);
              if (problem) return msg(problem);
              setCodeNeeded(false);
              await load();
            }),
          )}
        >
          <h2>{t("signInTitle")}</h2>
          {message && message !== "signIn" && <p role="alert">{t(message)}</p>}
          <label>
            {t("key")}
            <input
              type={reveal ? "text" : "password"}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              name="key"
              required
            />
          </label>
          {codeNeeded && (
            <label>
              {t("codeLabel")}
              <input
                name="code"
                required
                autoFocus
                autoComplete="one-time-code"
                autoCapitalize="characters"
                maxLength={40}
              />
            </label>
          )}
          <label className="reveal">
            <input
              type="checkbox"
              checked={reveal}
              onChange={(e) => setReveal(e.target.checked)}
            />
            {t("showKey")}
          </label>
          <button className="primary" disabled={busy}>
            {t("signIn")}
          </button>
        </form>
      </Landing>
    );
  return (
    <div className={"shell " + (slim ? "slim" : "")}>
      {title}
      {/* Not a real fragment link: the address hash belongs to the app's pages. */}
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.querySelector<HTMLElement>("main")?.focus();
        }}
      >
        {t("skip")}
      </a>
      <aside>{navigation()}</aside>
      <dialog
        aria-label={t("menu")}
        ref={menu}
        onClose={() => setDrawer(false)}
      >
        {drawer && <div className="drawer">{navigation()}</div>}
      </dialog>
      <CommandPalette
        open={palette}
        pages={[...pages, "help"]}
        t={t}
        onClose={() => setPalette(false)}
        onGo={go}
        onNew={(text) => {
          write(text);
          setMode("auto");
          go("home");
          setTimeout(() => input.current?.focus(), 50);
        }}
      />
      <main tabIndex={-1}>
        <header>
          {button(
            "menu",
            <PanelLeft />,
            () => setNarrow(slim ? "" : "1"),
            "icon desktop",
          )}
          {button("menu", <Menu />, () => setDrawer(true), "icon mobile")}
          <span className="crumb">{t(page)}</span>
          <span className="wordmark">
            <Wordmark height={17} />
          </span>
          <span className="spacer" />
          {button("searchAll", <Search />, () => setPalette(true))}
          {button(dark ? "light" : "dark", dark ? <Sun /> : <Moon />, () =>
            setTheme(dark ? "light" : "dark"),
          )}
          {button("help", <CircleHelp />, () => go("help"), "icon desktop")}
        </header>
        {!online && (
          <p className="offline" role="status">
            <WifiOff aria-hidden />
            {t("offlineNow")}
          </p>
        )}
        {message && (
          <div className="notice" role="alert">
            <Info />
            {t(message)}
            {/^file|^conflict|^unsupported/.test(message) ? (
              button("close", <X />, () => msg(""))
            ) : (
              <button onClick={load}>{t("retry")}</button>
            )}
          </div>
        )}
        {undo && (
          <div className="notice undo" role="status">
            {t("deleted")}
            <button
              onClick={() =>
                perform(async () => {
                  await undo();
                  setUndo(undefined);
                  await refresh();
                })
              }
            >
              {t("undo")}
            </button>
            {button("close", <X />, () => setUndo(undefined))}
          </div>
        )}
        {page === "home" ? (
          home()
        ) : (
          <section
            className={
              "content" +
              (page === "office" || (page === "tasks" && task) ? " wide" : "")
            }
          >
            {!(page === "tasks" && task) && <h1>{t(page)}</h1>}
            {store ? panel(store) : <p role="status">{t("loading")}</p>}
          </section>
        )}
      </main>
      <nav className="bottom" aria-label={t("menu")}>
        {[...pages.slice(0, 3), "more"].map((k) => {
          const Icon = nav[k as keyof typeof nav] ?? Ellipsis;
          return (
            <button
              key={k}
              aria-current={k === page ? "page" : undefined}
              onClick={() => (k === "more" ? setDrawer(true) : go(k))}
            >
              <Icon />
              {t(k)}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
