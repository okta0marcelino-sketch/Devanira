"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useAction, useApi } from "@/lib/api";
import { moment } from "@/lib/format";
import { MODE, POLICY, RUN, runTone, TASK } from "@/lib/labels";
import type { Agent, Campaign, Country, Industry, Run } from "@/lib/types";
import { useApp } from "./app";
import { Button, ButtonLink, Empty, Head, Input, Loading, Note, Problem, Section, Select, Tag, TextArea, Tick, type Tone } from "./ui";

const state: Record<string, [string, Tone]> = { draft: ["Not active", "neutral"], active: ["Active", "good"], paused: ["Paused", "warn"] };
type List = { items: Agent[]; limit: number; sources: Record<string, boolean>; roles: { number: number; name: string; purpose: string }[] };

export function Agents() {
  const { t, can, locale } = useApp();
  const { data, error, reload } = useApi<List>("/agents", 15_000);
  if (error && !data) return <Problem error={error} retry={reload} />;
  if (!data) return <Loading />;
  const full = data.items.length >= data.limit;
  return (
    <>
      <Head title={t("Agents")} actions={can("agents") && !full && <ButtonLink kind="primary" href="/agents/new">{t("Create an agent")}</ButtonLink>}>{t("An agent looks for companies in the countries and industries you choose, once a day, within your quota.")}</Head>
      {full && <div className="mb-6"><Note>{t("Your plan includes {n} agent(s).", { n: data.limit })} <Link className="underline" href="/billing">{t("See plans and usage")}</Link></Note></div>}
      {!data.items.length ? <Empty title={t("No agents yet")} action={can("agents") && <ButtonLink kind="primary" href="/agents/new">{t("Create an agent")}</ButtonLink>}>{t("The first one can use the demo companies, so you see the whole flow without contacting anybody.")}</Empty> : (
        <ul className="border-t border-line">{data.items.map((a) => (
          <li key={a.id} className="border-b border-line"><Link href={`/agents/${a.id}`} className="flex min-h-20 flex-wrap items-center justify-between gap-3 py-4 hover:bg-sunken/60">
            <span><span className="block font-medium">{a.name}</span><span className="text-sm text-slate">{a.last_run ? t("Last run {when}", { when: moment(locale, a.last_run.created_at) }) : t("Has not run yet")}</span></span>
            <span className="flex gap-2">{a.last_run && <Tag tone={runTone(a.last_run.state)}>{t(RUN[a.last_run.state]!)}</Tag>}<Tag tone={state[a.status]![1]}>{t(state[a.status]![0])}</Tag></span>
          </Link></li>
        ))}</ul>
      )}
      <details className="mt-10"><summary className="min-h-11 cursor-pointer py-2 font-medium">{t("The {n} steps an agent can take", { n: data.roles.length })}</summary>
        <ol className="mt-2 grid gap-x-10 gap-y-2 sm:grid-cols-2">{data.roles.map((r) => <li key={r.name} className="flex gap-3"><span className="num w-6 shrink-0 text-slate">{r.number}</span><span><span className="font-medium">{t(TASK[r.name]!)}</span><span className="block text-sm text-slate">{t(r.purpose)}</span></span></li>)}</ol>
      </details>
    </>
  );
}

const STEPS = ["Goal", "Countries", "Industries", "Source and campaign", "Check"];
type Form = { name: string; goal: string; countries: string[]; industries: string[]; keywords: string; source: string; language: string; campaign_id: string; daily_companies: number; at: string };

export function AgentWizard({ agent }: { agent?: Agent }) {
  const { t, locale, space } = useApp();
  const router = useRouter();
  const taxonomy = useApi<{ items: Industry[] }>("/taxonomy");
  const countries = useApi<{ items: Country[] }>("/countries");
  const campaigns = useApi<{ items: Campaign[] }>("/campaigns");
  const list = useApi<List>("/agents");
  const { busy, error, run } = useAction();
  const [step, setStep] = useState(0);
  const [find, setFind] = useState("");
  const [f, setF] = useState<Form>(() => agent
    ? { ...agent, keywords: agent.keywords.join(", "), campaign_id: agent.campaign_id ?? "", at: agent.at ?? "01:00" }
    : { name: "", goal: "", countries: ["ZZ"], industries: [], keywords: "", source: "demo", language: locale, campaign_id: "", daily_companies: 10, at: "01:00" });
  const demo = f.countries.length === 1 && f.countries[0] === "ZZ";
  const toggle = (k: "countries" | "industries", v: string) => setF((s) => {
    const has = s[k].includes(v);
    let next = has ? s[k].filter((x) => x !== v) : [...s[k], v];
    // The demo country stands alone: invented and real companies never mix.
    if (k === "countries" && !has) next = v === "ZZ" ? ["ZZ"] : next.filter((x) => x !== "ZZ");
    const source = k !== "countries" ? s.source : next.includes("ZZ") ? "demo" : s.source === "demo" ? "brave" : s.source;
    return { ...s, [k]: next, source };
  });
  const items = taxonomy.data?.items ?? [];
  const label = (i: Industry) => i.names[locale] ?? i.names.en!;
  const hits = find.trim() ? items.filter((i) => [i.code, ...Object.values(i.names), ...i.aliases].some((x) => x.toLowerCase().includes(find.trim().toLowerCase()))) : [];
  const groups = items.filter((i) => i.parent && items.find((p) => p.code === i.parent)?.parent === null);
  const missing = [!f.name.trim() && t("Give the agent a name."), !f.countries.length && t("Choose at least one country."), "", !list.data?.sources[f.source] && t("Choose a source that is connected."), ""][step];
  const under = (g: Industry) => items.filter((i) => i.parent === g.code).map((i) => i.code);
  // A group stands for everything in it, so its members are not listed again.
  const group = (g: Industry) => setF((s) => ({ ...s, industries: s.industries.includes(g.code) ? s.industries.filter((x) => x !== g.code) : [...s.industries.filter((x) => !under(g).includes(x)), g.code] }));
  const within = (i: Industry) => !!i.parent && f.industries.includes(i.parent);
  const save = (test: boolean) => run(async () => {
    const body = { name: f.name, goal: f.goal, countries: f.countries, industries: f.industries, source: f.source, language: f.language, at: f.at, daily_companies: f.daily_companies, campaign_id: f.campaign_id || null, keywords: f.keywords.split(",").map((k) => k.trim()).filter(Boolean) };
    const a = await api<Agent>(agent ? `/agents/${agent.id}` : "/agents", { method: agent ? "PUT" : "POST", body });
    if (test) await api(`/agents/${a.id}/run`, { body: { test: true } });
    router.push(`/agents/${a.id}`);
  });
  const Row = ({ i }: { i: Industry }) => <Tick label={label(i)} checked={f.industries.includes(i.code) || within(i)} disabled={within(i)} onChange={() => items.some((x) => x.parent === i.code) ? group(i) : toggle("industries", i.code)} hint={i.public_body ? t("Research only: public bodies use procurement channels") : i.regulated ? t("Regulated: drafts need a compliance review") : undefined} />;
  return (
    <div className="max-w-2xl">
      <Head title={agent ? t("Change the agent") : t("Create an agent")} back={{ href: agent ? `/agents/${agent.id}` : "/agents", label: agent ? agent.name : t("Agents") }}>{t("Step {n} of {m}", { n: step + 1, m: STEPS.length })}: {t(STEPS[step]!)}</Head>
      <div className="mb-8 grid gap-5">
        <Problem error={error} />
        {step === 0 && <>
          <Input label={t("Name")} value={f.name} maxLength={200} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("For example: Hotels in Bali")} />
          <TextArea label={t("What should it find?")} value={f.goal} maxLength={500} onChange={(e) => setF({ ...f, goal: e.target.value })} hint={t("A note for your team. The choices on the next pages decide what is searched.")} />
        </>}
        {step === 1 && (countries.data ? <div className="grid sm:grid-cols-2">{[...countries.data.items].sort((a, b) => Number(b.demo) - Number(a.demo)).map((c) => <Tick key={c.code} label={c.demo ? t("Demo country") : c.name} checked={f.countries.includes(c.code)} onChange={() => toggle("countries", c.code)} hint={c.demo ? t("Invented companies, sandbox only") : t(POLICY[c.policy]![0])} />)}</div> : <Loading />)}
        {step === 2 && <>
          <Input label={t("Search industries")} type="search" value={find} onChange={(e) => setFind(e.target.value)} hint={f.industries.length ? t("{n} chosen", { n: f.industries.length }) : t("None chosen means every industry.")} />
          {find.trim() ? <div>{hits.map((i) => <Row key={i.code} i={i} />)}{!hits.length && <p className="text-slate">{t("Nothing found. You can add your own industries in Settings.")}</p>}</div>
            : groups.map((g) => <details key={g.code} className="border-b border-line" open={items.some((i) => i.parent === g.code && f.industries.includes(i.code))}><summary className="min-h-11 cursor-pointer py-2.5 font-medium">{label(g)}</summary><div className="ps-4 pb-3"><Tick label={t("Everything in this group")} checked={f.industries.includes(g.code)} onChange={() => group(g)} />{items.filter((i) => i.parent === g.code).map((i) => <Row key={i.code} i={i} />)}</div></details>)}
        </>}
        {step === 3 && <>
          <Select label={t("Source")} value={f.source} disabled={demo} onChange={(e) => setF({ ...f, source: e.target.value })}>
            {demo ? <option value="demo">{t("Built-in demo companies")}</option> : <><option value="brave">{t("Web search (Brave)")}{list.data?.sources.brave ? "" : ` – ${t("not connected")}`}</option><option value="openstreetmap">OpenStreetMap{list.data?.sources.openstreetmap ? "" : ` – ${t("not connected")}`}</option></>}
          </Select>
          {!demo && list.data && !list.data.sources[f.source] && <Note tone="warn" title={t("This source is not connected on this server.")}>{t("The person who runs the server can add it. Until then you can add or import companies in Discover.")}</Note>}
          {!demo && <Input label={t("Keywords")} value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} hint={t("Separated by commas")} />}
          <Select label={t("Campaign for the drafts")} value={f.campaign_id} onChange={(e) => setF({ ...f, campaign_id: e.target.value })} hint={t("Without a campaign the agent only researches.")}><option value="">{t("None, research only")}</option>{campaigns.data?.items.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}</Select>
          <div className="grid gap-5 sm:grid-cols-2">
            <Input label={t("Companies per day, at most")} type="number" min={1} max={100} value={f.daily_companies} onChange={(e) => setF({ ...f, daily_companies: Number(e.target.value) })} />
            <Input label={t("Starts every day at")} type="time" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} hint={space?.timezone} />
          </div>
        </>}
        {step === 4 && <>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-8 gap-y-3 border-y border-line py-5">
            {([["Name", f.name], ["Countries", f.countries.map((c) => (c === "ZZ" ? t("Demo country") : countries.data?.items.find((x) => x.code === c)?.name)).join(", ")], ["Industries", f.industries.map((c) => { const i = items.find((x) => x.code === c); return i ? label(i) : c; }).join(", ") || t("All")], ["Campaign", campaigns.data?.items.find((c) => c.id === f.campaign_id)?.name ?? t("None, research only")], ["Each day", t("{n} companies at {at}", { n: f.daily_companies, at: f.at })]] as const).map(([k, v]) => <div key={k} className="contents"><dt className="text-slate">{t(k)}</dt><dd>{v}</dd></div>)}
          </dl>
          {space && <Note title={`${t("Mode")}: ${t(MODE[space.mode]![0])}`}>{t(MODE[space.mode]![1])}</Note>}
          <p className="text-slate">{t("A test run researches up to three companies and writes nothing.")}</p>
        </>}
      </div>
      <div className="flex flex-wrap gap-3 border-t border-line pt-5">
        {step > 0 && <Button onClick={() => setStep(step - 1)}>{t("Back")}</Button>}
        {step < 4 ? <Button kind="primary" disabled={!!missing} onClick={() => { setStep(step + 1); scrollTo(0, 0); }}>{t("Next")}</Button> : <><Button kind="primary" busy={busy} onClick={() => save(true)}>{t("Save and test")}</Button><Button busy={busy} onClick={() => save(false)}>{t("Save only")}</Button></>}
        {missing && <p className="self-center text-sm text-slate">{missing}</p>}
      </div>
    </div>
  );
}

type RunDetail = Run & { tasks: { id: string; type: string; state: string; error: string | null; company: string | null; created_at: string }[] };

export function AgentPage({ id }: { id: string }) {
  const { t, can, locale, say, space } = useApp();
  const { data: a, error, reload } = useApi<Agent>("/agents/" + id, 4_000);
  const [edit, setEdit] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const runId = shown ?? a?.runs?.[0]?.id ?? null;
  const detail = useApi<RunDetail>(runId ? "/runs/" + runId : null, 4_000);
  const { busy, error: failed, run } = useAction();
  if (error && !a) return <Problem error={error} retry={reload} />;
  if (!a) return <Loading />;
  if (edit) return <AgentWizard agent={a} />;
  const act = (path: string, body: object, text: string) => run(async () => { await api(`/agents/${id}/${path}`, { body }); setShown(null); await reload(); say(text); });
  const working = ["QUEUED", "RUNNING"].includes(a.last_run?.state ?? "");
  const groups = Map.groupBy(detail.data?.tasks ?? [], (x) => x.company ?? "");
  return (
    <>
      <Head title={a.name} back={{ href: "/agents", label: t("Agents") }} actions={can("agents") && <>
        {a.status === "active" ? <><Button kind="primary" busy={busy} disabled={working || space?.emergency_stop} onClick={() => act("run", {}, t("The agent has started."))}>{working ? t("Working") : t("Run now")}</Button><Button busy={busy} onClick={() => act("pause", {}, t("Paused. Waiting steps were cancelled."))}>{t("Pause")}</Button></>
          : <><Button kind="primary" busy={busy} onClick={() => act("activate", {}, t("Active. It runs every day at {at}.", { at: a.at ?? "" }))}>{t("Activate")}</Button><Button busy={busy} disabled={working || space?.emergency_stop} onClick={() => act("run", { test: true }, t("The test has started."))}>{t("Test run")}</Button></>}
        <Button onClick={() => setEdit(true)}>{t("Edit")}</Button></>}>
        <Tag tone={state[a.status]![1]}>{t(state[a.status]![0])}</Tag>{a.goal && <span className="mt-2 block">{a.goal}</span>}
      </Head>
      <div className="mb-8"><Problem error={failed} /></div>
      <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <Section title={detail.data ? detail.data.test ? t("Test run") : t("Run") : t("Runs")} hint={detail.data && moment(locale, detail.data.created_at)}>
          {!runId ? <p className="text-slate">{t("Has not run yet")}</p> : !detail.data ? <Loading /> : <>
            <p className="mb-4"><Tag tone={runTone(detail.data.state)}>{t(RUN[detail.data.state]!)}</Tag></p>
            <ul className="border-t border-line">{[...groups].map(([company, tasks]) => (
              <li key={company} className="grid gap-2 border-b border-line py-3 sm:grid-cols-[12rem_minmax(0,1fr)]"><span className="font-medium">{company || t("Preparation")}</span>
                <span className="flex flex-wrap gap-1.5">{tasks.map((x) => <Tag key={x.id} tone={runTone(x.state)}>{t(TASK[x.type]!)}{x.state !== "SUCCEEDED" && `: ${t(RUN[x.state]!)}`}{x.error && ` (${x.error.replaceAll("_", " ")})`}</Tag>)}</span></li>
            ))}</ul>
            <Link href="/discover" className="mt-3 inline-flex min-h-11 items-center underline">{t("See the companies")}</Link>
          </>}
        </Section>
        <Section title={t("Earlier runs")}><ul>{a.runs?.map((r) => <li key={r.id}><button type="button" aria-pressed={r.id === runId} onClick={() => setShown(r.id)} className="flex min-h-11 w-full items-center justify-between gap-2 text-start text-sm aria-pressed:font-medium"><span>{moment(locale, r.created_at)}</span><Tag tone={runTone(r.state)}>{t(RUN[r.state]!)}</Tag></button></li>)}</ul></Section>
      </div>
    </>
  );
}
