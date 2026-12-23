"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Check, X } from "lucide-react";
import { api, useAction, useApi } from "@/lib/api";
import { moment } from "@/lib/format";
import { CHECK, DELIVERY, LEVEL, SIGNAL } from "@/lib/labels";
import type { Campaign, Draft, DraftDetail, Message, Page, Product, Sender } from "@/lib/types";
import { useApp } from "./app";
import { Button, ButtonLink, Demo, Dialog, Empty, Head, Input, Loading, Note, Panel, Problem, Section, Select, Tag, TextArea, Tick, type Tone } from "./ui";

export const campaignState: Record<string, [string, Tone]> = { draft: ["Not started", "neutral"], approved: ["Approved", "good"], running: ["Running", "good"], paused: ["Paused", "warn"], done: ["Finished", "neutral"] };
const draftState: Record<string, [string, Tone]> = { pending: ["To review", "warn"], approved: ["Approved", "good"], rejected: ["Rejected", "neutral"], sent: ["Sent", "good"] };

function DraftList({ status, empty }: { status: string; empty: string }) {
  const { t, locale } = useApp();
  const { data, error, reload } = useApi<Page<Draft>>(`/drafts?limit=100&status=${status}`, 20_000);
  if (error && !data) return <Problem error={error} retry={reload} />;
  if (!data) return <Loading />;
  if (!data.items.length) return <p className="border-y border-line py-6 text-slate">{empty}</p>;
  return (
    <ul className="border-t border-line">
      {data.items.map((d) => (
        <li key={d.id} className="border-b border-line">
          <Link href={`/review/${d.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 hover:bg-sunken/60">
            <span className="min-w-0"><span className="block font-medium break-words">{d.company}</span><span className="block break-words text-slate">{d.subject}</span></span>
            <span className="flex items-center gap-2 text-sm text-slate">{d.follow_up_of && <Tag>{t("Follow-up")}</Tag>}{d.demo && <Demo />}{moment(locale, d.created_at)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CampaignForm({ done }: { done: (c: Campaign) => void }) {
  const { t, locale, space } = useApp();
  const products = useApi<{ items: Product[] }>("/products");
  const senders = useApi<{ items: Sender[] }>("/senders");
  const { busy, error, run } = useAction();
  return (
    <form className="grid gap-5" onSubmit={(e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      void run(async () => done(await api<Campaign>("/campaigns", { body: { name: v.name, language: v.language, product_id: v.product || null, email_account_id: v.sender || null, follow_up: v.follow_up === "on", autonomous: v.autonomous === "on" } })));
    }}>
      <Problem error={error} />
      <Input label={t("Name")} name="name" required maxLength={200} placeholder={t("For example: Hotels in the first quarter")} />
      <Select label={t("Language of the emails")} name="language" defaultValue={locale}><option value="en">English</option><option value="id">Bahasa Indonesia</option></Select>
      <Select label={t("Product")} name="product"><option value="">{t("The best match for each company")}</option>{products.data?.items.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
      <Select label={t("Sender")} name="sender">{senders.data?.items.filter((s) => s.healthy).map((s) => <option key={s.id} value={s.id}>{s.kind === "sandbox" ? t("Sandbox (reaches nobody)") : `${s.from_name} <${s.from_email}>`}</option>)}</Select>
      <Tick name="follow_up" label={t("Prepare one follow-up")} hint={t("After five business days without an answer. You approve it like the first email.")} />
      {space?.mode === "autonomous" && <Tick name="autonomous" label={t("Approve drafts automatically")} hint={t("Only when every rule allows it.")} />}
      <Button type="submit" kind="primary" busy={busy}>{t("Create campaign")}</Button>
    </form>
  );
}

function Unclear() {
  const { t, can, say } = useApp();
  const sent = useApi<Page<Draft>>("/drafts?limit=100&status=sent");
  const { busy, error, run } = useAction();
  const [found, setFound] = useState<(Message & { name: string })[] | null>(null);
  const look = () => run(async () => {
    const all = await Promise.all((sent.data?.items ?? []).map((d) => api<DraftDetail>(`/drafts/${d.id}`)));
    setFound(all.filter((d) => d.message?.state === "UNCERTAIN").map((d) => ({ ...d.message!, name: d.company.name })));
  });
  return (
    <Section title={t("Emails with an unclear outcome")} hint={t("The connection broke while the email was handed over. We never send it a second time. Check your mail server and tell us what happened.")}>
      <Problem error={error} />
      {!found ? <Button busy={busy || !sent.data} onClick={look}>{t("Show them")}</Button> : !found.length ? <p>{t("None.")}</p> : (
        <ul className="border-t border-line">{found.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"><span><span className="font-medium">{m.name}</span><br /><span className="text-slate">{m.address}</span></span>
            {can("approve") && <span className="flex gap-2">{([[true, "It was delivered"], [false, "It was not delivered"]] as const).map(([delivered, name]) => <Button key={name} busy={busy} onClick={() => run(async () => { await api(`/messages/${m.id}/reconcile`, { body: { delivered } }); setFound((f) => f!.filter((x) => x.id !== m.id)); say(t("Settled.")); })}>{t(name)}</Button>)}</span>}
          </li>
        ))}</ul>
      )}
    </Section>
  );
}

export function Campaigns() {
  const { t, can } = useApp();
  const query = useSearchParams();
  const router = useRouter();
  const { data, error, reload } = useApi<{ items: Campaign[] }>("/campaigns");
  const [adding, setAdding] = useState(query.get("new") === "1");
  return (
    <>
      <Head title={t("Campaigns")} actions={can("draft") && <Button kind="primary" onClick={() => setAdding(true)}>{t("New campaign")}</Button>}>{t("Nothing is sent before a person has read and approved it, unless you choose otherwise.")}</Head>
      {query.get("show") === "unclear" && <Unclear />}
      <Section title={t("Drafts to review")}><DraftList status="pending" empty={t("No draft waits for you.")} /></Section>
      <Section title={t("Approved, not sent yet")}><DraftList status="approved" empty={t("Nothing here.")} /></Section>
      <Section title={t("All campaigns")}>
        {error && !data ? <Problem error={error} retry={reload} /> : !data ? <Loading /> : !data.items.length ? <Empty title={t("No campaigns yet")} action={can("draft") && <Button kind="primary" onClick={() => setAdding(true)}>{t("New campaign")}</Button>}>{t("A campaign holds the sender, the language and the drafts of one effort.")}</Empty> : (
          <ul className="border-t border-line">{data.items.map((c) => (
            <li key={c.id} className="border-b border-line"><Link href={`/campaigns/${c.id}`} className="flex min-h-16 flex-wrap items-center justify-between gap-3 py-3 hover:bg-sunken/60"><span className="font-medium">{c.name}</span><span className="flex flex-wrap items-center gap-2 text-sm text-slate">{t("{n} sent, {m} to review", { n: c.drafts.sent ?? 0, m: c.drafts.pending ?? 0 })}<Tag tone={campaignState[c.status]![1]}>{t(campaignState[c.status]![0])}</Tag></span></Link></li>
          ))}</ul>
        )}
      </Section>
      <Dialog title={t("New campaign")} open={adding} close={() => setAdding(false)}><CampaignForm done={(c) => router.push(`/campaigns/${c.id}`)} /></Dialog>
    </>
  );
}

export function Checks({ items }: { items: { name: string; ok: boolean; detail?: string }[] }) {
  const { t } = useApp();
  return (
    <ul className="grid gap-2">
      {items.map((c) => (
        <li key={c.name} className="flex gap-2.5">
          {c.ok ? <Check aria-label={t("Passed")} className="mt-0.5 size-4 shrink-0" /> : <X aria-label={t("Not passed")} className="mt-0.5 size-4 shrink-0 text-wine" />}
          <span><span className={c.ok ? "" : "font-medium"}>{t(CHECK[c.name] ?? c.name)}</span>{!c.ok && c.detail && <span className="block text-sm text-slate">{t(c.detail)}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

export function CampaignPage({ id }: { id: string }) {
  const { t, can, say } = useApp();
  const { data: c, error, reload } = useApi<Campaign>("/campaigns/" + id);
  const leads = useApi<{ items: { id: string; name: string; stage: string }[] }>(`/campaigns/${id}/leads`);
  const { busy, error: failed, run } = useAction();
  if (error && !c) return <Problem error={error} retry={reload} />;
  if (!c) return <Loading />;
  const [name, tone] = campaignState[c.status]!;
  const go = (what: "start" | "pause", text: string) => run(async () => { await api(`/campaigns/${id}/${what}`, { body: {} }); await reload(); say(text); });
  const ready = c.preflight!.every((p) => p.ok);
  return (
    <>
      <Head title={c.name} back={{ href: "/campaigns", label: t("Campaigns") }} actions={c.status === "running" ? can("draft") && <Button busy={busy} onClick={() => go("pause", t("Paused. Waiting messages were taken back."))}>{t("Pause")}</Button> : can("approve") && <Button kind="primary" busy={busy} disabled={!ready} onClick={() => go("start", t("The campaign is running. Drafts still need approval."))}>{t("Start campaign")}</Button>}>
        <Tag tone={tone}>{t(name)}</Tag>
      </Head>
      <div className="mb-8"><Problem error={failed} /></div>
      <div className="grid gap-x-14 md:grid-cols-2">
        <Section title={t("Before it can start")}><Checks items={c.preflight!.map((p) => ({ name: p.check, ok: p.ok }))} />{!ready && <ButtonLink className="mt-4" href="/settings">{t("Complete it in Settings")}</ButtonLink>}</Section>
        <Section title={t("How it works")}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
            {([["Sender", c.sender?.kind === "sandbox" ? t("Sandbox (reaches nobody)") : c.sender?.from_email], ["Language", c.language === "id" ? "Bahasa Indonesia" : "English"], ["Follow-up", c.follow_up ? t("One, after five business days") : t("None")], ["Approval", c.autonomous ? t("Automatic, within every rule") : t("By a person")]] as const).map(([k, v]) => <div key={k} className="contents"><dt className="text-slate">{t(k)}</dt><dd className="break-all">{v}</dd></div>)}
          </dl>
        </Section>
      </div>
      <Section title={t("Companies")}>{leads.data?.items.length ? <ul className="border-t border-line">{leads.data.items.map((l) => <li key={l.id} className="border-b border-line"><Link href={`/companies/${l.id}`} className="flex min-h-12 items-center underline">{l.name}</Link></li>)}</ul> : <p className="text-slate">{t("Companies appear here when an agent or a person writes a draft for this campaign.")}</p>}</Section>
    </>
  );
}

export function Review({ id }: { id: string }) {
  const { t, locale, can, say } = useApp();
  const { data: d, error, reload } = useApi<DraftDetail>("/drafts/" + id, 15_000);
  const { busy, error: failed, run } = useAction();
  const [edit, setEdit] = useState<{ subject: string; body: string; version: number } | null>(null);
  if (error && !d) return <><Head title={t("Draft")} back={{ href: "/campaigns", label: t("Campaigns") }} /><Problem error={error} retry={reload} /></>;
  if (!d) return <Loading rows={8} />;
  const act = (path: string, body: object, text: string) => run(async () => { await api(`/drafts/${id}/${path}`, { body }); await reload(); say(text); });
  const [name, tone] = draftState[d.status]!;
  const open = ["pending", "approved"].includes(d.status);
  const blocked = d.policy.outcome === "BLOCK";
  // The approval itself is what this page is for, so it is not listed as a fault.
  const failing = d.policy.checks.filter((c) => !c.ok);
  const long = d.warnings.some((w) => w.startsWith("length"));
  const claim = d.warnings.find((w) => w.startsWith("claim:"))?.slice(6);
  const regulated = failing.some((c) => c.name === "regulated_review");
  return (
    <>
      <Head title={d.subject} back={{ href: "/campaigns", label: t("Campaigns") }}>
        <span className="flex flex-wrap items-center gap-2"><Tag tone={tone}>{t(name)}</Tag>{d.company.demo && <Demo />}<Tag tone={d.delivery === "live" ? "bad" : "neutral"}>{d.delivery === "live" ? t("Real email") : t("Sandbox: reaches nobody")}</Tag></span>
      </Head>
      <div className="mb-6 grid gap-4 empty:hidden">
        <Problem error={failed} />
        {d.message && <Note tone={d.message.state === "SENT" ? "good" : ["RESERVED", "DISPATCHING"].includes(d.message.state) ? "warn" : "bad"} title={t(DELIVERY[d.message.state]!)}>{d.message.state === "RESERVED" && d.message.not_before ? t("Leaves on {when}, in the recipient's working hours.", { when: moment(locale, d.message.not_before) }) : d.message.sent_at ? moment(locale, d.message.sent_at) : d.message.error ? t(CHECK[d.message.error] ?? "It has not left.") : ""}</Note>}
      </div>
      <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          {edit ? (
            <form className="mb-10 grid gap-5" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/drafts/${id}`, { method: "PUT", body: edit }); setEdit(null); await reload(); say(t("Saved. It needs approval again.")); }); }}>
              <Input label={t("Subject")} value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} required maxLength={150} />
              <TextArea label={t("Message")} rows={16} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} required hint={t("Your address and the opt-out link are added below the message.")} />
              <div className="flex gap-3"><Button type="submit" kind="primary" busy={busy}>{t("Save")}</Button><Button onClick={() => setEdit(null)}>{t("Cancel")}</Button></div>
            </form>
          ) : (
            <Panel className="mb-10">
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line px-5 py-4 text-sm"><dt className="text-slate">{t("From")}</dt><dd className="break-all">{d.sender}</dd><dt className="text-slate">{t("To")}</dt><dd className="break-all">{d.recipient}</dd></dl>
              <div className="px-5 py-5" lang={d.language}><p className="mb-4 font-medium">{d.subject}</p><p className="break-words whitespace-pre-line">{d.body}</p><p className="mt-6 border-t border-line pt-4 text-sm break-words whitespace-pre-line text-slate">{d.footer}</p></div>
            </Panel>
          )}
          {!edit && (long || claim) && <div className="mb-8"><Note tone="warn" title={t("Please check the text")}>{long && <p>{t("It has {n} words. Between 70 and 140 works best.", { n: d.words })}</p>}{claim && <p>{t("“{text}” sounds like a promise you may have to prove.", { text: claim })}</p>}</Note></div>}
          <Section title={t("Why we write this")} hint={t("Every statement about the company, and where it comes from.")}>
            <ul className="border-t border-line">{d.facts.map((f, i) => <li key={f.code} className="border-b border-line py-3"><p className="font-medium">{t(SIGNAL[f.code] ?? f.code)} <Tag>{t(LEVEL[f.level]!)}</Tag></p><p className="text-slate">{t(f.text)}</p>{d.sources[i] && <p className="text-sm break-all text-slate">{d.company.demo ? t("Invented page") : <a className="underline" href={d.sources[i].url} target="_blank" rel="noreferrer noopener">{d.sources[i].url}</a>}</p>}</li>)}</ul>
            <Link href={`/companies/${d.company.id}`} className="mt-3 inline-flex min-h-11 items-center underline">{t("Everything about {company}", { company: d.company.name })}</Link>
          </Section>
        </div>
        <div className="lg:sticky lg:top-8 lg:self-start">
          <Section title={open ? blocked ? t("It cannot be sent") : d.policy.outcome === "DEFER" ? t("It can be sent later") : t("Every rule allows it") : t("Rules at this moment")}>
            {open && !!failing.length && <div className="mb-4"><Checks items={failing} /></div>}
            <details><summary className="min-h-11 cursor-pointer py-2 text-slate">{t("All {n} checks", { n: d.policy.checks.length })}</summary><div className="pt-2"><Checks items={d.policy.checks} /></div></details>
          </Section>
          {open && !edit && (
            <div className="mb-10 grid gap-3">
              {regulated && can("compliance") && <Button busy={busy} onClick={() => act("regulated-review", {}, t("Review recorded."))}>{t("Accept for this regulated industry")}</Button>}
              {d.status === "pending" && can("approve") && <Button kind="primary" busy={busy} disabled={blocked} onClick={() => act("approve", { version: d.version }, t("Approved. It has not been sent yet."))}>{t("Approve this text")}</Button>}
              {d.status === "approved" && can("approve") && !["RESERVED", "DISPATCHING", "SENT"].includes(d.message?.state ?? "") && <Button kind="primary" busy={busy} disabled={blocked} onClick={() => act("send", {}, d.delivery === "live" ? t("Accepted for sending.") : t("Accepted. The sandbox delivers to nobody."))}>{d.delivery === "live" ? t("Send real email") : t("Send to the sandbox")}</Button>}
              {can("draft") && <Button onClick={() => setEdit({ subject: d.subject, body: d.body, version: d.version })}>{t("Edit")}</Button>}
              {can("approve") && <Button kind="danger" busy={busy} onClick={() => act("reject", {}, t("Rejected."))}>{t("Reject")}</Button>}
              {d.approval && <p className="text-sm text-slate">{d.approval.automatic ? t("Approved automatically on {when}.", { when: moment(locale, d.approval.created_at) }) : t("Approved on {when}. An edit ends the approval.", { when: moment(locale, d.approval.created_at) })}</p>}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
