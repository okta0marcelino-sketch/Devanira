// "Fox Trail" weekly recap: a 1080x1920 story card made to be shared.
// It carries counts only, never task text, file names or memory, so posting it
// publicly is safe. Its privacy receipt proves what this assistant did NOT do.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import type { Tx } from "./db";

export const recapLanguage = (prompt: string) =>
  /\b(rekap|minggu saya|jejak rubah)\b/i.test(prompt) ? "id" : "en";

const copy = {
  en: {
    heading: "My week with Devanira",
    finished: "tasks finished",
    streak: (n: number) => (n === 1 ? "1-day streak" : `${n}-day streak`),
    busiest: "Busiest day",
    focus: "Focus",
    receipt: "PRIVACY RECEIPT",
    aiCalls: "Requests sent to AI",
    aiSpend: "AI spend",
    memory: "Archive excerpts shared with AI",
    host: "Where my data lives",
    hostValue: "My own server",
    of: "of",
    tagline: "Private AI that answers to you",
    none: "Rest week",
    ranks: ["Sleepy Fox", "Explorer Fox", "Hunter Fox", "Legend Fox"],
    kinds: {
      checklist: "Checklists",
      notes: "Notes",
      poster: "Posters",
      video: "Videos",
      website: "Websites",
      table: "Tables",
      model: "AI answers",
    } as Record<string, string>,
    alt: "Weekly recap card",
  },
  id: {
    heading: "Mingguku bersama Devanira",
    finished: "tugas selesai",
    streak: (n: number) => `${n} hari beruntun`,
    busiest: "Hari tersibuk",
    focus: "Fokus",
    receipt: "STRUK PRIVASI",
    aiCalls: "Permintaan ke AI",
    aiSpend: "Biaya AI",
    memory: "Cuplikan arsip ke AI",
    host: "Lokasi data saya",
    hostValue: "Server saya sendiri",
    of: "dari",
    tagline: "AI pribadi yang patuh padamu",
    none: "Minggu istirahat",
    ranks: [
      "Rubah Tidur",
      "Rubah Penjelajah",
      "Rubah Pemburu",
      "Rubah Legenda",
    ],
    kinds: {
      checklist: "Daftar tugas",
      notes: "Catatan",
      poster: "Poster",
      video: "Video",
      website: "Situs web",
      table: "Tabel",
      model: "Jawaban AI",
    } as Record<string, string>,
    alt: "Kartu rekap mingguan",
  },
};
export const rank = (finished: number) =>
  finished >= 15 ? 3 : finished >= 5 ? 2 : finished >= 1 ? 1 : 0;

export type Stats = {
  finished: number;
  streak: number;
  busiest: string | null;
  focus: { kind: string; n: number }[];
  aiCalls: number;
  aiSpend: number;
  shared: number;
  limit: number;
  from: Date;
  to: Date;
};

// Days are counted in the owner's zone. A streak ends at the first day without a finished task.
export async function stats(
  q: Tx,
  owner: string,
  self: string,
  zone: string,
  now = new Date(),
): Promise<Stats> {
  const [base] =
    await q`select count(*)::int as finished from tasks where owner=${owner} and id<>${self}
      and state='completed' and kind not in ('brief','recap') and detail not in ('brief','recap')
      and created > ${now}::timestamptz - interval '7 days'`;
  const days =
    await q`select distinct (created at time zone ${zone})::date as d from tasks
      where owner=${owner} and state='completed' and kind not in ('brief','recap') and detail not in ('brief','recap')
        and created > ${now}::timestamptz - interval '400 days' order by d desc`;
  const [today] =
    await q`select (${now}::timestamptz at time zone ${zone})::date as d`;
  let streak = 0;
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const cursor = new Date(today.d);
  // Today may still be empty; the streak then counts from yesterday.
  if (days.length && day(new Date(days[0].d)) !== day(cursor))
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  for (const r of days) {
    if (day(new Date(r.d)) !== day(cursor)) break;
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  const [busy] =
    await q`select to_char(created at time zone ${zone}, 'ID') as dow, count(*)::int as n from tasks
      where owner=${owner} and state='completed' and kind not in ('brief','recap') and detail not in ('brief','recap')
        and created > ${now}::timestamptz - interval '7 days'
      group by dow order by n desc, dow limit 1`;
  const focus =
    await q`select case when kind='auto' then detail else kind end as kind, count(*)::int as n from tasks
      where owner=${owner} and state='completed' and kind not in ('brief','recap') and detail not in ('brief','recap')
        and created > ${now}::timestamptz - interval '7 days'
      group by 1 order by n desc, 1 limit 3`;
  const [archive] =
    await q`select count(*)::int as n from audit where owner=${owner} and action='archive_shared'
      and created > ${now}::timestamptz - interval '7 days'`;
  const [ai] =
    await q`select count(*)::int as calls, coalesce(sum(coalesce(actual,reserved)),0)::bigint as spend from ledger
      where owner=${owner} and created > ${now}::timestamptz - interval '7 days'`;
  return {
    finished: base.finished,
    streak,
    busiest: busy ? busy.dow : null,
    focus: focus.map((r) => ({
      kind: r.kind === "modelHold" ? "model" : r.kind,
      n: r.n,
    })),
    aiCalls: ai.calls,
    aiSpend: Number(ai.spend),
    shared: archive.n,
    limit: 5_000_000,
    from: new Date(now.getTime() - 6 * 86400000),
    to: now,
  };
}

const xml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const colors = ["#2F7A5E", "#782C42", "#C6A76D"];

export async function card(
  s: Stats,
  language: "en" | "id",
  zone: string,
): Promise<{ png: Buffer; text: string }> {
  const c = copy[language];
  const locale = language === "id" ? "id-ID" : "en-GB";
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...o, timeZone: zone }).format(d);
  const range = `${fmt(s.from, { day: "numeric", month: "short" })} – ${fmt(s.to, { day: "numeric", month: "short", year: "numeric" })}`;
  const busiest = s.busiest
    ? new Intl.DateTimeFormat(locale, {
        weekday: "long",
        timeZone: "UTC",
      }).format(
        // 2024-01-01 was a Monday (ISO day 1).
        new Date(Date.UTC(2024, 0, Number(s.busiest))),
      )
    : "—";
  const r = rank(s.finished);
  const money = (n: number) => "$" + (n / 1e6).toFixed(2);
  const total = s.focus.reduce((a, f) => a + f.n, 0) || 1;
  let x = 90;
  const bars = s.focus
    .map((f, i) => {
      const w = Math.max(24, Math.round((900 * f.n) / total));
      const out = `<rect x="${x}" y="1010" width="${w}" height="34" rx="17" fill="${colors[i]}"/>`;
      x += w + 6;
      return out;
    })
    .join("");
  const legend = s.focus
    .map(
      (f, i) =>
        `<circle cx="${100 + i * 300}" cy="1092" r="11" fill="${colors[i]}"/><text x="${122 + i * 300}" y="1101" font-size="30">${xml(c.kinds[f.kind] ?? f.kind)} ${f.n}</text>`,
    )
    .join("");
  const row = (y: number, k: string, v: string) =>
    `<text x="130" y="${y}" font-size="32" fill="#4A5A52">${xml(k)}</text><text x="950" y="${y}" font-size="34" font-weight="bold" text-anchor="end" fill="#103D32">${xml(v)}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#103D32"/><stop offset="1" stop-color="#0B2A22"/></linearGradient></defs>
<rect width="1080" height="1920" fill="url(#g)"/>
<circle cx="1080" cy="0" r="340" fill="#782C42" opacity=".85"/>
<path d="M120 120Q120 170 170 170Q120 170 120 220Q120 170 70 170Q120 170 120 120" fill="#C6A76D"/>
<g font-family="DejaVu Sans" fill="#F8F5ED">
<text x="90" y="300" font-family="DejaVu Serif" font-size="58">${xml(c.heading)}</text>
<text x="90" y="360" font-size="32" fill="#C6A76D">${xml(range)}</text>
<text x="90" y="720" font-family="DejaVu Serif" font-size="230" font-weight="bold">${s.finished}</text>
<text x="90" y="790" font-size="44">${xml(s.finished ? c.finished : c.none)}</text>
<rect x="90" y="840" width="${Math.min(900, 64 + c.ranks[r].length * 21)}" height="64" rx="32" fill="#C6A76D"/>
<text x="120" y="884" font-size="32" font-weight="bold" fill="#103D32">${xml(c.ranks[r])}</text>
<text x="990" y="884" font-size="34" text-anchor="end">${xml(c.streak(s.streak))}</text>
${s.focus.length ? `<text x="90" y="990" font-size="28" fill="#C6A76D">${xml(c.focus.toUpperCase())}</text>${bars}${legend}` : ""}
<text x="90" y="1200" font-size="32">${xml(c.busiest)}: ${xml(busiest)}</text>
</g>
<g font-family="DejaVu Sans Mono">
<rect x="90" y="1310" width="900" height="470" rx="20" fill="#F8F5ED"/>
<text x="540" y="1385" font-size="34" font-weight="bold" text-anchor="middle" fill="#103D32" letter-spacing="6">${xml(c.receipt)}</text>
<line x1="130" y1="1420" x2="950" y2="1420" stroke="#103D32" stroke-width="3" stroke-dasharray="12 10"/>
${row(1490, c.aiCalls, String(s.aiCalls))}
${row(1560, c.aiSpend, `${money(s.aiSpend)} ${c.of} ${money(s.limit)}`)}
${row(1630, c.memory, String(s.shared))}
${row(1700, c.host, c.hostValue)}
<line x1="130" y1="1740" x2="950" y2="1740" stroke="#103D32" stroke-width="3" stroke-dasharray="12 10"/>
</g>
<g font-family="DejaVu Serif" fill="#F8F5ED">
<text x="90" y="1855" font-size="44">Devanira</text>
<text x="990" y="1855" font-family="DejaVu Sans" font-size="28" text-anchor="end" fill="#C6A76D">${xml(c.tagline)}</text>
</g></svg>`;
  // The fox mascot sleeps on an empty week and stands taller as the rank rises.
  const fox = await sharp(await readFile(join(process.cwd(), "public/fox.png")))
    .resize({ width: [340, 400, 460, 520][r] })
    .modulate({ brightness: r === 0 ? 0.75 : 1 })
    .png()
    .toBuffer();
  const meta = await sharp(fox).metadata();
  const png = await sharp(Buffer.from(svg))
    .composite([
      {
        input: fox,
        left: 1080 - (meta.width ?? 0) - 40,
        top: 805 - (meta.height ?? 0),
      },
    ])
    .png()
    .toBuffer();
  const text = [
    `# ${c.heading} · ${range}`,
    "",
    `- ${s.finished} ${c.finished} · ${c.ranks[r]}`,
    `- ${c.streak(s.streak)}`,
    `- ${c.busiest}: ${busiest}`,
    ...s.focus.map((f) => `- ${c.kinds[f.kind] ?? f.kind}: ${f.n}`),
    "",
    `## ${c.receipt}`,
    "",
    `- ${c.aiCalls}: ${s.aiCalls}`,
    `- ${c.aiSpend}: ${money(s.aiSpend)} ${c.of} ${money(s.limit)}`,
    `- ${c.memory}: ${s.shared}`,
    `- ${c.host}: ${c.hostValue}`,
    "",
  ].join("\n");
  return { png, text };
}
