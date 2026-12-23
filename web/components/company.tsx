"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ExternalLink } from "lucide-react";
import { api, useAction, useApi } from "@/lib/api";
import { day, moment, money, toMinor } from "@/lib/format";
import { BAND, CATEGORY, DELIVERY, LEVEL, NEED, PART, SIGNAL, STAGE, stageTone } from "@/lib/labels";
import type { Campaign, Country, Industry, LeadDetail, Product, Signal } from "@/lib/types";
import { useApp } from "./app";
import { IndustryOptions } from "./discover";
import { Button, ButtonLink, Demo, Dialog, Head, Input, Loading, Meter, Note, Problem, Section, Select, Tag, TextArea, type Tone } from "./ui";

const levelTone: Record<string, Tone> = { CONFIRMED: "good", OBSERVED: "good", INFERRED: "warn", UNKNOWN: "neutral" };

const signalName = (s: Signal, t: (x: string, v?: Record<string, string>) => string) =>
  s.code.startsWith("MAY_NEED_") ? t("May need: {need}", { need: t(NEED[s.code.slice(9).toLowerCase()] ?? s.code) }) : t(SIGNAL[s.code] ?? s.code);

function WriteDraft({ lead, close }: { lead: LeadDetail; close: () => void }) {
  const { t } = useApp();
  const router = useRouter();
  const campaigns = useApi<{ items: Campaign[] }>("/campaigns");
  const { busy, error, run } = useAction();
  const open = campaigns.data?.items.filter((c) => !["paused", "done"].includes(c.status));
  if (campaigns.data && !open?.length) return <div className="grid gap-4"><p>{t("A draft belongs to a campaign. Create one first.")}</p><ButtonLink kind="primary" href="/campaigns?new=1">{t("Create a campaign")}</ButtonLink></div>;
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); const campaign_id = new FormData(e.currentTarget).get("campaign"); void run(async () => { const d = await api<{ id: string }>("/drafts", { body: { company_id: lead.id, campaign_id } }); router.push(`/review/${d.id}`); }); }}>
      <Problem error={error} />
      <Select label={t("Campaign")} name="campaign" required>{open?.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}</Select>
      <div className="flex gap-3"><Button type="submit" kind="primary" busy={busy}>{t("Write a draft")}</Button><Button onClick={close}>{t("Cancel")}</Button></div>
    </form>
  );
}

function Meet({ lead, done }: { lead: LeadDetail; done: () => void }) {
  const { t } = useApp();
  const { busy, error, run } = useAction();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    void run(async () => { await api("/meetings", { body: { company_id: lead.id, title: v.title, starts_at: new Date(v.at!).toISOString(), minutes: Number(v.minutes), timezone: zone, place: v.place } }); done(); });
  };
  return (
    <form className="grid gap-5" onSubmit={save}>
      <Problem error={error} />
      <Input label={t("Title")} name="title" required defaultValue={lead.name} />
      <Input label={t("Date and time")} name="at" type="datetime-local" required hint={t("In your time zone, {zone}", { zone })} />
      <Select label={t("Length")} name="minutes" defaultValue="30">{[15, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{t("{n} minutes", { n: m })}</option>)}</Select>
      <Input label={t("Place or link")} name="place" />
      <Button type="submit" kind="primary" busy={busy}>{t("Save meeting")}</Button>
    </form>
  );
}

function Offer({ lead, done }: { lead: LeadDetail; done: () => void }) {
  const { t, locale } = useApp();
  const products = useApi<{ items: Product[] }>("/products");
  const { busy, error, run } = useAction();
  const [pid, setPid] = useState("");
  const usable = products.data?.items.filter((p) => p.active && p.price_approved) ?? [];
  const p = usable.find((x) => x.id === pid) ?? usable[0];
  if (products.data && !p) return <div className="grid gap-4"><p>{t("No active product has an approved price yet. A proposal can only use approved prices.")}</p><ButtonLink href="/settings#products">{t("Go to products")}</ButtonLink></div>;
  if (!p) return <Loading rows={2} />;
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    void run(async () => {
      await api("/proposals", { body: { company_id: lead.id, title: v.title, terms: v.terms, valid_until: v.until, lines: [{ product_id: p.id, quantity: Number(v.quantity), unit_price: v.price ? toMinor(v.price, p.currency!) : null }] } });
      done();
    });
  };
  return (
    <form className="grid gap-5" onSubmit={save}>
      <Problem error={error} />
      <Input label={t("Title")} name="title" required defaultValue={p.name} key={p.id} />
      <Select label={t("Product")} value={p.id} onChange={(e) => setPid(e.target.value)}>{usable.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
      <div className="grid gap-5 sm:grid-cols-2">
        <Input label={t("Quantity")} name="quantity" type="number" min={1} defaultValue={1} required />
        <Input label={t("Price per unit ({currency})", { currency: p.currency! })} name="price" inputMode="decimal" hint={t("At least {price}", { price: money(locale, p.min_price!, p.currency!) })} />
      </div>
      <Input label={t("Valid until")} name="until" type="date" required />
      <TextArea label={t("Terms")} name="terms" />
      <Button type="submit" kind="primary" busy={busy}>{t("Save as draft")}</Button>
    </form>
  );
}

function Permission({ lead, done }: { lead: LeadDetail; done: () => void }) {
  const { t } = useApp();
  const { busy, error, run } = useAction();
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget)); void run(async () => { await api(`/leads/${lead.id}/permissions`, { body: v }); done(); }); }}>
      <Problem error={error} />
      <Select label={t("Address")} name="contact_id">{lead.contacts.map((c) => <option key={c.id} value={c.id}>{c.value}</option>)}</Select>
      <Select label={t("Why you may write")} name="basis"><option value="consent">{t("They agreed")}</option><option value="request">{t("They asked us")}</option><option value="existing_customer">{t("They are a customer")}</option><option value="documented_authorization">{t("Another documented basis")}</option></Select>
      <TextArea label={t("Where this is documented")} name="evidence" required minLength={10} hint={t("For example the date and place, or the reference of the message.")} />
      <Button type="submit" kind="primary" busy={busy}>{t("Record permission")}</Button>
    </form>
  );
}

export function Company({ id }: { id: string }) {
  const { t, locale, can, say } = useApp();
  const { data: c, error, reload } = useApi<LeadDetail>("/leads/" + id, 5_000);
  const taxonomy = useApi<{ items: Industry[] }>("/taxonomy");
  const countries = useApi<{ items: Country[] }>("/countries");
  const { busy, error: failed, run } = useAction();
  const [open, setOpen] = useState<"" | "draft" | "meeting" | "offer" | "permission" | "facts">("");
  const [answer, setAnswer] = useState<string | null>(null);
  if (error && !c) return <><Head title={t("Company")} back={{ href: "/discover", label: t("Discover") }} /><Problem error={error} retry={reload} /></>;
  if (!c) return <Loading rows={8} />;
  const industry = taxonomy.data?.items.find((i) => i.code === c.industry);
  const country = countries.data?.items.find((x) => x.code === c.country);
  const source = (sid: string | null) => c.sources.find((s) => s.id === sid);
  const patch = (body: object, text: string) => run(async () => { await api(`/companies/${id}`, { method: "PATCH", body }); await reload(); say(text); });
  const done = (text: string) => { setOpen(""); void reload(); say(text); };
  const first = c.drafts.find((d) => ["pending", "approved"].includes(d.status));
  const facts = [...c.signals].sort((a, b) => Object.keys(LEVEL).indexOf(a.level) - Object.keys(LEVEL).indexOf(b.level));
  return (
    <>
      <Head
        title={c.name}
        back={{ href: "/discover", label: t("Discover") }}
        actions={
          <>
            {first ? <ButtonLink kind="primary" href={`/review/${first.id}`}>{t("Review the draft")}</ButtonLink> : can("draft") && c.contacts.length > 0 && c.stage !== "OPTED_OUT" && !c.messages.length && <Button kind="primary" onClick={() => setOpen("draft")}>{t("Write a draft")}</Button>}
            {can("crm") && <Button busy={busy} aria-pressed={c.saved} onClick={() => patch({ saved: !c.saved }, c.saved ? t("Removed from saved.") : t("Saved."))}>{c.saved ? t("Saved") : t("Save")}</Button>}
          </>
        }
      >
        <span className="flex flex-wrap items-center gap-2">{c.demo && <Demo />}<Tag tone={stageTone(c.stage)}>{t(STAGE[c.stage] ?? c.stage)}</Tag><span>{industry?.names[locale] ?? t("Industry unknown")} · {t(country?.name ?? "Country unknown")}</span></span>
        {c.summary && <span className="mt-2 block">{c.summary}</span>}
      </Head>
      <div className="mb-8 grid gap-4 empty:hidden">
        <Problem error={failed} />
        {c.researching && <Note tone="warn" title={t("Research is running.")}>{t("This page updates by itself.")}</Note>}
        {c.public_body && <Note tone="bad" title={t("This is a public body.")}>{t("Use its official procurement channel. Email outreach is blocked.")}</Note>}
        {c.regulated && <Note tone="warn" title={t("This industry is regulated.")}>{t("Every draft needs a compliance review before approval.")}</Note>}
        {!c.demo && country?.policy !== "reviewed" && <Note title={t("Research only")}>{c.country ? t("Email stays blocked until a reviewer records the rules for this country.") : t("The country is not known yet, so no email is allowed.")}</Note>}
        {c.demo && <Note>{t("An invented company. Its emails go to the sandbox only.")}</Note>}
      </div>
      <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          <Section title={t("What we know")} hint={t("Confirmed and observed findings link to their source. Unknown means we did not see it, not that it does not exist.")}>
            {facts.length ? (
              <ul className="border-t border-line">
                {facts.map((s) => {
                  const src = source(s.source_id);
                  return (
                    <li key={s.id} className="grid gap-x-4 gap-y-1 border-b border-line py-3 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
                      <span><Tag tone={levelTone[s.level]}>{t(LEVEL[s.level]!)}</Tag></span>
                      <span className="min-w-0">
                        <span className="font-medium">{signalName(s, t)}</span>
                        {s.detail && !["INFERRED", "UNKNOWN"].includes(s.level) && <span className="block break-words text-slate">{t(s.detail)}</span>}
                        {src && <span className="block text-sm text-slate">{c.demo ? t("Invented page") : <a className="underline" href={src.url} target="_blank" rel="noreferrer noopener">{new URL(src.url).hostname}</a>} · {t("read {date}", { date: day(locale, src.fetched_at) })}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-slate">{t("Not researched yet.")}</p>}
            {can("research") && <div className="mt-4"><Button busy={busy} disabled={c.researching} onClick={() => run(async () => { await api(`/leads/${id}/audit`, { body: {} }); await reload(); })}>{c.audits.length ? t("Research again") : t("Research now")}</Button></div>}
          </Section>
          {!!c.messages.length && (
            <Section title={t("Conversation")}>
              <ol className="grid gap-4">
                {c.messages.map((m) => (
                  <li key={m.id} className={`rounded-lg border border-line p-4 ${m.direction === "in" ? "me-6 bg-surface" : "ms-6 bg-sunken"}`}>
                    <p className="mb-2 flex flex-wrap items-center gap-2 text-sm text-slate"><Tag tone={m.state === "SENT" ? "good" : ["UNCERTAIN", "FAILED", "BLOCKED"].includes(m.state) ? "bad" : "neutral"}>{m.direction === "in" ? t(CATEGORY[m.category ?? "unknown"]!) : t(DELIVERY[m.state]!)}</Tag>{m.delivery === "sandbox" && <Tag>{t("Sandbox")}</Tag>}{moment(locale, m.sent_at ?? m.created_at)}</p>
                    <p className="font-medium">{m.subject}</p>
                    <p className="mt-1 break-words whitespace-pre-line">{m.body}</p>
                    {can("crm") && m.delivery === "sandbox" && m.direction === "out" && m.state === "SENT" && <Button kind="plain" onClick={() => setAnswer(m.id)}>{t("Answer as the company")}</Button>}
                  </li>
                ))}
              </ol>
            </Section>
          )}
          <Section title={t("Notes")}>
            {can("crm") && (
              <form className="mb-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const text = new FormData(form).get("text"); void run(async () => { await api(`/leads/${id}/notes`, { body: { text } }); form.reset(); await reload(); }); }}>
                <TextArea label={t("New note")} name="text" rows={2} required maxLength={5000} /><div><Button type="submit" busy={busy}>{t("Add note")}</Button></div>
              </form>
            )}
            <ul className="grid gap-3">{c.notes.map((n) => <li key={n.id} className="border-s-2 border-line ps-4"><p className="whitespace-pre-line">{n.text}</p><p className="text-sm text-slate">{moment(locale, n.created_at)}</p></li>)}</ul>
          </Section>
        </div>
        <div>
          <Section title={t("Score")}>
            {c.score ? (
              <>
                <p className="mb-4 flex items-baseline gap-2"><span className="num font-serif text-5xl">{c.score.total}</span><span className="text-slate">{t("of 100")} · {t(BAND[c.score.band]!)}</span></p>
                <ul className="grid gap-3">
                  {c.score.parts.map((p) => (
                    <li key={p.part}><div className="flex justify-between text-sm"><span className="font-medium">{t(PART[p.part]!)}</span><span className="num text-slate">{p.points}/{p.weight}</span></div><Meter limit={false} value={p.points} max={p.weight} label={`${p.points}/${p.weight}`} /></li>
                  ))}
                </ul>
                <p className="mt-4 text-sm text-slate">{t("The score orders your work. It never allows an email by itself.")}</p>
              </>
            ) : <p className="text-slate">{t("Not scored yet.")}</p>}
          </Section>
          <Section title={t("What you could offer")}>
            {c.product ? <><p className="font-medium">{c.product.name}</p><p className="text-slate">{c.product.description}</p></> : <p className="text-slate">{t("No active product matches what we found.")} <Link href="/settings#products" className="underline">{t("Products")}</Link></p>}
          </Section>
          <Section title={t("Business contact")}>
            {c.contacts.length ? <ul className="grid gap-1">{c.contacts.map((x) => <li key={x.id} className="break-all">{x.value}</li>)}</ul> : <p className="text-slate">{t("The company does not publish a general address on the pages we read. We never guess one.")}</p>}
            {can("crm") && !!c.contacts.length && <Button kind="plain" onClick={() => setOpen("permission")}>{t("Record permission")}</Button>}
          </Section>
          <Section title={t("Website")}>
            {c.domain ? c.demo ? <p>{c.domain}</p> : <a className="inline-flex min-h-11 items-center gap-1.5 break-all underline" href={`https://${c.domain}`} target="_blank" rel="noreferrer noopener">{c.domain}<ExternalLink aria-label={t("opens in a new tab")} className="size-4" /></a> : <p className="text-slate">{t("No website found by us")}</p>}
          </Section>
          <Section title={t("Meetings")}>
            <ul className="grid gap-2">{c.meetings.map((m) => <li key={m.id}><span className="font-medium">{m.title}</span><br /><span className="text-sm text-slate">{moment(locale, m.starts_at)}</span></li>)}</ul>
            {can("crm") && <Button kind="plain" onClick={() => setOpen("meeting")}>{t("Plan a meeting")}</Button>}
          </Section>
          <Section title={t("Proposals")}>
            <ul className="grid gap-2">{c.proposals.map((p) => <li key={p.id}><span className="font-medium">{p.number}</span> · {money(locale, p.total, p.currency)}<br /><span className="text-sm text-slate">{p.title}</span></li>)}</ul>
            {can("crm") && <Button kind="plain" onClick={() => setOpen("offer")}>{t("Prepare a proposal")}</Button>}
          </Section>
          {can("crm") && (
            <div className="grid justify-items-start gap-1">
              {!c.opportunity && <Button kind="plain" busy={busy} onClick={() => run(async () => { await api("/opportunities", { body: { company_id: id } }); await reload(); say(t("Added to the pipeline.")); })}>{t("Add to the pipeline")}</Button>}
              {!c.demo && <Button kind="plain" onClick={() => setOpen("facts")}>{t("Correct country or industry")}</Button>}
              <Button kind="plain" busy={busy} onClick={() => patch({ dismissed: !c.dismissed_at }, c.dismissed_at ? t("Back in the list.") : t("Dismissed. You can find it under Show dismissed."))}>{c.dismissed_at ? t("Bring back") : t("Dismiss")}</Button>
            </div>
          )}
        </div>
      </div>
      <Dialog title={t("Write a draft")} open={open === "draft"} close={() => setOpen("")}><WriteDraft lead={c} close={() => setOpen("")} /></Dialog>
      <Dialog title={t("Answer as the company")} open={!!answer} close={() => setAnswer(null)}>
        <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); const body = new FormData(e.currentTarget).get("body"); void run(async () => { await api(`/messages/${answer}/simulate-reply`, { body: { body } }); setAnswer(null); await reload(); say(t("The answer is in the inbox.")); }); }}>
          <Problem error={failed} />
          <TextArea label={t("Message")} name="body" rows={5} required hint={t("For trying things out. This works in the sandbox only.")} />
          <Button type="submit" kind="primary" busy={busy}>{t("Add the answer")}</Button>
        </form>
      </Dialog>
      <Dialog title={t("Plan a meeting")} open={open === "meeting"} close={() => setOpen("")}><Meet lead={c} done={() => done(t("Meeting saved."))} /></Dialog>
      <Dialog title={t("Prepare a proposal")} open={open === "offer"} close={() => setOpen("")}><Offer lead={c} done={() => done(t("Proposal saved as a draft."))} /></Dialog>
      <Dialog title={t("Record permission")} open={open === "permission"} close={() => setOpen("")}><Permission lead={c} done={() => done(t("Permission recorded."))} /></Dialog>
      <Dialog title={t("Correct country or industry")} open={open === "facts"} close={() => setOpen("")}>
        <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); const v = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, x]) => x)); setOpen(""); void patch(v, t("Corrected.")); }}>
          <Select label={t("Country")} name="country" defaultValue={c.country ?? ""}><option value="">{t("Not sure")}</option>{countries.data?.items.filter((x) => !x.demo).map((x) => <option key={x.code} value={x.code}>{t(x.name)}</option>)}</Select>
          <Select label={t("Industry")} name="industry" defaultValue={c.industry ?? ""}><option value="">{t("Not sure")}</option>{taxonomy.data && <IndustryOptions items={taxonomy.data.items} />}</Select>
          <Button type="submit" kind="primary">{t("Save")}</Button>
        </form>
      </Dialog>
    </>
  );
}
