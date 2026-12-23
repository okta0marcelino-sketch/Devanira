"use client";

import Link from "next/link";
import { useState } from "react";
import { api, useAction, useApi } from "@/lib/api";
import { moment } from "@/lib/format";
import { CATEGORY, DELIVERY } from "@/lib/labels";
import type { Lead, Message, Page } from "@/lib/types";
import { useApp } from "./app";
import { Button, ButtonLink, Choices, Demo, Empty, Head, Loading, Note, Problem, Section, Select, Tag, type Tone } from "./ui";

const tone = (c: string | null): Tone => (["unsubscribe", "bounce", "not_interested"].includes(c ?? "") ? "bad" : ["out_of_office", "unknown"].includes(c ?? "unknown") ? "neutral" : "good");

export function InboxPage() {
  const { t, locale } = useApp();
  const [show, setShow] = useState<"waiting" | "all">("waiting");
  const { data, error, reload } = useApi<Page<Message>>(`/inbox?limit=100${show === "waiting" ? "&waiting=true" : ""}`, 20_000);
  return (
    <>
      <Head title={t("Inbox")} actions={<Choices label={t("Show")} value={show} onChange={setShow} options={[{ value: "waiting", label: t("Waiting") }, { value: "all", label: t("All") }]} />}>{t("Replies, sorted by what the person wants.")}</Head>
      {error && !data ? <Problem error={error} retry={reload} /> : !data ? <Loading rows={6} /> : !data.items.length ? <Empty title={show === "waiting" ? t("No reply waits for you") : t("No replies yet")}>{t("Answers to your emails appear here. In the sandbox you can write an answer yourself from the company's page.")}</Empty> : (
        <ul className="border-t border-line">
          {data.items.map((m) => (
            <li key={m.id} className="border-b border-line">
              <Link href={`/inbox/${m.id}`} className="block py-4 hover:bg-sunken/60">
                <span className="flex flex-wrap items-center justify-between gap-2"><span className={m.handled_at ? "" : "font-medium"}>{m.company}</span><span className="flex items-center gap-2 text-sm text-slate">{m.demo && <Demo />}<Tag tone={tone(m.category)}>{t(CATEGORY[m.category ?? "unknown"]!)}</Tag>{moment(locale, m.created_at)}</span></span>
                <span className="mt-1 line-clamp-2 break-words text-slate">{m.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Conversation({ id }: { id: string }) {
  const { t, locale, can, say } = useApp();
  const { data, error, reload } = useApi<{ message: Message; company: Lead; thread: Message[] }>("/inbox/" + id);
  const { busy, error: failed, run } = useAction();
  if (error && !data) return <Problem error={error} retry={reload} />;
  if (!data) return <Loading rows={6} />;
  const { message: m, company: c, thread } = data;
  const fixed = ["unsubscribe", "bounce"].includes(m.category ?? "");
  return (
    <>
      <Head title={c.name} back={{ href: "/inbox", label: t("Inbox") }} actions={<>{can("crm") && !m.handled_at && <Button kind="primary" busy={busy} onClick={() => run(async () => { await api(`/inbox/${id}/handled`, { body: {} }); await reload(); say(t("Marked as handled.")); })}>{t("Mark as handled")}</Button>}<ButtonLink href={`/companies/${c.id}`}>{t("Open company")}</ButtonLink></>}>
        <span className="flex gap-2">{c.demo && <Demo />}<Tag tone={tone(m.category)}>{t(CATEGORY[m.category ?? "unknown"]!)}</Tag>{m.handled_at && <Tag>{t("Handled")}</Tag>}</span>
      </Head>
      <div className="mb-6 empty:hidden"><Problem error={failed} /></div>
      <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <ol className="mb-10 grid content-start gap-4">
          {thread.map((x) => (
            <li key={x.id} className={`rounded-lg border border-line p-4 ${x.direction === "in" ? "me-6 bg-surface" : "ms-6 bg-sunken"}`}>
              <p className="mb-2 flex flex-wrap items-center gap-2 text-sm text-slate"><span className="font-medium text-ink">{x.direction === "in" ? c.name : t("You")}</span>{x.direction === "out" && <Tag>{t(DELIVERY[x.state]!)}</Tag>}{moment(locale, x.sent_at ?? x.created_at)}</p>
              <p className="font-medium">{x.subject}</p><p className="mt-1 break-words whitespace-pre-line">{x.body}</p>
            </li>
          ))}
        </ol>
        <div>
          {m.category === "unsubscribe" ? <Note tone="bad" title={t("This company opted out.")}>{t("The address is blocked for good and every waiting message was taken back.")}</Note> : (
            <>
              {m.suggestion && <Section title={t("Suggested answer")} hint={t("Prospectra does not send answers. Copy it into your own mail program.")}><p className="border-s-2 border-gold ps-4 break-words whitespace-pre-line">{m.suggestion}</p><Button className="mt-3" onClick={async () => { await navigator.clipboard.writeText(m.suggestion!); say(t("Copied.")); }}>{t("Copy")}</Button></Section>}
              {can("crm") && !fixed && <Select label={t("Sorted as")} value={m.category ?? "unknown"} hint={t("Correct it when it is wrong.")} onChange={(e) => { const category = e.target.value; void run(async () => { await api(`/inbox/${id}`, { method: "PATCH", body: { category } }); await reload(); say(t("Corrected.")); }); }}>{Object.entries(CATEGORY).filter(([k]) => k !== "bounce").map(([k, v]) => <option key={k} value={k} disabled={k === "unknown"}>{t(v)}</option>)}</Select>}
            </>
          )}
        </div>
      </div>
    </>
  );
}
