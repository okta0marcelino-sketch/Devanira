"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useApi } from "@/lib/api";
import { moment, number, usd } from "@/lib/format";
import { BAND, STAGE, stageTone } from "@/lib/labels";
import type { Overview as Data, Usage } from "@/lib/types";
import { useApp } from "./app";
import { ButtonLink, Demo, Empty, Head, Loading, Meter, Problem, Section, Tag } from "./ui";

export function Overview() {
  const { t, me, locale, can } = useApp();
  const { data, error, reload } = useApi<Data>("/overview", 60_000);
  const usage = useApi<Usage>("/usage");
  if (error && !data) return <Problem error={error} retry={reload} />;
  if (!data) return <Loading rows={6} />;
  const waiting = [
    { n: data.to_review, one: "{n} draft to review", many: "{n} drafts to review", href: "/campaigns" },
    { n: data.replies, one: "{n} reply to answer", many: "{n} replies to answer", href: "/inbox" },
    { n: data.unclear_deliveries, one: "{n} email with an unclear outcome", many: "{n} emails with an unclear outcome", href: "/campaigns?show=unclear" },
  ].filter((w) => w.n);
  const total = waiting.reduce((s, w) => s + w.n, 0);
  return (
    <>
      <Head title={total ? t("{name}, {n} things wait for you.", { name: me!.name.split(" ")[0]!, n: total }) : t("{name}, nothing waits for you.", { name: me!.name.split(" ")[0]! })}>
        {data.last_run_at ? t("Agents last worked on {when}.", { when: moment(locale, data.last_run_at) }) : t("No agent has worked yet.")}
      </Head>
      {!!waiting.length && (
        <ul className="mb-12 border-t border-line">
          {waiting.map((w) => (
            <li key={w.href} className="border-b border-line">
              <Link href={w.href} className="group flex min-h-16 items-center justify-between gap-4 py-3 font-serif text-lg sm:text-xl">
                {t(w.n === 1 ? w.one : w.many, { n: number(locale, w.n) })}<ArrowRight aria-hidden className="size-5 text-slate transition-transform duration-150 group-hover:translate-x-1 rtl:rotate-180" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!data.companies ? (
        <Empty title={t("Start with the demo companies")} action={<>{can("agents") && <ButtonLink kind="primary" href="/agents/new">{t("Create an agent")}</ButtonLink>}<ButtonLink href="/discover">{t("Add a company yourself")}</ButtonLink></>}>
          {t("Six invented companies let you try research, drafts, approval and replies. Nothing leaves this server.")}
        </Empty>
      ) : (
        <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <Section title={t("Strongest open leads")} actions={<ButtonLink kind="plain" href="/discover">{t("All companies")}</ButtonLink>}>
            {data.top.length ? (
              <ul className="border-t border-line">
                {data.top.map((l) => (
                  <li key={l.id} className="border-b border-line">
                    <Link href={`/companies/${l.id}`} className="grid min-h-16 grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 py-3 hover:bg-sunken/60">
                      <span className="num font-serif text-xl" aria-label={t("Score {n} of 100", { n: l.total })}>{l.total}</span>
                      <span className="min-w-0"><span className="block truncate font-medium">{l.name}</span><span className="text-sm text-slate">{t(BAND[l.band] ?? l.band)}</span></span>
                      <span className="flex flex-wrap justify-end gap-1.5">{l.demo && <Demo />}<Tag tone={stageTone(l.stage)}>{t(STAGE[l.stage] ?? l.stage)}</Tag></span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-slate">{t("No researched company is open right now.")}</p>}
          </Section>
          <div>
            <Section title={t("Next meeting")}>
              {data.next_meeting ? <Link href={`/companies/${data.next_meeting.company_id}`} className="block"><span className="font-medium underline">{data.next_meeting.title}</span><br /><span className="text-slate">{moment(locale, data.next_meeting.starts_at)}</span></Link> : <p className="text-slate">{t("None planned.")}</p>}
            </Section>
            <Section title={t("This month")}>
              {usage.data ? (
                <div className="grid gap-4">
                  {([["Companies researched", "research"], ["AI cost", "ai_usd_micro"]] as const).map(([name, key]) => {
                    const u = usage.data![key];
                    const show = (n: number) => (key === "research" ? number(locale, n) : usd(locale, n));
                    const text = t("{used} of {limit}", { used: show(u.used), limit: show(u.limit) });
                    return <div key={key}><div className="mb-1.5 flex justify-between gap-2 text-sm"><span>{t(name)}</span><span className="num text-slate">{text}</span></div><Meter value={u.used} max={u.limit} label={`${t(name)}: ${text}`} /></div>;
                  })}
                </div>
              ) : <Loading rows={2} />}
            </Section>
          </div>
        </div>
      )}
    </>
  );
}
