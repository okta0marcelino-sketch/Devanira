// The daily brief is a read-only digest of the owner's own workspace.
// It never calls the network, a model or a tool, and costs nothing.
import type { Tx } from "./db";
import { usage } from "./budget";

const copy = {
  en: {
    title: "Daily brief",
    attention: "Needs your attention",
    progress: "In progress",
    done: "Finished in the last 24 hours",
    upcoming: "Coming up in the next 7 days",
    remember: "Remember",
    budget: "Budget",
    none: "Nothing here.",
    clear: "You're all caught up. Nothing needs a decision today.",
    files: "files",
    spent: "spent",
    held: "reserved",
    of: "of",
    routine: "Daily brief",
    state: {
      blocked: "needs review",
      failed: "failed",
      paused: "paused",
      queued: "queued",
      planning: "checking",
      running: "working",
      validating: "checking output",
    } as Record<string, string>,
    repeat: {
      once: "once",
      daily: "every day",
      weekdays: "weekdays",
      weekly: "every week",
    } as Record<string, string>,
  },
  id: {
    title: "Ringkasan harian",
    attention: "Perlu perhatian Anda",
    progress: "Sedang berjalan",
    done: "Selesai dalam 24 jam terakhir",
    upcoming: "Jadwal 7 hari ke depan",
    remember: "Ingat",
    budget: "Anggaran",
    none: "Tidak ada.",
    clear: "Semua beres. Tidak ada yang perlu diputuskan hari ini.",
    files: "berkas",
    spent: "terpakai",
    held: "dicadangkan",
    of: "dari",
    routine: "Ringkasan harian",
    state: {
      blocked: "perlu ditinjau",
      failed: "gagal",
      paused: "dijeda",
      queued: "antre",
      planning: "diperiksa",
      running: "diproses",
      validating: "hasil diperiksa",
    } as Record<string, string>,
    repeat: {
      once: "sekali",
      daily: "setiap hari",
      weekdays: "hari kerja",
      weekly: "setiap minggu",
    } as Record<string, string>,
  },
};
export const briefLanguage = (prompt: string) =>
  /\b(ringkasan harian|brifing|rangkuman)\b/i.test(prompt) ? "id" : "en";
const line = (s: string, max = 90) => {
  const flat = s.replace(/\s+/g, " ").trim();
  // Keep owner text inert in Markdown viewers.
  const safe = flat.replace(/([\\`*_[\]<>#|])/g, "\\$1");
  return safe.length > max ? safe.slice(0, max - 1) + "…" : safe;
};
const money = (n: number) => "$" + (n / 1e6).toFixed(2);

// A scheduled task uses its schedule's zone; a manual one uses the host default.
export async function zoneOf(q: Tx, owner: string, self: string) {
  const [origin] =
    await q`select data->>'zone' as zone from records where owner=${owner} and collection='automations' and (data->>'last'=${self} or data->>'run'=${self}) limit 1`;
  return (origin?.zone as string) ?? process.env.DEVANIRA_TIMEZONE ?? "UTC";
}
export async function brief(
  q: Tx,
  owner: string,
  self: string,
  project: string | null,
  language: "en" | "id",
  now = new Date(),
) {
  const zone = await zoneOf(q, owner, self);
  const c = copy[language];
  const when = (d: Date, zone?: string) => {
    try {
      return new Intl.DateTimeFormat(language === "id" ? "id-ID" : "en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: zone,
        timeZoneName: "short",
      }).format(d);
    } catch {
      return d.toISOString();
    }
  };
  const open =
    await q`select prompt,state from tasks where owner=${owner} and id<>${self} and state in ('blocked','failed','paused','queued','planning','running','validating') order by created desc limit 20`;
  const attention = open.filter((r) =>
    ["blocked", "failed", "paused"].includes(r.state),
  );
  const progress = open.filter((r) => !attention.includes(r));
  const done =
    await q`select t.prompt, count(f.id)::int as files from tasks t left join files f on f.owner=t.owner and f.task=t.id
      where t.owner=${owner} and t.id<>${self} and t.state='completed' and t.kind<>'brief' and t.detail<>'brief'
        and t.created>${now}::timestamptz-interval '24 hours'
      group by t.id,t.prompt,t.created order by t.created desc limit 10`;
  const upcoming =
    await q`select s.data, a.data->>'name' as agent from records s
      left join records a on a.owner=s.owner and a.collection='agents' and a.id::text=s.data->>'agent'
      where s.owner=${owner} and s.collection='automations' and not s.data?'run' and not s.data?'error'
        and (s.data->>'when')::timestamptz between ${now}::timestamptz and ${now}::timestamptz+interval '7 days'
      order by (s.data->>'when')::timestamptz limit 10`;
  const notes =
    await q`select data->>'note' as note from records where owner=${owner} and collection='memory'
      and (data->>'project' is null or data->>'project'=${project}) order by created desc limit 5`;
  const money_ = await usage(owner);
  const list = (rows: string[]) =>
    rows.length ? rows.map((r) => "- " + r).join("\n") : c.none;
  const parts = [
    `# ${c.title} · ${when(now, zone)}`,
    attention.length || progress.length ? "" : c.clear,
    `## ${c.attention}\n\n${list(attention.map((r) => `${line(r.prompt)} (${c.state[r.state] ?? r.state})`))}`,
    `## ${c.progress}\n\n${list(progress.map((r) => `${line(r.prompt)} (${c.state[r.state] ?? r.state})`))}`,
    `## ${c.done}\n\n${list(done.map((r) => `${line(r.prompt)} · ${r.files} ${c.files}`))}`,
    `## ${c.upcoming}\n\n${list(
      upcoming.map(
        (r) =>
          `${when(new Date(r.data.when), r.data.zone)} · ${line(r.data.routine ? c.routine : (r.agent ?? "?"), 60)} (${c.repeat[r.data.repeat ?? "once"]})`,
      ),
    )}`,
    `## ${c.remember}\n\n${list(notes.map((r) => line(r.note, 200)))}`,
    `## ${c.budget}\n\n${money(money_.spent)} ${c.spent} · ${money(money_.held)} ${c.held} · ${c.of} ${money(money_.limit)}`,
  ];
  return parts.filter(Boolean).join("\n\n") + "\n";
}
