"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Bot, ChartNoAxesColumn, CircleUser, Compass, House, Inbox, Kanban, Megaphone, Octagon, Settings, ShieldCheck, Users, Wallet } from "lucide-react";
import { api, useAction, useApi, useOnline } from "@/lib/api";
import type { Overview } from "@/lib/types";
import { useApp } from "./app";
import { Button, Loading, Problem } from "./ui";

export function Brand() {
  return (
    <Link href="/" className="inline-flex min-h-11 items-center gap-2.5 font-serif text-xl font-medium">
      <svg aria-hidden viewBox="0 0 64 64" className="size-8 shrink-0"><rect width="64" height="64" rx="14" fill="#193c33" /><path d="M20 50V14h13.5a11.5 11.5 0 0 1 0 23H20" fill="none" stroke="#f8f7f4" strokeWidth="5" strokeLinejoin="round" /><circle cx="44" cy="47" r="4" fill="#ceaf75" /></svg>
      Prospectra
    </Link>
  );
}

const DESK = [
  ["/", "Overview", House], ["/discover", "Discover", Compass], ["/agents", "Agents", Bot], ["/campaigns", "Campaigns", Megaphone], ["/inbox", "Inbox", Inbox],
  ["/pipeline", "Pipeline", Kanban], ["/customers", "Customers", Users], ["/reports", "Reports", ChartNoAxesColumn], ["/billing", "Plan and usage", Wallet], ["/settings", "Settings", Settings],
] as const;
const PHONE = [["/", "Home", House], ["/discover", "Discover", Compass], ["/agents", "Agents", Bot], ["/inbox", "Inbox", Inbox], ["/you", "You", CircleUser]] as const;
// Pages without a tab of their own light up the one they belong to.
const HOME: Record<string, string> = { companies: "/discover", review: "/campaigns" };
const under = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href) || HOME[path.split("/")[1] ?? ""] === href);

function Pause() {
  const { space, can, t, reload, say } = useApp();
  const { busy, run } = useAction();
  if (!space?.emergency_stop) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 bg-wine-soft px-4 py-2.5 sm:px-8">
      <p className="flex items-center gap-2 font-medium"><Octagon aria-hidden className="size-4 text-wine" />{t("Everything is stopped. No agent works and no email leaves.")}</p>
      {can("agents") && <Button busy={busy} onClick={() => run(async () => { await api("/workspace/emergency-stop", { body: { on: false } }); await reload(); say(t("Work can start again. Messages that were taken back stay unsent.")); })}>{t("Allow work again")}</Button>}
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { me, space, failure, t, reload, switchTo } = useApp();
  const path = usePathname();
  const online = useOnline();
  const { data } = useApi<Overview>(space ? "/overview" : null, 60_000);
  const counts: Record<string, number | undefined> = { "/inbox": data?.replies, "/campaigns": data?.to_review };
  if (!me) {
    return <main id="main" className="mx-auto max-w-xl px-5 py-24">{failure ? <><h1 className="title mb-6">{t("Prospectra cannot load")}</h1><Problem error={failure} retry={reload} /></> : <Loading />}</main>;
  }
  const link = (href: string, name: string) => ({ href, "aria-current": under(path, href) ? ("page" as const) : undefined, name });
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[4.5rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-50 rounded-md bg-ink px-4 py-3 text-canvas focus:not-sr-only focus:fixed focus:start-4 focus:top-4">{t("Skip to content")}</a>
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-e border-line px-3 py-5 md:flex">
        <div className="mb-6 px-1 max-lg:[&_a]:w-8 max-lg:[&_a]:overflow-hidden"><Brand /></div>
        <nav aria-label={t("Main")} className="grid gap-0.5">
          {DESK.map(([href, name, Icon]) => (
            <Link key={href} {...link(href, name)} title={t(name)} className="flex min-h-11 items-center gap-3 rounded-md px-3 text-slate hover:bg-sunken hover:text-ink aria-[current=page]:bg-sunken aria-[current=page]:font-medium aria-[current=page]:text-ink">
              <Icon aria-hidden className="size-[1.15rem] shrink-0" strokeWidth={1.75} />
              <span className="grow max-lg:sr-only">{t(name)}</span>
              {!!counts[href] && <span className="num text-xs font-medium text-ink"><span className="max-lg:hidden">{counts[href]}</span><span className="sr-only"> {t("waiting")}</span></span>}
            </Link>
          ))}
          {me.is_admin && <Link {...link("/admin", "Platform")} title={t("Platform")} className="flex min-h-11 items-center gap-3 rounded-md px-3 text-slate hover:bg-sunken hover:text-ink aria-[current=page]:bg-sunken aria-[current=page]:text-ink"><ShieldCheck aria-hidden className="size-[1.15rem] shrink-0" strokeWidth={1.75} /><span className="max-lg:sr-only">{t("Platform")}</span></Link>}
        </nav>
        <div className="mt-auto pt-6 max-lg:hidden">
          {me.workspaces.length > 1 ? (
            <label className="grid gap-1 text-xs text-slate">{t("Workspace")}
              <select value={space?.id} onChange={(e) => switchTo(e.target.value)} className="field">{me.workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
            </label>
          ) : <p className="px-3 text-sm text-slate">{space?.name}</p>}
        </div>
      </aside>
      <div className="min-w-0">
        {!online && <p role="status" className="bg-gold-soft px-4 py-2.5 font-medium sm:px-8">{t("You are offline. What you see may be old, and nothing can be approved or sent.")}</p>}
        <Pause />
        <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 pt-8 pb-28 outline-none sm:px-8 md:pb-16 lg:pt-12">{children}</main>
      </div>
      <nav aria-label={t("Main")} className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)] md:hidden">
        {PHONE.map(([href, name, Icon]) => {
          const on = under(path, href) || (href === "/you" && !PHONE.some(([h]) => h !== "/you" && under(path, h)));
          return (
            <Link key={href} href={href} aria-current={on ? "page" : undefined} className="relative grid min-h-14 place-content-center justify-items-center gap-0.5 text-xs text-slate aria-[current=page]:font-medium aria-[current=page]:text-ink">
              <Icon aria-hidden className="size-5" strokeWidth={on ? 2.1 : 1.6} />{t(name)}
              {!!counts[href] && <span className="absolute start-1/2 top-1.5 ms-2.5 min-w-4 rounded-full bg-brand px-1 text-center text-[0.65rem] leading-4 text-on-brand">{counts[href]}<span className="sr-only"> {t("waiting")}</span></span>}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
