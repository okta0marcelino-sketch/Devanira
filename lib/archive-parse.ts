// Parses chat exports from ChatGPT, Claude and Gemini (Google Takeout) into
// short archive items. Pure functions: they run in the browser before upload,
// so a large export never has to cross the server's request size limit.

export type ArchiveSource = "chatgpt" | "claude" | "gemini" | "other";
export type ArchiveItem = {
  source: ArchiveSource;
  title: string;
  created: string | null;
  text: string;
};

const MAX_TEXT = 6000;
type Turn = { who: "user" | "ai"; text: string };
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const iso = (v: unknown) => {
  if (typeof v === "number" && Number.isFinite(v))
    return new Date(v > 1e12 ? v : v * 1000).toISOString();
  if (typeof v === "string" && !Number.isNaN(Date.parse(v)))
    return new Date(v).toISOString();
  return null;
};
const stripHtml = (html: string) =>
  html
    .replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

function render(turns: Turn[]) {
  const lines = turns
    .map((t) => ({ ...t, text: t.text.replace(/\n{3,}/g, "\n\n").trim() }))
    .filter((t) => t.text)
    .map((t) => (t.who === "user" ? "Saya: " : "AI: ") + t.text);
  const text = lines.join("\n\n");
  return text.length > MAX_TEXT ? text.slice(0, MAX_TEXT - 1) + "…" : text;
}
function item(
  source: ArchiveSource,
  title: string,
  created: string | null,
  turns: Turn[],
): ArchiveItem | null {
  const text = render(turns);
  if (!text) return null;
  const name = (title || turns.find((t) => t.who === "user")?.text || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  return { source, title: name || "Tanpa judul", created, text };
}

// ChatGPT conversations.json: [{ title, create_time, mapping: { id: { message } } }]
function chatgpt(c: Obj) {
  const nodes = Object.values(isObj(c.mapping) ? c.mapping : {})
    .map((n) => (isObj(n) && isObj(n.message) ? n.message : null))
    .filter((m): m is Obj => !!m)
    .sort((a, b) => Number(a.create_time ?? 0) - Number(b.create_time ?? 0));
  const turns: Turn[] = [];
  for (const m of nodes) {
    const role = isObj(m.author) ? str(m.author.role) : "";
    if (role !== "user" && role !== "assistant") continue;
    const content = isObj(m.content) ? m.content : {};
    const parts = Array.isArray(content.parts) ? content.parts : [];
    const text = parts.filter((p) => typeof p === "string").join("\n");
    turns.push({ who: role === "user" ? "user" : "ai", text });
  }
  return item("chatgpt", str(c.title), iso(c.create_time), turns);
}

// Claude conversations.json: [{ name, created_at, chat_messages: [{ sender, text, content }] }]
function claude(c: Obj) {
  const msgs = Array.isArray(c.chat_messages) ? c.chat_messages : [];
  const turns: Turn[] = msgs.filter(isObj).map((m) => {
    const blocks = Array.isArray(m.content) ? m.content.filter(isObj) : [];
    const text =
      str(m.text) ||
      blocks
        .filter((b) => b.type === "text")
        .map((b) => str(b.text))
        .join("\n");
    return { who: str(m.sender) === "human" ? "user" : "ai", text };
  });
  return item("claude", str(c.name), iso(c.created_at), turns);
}

// Gemini via Google Takeout My Activity: [{ header, title: "Prompted …", time, safeHtmlItem: [{ html }] }]
function gemini(a: Obj) {
  const prompt = str(a.title).replace(/^Prompted\s+/i, "");
  const html = Array.isArray(a.safeHtmlItem)
    ? a.safeHtmlItem
        .filter(isObj)
        .map((h) => str(h.html))
        .join("\n")
    : "";
  return item("gemini", prompt.slice(0, 120), iso(a.time), [
    { who: "user", text: prompt },
    { who: "ai", text: stripHtml(html) },
  ]);
}

// Anything else: { messages: [{ role, content }] } or { prompt, response } pairs.
function other(o: Obj) {
  if (Array.isArray(o.messages)) {
    const turns: Turn[] = o.messages.filter(isObj).map((m) => ({
      who: ["user", "human"].includes(str(m.role)) ? "user" : "ai",
      text: str(m.content) || str(m.text),
    }));
    return item(
      "other",
      str(o.title) || str(o.name),
      iso(o.created ?? o.date),
      turns,
    );
  }
  const q = ["prompt", "question", "input", "user", "pertanyaan"]
    .map((k) => str(o[k]))
    .find(Boolean);
  const r = [
    "response",
    "answer",
    "output",
    "assistant",
    "jawaban",
    "text",
    "content",
  ]
    .map((k) => str(o[k]))
    .find(Boolean);
  if (!q && !r) return null;
  return item("other", str(o.title), iso(o.created ?? o.date), [
    { who: "user", text: q ?? "" },
    { who: "ai", text: r ?? "" },
  ]);
}

export function detect(entry: unknown): ArchiveSource | null {
  if (!isObj(entry)) return null;
  if (isObj(entry.mapping)) return "chatgpt";
  if (Array.isArray(entry.chat_messages)) return "claude";
  if (
    /^Prompted\s/i.test(str(entry.title)) ||
    /gemini|bard/i.test(str(entry.header))
  )
    return "gemini";
  return "other";
}

// Accepts the parsed JSON of one export file (or pasted text) and returns items.
export function parseExport(json: unknown): ArchiveItem[] {
  const list = Array.isArray(json)
    ? json
    : isObj(json) && Array.isArray(json.conversations)
      ? json.conversations
      : [json];
  const out: ArchiveItem[] = [];
  for (const entry of list) {
    if (!isObj(entry)) continue;
    const kind = detect(entry);
    const parsed =
      kind === "chatgpt"
        ? chatgpt(entry)
        : kind === "claude"
          ? claude(entry)
          : kind === "gemini"
            ? gemini(entry)
            : other(entry);
    if (parsed) out.push(parsed);
  }
  return out;
}
