"use client";

import Link from "next/link";
import { useState } from "react";
import { api, useAction, useApi } from "@/lib/api";
import { day, fromMinor, moment, money, number, toMinor, usd } from "@/lib/format";
import { STAGE } from "@/lib/labels";
import type { Meeting, Opportunity, Proposal, Usage } from "@/lib/types";
import { useApp } from "./app";
import { Button, ButtonLink, Choices, Demo, Dialog, Empty, Head, Input, Loading, Meter, Note, Panel, Problem, Section, Select, Tag, type Tone } from "./ui";

export const CURRENCIES = ["IDR", "USD", "EUR", "GBP", "SGD", "MYR", "AUD", "JPY", "AED", "SAR", "INR"];
type Todo = { id: string; title: string; due_at: string | null; done_at: string | null };
const proposalState: Record<string, [string, Tone]> = { draft: ["Draft", "neutral"], approved: ["Approved", "good"], accepted: ["Accepted", "good"], declined: ["Declined", "bad"], expired: ["Expired", "neutral"] };

export function Pipeline() {
  const { t, locale, can, say } = useApp();
  const deals = useApi<{ stages: string[]; items: Opportunity[] }>("/opportunities");
  const meetings = useApi<{ items: Meeting[] }>("/meetings");
  const proposals = useApi<{ items: Proposal[] }>("/proposals");
  const tasks = useApi<{ items: Todo[] }>("/tasks");
  const { busy, error, run } = useAction();
  const [shape, setShape] = useState<"board" | "list">("board");
  const [value, setValue] = useState<Opportunity | null>(null);
  if (deals.error && !deals.data) return <Problem error={deals.error} retry={deals.reload} />;
  if (!deals.data) return <Loading rows={6} />;
  const { stages, items } = deals.data;
  const known = (o: Opportunity) => (stages.includes(o.stage) ? o.stage : "REPLIED");
  const move = (o: Opportunity, stage: string) => run(async () => { try { await api(`/opportunities/${o.id}`, { method: "PATCH", body: { version: o.version, stage } }); say(t("{company} moved to {stage}.", { company: o.company, stage: t(STAGE[stage]!) })); } finally { await deals.reload(); } });
  const card = (o: Opportunity) => (
    <>
      <span className="min-w-0"><Link href={`/companies/${o.company_id}`} className="font-medium break-words hover:underline">{o.company}</Link> {o.demo && <Demo />}
        <span className="mt-0.5 block text-sm text-slate">{can("crm") ? <button type="button" className="min-h-6 underline decoration-line underline-offset-4" onClick={() => setValue(o)}>{o.amount !== null ? money(locale, o.amount, o.currency!) : t("Set a value")}</button> : o.amount !== null ? money(locale, o.amount, o.currency!) : t("No value")}</span></span>
      {can("crm") && <select aria-label={t("Stage of {company}", { company: o.company })} disabled={busy} value={known(o)} onChange={(e) => move(o, e.target.value)} className="field mt-2 min-h-11 text-sm">{stages.map((s) => <option key={s} value={s}>{t(STAGE[s]!)}</option>)}</select>}
    </>
  );
  const planned = meetings.data?.items.filter((m) => m.status === "planned").reverse() ?? [];
  return (
    <>
      <Head title={t("Pipeline")} actions={!!items.length && <Choices label={t("View")} value={shape} onChange={setShape} options={[{ value: "board", label: t("Board") }, { value: "list", label: t("List") }]} />}>{t("Companies you are talking to. A reply opens one by itself.")}</Head>
      <div className="mb-6 empty:hidden"><Problem error={error} /></div>
      {!items.length ? <div className="mb-10"><Empty title={t("Nobody is in the pipeline yet")} action={<ButtonLink href="/discover">{t("Discover")}</ButtonLink>}>{t("A company joins when it answers, or when you add it from its page.")}</Empty></div> : shape === "board" ? (
        <div className="relative -mx-4 mb-12 overflow-x-auto px-4 pb-3 sm:-mx-8 sm:px-8" tabIndex={0} role="region" aria-label={t("Board")}>
          <div className="grid min-w-[58rem] grid-cols-6 gap-3">
            {stages.map((s) => { const here = items.filter((o) => known(o) === s); return <section key={s} aria-label={t(STAGE[s]!)}><h2 className="mb-3 flex justify-between border-b border-edge pb-2 text-sm font-medium">{t(STAGE[s]!)}<span className="num text-slate">{here.length}</span></h2><ul className="grid gap-3">{here.map((o) => <li key={o.id}><Panel className="p-3">{card(o)}</Panel></li>)}</ul></section>; })}
          </div>
        </div>
      ) : <ul className="mb-12 border-t border-line">{items.map((o) => <li key={o.id} className="grid items-center gap-x-6 border-b border-line py-3 sm:grid-cols-[minmax(0,1fr)_12rem]">{card(o)}</li>)}</ul>}
      <div className="grid gap-x-14 lg:grid-cols-2">
        <Section title={t("Meetings")}>
          {!planned.length ? <p className="text-slate">{t("None planned.")}</p> : <ul className="border-t border-line">{planned.map((m) => (
            <li key={m.id} className="border-b border-line py-3"><p className="font-medium">{m.title}</p><p className="text-sm text-slate">{moment(locale, m.starts_at, m.timezone)} ({m.timezone}) · {t("{n} minutes", { n: m.minutes })} · <Link className="underline" href={`/companies/${m.company_id}`}>{m.company}</Link></p>
              {can("crm") && <p className="flex flex-wrap gap-x-4">{([["held", "It took place"], ["cancelled", "Cancel it"]] as const).map(([status, name]) => <Button key={status} kind="plain" busy={busy} onClick={() => run(async () => { await api(`/meetings/${m.id}`, { method: "PATCH", body: { status } }); await meetings.reload(); })}>{t(name)}</Button>)}
                <Button kind="plain" onClick={() => void save(`/meetings/${m.id}/calendar.ics`, "meeting.ics")}>{t("Calendar file")}</Button></p>}
            </li>
          ))}</ul>}
        </Section>
        <Section title={t("Tasks")}>
          {can("crm") && <form className="mb-3 flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const title = new FormData(form).get("title"); void run(async () => { await api("/tasks", { body: { title } }); form.reset(); await tasks.reload(); }); }}><div className="grow"><Input label={t("New task")} name="title" required maxLength={200} /></div><Button type="submit" busy={busy}>{t("Add")}</Button></form>}
          <ul>{tasks.data?.items.map((x) => <li key={x.id}><label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-(--brand)" checked={!!x.done_at} disabled={!can("crm") || busy} onChange={() => run(async () => { await api(`/tasks/${x.id}/done`, { body: {} }); await tasks.reload(); })} /><span className={x.done_at ? "text-slate line-through" : ""}>{x.title}</span></label></li>)}</ul>
        </Section>
      </div>
      <Section title={t("Proposals")}>
        {!proposals.data?.items.length ? <p className="text-slate">{t("Prepare one from a company's page.")}</p> : <ul className="border-t border-line">{proposals.data.items.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
            <span><span className="font-medium">{p.title}</span><span className="block text-sm text-slate"><span className="num">{p.number}</span> · <Link href={`/companies/${p.company_id}`} className="underline">{p.company}</Link> · {t("valid until {date}", { date: day(locale, p.valid_until) })}</span></span>
            <span className="flex flex-wrap items-center gap-3"><span className="num font-medium">{money(locale, p.total, p.currency)}</span><Tag tone={proposalState[p.status]?.[1]}>{t(proposalState[p.status]?.[0] ?? p.status)}</Tag>
              {can("approve") && (p.status === "draft" ? [["approved", "Approve"]] : p.status === "approved" ? [["accepted", "Accepted"], ["declined", "Declined"]] : []).map(([status, name]) => <Button key={status} busy={busy} onClick={() => run(async () => { await api(`/proposals/${p.id}`, { method: "PATCH", body: { status } }); await Promise.all([proposals.reload(), deals.reload()]); })}>{t(name!)}</Button>)}</span>
          </li>
        ))}</ul>}
      </Section>
      <Dialog title={t("Expected value")} open={!!value} close={() => setValue(null)}>
        {value && <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; void run(async () => { await api(`/opportunities/${value.id}`, { method: "PATCH", body: { version: value.version, amount: toMinor(v.amount!, v.currency!), currency: v.currency } }); setValue(null); await deals.reload(); }); }}>
          <Problem error={error} />
          <div className="grid grid-cols-[1fr_7rem] gap-4"><Input label={t("Amount")} name="amount" inputMode="decimal" required pattern="[0-9]+([.,][0-9]+)?" defaultValue={value.amount === null ? "" : fromMinor(value.amount, value.currency!)} /><Select label={t("Currency")} name="currency" defaultValue={value.currency ?? "IDR"}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
          <Button type="submit" kind="primary" busy={busy}>{t("Save")}</Button>
        </form>}
      </Dialog>
    </>
  );
}

/** A file from the API, which needs the workspace header a plain link cannot send. */
export async function save(path: string, name: string) {
  const r = await fetch("/v1" + path, { headers: { "X-Workspace": localStorage.getItem("workspace") ?? "" } });
  if (!r.ok) return false;
  const url = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

type Client = { id: string; company_id: string; company: string; demo: boolean; since: string; renewal_on: string | null; revenue: { id: string; amount: number; currency: string; received_on: string; note: string }[] };

export function Customers() {
  const { t, locale, can, say } = useApp();
  const { data, error, reload } = useApi<{ items: Client[] }>("/customers");
  const { busy, error: failed, run } = useAction();
  const [pay, setPay] = useState<Client | null>(null);
  return (
    <>
      <Head title={t("Customers")}>{t("Companies you have won, their renewals and the money that has arrived.")}</Head>
      {error && !data ? <Problem error={error} retry={reload} /> : !data ? <Loading /> : !data.items.length ? <Empty title={t("No customers yet")} action={<ButtonLink href="/pipeline">{t("Pipeline")}</ButtonLink>}>{t("Move a company to Won in the pipeline and it appears here.")}</Empty> : (
        <ul className="grid gap-10">{data.items.map((c) => (
          <li key={c.id} className="border-t border-edge pt-4">
            <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="heading"><Link href={`/companies/${c.company_id}`} className="hover:underline">{c.company}</Link> {c.demo && <Demo />}</h2><p className="text-sm text-slate">{t("Customer since {date}", { date: day(locale, c.since) })}</p></div>
              {can("crm") && <div className="flex flex-wrap items-end gap-3"><Input label={t("Renewal")} type="date" defaultValue={c.renewal_on ?? ""} onBlur={(e) => { const v = e.target.value || null; if (v !== c.renewal_on) void run(async () => { await api(`/customers/${c.id}`, { method: "PATCH", body: { renewal_on: v } }); await reload(); say(t("Renewal saved.")); }); }} /><Button onClick={() => setPay(c)}>{t("Record a payment")}</Button></div>}</div>
            {!!c.revenue.length && <table className="mt-4 w-full text-start"><caption className="sr-only">{t("Payments")}</caption><thead className="text-sm text-slate"><tr><th className="py-2 text-start font-normal">{t("Received")}</th><th className="text-start font-normal">{t("Note")}</th><th className="text-end font-normal">{t("Amount")}</th></tr></thead><tbody>{c.revenue.map((r) => <tr key={r.id} className="border-t border-line"><td className="py-2">{day(locale, r.received_on)}</td><td className="break-words text-slate">{r.note}</td><td className="num text-end">{money(locale, r.amount, r.currency)}</td></tr>)}</tbody></table>}
          </li>
        ))}</ul>
      )}
      <Dialog title={t("Record a payment")} open={!!pay} close={() => setPay(null)}>
        <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; void run(async () => { await api(`/customers/${pay!.id}/revenue`, { body: { amount: toMinor(v.amount!, v.currency!), currency: v.currency, received_on: v.on, note: v.note } }); setPay(null); await reload(); }); }}>
          <Problem error={failed} />
          <div className="grid grid-cols-[1fr_7rem] gap-4"><Input label={t("Amount")} name="amount" inputMode="decimal" required pattern="[0-9]+([.,][0-9]+)?" /><Select label={t("Currency")} name="currency">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></div>
          <Input label={t("Received on")} name="on" type="date" required /><Input label={t("Note")} name="note" maxLength={500} />
          <Button type="submit" kind="primary" busy={busy}>{t("Save")}</Button>
        </form>
      </Dialog>
    </>
  );
}

type Funnel = { days: number; steps: { step: string; count: number }[]; live_sent: number; sandbox_sent: number; positive_replies: number; opt_outs: number; revenue_received: { currency: string; amount: number }[]; open_pipeline: { currency: string; amount: number }[]; includes_demo: boolean };
type Daily = { id: string; day: string; data: { funnel: { step: string; count: number }[]; to_review: number; replies: number } };
const STEP: Record<string, string> = { discovered: "Found", audited: "Researched", qualified: "Qualified", eligible: "Allowed by the rules", approved: "Approved", sent: "Sent", reply: "Replied", meeting: "Meeting", proposal: "Proposal", won: "Won" };

export function Reports() {
  const { t, locale } = useApp();
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const { data, error, reload } = useApi<Funnel>("/reports/funnel?days=" + days);
  const daily = useApi<{ items: Daily[] }>("/reports/daily");
  const top = Math.max(1, ...(data?.steps.map((s) => s.count) ?? []));
  const sums = (x: { currency: string; amount: number }[]) => (x.length ? x.map((r) => money(locale, r.amount, r.currency)).join(" + ") : "–");
  return (
    <>
      <Head title={t("Reports")} actions={<Choices label={t("Period")} value={days} onChange={setDays} options={(["7", "30", "90"] as const).map((d) => ({ value: d, label: t("{n} days", { n: d }) }))} />}>{t("Counted from what happened, never estimated.")}</Head>
      {error && !data ? <Problem error={error} retry={reload} /> : !data ? <Loading rows={8} /> : <>
        {data.includes_demo && <div className="mb-6"><Note tone="warn">{t("These numbers include demo companies.")}</Note></div>}
        <Section title={t("From found to won")} hint={t("Companies per step. The percentage compares with the step before.")}>
          <table className="w-full"><thead className="sr-only"><tr><th>{t("Step")}</th><th>{t("Share")}</th><th>{t("Companies")}</th><th>{t("Of the step before")}</th></tr></thead>
            <tbody>{data.steps.map((s, i) => { const prev = data.steps[i - 1]?.count; return (
              <tr key={s.step} className="border-b border-line"><th scope="row" className="w-28 py-2.5 pe-3 text-start font-normal sm:w-44">{t(STEP[s.step]!)}</th>
                <td><svg aria-hidden viewBox="0 0 100 4" preserveAspectRatio="none" className="h-4 w-full"><rect width={(s.count / top) * 100} height="4" className="fill-brand" /></svg></td>
                <td className="num w-14 ps-3 text-end font-medium">{number(locale, s.count)}</td><td className="num w-14 text-end text-sm text-slate">{prev ? `${Math.round((s.count / prev) * 100)}%` : ""}</td></tr>
            ); })}</tbody></table>
        </Section>
        <Section title={t("Email and money")}>
          <dl className="grid gap-x-12 sm:grid-cols-2">
            {([["Real emails sent", number(locale, data.live_sent)], ["Sandbox emails", number(locale, data.sandbox_sent)], ["Positive replies", number(locale, data.positive_replies)], ["Opt-outs", number(locale, data.opt_outs)], ["Open pipeline", sums(data.open_pipeline)], ["Money received", sums(data.revenue_received)]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-line py-3"><dt className="text-slate">{t(k)}</dt><dd className="num font-medium">{v}</dd></div>)}
          </dl>
        </Section>
      </>}
      <Section title={t("Daily reports")}>{daily.data?.items.length ? <ul>{daily.data.items.map((r) => <li key={r.id}><details className="border-b border-line"><summary className="min-h-11 cursor-pointer py-2.5">{day(locale, r.day)}</summary><p className="pb-3 text-slate">{r.data.funnel.filter((f) => f.count).map((f) => `${t(STEP[f.step]!)}: ${f.count}`).join(" · ") || t("Nothing happened.")}</p></details></li>)}</ul> : <p className="text-slate">{t("The first one is written after the first full day.")}</p>}</Section>
    </>
  );
}

type PlanRow = { code: string; name: string; monthly_price: number | null; currency: string; research_quota: number; agents: number; seats: number; ai_monthly: number; live_outbound: boolean };

export function Billing() {
  const { t, locale, can } = useApp();
  const usage = useApi<Usage>("/usage");
  const plans = useApi<{ items: PlanRow[] }>("/plans");
  const mine = useApi<{ plan: PlanRow; source: string; available: Record<string, boolean>; subscriptions: { id: string; provider: string; status: string; period_end: string | null }[] }>("/entitlements");
  const { busy, error, run } = useAction();
  if (mine.error && !mine.data) return <Problem error={mine.error} retry={mine.reload} />;
  if (!mine.data || !plans.data || !usage.data) return <Loading rows={6} />;
  const { plan, available, subscriptions } = mine.data;
  return (
    <>
      <Head title={t("Plan and usage")}>{t("You are on {plan}. When a limit is reached, new work waits. There are no extra charges.", { plan: plan.name })}</Head>
      <div className="mb-6 empty:hidden"><Problem error={error} /></div>
      <Section title={t("This month")}><div className="grid gap-6 sm:grid-cols-2">{([["Companies researched", "research"], ["AI cost", "ai_usd_micro"]] as const).map(([name, k]) => { const u = usage.data![k]; const f = (n: number) => (k === "research" ? number(locale, n) : usd(locale, n)); const text = t("{used} of {limit}", { used: f(u.used), limit: f(u.limit) }); return <div key={k}><div className="mb-2 flex justify-between"><span>{t(name)}</span><span className="num">{text}</span></div><Meter value={u.used} max={u.limit} label={`${t(name)}: ${text}`} /></div>; })}</div></Section>
      <Section title={t("Plans")} hint={!available.stripe && t("Online payment is not connected on this server yet. The platform owner can change your plan.")}>
        <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label={t("Plans")}><table className="w-full min-w-[42rem] text-start"><thead><tr className="border-b border-edge text-sm text-slate">{["Plan", "Price per month", "Companies", "Agents", "People", "AI budget", "Real email", ""].map((h, i) => <th key={i} className="py-2 pe-4 text-start font-normal">{h ? t(h) : <span className="sr-only">{t("Choose")}</span>}</th>)}</tr></thead>
          <tbody>{plans.data.items.map((p) => <tr key={p.code} className="border-b border-line"><th scope="row" className="py-3 pe-4 text-start font-medium">{p.name}</th><td className="num pe-4">{p.monthly_price === null ? t("On request") : p.monthly_price === 0 ? t("Free") : money(locale, p.monthly_price, p.currency)}</td><td className="num">{number(locale, p.research_quota)}</td><td className="num">{p.agents}</td><td className="num">{p.seats}</td><td className="num">{usd(locale, p.ai_monthly)}</td><td>{p.live_outbound ? t("Yes") : t("No")}</td>
            <td className="py-2 text-end">{p.code === plan.code ? <Tag tone="good">{t("Current")}</Tag> : can("billing") && available.stripe && !!p.monthly_price && <Button busy={busy} onClick={() => run(async () => { location.assign((await api<{ url: string }>("/billing/checkout", { body: { plan: p.code } })).url); })}>{t("Choose")}</Button>}</td></tr>)}</tbody></table></div>
      </Section>
      {!!subscriptions.length && <Section title={t("Subscriptions")}><ul>{subscriptions.map((s) => <li key={s.id} className="border-b border-line py-3">{({ stripe: "Stripe", app_store: "App Store", play: "Google Play", manual: t("Set by the platform owner") } as Record<string, string>)[s.provider]} · {t(({ active: "Active", grace: "Payment overdue", cancelled: "Ends soon", expired: "Expired", refunded: "Refunded" } as Record<string, string>)[s.status] ?? s.status)}{s.period_end && ` · ${t("until {date}", { date: day(locale, s.period_end) })}`}</li>)}</ul></Section>}
    </>
  );
}
