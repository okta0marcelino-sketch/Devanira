"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api, useAction, useApi } from "@/lib/api";
import { fromMinor, moment, money, toMinor } from "@/lib/format";
import { EVENT, MODE, NEED, ROLE } from "@/lib/labels";
import type { Business, Country, Industry, Mode, Product, Sender, Workspace } from "@/lib/types";
import { useApp } from "./app";
import { Checks } from "./campaigns";
import { IndustryOptions } from "./discover";
import { CURRENCIES, save } from "./sales";
import { Button, Dialog, Empty, Head, Input, Loading, Note, Problem, Section, Select, Tag, TextArea, Tick } from "./ui";

const fields = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
};
const PARTS = [["business", "Business"], ["products", "Products"], ["email", "Email"], ["team", "Team"], ["control", "Control"], ["industries", "Industries"], ["data", "Data and log"]] as const;
type Part = (typeof PARTS)[number][0];

export function Settings() {
  const { t } = useApp();
  const [part, setPart] = useState<Part>("business");
  useEffect(() => {
    const read = () => { const h = location.hash.slice(1); if (PARTS.some(([k]) => k === h)) setPart(h as Part); };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const Body = { business: BusinessPart, products: Products, email: Email, team: Team, control: Control, industries: Industries, data: Data }[part];
  return (
    <>
      <Head title={t("Settings")} />
      <nav aria-label={t("Settings")} className="-mx-4 mb-8 flex overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        {PARTS.map(([k, name]) => <a key={k} href={"#" + k} aria-current={k === part ? "true" : undefined} className="-mb-px flex min-h-11 items-center border-b-2 border-transparent px-3 whitespace-nowrap text-slate first:ps-0 hover:text-ink aria-[current]:border-gold aria-[current]:font-medium aria-[current]:text-ink">{t(name)}</a>)}
      </nav>
      <Body />
    </>
  );
}

export function BusinessForm({ start, done }: { start: Partial<Business> | null; done: () => void }) {
  const { t, can } = useApp();
  const countries = useApi<{ items: Country[] }>("/countries");
  const { busy, error, run } = useAction();
  if (!countries.data) return <Loading />;
  const text = (v: string) => v.trim() || null;
  return (
    <form className="grid max-w-xl gap-5" onSubmit={(e) => { const v = fields(e); void run(async () => { await api("/business", { method: "PUT", body: { ...v, domain: text(v.domain!), country: v.country || null } }); done(); }); }}>
      <Problem error={error} />
      <fieldset disabled={!can("catalog")} className="contents">
        <Input label={t("Business name")} name="name" required defaultValue={start?.name} />
        <Input label={t("Website")} name="domain" defaultValue={start?.domain ?? ""} placeholder="example.com" />
        <TextArea label={t("What you do")} name="description" defaultValue={start?.description} hint={t("One or two sentences. It appears in the drafts.")} />
        <Input label={t("Legal name")} name="legal_name" defaultValue={start?.legal_name} hint={t("Appears below every email.")} />
        <TextArea label={t("Postal address")} name="postal_address" rows={2} defaultValue={start?.postal_address} hint={t("Many countries require it in business email.")} />
        <Select label={t("Country")} name="country" defaultValue={start?.country ?? ""}><option value="">{t("Not sure")}</option>{countries.data.items.filter((c) => !c.demo).map((c) => <option key={c.code} value={c.code}>{t(c.name)}</option>)}</Select>
        {can("catalog") && <div><Button type="submit" kind="primary" busy={busy}>{t("Save")}</Button></div>}
      </fieldset>
    </form>
  );
}

function BusinessPart() {
  const { t, say } = useApp();
  const { data, error, loading, reload } = useApi<Business | null>("/business");
  if (error) return <Problem error={error} retry={reload} />;
  if (loading) return <Loading />;
  return <BusinessForm start={data ?? null} done={() => say(t("Saved."))} />;
}

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

function ProductForm({ start, done }: { start: Product | null; done: () => void }) {
  const { t, locale } = useApp();
  const taxonomy = useApi<{ items: Industry[] }>("/taxonomy");
  const { busy, error, run } = useAction();
  const [industries, setIndustries] = useState(start?.industries ?? []);
  const name = (c: string) => { const i = taxonomy.data?.items.find((x) => x.code === c); return i?.names[locale] ?? i?.names.en ?? c; };
  return (
    <form className="grid gap-5" onSubmit={(e) => {
      const form = new FormData(e.currentTarget);
      const v = fields(e);
      const price = v.price ? toMinor(v.price, v.currency!) : null;
      const body = { sku: v.sku, name: v.name, description: v.description, deliverables: lines(v.deliverables!), exclusions: lines(v.exclusions!), industries, solves: form.getAll("solves"), discovery_question: v.question, min_price: price, currency: price === null ? null : v.currency, price_approved: v.price_approved === "on", active: v.active === "on", capacity: start?.capacity ?? "", sla: start?.sla ?? "", disclaimer: start?.disclaimer ?? "", portfolio_url: v.portfolio || null };
      void run(async () => { await api(start ? `/products/${start.id}` : "/products", { method: start ? "PUT" : "POST", body }); done(); });
    }}>
      <Problem error={error} />
      <div className="grid gap-5 sm:grid-cols-[1fr_9rem]"><Input label={t("Name")} name="name" required defaultValue={start?.name} /><Input label={t("Code (SKU)")} name="sku" required pattern="[A-Za-z0-9._\-]+" defaultValue={start?.sku} /></div>
      <TextArea label={t("Description")} name="description" defaultValue={start?.description} />
      <fieldset><legend className="mb-1 text-sm font-medium">{t("Which needs does it solve?")}</legend><div className="grid sm:grid-cols-2">{Object.entries(NEED).map(([k, n]) => <Tick key={k} name="solves" value={k} label={t(n)} defaultChecked={start?.solves.includes(k)} />)}</div></fieldset>
      <div>
        <Select label={t("Industries it is made for")} value="" onChange={(e) => e.target.value && setIndustries((s) => [...new Set([...s, e.target.value])])} hint={industries.length ? undefined : t("None chosen means every industry.")}><option value="">{t("Add an industry")}</option>{taxonomy.data && <IndustryOptions items={taxonomy.data.items} />}</Select>
        <p className="mt-2 flex flex-wrap gap-2">{industries.map((c) => <button key={c} type="button" onClick={() => setIndustries((s) => s.filter((x) => x !== c))} className="min-h-9 rounded-sm border border-line px-2 text-sm" aria-label={t("Remove {name}", { name: name(c) })}>{name(c)} ×</button>)}</p>
      </div>
      <TextArea label={t("What the customer receives")} name="deliverables" defaultValue={start?.deliverables.join("\n")} hint={t("One per line")} />
      <TextArea label={t("What is not included")} name="exclusions" defaultValue={start?.exclusions.join("\n")} hint={t("One per line")} />
      <Input label={t("Question that opens the conversation")} name="question" maxLength={300} defaultValue={start?.discovery_question} />
      <Input label={t("Link to an example")} name="portfolio" type="url" defaultValue={start?.portfolio_url ?? ""} />
      <div className="grid grid-cols-[1fr_7rem] gap-4"><Input label={t("Lowest price")} name="price" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" defaultValue={start?.min_price != null ? fromMinor(start.min_price, start.currency!) : ""} /><Select label={t("Currency")} name="currency" defaultValue={start?.currency ?? "IDR"}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
      <div><Tick name="price_approved" defaultChecked={start?.price_approved} label={t("This price is approved")} hint={t("Only an approved price may appear in a proposal.")} /><Tick name="active" defaultChecked={start?.active} label={t("Active")} hint={t("Agents suggest active products only.")} /></div>
      <Button type="submit" kind="primary" busy={busy}>{t("Save")}</Button>
    </form>
  );
}

function Products() {
  const { t, locale, can, say } = useApp();
  const { data, error, reload } = useApi<{ items: Product[] }>("/products");
  const claims = useApi<{ items: { id: string; text: string; evidence_url: string }[] }>("/claims");
  const { busy, error: failed, run } = useAction();
  const [edit, setEdit] = useState<Product | "new" | null>(null);
  if (error && !data) return <Problem error={error} retry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      <Section title={t("Products and services")} hint={t("Agents match these with what a company seems to need.")} actions={can("catalog") && <Button onClick={() => setEdit("new")}>{t("Add a product")}</Button>}>
        {!data.items.length ? <Empty title={t("No products yet")}>{t("Without an active product, agents research but cannot suggest an offer.")}</Empty> : <ul className="border-t border-line">{data.items.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"><span className="min-w-0"><span className="block font-medium">{p.name}</span><span className="text-sm text-slate">{p.solves.map((s) => t(NEED[s] ?? s)).join(", ")}{p.min_price !== null && ` · ${t("from {price}", { price: money(locale, p.min_price, p.currency!) })}`}</span></span><span className="flex items-center gap-3"><Tag tone={p.active ? "good" : "neutral"}>{p.active ? t("Active") : t("Not active")}</Tag>{can("catalog") && <Button aria-label={t("Edit {name}", { name: p.name })} onClick={() => setEdit(p)}>{t("Edit")}</Button>}</span></li>
        ))}</ul>}
      </Section>
      <Section title={t("Statements you can prove")} hint={t("Kept with their evidence for your team. Drafts do not use them yet.")}>
        <Problem error={failed} />
        <ul className="mb-5">{claims.data?.items.map((c) => <li key={c.id} className="flex items-center justify-between gap-3 border-b border-line py-2"><span>{c.text}<br /><a href={c.evidence_url} className="text-sm break-all text-slate underline" target="_blank" rel="noreferrer noopener">{c.evidence_url}</a></span>{can("catalog") && <Button kind="plain" busy={busy} onClick={() => run(async () => { await api("/claims/" + c.id, { method: "DELETE" }); await claims.reload(); })}>{t("Remove")}</Button>}</li>)}</ul>
        {can("catalog") && <form className="grid max-w-xl gap-4" onSubmit={(e) => { const form = e.currentTarget; const v = fields(e); void run(async () => { await api("/claims", { body: v }); form.reset(); await claims.reload(); }); }}><Input label={t("Statement")} name="text" required minLength={3} maxLength={500} /><Input label={t("Link to the evidence")} name="evidence_url" type="url" required /><div><Button type="submit" busy={busy}>{t("Add")}</Button></div></form>}
      </Section>
      <Dialog title={edit === "new" ? t("Add a product") : t("Edit product")} open={!!edit} close={() => setEdit(null)}>{edit && <ProductForm start={edit === "new" ? null : edit} done={() => { setEdit(null); void reload(); say(t("Saved.")); }} />}</Dialog>
    </>
  );
}

function Email() {
  const { t, can, space, say } = useApp();
  const { data, error, reload } = useApi<{ items: Sender[] }>("/senders");
  const live = useApi<{ on: boolean; steps: { step: string; done: boolean }[] }>("/workspace/live-email");
  const blocked = useApi<{ counts: Record<string, number> }>("/suppressions");
  const { busy, error: failed, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [record, setRecord] = useState<Record<string, string>>({});
  const [typed, setTyped] = useState("");
  if (error && !data) return <Problem error={error} retry={reload} />;
  if (!data) return <Loading />;
  const total = Object.values(blocked.data?.counts ?? {}).reduce((a, b) => a + b, 0);
  const ready = live.data?.steps.every((s) => s.done);
  return (
    <>
      <div className="mb-6 empty:hidden"><Problem error={failed} /></div>
      <Section title={t("Senders")} hint={t("The sandbox reaches nobody. Use it until everything below is complete.")} actions={can("settings") && <Button onClick={() => setAdding(true)}>{t("Add a sender")}</Button>}>
        <ul className="border-t border-line">{data.items.map((s) => (
          <li key={s.id} className="border-b border-line py-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><span className="min-w-0 break-all"><span className="font-medium">{s.kind === "sandbox" ? t("Sandbox") : s.from_name}</span>{s.kind === "smtp" && <span className="block text-sm text-slate">{s.from_email} · {s.host}</span>}</span>
              <span className="flex flex-wrap items-center gap-3">{s.kind === "smtp" && <Tag tone={!s.healthy ? "bad" : s.verified_at && s.checks.ok ? "good" : "warn"}>{!s.healthy ? t("Disconnected") : s.verified_at && s.checks.ok ? t("Verified") : t("Not verified")}</Tag>}
                {s.kind === "smtp" && can("settings") && s.healthy && <><Button busy={busy} onClick={() => run(async () => { const r = await api<Sender>(`/senders/${s.id}/verify`, { body: {} }); setRecord((x) => ({ ...x, [s.id]: r.dns_record! })); await Promise.all([reload(), live.reload()]); })}>{t("Check DNS")}</Button><Button kind="plain" busy={busy} onClick={() => run(async () => { await api(`/senders/${s.id}`, { method: "DELETE" }); await reload(); })}>{t("Disconnect")}</Button></>}</span></div>
            {record[s.id] && <div className="mt-4 grid gap-3"><p>{t("Add this TXT record to {domain}, then check again.", { domain: s.from_email.split("@")[1]! })}</p><code className="rounded-md bg-sunken p-3 text-sm break-all">{record[s.id]}</code></div>}
            {s.kind === "smtp" && s.checks.spf !== undefined && <div className="mt-3"><Checks items={(["owned", "spf", "dkim", "dmarc"] as const).map((k) => ({ name: k === "owned" ? t("Domain is yours") : k.toUpperCase(), ok: !!s.checks[k] }))} /></div>}
          </li>
        ))}</ul>
      </Section>
      <Section title={t("Real email")} hint={t("Off until every step is done and an owner turns it on.")}>
        {live.data && <><div className="mb-5"><Checks items={live.data.steps.map((s) => ({ name: s.step, ok: s.done }))} /></div>
          {live.data.on ? <div className="grid justify-items-start gap-3"><Note tone="bad" title={t("Real email is on for this workspace.")} />{can("settings") && <Button busy={busy} onClick={() => run(async () => { await api("/workspace/live-email", { body: { on: false } }); await live.reload(); say(t("Real email is off.")); })}>{t("Turn off")}</Button>}</div>
            : space?.role === "owner" && ready ? <form className="grid max-w-md gap-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("/workspace/live-email", { body: { on: true, confirm: typed } }); setTyped(""); await live.reload(); say(t("Real email is on.")); }); }}><Input label={t("Type SEND REAL EMAIL to confirm")} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /><Button type="submit" kind="danger" busy={busy} disabled={typed !== "SEND REAL EMAIL"}>{t("Turn on real email")}</Button></form>
            : <p className="text-slate">{ready ? t("Only an owner can turn it on.") : t("Some steps are not done. The server, the platform and the country reviews are up to the platform owner.")}</p>}</>}
      </Section>
      <Section title={t("Blocked addresses")} hint={t("Opt-outs, bounces and complaints. An address never leaves this list.")}>
        <p className="mb-4">{t("{n} addresses", { n: total })}</p>
        {can("compliance") && <form className="flex max-w-md items-end gap-3" onSubmit={(e) => { const form = e.currentTarget; const v = fields(e); void run(async () => { await api("/suppressions", { body: v }); form.reset(); await blocked.reload(); say(t("Blocked.")); }); }}><div className="grow"><Input label={t("Address to block")} name="address" type="email" required /></div><Button type="submit" busy={busy}>{t("Block")}</Button></form>}
      </Section>
      <Dialog title={t("Add a sender")} open={adding} close={() => setAdding(false)}>
        <form className="grid gap-5" onSubmit={(e) => { const v = fields(e); void run(async () => { const s = await api<Sender>("/senders", { body: { ...v, port: Number(v.port) } }); setRecord((x) => ({ ...x, [s.id]: s.dns_record! })); setAdding(false); await reload(); }); }}>
          <Problem error={failed} />
          <Input label={t("Sender name")} name="from_name" required /><Input label={t("Sender address")} name="from_email" type="email" required />
          <div className="grid grid-cols-[1fr_7rem] gap-4"><Input label={t("Mail server (SMTP)")} name="host" required placeholder="smtp.example.com" /><Select label={t("Port")} name="port"><option>587</option><option>2525</option></Select></div>
          <Input label={t("User name")} name="username" autoComplete="off" required /><Input label={t("Password")} name="password" type="password" autoComplete="off" required hint={t("Stored encrypted. Nobody can read it back.")} />
          <Input label={t("DKIM selector")} name="dkim_selector" required hint={t("Your mail provider shows it next to the DKIM record.")} />
          <Button type="submit" kind="primary" busy={busy}>{t("Add")}</Button>
        </form>
      </Dialog>
    </>
  );
}

type Members = { items: { id: string; name: string; email: string; role: string }[]; invitations: { id: string; email: string; role: string }[]; seats: { used: number; limit: number } };
const ROLE_HELP: Record<string, string> = { owner: "Everything, including members, billing and deletion", manager: "Runs agents, approves emails and changes settings", operator: "Researches, writes drafts and works with customers", compliance: "Reviews regulated industries, blocks addresses and reads the log", viewer: "Reads only" };

function Team() {
  const { t, can, me, say } = useApp();
  const { data, error, reload } = useApi<Members>("/members");
  const { busy, error: failed, run } = useAction();
  const [link, setLink] = useState("");
  if (error && !data) return <Problem error={error} retry={reload} />;
  if (!data) return <Loading />;
  const roles = Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>);
  return (
    <>
      <div className="mb-6 empty:hidden"><Problem error={failed} /></div>
      <Section title={t("People")} hint={t("{used} of {limit} seats used", { used: data.seats.used, limit: data.seats.limit })}>
        <ul className="border-t border-line">
          {data.items.map((m) => <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"><span className="min-w-0"><span className="font-medium">{m.name}</span>{m.id === me?.id && ` (${t("you")})`}<span className="block text-sm break-all text-slate">{m.email}</span></span>
            {can("members") ? <span className="flex items-center gap-3"><select className="field" aria-label={t("Role of {name}", { name: m.name })} value={m.role} disabled={busy} onChange={(e) => { const role = e.target.value; void run(async () => { try { await api(`/members/${m.id}`, { method: "PATCH", body: { role } }); say(t("Role changed.")); } finally { await reload(); } }); }}>{roles}</select>{m.id !== me?.id && <Button kind="plain" busy={busy} onClick={() => run(async () => { await api(`/members/${m.id}`, { method: "DELETE" }); await reload(); })}>{t("Remove")}</Button>}</span> : <Tag>{t(ROLE[m.role]!)}</Tag>}</li>)}
          {data.invitations.map((i) => <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"><span><span className="break-all">{i.email}</span><span className="block text-sm text-slate">{t("Invited as {role}", { role: t(ROLE[i.role]!) })}</span></span>{can("members") && <Button kind="plain" busy={busy} onClick={() => run(async () => { await api(`/invitations/${i.id}`, { method: "DELETE" }); await reload(); })}>{t("Withdraw")}</Button>}</li>)}
        </ul>
      </Section>
      {can("members") && <Section title={t("Invite somebody")}>
        {link && <div className="mb-4"><Note tone="warn" title={t("This is a development server without email.")}><a className="underline" href={link}>{t("Invitation link")}</a></Note></div>}
        <form className="grid max-w-xl gap-5" onSubmit={(e) => { const form = e.currentTarget; const v = fields(e); void run(async () => { const r = await api<{ development_token?: string }>("/members/invite", { body: v }); form.reset(); setLink(r.development_token ? "/invite#" + r.development_token : ""); await reload(); say(t("Invitation sent.")); }); }}><Input label={t("Email address")} name="email" type="email" required /><Select label={t("Role")} name="role" defaultValue="operator">{roles}</Select><div><Button type="submit" kind="primary" busy={busy}>{t("Invite")}</Button></div></form>
      </Section>}
      <Section title={t("What each role may do")}><dl className="grid gap-2">{Object.entries(ROLE_HELP).map(([k, v]) => <div key={k} className="grid sm:grid-cols-[8rem_1fr]"><dt className="font-medium">{t(ROLE[k]!)}</dt><dd className="text-slate">{t(v)}</dd></div>)}</dl></Section>
    </>
  );
}

export function StopButton() {
  const { t, space, can, reload, say } = useApp();
  const { busy, error, run } = useAction();
  if (!space || !can("agents")) return null;
  const set = (on: boolean) => run(async () => { const r = await api<{ cancelled: number }>("/workspace/emergency-stop", { body: { on } }); await reload(); say(on ? t("Stopped. {n} waiting messages were taken back.", { n: r.cancelled }) : t("Work can start again. Messages that were taken back stay unsent.")); });
  return <div className="grid justify-items-start gap-3"><Problem error={error} /><Button kind={space.emergency_stop ? "quiet" : "danger"} busy={busy} onClick={() => set(!space.emergency_stop)}>{space.emergency_stop ? t("Allow work again") : t("Stop everything")}</Button></div>;
}

function Control() {
  const { t, can, say, reload: refresh } = useApp();
  const { data: w, error, reload } = useApi<Workspace>("/workspace");
  const { busy, error: failed, run } = useAction();
  const [mode, setMode] = useState<Mode | null>(null);
  const [typed, setTyped] = useState("");
  if (error && !w) return <Problem error={error} retry={reload} />;
  if (!w) return <Loading />;
  const chosen = mode ?? w.mode;
  const change = (body: object) => run(async () => { await api("/workspace", { method: "PATCH", body }); setMode(null); setTyped(""); await Promise.all([reload(), refresh()]); say(t("Saved.")); });
  return (
    <>
      <div className="mb-6 empty:hidden"><Problem error={failed} /></div>
      <Section title={t("Emergency stop")} hint={t("Stops every agent and takes back every message that has not left.")}><StopButton /></Section>
      <Section title={t("How much agents may do")}>
        <form onSubmit={(e) => { e.preventDefault(); void change({ mode: chosen, ...(chosen === "autonomous" && { confirm: typed }) }); }}>
          <fieldset disabled={!can("settings")} className="grid gap-1"><legend className="sr-only">{t("Mode")}</legend>{(Object.keys(MODE) as Mode[]).map((m) => <label key={m} className="flex cursor-pointer gap-3 py-2"><input type="radio" name="mode" className="mt-0.5 size-5 accent-(--brand)" checked={chosen === m} onChange={() => setMode(m)} /><span><span className="font-medium">{t(MODE[m]![0])}</span><span className="block text-slate">{t(MODE[m]![1])}</span></span></label>)}</fieldset>
          {chosen === "autonomous" && w.mode !== "autonomous" && <div className="mt-3 max-w-sm"><Input label={t("Type AUTONOMOUS to confirm")} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></div>}
          {can("settings") && chosen !== w.mode && <Button type="submit" className="mt-4" kind="primary" busy={busy} disabled={chosen === "autonomous" && typed !== "AUTONOMOUS"}>{t("Save")}</Button>}
        </form>
      </Section>
      {can("settings") && <Section title={t("Workspace")}><form className="grid max-w-xl gap-5" onSubmit={(e) => { const v = fields(e); void change({ name: v.name, timezone: v.timezone, daily_send_quota: Number(v.quota) }); }}>
        <Input label={t("Name")} name="name" required defaultValue={w.name} />
        <Zones value={w.timezone} />
        <Input label={t("Emails per day, at most")} name="quota" type="number" min={0} max={50} defaultValue={w.daily_send_quota} required />
        <div><Button type="submit" busy={busy}>{t("Save")}</Button></div>
      </form></Section>}
    </>
  );
}

export function Zones({ value }: { value: string }) {
  const { t } = useApp();
  const all = Intl.supportedValuesOf("timeZone");
  return <Select label={t("Time zone")} name="timezone" defaultValue={value}>{!all.includes(value) && <option>{value}</option>}{all.map((z) => <option key={z}>{z}</option>)}</Select>;
}

function Industries() {
  const { t, locale, can, say } = useApp();
  const { data, error, reload } = useApi<{ items: Industry[] }>("/taxonomy");
  const { busy, error: failed, run } = useAction();
  if (error && !data) return <Problem error={error} retry={reload} />;
  if (!data) return <Loading />;
  const own = data.items.filter((i) => i.custom);
  return (
    <>
      <Section title={t("Your own industries")} hint={t("The shared list has {n} entries. Add what is missing for your work.", { n: data.items.length - own.length })}>{own.length ? <ul>{own.map((i) => <li key={i.code} className="border-b border-line py-2">{i.names[locale] ?? i.names.en}{i.regulated && <> <Tag tone="warn">{t("Regulated")}</Tag></>}</li>)}</ul> : <p className="text-slate">{t("None yet.")}</p>}</Section>
      {can("catalog") && <Section title={t("Add an industry")}><form className="grid max-w-xl gap-5" onSubmit={(e) => {
        const form = e.currentTarget; const v = fields(e);
        const code = "own_" + v.en!.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 50);
        void run(async () => { await api("/taxonomy", { body: { items: [{ code, parent: v.parent, names: { en: v.en, ...(v.id && { id: v.id }) }, aliases: (v.aliases ?? "").split(",").map((x) => x.trim()).filter(Boolean), regulated: v.regulated === "on" }] } }); form.reset(); await reload(); say(t("Added.")); });
      }}><Problem error={failed} /><Input label={t("Name in English")} name="en" required maxLength={200} pattern=".*[A-Za-z].*" /><Input label={t("Name in Indonesian")} name="id" maxLength={200} /><Select label={t("Belongs to")} name="parent" required defaultValue=""><option value="" disabled>{t("Choose")}</option><IndustryOptions items={data.items.filter((i) => !i.custom)} /></Select><Input label={t("Other names")} name="aliases" hint={t("Separated by commas")} /><Tick name="regulated" label={t("This industry is regulated")} hint={t("Every draft then needs a compliance review.")} /><div><Button type="submit" busy={busy}>{t("Add")}</Button></div></form></Section>}
    </>
  );
}

type Ask = { id: string; kind: "export" | "delete"; status: string; due_at: string; done_at: string | null; created_at: string };
type Entry = { id: string; actor: string; action: string; created_at: string };

function Data() {
  const { t, locale, can, space, say } = useApp();
  const asks = useApi<{ items: Ask[] }>(can("privacy") ? "/privacy/requests" : null, 10_000);
  const log = useApi<{ items: Entry[] }>(can("compliance") ? "/audit?limit=100" : null);
  const { busy, error, run } = useAction();
  const [typed, setTyped] = useState("");
  const pending = asks.data?.items.find((a) => a.kind === "delete" && a.status === "pending");
  const exports = asks.data?.items.filter((a) => a.kind === "export") ?? [];
  return (
    <>
      <div className="mb-6 empty:hidden"><Problem error={error} /></div>
      {can("privacy") && <>
        <Section title={t("Take your data with you")} hint={t("Everything in this workspace as one JSON file. It stays ready for seven days.")}>
          <Button busy={busy} onClick={() => run(async () => { await api("/privacy/export", { body: {} }); await asks.reload(); })}>{t("Prepare an export")}</Button>
          <ul className="mt-4">{exports.map((x) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2"><span>{moment(locale, x.created_at)}</span>{x.status === "done" ? <Button kind="plain" onClick={async () => { if (!(await save(`/privacy/requests/${x.id}/download`, "prospectra-export.json"))) say(t("This export is not ready or has expired.")); }}>{t("Download")}</Button> : <Tag>{t("Being prepared")}</Tag>}</li>)}</ul>
        </Section>
        <Section title={t("Delete this workspace")} hint={t("Seven days after you confirm, everything is erased for good. Until then you can change your mind.")}>
          {pending ? <div className="grid justify-items-start gap-3"><Note tone="bad" title={t("Everything is erased on {date}.", { date: moment(locale, pending.due_at) })} /><Button busy={busy} onClick={() => run(async () => { await api("/privacy/delete/cancel", { body: {} }); await asks.reload(); say(t("The workspace stays.")); })}>{t("Keep the workspace")}</Button></div>
            : <form className="grid max-w-md gap-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("/privacy/delete", { body: { confirm: typed } }); setTyped(""); await asks.reload(); }); }}><Input label={t("Type {name} to confirm", { name: space?.name ?? "" })} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /><div><Button type="submit" kind="danger" busy={busy} disabled={typed !== space?.name}>{t("Delete workspace")}</Button></div></form>}
        </Section>
      </>}
      <Section title={t("Log")} hint={t("Who did what. Entries cannot be changed.")}>
        {!can("compliance") ? <p className="text-slate">{t("Your role cannot read the log.")}</p> : log.error ? <Problem error={log.error} retry={log.reload} /> : !log.data ? <Loading /> : <ul>{log.data.items.map((a) => <li key={a.id} className="grid gap-x-4 border-b border-line py-2 sm:grid-cols-[12rem_1fr_auto]"><span className="text-sm text-slate">{moment(locale, a.created_at)}</span><span>{a.action.replaceAll("_", " ")}</span><span className="text-sm text-slate">{a.actor === "system" ? t("System") : a.actor}</span></li>)}</ul>}
      </Section>
    </>
  );
}

type Login = { id: string; kind: string; label: string; seen_at: string; current: boolean };
type Notice = { id: string; kind: string; created_at: string; read_at: string | null };

export function You() {
  const { t, me, locale, space, reload: refresh, switchTo, say } = useApp();
  const sessions = useApi<{ items: Login[] }>("/sessions");
  const notices = useApi<{ items: Notice[]; unread: number }>(space ? "/notifications" : null);
  const { busy, error, run } = useAction();
  const [typed, setTyped] = useState("");
  const [theme, setTheme] = useState(() => (typeof document === "undefined" ? "" : document.documentElement.dataset.theme ?? ""));
  const keep = (name: string, value: string) => { document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`; };
  if (!me) return null;
  return (
    <>
      <Head title={me.name}>{me.email}</Head>
      <div className="mb-6 empty:hidden"><Problem error={error} /></div>
      <nav aria-label={t("More")} className="mb-10 grid border-t border-line md:hidden">{[["/campaigns", "Campaigns"], ["/pipeline", "Pipeline"], ["/customers", "Customers"], ["/reports", "Reports"], ["/billing", "Plan and usage"], ["/settings", "Settings"], ...(me.is_admin ? [["/admin", "Platform"]] : [])].map(([href, name]) => <Link key={href} href={href!} className="flex min-h-13 items-center border-b border-line">{t(name!)}</Link>)}</nav>
      {space && <div className="mb-10 md:hidden"><StopButton /></div>}
      {me.workspaces.length > 1 && <div className="mb-10 max-w-md lg:hidden"><Select label={t("Workspace")} value={space?.id} onChange={(e) => switchTo(e.target.value)}>{me.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></div>}
      <Section title={t("Notifications")} actions={!!notices.data?.unread && <Button kind="plain" busy={busy} onClick={() => run(async () => { await api("/notifications/read", { body: {} }); await notices.reload(); })}>{t("Mark all as read")}</Button>}>
        {!notices.data?.items.length ? <p className="text-slate">{t("Nothing yet.")}</p> : <ul>{notices.data.items.slice(0, 10).map((n) => { const [text, href] = EVENT[n.kind] ?? [n.kind, "/"]; return <li key={n.id} className="border-b border-line"><Link href={href} className={`flex min-h-12 flex-wrap items-center justify-between gap-2 py-2 ${n.read_at ? "text-slate" : "font-medium"}`}>{t(text)}<span className="text-sm font-normal text-slate">{moment(locale, n.created_at)}</span></Link></li>; })}</ul>}
      </Section>
      <Section title={t("Language and appearance")}><div className="grid max-w-md gap-5">
        <Select label={t("Language")} value={locale} onChange={(e) => { const v = e.target.value; keep("locale", v); void run(async () => { await api("/me", { method: "PATCH", body: { locale: v } }); location.reload(); }); }}><option value="en">English</option><option value="id">Bahasa Indonesia</option></Select>
        <Select label={t("Colours")} value={theme} onChange={(e) => { const v = e.target.value; setTheme(v); keep("theme", v); if (v) document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme; }}><option value="">{t("Like the device")}</option><option value="light">{t("Light")}</option><option value="dark">{t("Dark")}</option></Select>
      </div></Section>
      <Section title={t("Your name")}><form className="flex max-w-md items-end gap-3" onSubmit={(e) => { const v = fields(e); void run(async () => { await api("/me", { method: "PATCH", body: v }); await refresh(); say(t("Saved.")); }); }}><div className="grow"><Input label={t("Name")} name="name" required maxLength={200} defaultValue={me.name} /></div><Button type="submit" busy={busy}>{t("Save")}</Button></form></Section>
      <Section title={t("Signed-in devices")}><ul className="mb-4">{sessions.data?.items.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2"><span className="min-w-0 break-words">{s.label || t(({ web: "Browser", mobile: "Phone", watch: "Watch" } as Record<string, string>)[s.kind]!)}<span className="block text-sm text-slate">{s.current ? t("This device") : t("Last seen {when}", { when: moment(locale, s.seen_at) })}</span></span>{!s.current && <Button kind="plain" busy={busy} onClick={() => run(async () => { await api(`/sessions/${s.id}`, { method: "DELETE" }); await sessions.reload(); })}>{t("Sign out")}</Button>}</li>)}</ul>
        <Button busy={busy} onClick={() => run(async () => { await api("/auth/logout", { body: {} }); localStorage.removeItem("workspace"); location.assign("/login"); })}>{t("Sign out")}</Button></Section>
      <Section title={t("Delete your account")} hint={t("Workspaces you alone own must be deleted or handed over first.")}><form className="grid max-w-md gap-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("/me", { method: "DELETE", body: { confirm: typed } }); location.assign("/login"); }); }}><Input label={t("Type {name} to confirm", { name: "DELETE" })} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /><div><Button type="submit" kind="danger" busy={busy} disabled={typed !== "DELETE"}>{t("Delete account")}</Button></div></form></Section>
    </>
  );
}
