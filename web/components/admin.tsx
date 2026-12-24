"use client";

import { useState, type FormEvent } from "react";
import { api, useAction, useApi } from "@/lib/api";
import { day, moment, number, usd } from "@/lib/format";
import { MODE, RUN } from "@/lib/labels";
import { useApp } from "./app";
import { Button, Dialog, Head, Input, Loading, Meter, Note, Problem, Section, Select, Tag, Tick } from "./ui";

type Row = { id: string; name: string; status: string; mode: string; members: number; plan: string; live_outbound: boolean };
type Data = { workspaces: Row[]; queue: Record<string, number>; oldest_waiting: string | null; dead_letters: number; ai: { used: number; limit: number }; emergency_stop: boolean; live_outbound: boolean; server_live: boolean; abuse: { id: string; signal: string; detail: string }[] };
type Policy = { id: string; country: string; version: string; enabled: boolean; sandbox_only: boolean; reviewer: string; expires_at: string; source_url: string };
type Ask = { title: string; plan?: string; confirm?: string; go: (v: Record<string, string>) => Promise<unknown> };
const PLANS = ["free", "starter", "growth", "team", "enterprise"];
const read = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };

type Ai = { on: boolean; on_server: boolean; ends: string | null; model: string | null; priced_at?: string; models: { name: string; label: string; input_price: number; output_price: number }[] };
type Trial = { ok: boolean; reason: string; cost?: number; subject?: string; body?: string };
const GOOD = ["gpt-4o-mini", "google/gemini-2.5-flash-lite", "deepseek/deepseek-v4-flash"];
const WHY: Record<string, string> = {
  off: "AI is off. Turn it on and save first.", budget: "This workspace has used its AI limit for the month.",
  http_401: "Kilatin refused the key. Copy it again from the Kilatin dashboard.", http_403: "Kilatin refused the key. Copy it again from the Kilatin dashboard.",
  http_402: "The Kilatin balance is empty.", http_429: "Kilatin is busy. Try again in a minute.",
  refused: "The model answered, but its text broke a rule, so Prospectra would use the template. Try another model.",
};

function AiPart() {
  const { t, locale, say } = useApp();
  const { data, error, reload } = useApi<Ai>("/admin/ai");
  const { busy, error: failed, run } = useAction();
  const [trial, setTrial] = useState<Trial | null>(null);
  if (!data) return <Section title={t("Kilatin AI")}>{error ? <Problem error={error} retry={reload} /> : <Loading rows={2} />}</Section>;
  const save = (e: FormEvent<HTMLFormElement>) => {
    const form = e.currentTarget, v = read(e);
    void run(async () => { await api("/admin/ai", { method: "PUT", body: { on: v.on === "on", key: (v.key ?? "").trim(), model: v.model ?? "" } }); form.reset(); setTrial(null); await reload(); say(t("Saved.")); });
  };
  const option = (m: Ai["models"][number]) => <option key={m.name} value={m.name}>{m.label} · {usd(locale, m.input_price)} / {usd(locale, m.output_price)}</option>;
  const good = GOOD.flatMap((n) => data.models.filter((m) => m.name === n));
  return (
    <Section title={t("Kilatin AI")} hint={t("Makes drafts read more naturally. Facts still come only from the evidence, and without AI drafts come from a template.")}>
      {data.on_server ? <Note title={t("AI is set in the server's settings file, so it cannot be changed here.")}>{data.model}</Note> : (
        <form key={`${data.model}${data.on}`} className="grid max-w-xl gap-5" onSubmit={save}>
          <Problem error={failed} />
          <Input label={t("Kilatin key")} name="key" type="password" autoComplete="off" maxLength={300} placeholder={data.ends ? `•••• ${data.ends}` : "sk-kilat-"} hint={data.ends ? t("A key is saved. Leave this empty to keep it.") : t("Stored encrypted and never shown again.")} />
          <Select label={t("Model")} name="model" defaultValue={data.model ?? good[0]?.name} hint={t("Price per million tokens in and out, with a safety margin of a quarter. Save again to refresh it.")}>
            {!!good.length && <optgroup label={t("Low cost, good for short emails")}>{good.map(option)}</optgroup>}
            <optgroup label={t("All models")}>{data.models.filter((m) => !GOOD.includes(m.name)).map(option)}</optgroup>
          </Select>
          <Tick name="on" defaultChecked={data.on || !data.ends} label={t("Use AI for drafts")} />
          <div className="flex flex-wrap gap-3"><Button type="submit" kind="primary" busy={busy}>{t("Save")}</Button></div>
        </form>
      )}
      {data.on && <div className="mt-6 grid max-w-xl gap-4 border-t border-line pt-5">
        <p className="text-sm text-slate">{t("The test sends one invented draft to the model. It costs a fraction of a cent.")}</p>
        <div><Button busy={busy} onClick={() => run(async () => { setTrial(null); setTrial(await api<Trial>("/admin/ai/test", { body: {} })); })}>{t("Test the connection")}</Button></div>
        {trial && <div role="status"><Note tone={trial.ok ? "neutral" : "bad"} title={trial.ok ? t("AI works.") : t("The test did not succeed.")}>{trial.ok ? t("It cost about {cost}.", { cost: `US$${((trial.cost ?? 0) / 1e6).toFixed(5)}` }) : t(WHY[trial.reason] ?? "Kilatin gave no usable answer. Try again or choose another model.")}</Note></div>}
        {trial?.body && <blockquote className="rounded-md border border-line bg-surface p-4"><p className="font-medium">{trial.subject}</p><p className="mt-2 whitespace-pre-line">{trial.body}</p></blockquote>}
      </div>}
    </Section>
  );
}

type Brave = { on_server: boolean; ends: string | null; limit: number; used: number };
type Found = { ok: boolean; reason: string; message?: string; found?: string[] };

function SearchPart() {
  const { t, locale, say } = useApp();
  const { data, error, reload } = useApi<Brave>("/admin/brave");
  const { busy, error: failed, run } = useAction();
  const [trial, setTrial] = useState<Found | null>(null);
  if (!data) return <Section title={t("Company search (Brave)")}>{error ? <Problem error={error} retry={reload} /> : <Loading rows={2} />}</Section>;
  const put = (body: object, form?: HTMLFormElement) => run(async () => { await api("/admin/brave", { method: "PUT", body }); form?.reset(); setTrial(null); await reload(); say(t("Saved.")); });
  const save = (e: FormEvent<HTMLFormElement>) => { const form = e.currentTarget, v = read(e); void put({ key: (v.key ?? "").trim(), limit: Number(v.limit) }, form); };
  const why: Record<string, string> = { key_refused: "Brave refused the key. Copy it again from the Brave dashboard.", empty: "Brave answered, but found nothing. Try again." };
  return (
    <Section title={t("Company search (Brave)")} hint={t("Lets agents find real companies on the web.")}>
      <form key={`${data.ends}${data.limit}`} className="grid max-w-xl gap-5" onSubmit={save}>
        <Problem error={failed} />
        {data.on_server ? <Note title={t("The key is set in the server's settings file, so it cannot be changed here.")} />
          : <Input label={t("Brave key")} name="key" type="password" autoComplete="off" maxLength={300} placeholder={data.ends ? `•••• ${data.ends}` : undefined} hint={data.ends ? t("A key is saved. Leave this empty to keep it.") : t("Stored encrypted and never shown again.")} />}
        <Input label={t("Searches per month, at most")} name="limit" type="number" min={0} max={100000} required defaultValue={data.limit} hint={t("{n} used this month. One agent makes up to 12 a day. Compare the limit with the price of your Brave plan.", { n: number(locale, data.used) })} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" kind="primary" busy={busy}>{t("Save")}</Button>
          {data.ends && <Button busy={busy} onClick={() => run(async () => { setTrial(null); setTrial(await api<Found>("/admin/brave/test", { body: {} })); await reload(); })}>{t("Test the search")}</Button>}
          {data.ends && !data.on_server && <Button kind="plain" onClick={() => put({ limit: data.limit, remove: true })}>{t("Remove the key")}</Button>}
        </div>
        {trial && <div role="status"><Note tone={trial.ok ? "neutral" : "bad"} title={trial.ok ? t("Search works.") : t("The test did not succeed.")}>{trial.ok ? (trial.found?.length ? trial.found.join(" · ") : t("Only lists and articles came back, which agents skip.")) : t(why[trial.reason] ?? trial.message ?? "")}</Note></div>}
      </form>
    </Section>
  );
}

export function Admin() {
  const { t, me, locale, say } = useApp();
  const { data, error, reload } = useApi<Data>(me?.is_admin ? "/admin/overview" : null, 30_000);
  const policies = useApi<{ items: Policy[] }>(me?.is_admin ? "/admin/policies" : null);
  const { busy, error: failed, run } = useAction();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [adding, setAdding] = useState(false);
  if (!me?.is_admin) return <Head title={t("Platform")}>{t("This page is for the platform owner.")}</Head>;
  if (error && !data) return <Problem error={error} retry={reload} />;
  if (!data) return <Loading rows={6} />;
  return (
    <>
      <Head title={t("Platform")} actions={<Button kind="danger" onClick={() => setAsk({ title: data.emergency_stop ? t("Let the platform work again") : t("Stop the whole platform"), go: (v) => api("/admin/emergency-stop", { body: { on: !data.emergency_stop, reason: v.reason } }) })}>{data.emergency_stop ? t("Let the platform work again") : t("Stop the whole platform")}</Button>}>
        {data.emergency_stop ? t("Everything is stopped for every workspace.") : t("Running.")}
      </Head>
      <Section title={t("Health")}>
        <dl className="grid gap-x-12 sm:grid-cols-2">{[...Object.entries(data.queue).map(([k, v]) => [t(RUN[k] ?? k), number(locale, v)]), [t("Failed for good"), number(locale, data.dead_letters)], [t("Oldest waiting step"), data.oldest_waiting ? moment(locale, data.oldest_waiting) : "–"]].map(([k, v]) => <div key={k} className="flex justify-between border-b border-line py-2.5"><dt className="text-slate">{k}</dt><dd className="num">{v}</dd></div>)}</dl>
        <div className="mt-6 max-w-md"><p className="mb-2 flex justify-between"><span>{t("AI cost this month")}</span><span className="num">{usd(locale, data.ai.used)} / {usd(locale, data.ai.limit)}</span></p><Meter value={data.ai.used} max={data.ai.limit} label={t("AI cost this month")} /></div>
      </Section>
      <AiPart />
      <SearchPart />
      <Section title={t("Real email")}>
        <Note tone={data.live_outbound ? "bad" : "neutral"} title={data.live_outbound ? t("The platform switch is on.") : t("The platform switch is off.")}>{data.server_live ? t("Each workspace still needs its own activation.") : t("The server setting PROSPECTRA_OUTBOUND_LIVE is off, so no real email can leave.")}</Note>
        {(data.server_live || data.live_outbound) && <Button className="mt-3" onClick={() => setAsk({ title: data.live_outbound ? t("Turn off real email") : t("Turn on real email"), confirm: data.live_outbound ? undefined : "SEND REAL EMAIL", go: (v) => api("/admin/live-outbound", { body: { on: !data.live_outbound, reason: v.reason, confirm: v.confirm ?? "" } }) })}>{data.live_outbound ? t("Turn off real email") : t("Turn on real email")}</Button>}
      </Section>
      {!!data.abuse.length && <Section title={t("Possible abuse")}><ul>{data.abuse.map((a) => <li key={a.id} className="border-b border-line py-2">{a.signal.replaceAll("_", " ")} · {a.detail}</li>)}</ul></Section>}
      <Section title={t("Workspaces")}><ul className="border-t border-line">{data.workspaces.map((w) => (
        <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"><span><span className="font-medium">{w.name}</span><span className="block text-sm text-slate">{t("{n} people", { n: w.members })} · {w.plan} · {t(MODE[w.mode]?.[0] ?? w.mode)}</span></span><span className="flex flex-wrap items-center gap-3">{w.status !== "active" && <Tag tone="bad">{t(({ suspended: "Suspended", deleting: "Being deleted" } as Record<string, string>)[w.status] ?? w.status)}</Tag>}
          <Button onClick={() => setAsk({ title: t("Plan of {name}", { name: w.name }), plan: w.plan, go: (v) => api(`/admin/workspaces/${w.id}/plan`, { body: { plan: v.plan, days: Number(v.days), reason: v.reason } }) })}>{t("Change plan")}</Button>
          {w.status !== "deleting" && <Button kind="plain" onClick={() => setAsk({ title: w.status === "active" ? t("Suspend {name}", { name: w.name }) : t("Reactivate {name}", { name: w.name }), go: (v) => api(`/admin/workspaces/${w.id}`, { method: "PATCH", body: { status: w.status === "active" ? "suspended" : "active", reason: v.reason } }) })}>{w.status === "active" ? t("Suspend") : t("Reactivate")}</Button>}</span></li>
      ))}</ul></Section>
      <Section title={t("Country rules")} hint={t("Record what a qualified reviewer decided. Without a current review a country allows research only.")} actions={<Button onClick={() => setAdding(true)}>{t("Record a review")}</Button>}>
        <ul className="border-t border-line">{policies.data?.items.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"><span><span className="font-medium">{p.country}</span> {p.version}<span className="block text-sm text-slate">{p.reviewer} · {t("until {date}", { date: day(locale, p.expires_at) })}</span></span><span className="flex items-center gap-3"><Tag tone={p.enabled ? (p.sandbox_only ? "warn" : "good") : "neutral"}>{p.enabled ? (p.sandbox_only ? t("Sandbox only") : t("Real email")) : t("Off")}</Tag>{p.enabled && <Button kind="plain" busy={busy} onClick={() => run(async () => { await api(`/admin/policies/${p.id}/disable`, { body: {} }); await policies.reload(); })}>{t("Turn off")}</Button>}</span></li>)}</ul>
      </Section>
      <Dialog title={ask?.title ?? ""} open={!!ask} close={() => setAsk(null)}>{ask && <form className="grid gap-5" onSubmit={(e) => { const v = read(e); void run(async () => { await ask.go(v); setAsk(null); await reload(); say(t("Done.")); }); }}>
        <Problem error={failed} />
        {ask.plan && <div className="grid grid-cols-2 gap-4"><Select label={t("Plan")} name="plan" defaultValue={ask.plan}>{PLANS.map((p) => <option key={p}>{p}</option>)}</Select><Input label={t("Days")} name="days" type="number" min={1} max={3660} defaultValue={30} required /></div>}
        {ask.confirm && <Input label={t("Type SEND REAL EMAIL to confirm")} name="confirm" required autoComplete="off" />}
        <Input label={t("Reason")} name="reason" required minLength={3} maxLength={300} hint={t("Kept in the log")} />
        <Button type="submit" kind="primary" busy={busy}>{t("Confirm")}</Button>
      </form>}</Dialog>
      <Dialog title={t("Record a review")} open={adding} close={() => setAdding(false)}><form className="grid gap-5" onSubmit={(e) => { const v = read(e); void run(async () => { await api("/admin/policies", { body: { country: v.country!.toUpperCase(), version: v.version, reviewer: v.reviewer, source_url: v.source, expires_at: new Date(v.until!).toISOString(), window_start: Number(v.from), window_end: Number(v.to), enabled: v.enabled === "on", sandbox_only: v.real !== "on", requires_permission: v.permission === "on" } }); setAdding(false); await policies.reload(); }); }}>
        <Problem error={failed} />
        <div className="grid grid-cols-2 gap-4"><Input label={t("Country code")} name="country" required pattern="[A-Za-z]{2}" placeholder="ID" /><Input label={t("Version")} name="version" required placeholder="2027-01" /></div>
        <Input label={t("Reviewer")} name="reviewer" required /><Input label={t("Link to the legal source")} name="source" type="url" required /><Input label={t("Valid until")} name="until" type="date" required />
        <div className="grid grid-cols-2 gap-4"><Input label={t("Earliest hour")} name="from" type="number" min={0} max={23} defaultValue={9} required /><Input label={t("Latest hour")} name="to" type="number" min={1} max={24} defaultValue={17} required /></div>
        <div><Tick name="permission" defaultChecked label={t("Recorded permission is required")} /><Tick name="real" label={t("Allow real email")} hint={t("Otherwise only the sandbox")} /><Tick name="enabled" label={t("In force now")} hint={t("Replaces the current review of this country")} /></div>
        <Button type="submit" kind="primary" busy={busy}>{t("Save")}</Button>
      </form></Dialog>
    </>
  );
}
