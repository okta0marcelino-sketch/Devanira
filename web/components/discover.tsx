"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiError, api, useAction, useApi } from "@/lib/api";
import { number } from "@/lib/format";
import { BAND, POLICY, STAGE, stageTone } from "@/lib/labels";
import type { Country, Industry, Lead, Page } from "@/lib/types";
import { useApp } from "./app";
import { Button, ButtonLink, Demo, Dialog, Empty, Head, Input, Loading, Note, Problem, Select, Tag, TextArea, Tick } from "./ui";

const SECTOR: Record<string, string> = { primary: "Primary", secondary: "Secondary", tertiary: "Tertiary", quaternary: "Quaternary", quinary: "Quinary" };

export function IndustryOptions({ items }: { items: Industry[] }) {
  const { t, locale } = useApp();
  return Object.keys(SECTOR).map((s) => (
    <optgroup key={s} label={t(SECTOR[s]!)}>
      {items.filter((i) => i.sector === s && i.parent).sort((a, b) => (a.names[locale] ?? "").localeCompare(b.names[locale] ?? "")).map((i) => <option key={i.code} value={i.code}>{i.names[locale] ?? i.names.en}</option>)}
    </optgroup>
  ));
}

function Add({ close, done }: { close: () => void; done: () => void }) {
  const { t } = useApp();
  const router = useRouter();
  const taxonomy = useApi<{ items: Industry[] }>("/taxonomy");
  const countries = useApi<{ items: Country[] }>("/countries");
  const { busy, error, run } = useAction();
  const [many, setMany] = useState(false);
  const [result, setResult] = useState<{ added: number; duplicates: number; errors: { row: number; message: string }[] } | null>(null);
  const [text, setText] = useState("");
  const one = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, x]) => x !== ""));
    void run(async () => {
      try {
        const r = await api<{ id: string }>("/companies", { body: { ...v, research: v.research === "on" } });
        router.push(`/companies/${r.id}`);
      } catch (x) {
        if (x instanceof ApiError && x.code === "duplicate" && x.details.id) router.push(`/companies/${x.details.id}`);
        else throw x;
      }
    });
  };
  if (result) {
    return (
      <div className="grid gap-4">
        <p>{t("{added} added, {duplicates} already in your list.", { added: result.added, duplicates: result.duplicates })}</p>
        {!!result.errors.length && <ul className="text-sm text-slate">{result.errors.map((x) => <li key={x.row}>{t("Row {n}", { n: x.row })}: {t(x.message)}</li>)}</ul>}
        <Button kind="primary" onClick={() => { done(); close(); }}>{t("Done")}</Button>
      </div>
    );
  }
  if (many) {
    return (
      <div className="grid gap-5">
        <Problem error={error} />
        <div className="grid gap-1.5"><label htmlFor="csv" className="text-sm font-medium">{t("CSV file")}</label><input id="csv" type="file" accept=".csv,text/csv" className="field" onChange={async (e) => setText((await e.target.files?.[0]?.text()) ?? "")} /></div>
        <TextArea label={t("Or paste the rows")} rows={6} value={text} onChange={(e) => setText(e.target.value)} hint={t("First row: name,domain,country,industry. Only the name is required. Research starts when you ask for it.")} />
        <div className="flex flex-wrap gap-3"><Button kind="primary" busy={busy} disabled={!text.trim()} onClick={() => run(async () => setResult(await api("/companies/import", { body: { text } })))}>{t("Import")}</Button><Button kind="plain" onClick={() => setMany(false)}>{t("Add one instead")}</Button></div>
      </div>
    );
  }
  return (
    <form className="grid gap-5" onSubmit={one}>
      <Problem error={error} />
      <Input label={t("Company name")} name="name" required maxLength={200} />
      <Input label={t("Website")} name="domain" placeholder="example.com" inputMode="url" hint={t("Without a website there is little to research.")} />
      <Select label={t("Country")} name="country" defaultValue=""><option value="">{t("Not sure")}</option>{countries.data?.items.filter((c) => !c.demo).map((c) => <option key={c.code} value={c.code}>{t(c.name)}</option>)}</Select>
      <Select label={t("Industry")} name="industry" defaultValue=""><option value="">{t("Not sure")}</option>{taxonomy.data && <IndustryOptions items={taxonomy.data.items} />}</Select>
      <Tick name="research" defaultChecked label={t("Research it now")} hint={t("Uses one company from this month's quota.")} />
      <div className="flex flex-wrap gap-3"><Button type="submit" kind="primary" busy={busy}>{t("Add company")}</Button><Button kind="plain" onClick={() => setMany(true)}>{t("Import a CSV file")}</Button></div>
    </form>
  );
}

export function Discover() {
  const { t, can, locale } = useApp();
  const [f, setF] = useState({ q: "", country: "", industry: "", band: "", sort: "score", saved: "", dismissed: "" });
  const [more, setMore] = useState<{ base: string; items: Lead[]; next: string | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const taxonomy = useApi<{ items: Industry[] }>("/taxonomy");
  const countries = useApi<{ items: Country[] }>("/countries");
  const { busy, error: moreError, run } = useAction();
  const query = "/companies?" + new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const { data, error, reload, loading } = useApi<Page<Lead>>(query, 20_000);
  const extra = more?.base === query ? more : null;
  const items = [...(data?.items ?? []), ...(extra?.items ?? [])].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
  const next = extra ? extra.next : data?.next_cursor;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const filtered = Object.entries(f).some(([k, v]) => v && k !== "sort");
  const names = new Map(taxonomy.data?.items.map((i) => [i.code, i.names[locale] ?? i.names.en ?? i.code]));
  const country = countries.data?.items.find((c) => c.code === f.country);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Head title={t("Discover")} actions={can("research") && <Button kind="primary" onClick={() => setAdding(true)}>{t("Add companies")}</Button>}>
        {t("Companies your agents found, strongest first. Each one shows where its facts come from.")}
      </Head>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2 lg:col-span-2"><Input label={t("Search")} type="search" value={f.q} onChange={set("q")} placeholder={t("Name or website")} /></div>
        <Button className="sm:hidden" aria-expanded={open} aria-controls="filters" onClick={() => setOpen(!open)}>{open ? t("Hide filters") : t("Filters")}</Button>
        <div id="filters" className={`${open ? "grid" : "hidden"} gap-4 sm:contents`}>
        <Select label={t("Country")} value={f.country} onChange={set("country")}><option value="">{t("All")}</option>{countries.data?.items.map((c) => <option key={c.code} value={c.code}>{t(c.name)}</option>)}</Select>
        <Select label={t("Industry")} value={f.industry} onChange={set("industry")}><option value="">{t("All")}</option>{taxonomy.data && <IndustryOptions items={taxonomy.data.items} />}</Select>
        <Select label={t("Strength")} value={f.band} onChange={set("band")}><option value="">{t("All")}</option>{Object.entries(BAND).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select>
        </div>
      </form>
      <div className={`${open ? "flex" : "hidden"} mb-4 sm:flex flex-wrap items-center gap-x-6 gap-y-1 text-sm`}>
        <Tick label={t("Saved only")} checked={!!f.saved} onChange={(e) => setF((s) => ({ ...s, saved: e.target.checked ? "true" : "" }))} />
        <Tick label={t("Newest first")} checked={f.sort === "new"} onChange={(e) => setF((s) => ({ ...s, sort: e.target.checked ? "new" : "score" }))} />
        <Tick label={t("Show dismissed")} checked={!!f.dismissed} onChange={(e) => setF((s) => ({ ...s, dismissed: e.target.checked ? "true" : "" }))} />
      </div>
      {country && country.policy !== "reviewed" && <div className="mb-6"><Note tone="warn" title={`${t(country.name)}: ${t(POLICY[country.policy]![0])}`}>{country.policy === "sandbox_only" ? t("Email to this country goes to the sandbox only.") : t("You can research here. Email stays blocked until a reviewer records the rules for this country.")}</Note></div>}
      {loading ? <Loading rows={6} /> : error && !data ? <Problem error={error} retry={reload} /> : !items.length ? (
        filtered ? <Empty title={t("No company matches")} action={<Button onClick={() => setF({ q: "", country: "", industry: "", band: "", sort: "score", saved: "", dismissed: "" })}>{t("Clear the filters")}</Button>} />
          : <Empty title={t("No companies yet")} action={<>{can("agents") && <ButtonLink kind="primary" href="/agents/new">{t("Create an agent")}</ButtonLink>}{can("research") && <Button onClick={() => setAdding(true)}>{t("Add companies")}</Button>}</>}>{t("An agent looks for companies on its own. You can also add the ones you know.")}</Empty>
      ) : (
        <>
          <ul className="border-t border-line">
            {items.map((c) => (
              <li key={c.id} className="border-b border-line">
                <Link href={`/companies/${c.id}`} className="grid min-h-20 grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3 gap-y-1 py-4 hover:bg-sunken/60 sm:grid-cols-[2.75rem_minmax(0,1fr)_auto] sm:items-center">
                  <span className="num font-serif text-2xl leading-none">{c.score === null ? <span className="text-slate" aria-label={t("Not scored yet")}>–</span> : <span aria-label={t("Score {n} of 100", { n: c.score })}>{c.score}</span>}</span>
                  <span className="min-w-0">
                    <span className="block font-medium break-words">{c.name}</span>
                    <span className="block text-sm text-slate">{[names.get(c.industry ?? "") ?? t("Industry unknown"), t(countries.data?.items.find((x) => x.code === c.country)?.name ?? "Country unknown"), c.domain ?? t("No website found by us")].join(" · ")}</span>
                  </span>
                  <span className="col-start-2 flex flex-wrap gap-1.5 sm:col-start-3 sm:justify-end">{c.demo && <Demo />}{c.band && <Tag tone={["Hot", "Warm"].includes(c.band) ? "good" : "neutral"}>{t(BAND[c.band]!)}</Tag>}<Tag tone={stageTone(c.stage)}>{t(STAGE[c.stage] ?? c.stage)}</Tag></span>
                </Link>
              </li>
            ))}
          </ul>
          <Problem error={moreError} />
          <p className="mt-5 flex flex-wrap items-center gap-4 text-sm text-slate">{t("{n} shown", { n: number(locale, items.length) })}
            {next && <Button busy={busy} onClick={() => run(async () => { const p = await api<Page<Lead>>(`${query}&cursor=${next}`); setMore({ base: query, items: [...(extra?.items ?? []), ...p.items], next: p.next_cursor }); })}>{t("Show more")}</Button>}
          </p>
        </>
      )}
      <Dialog title={t("Add companies")} open={adding} close={() => setAdding(false)}><Add close={() => setAdding(false)} done={reload} /></Dialog>
    </>
  );
}
