"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api, chooseWorkspace, useAction, useApi } from "@/lib/api";
import type { Config } from "@/lib/types";
import { useApp } from "./app";
import { Button, ButtonLink, Input, Loading, Note, Problem } from "./ui";

const value = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
};
/** Only a path on this site; anything else could lead a person away. */
const next = () => {
  const n = new URLSearchParams(location.search).get("next") ?? "/";
  return /^\/(?![/\\])/.test(n) ? n : "/";
};
const enter = (to = "/") => location.assign(to);

export function Login() {
  const { t } = useApp();
  const { data: config } = useApi<Config>("/config");
  const { busy, error, run } = useAction();
  return (
    <form className="grid gap-5" onSubmit={(e) => { const v = value(e); void run(async () => { await api("/auth/login", { body: v }); enter(next()); }); }}>
      <h1 className="title">{t("Sign in")}</h1>
      <Problem error={error} />
      <Input label={t("Email address")} name="email" type="email" autoComplete="username" required />
      <Input label={t("Password")} name="password" type="password" autoComplete="current-password" required />
      <Button type="submit" kind="primary" busy={busy}>{t("Sign in")}</Button>
      <p className="flex flex-wrap gap-x-6 text-sm">
        <Link href="/forgot" className="inline-flex min-h-11 items-center underline">{t("Forgot your password?")}</Link>
        {config?.signup_open && <Link href="/register" className="inline-flex min-h-11 items-center underline">{t("Create an account")}</Link>}
        <Link href="/privacy" className="inline-flex min-h-11 items-center underline">{t("Privacy")}</Link>
      </p>
      {config && !config.signup_open && <p className="text-sm text-slate">{t("New accounts are by invitation only.")}</p>}
    </form>
  );
}

export function Register() {
  const { t, locale } = useApp();
  const { data: config } = useApi<Config>("/config");
  const { busy, error, run } = useAction();
  const [done, setDone] = useState<{ development_token?: string } | null>(null);
  if (done) {
    return (
      <div className="grid gap-5">
        <h1 className="title">{t("Check your email")}</h1>
        <p>{t("We sent a link to confirm your address. It works for 24 hours.")}</p>
        {done.development_token && <Note tone="warn" title={t("This is a development server without email.")}><a className="underline" href={`/verify#${done.development_token}`}>{t("Confirm the address here")}</a></Note>}
      </div>
    );
  }
  if (config && !config.signup_open) return <><h1 className="title mb-4">{t("Create an account")}</h1><p>{t("New accounts are by invitation only.")}</p><ButtonLink href="/login" className="mt-6">{t("Sign in")}</ButtonLink></>;
  return (
    <form className="grid gap-5" onSubmit={(e) => { const v = value(e); void run(async () => setDone(await api("/auth/register", { body: { ...v, locale } }))); }}>
      <h1 className="title">{t("Create an account")}</h1>
      <Problem error={error} />
      <Input label={t("Your name")} name="name" autoComplete="name" required />
      <Input label={t("Work email address")} name="email" type="email" autoComplete="username" required />
      <Input label={t("Password")} name="password" type="password" autoComplete="new-password" minLength={10} hint={t("At least 10 characters")} required />
      <Button type="submit" kind="primary" busy={busy}>{t("Create an account")}</Button>
      <Link href="/login" className="inline-flex min-h-11 items-center text-sm underline">{t("I already have an account")}</Link>
    </form>
  );
}

/** The token stays behind #, so it never reaches a server log. */
const token = () => location.hash.slice(1);

export function Verify() {
  const { t } = useApp();
  const { error, run } = useAction();
  useEffect(() => { void run(async () => { await api("/auth/verify", { body: { token: token() } }); enter("/start"); }); }, [run]);
  return <><h1 className="title mb-6">{t("Confirming your address")}</h1>{error ? <><Problem error={error} /><ButtonLink href="/login" className="mt-6">{t("Sign in")}</ButtonLink></> : <Loading rows={1} />}</>;
}

export function Forgot() {
  const { t } = useApp();
  const { busy, error, run } = useAction();
  const [done, setDone] = useState<{ development_token?: string } | null>(null);
  if (done) return <><h1 className="title mb-4">{t("Check your email")}</h1><p>{t("If this address has an account, a link to choose a new password is on its way.")}</p>{done.development_token && <a className="mt-4 inline-block underline" href={`/reset#${done.development_token}`}>{t("Choose a new password")}</a>}</>;
  return (
    <form className="grid gap-5" onSubmit={(e) => { const v = value(e); void run(async () => setDone(await api("/auth/forgot", { body: v }))); }}>
      <h1 className="title">{t("Forgot your password?")}</h1>
      <Problem error={error} />
      <Input label={t("Email address")} name="email" type="email" autoComplete="username" required />
      <Button type="submit" kind="primary" busy={busy}>{t("Send a link")}</Button>
    </form>
  );
}

export function Reset() {
  const { t } = useApp();
  const { busy, error, run } = useAction();
  return (
    <form className="grid gap-5" onSubmit={(e) => { const v = value(e); void run(async () => { await api("/auth/reset", { body: { ...v, token: token() } }); enter("/login"); }); }}>
      <h1 className="title">{t("Choose a new password")}</h1>
      <Problem error={error} />
      <Input label={t("New password")} name="password" type="password" autoComplete="new-password" minLength={10} hint={t("At least 10 characters. You will be signed out on all devices.")} required />
      <Button type="submit" kind="primary" busy={busy}>{t("Save")}</Button>
    </form>
  );
}

export function Join() {
  const { t } = useApp();
  const { busy, error, run } = useAction();
  const join = (v: Record<string, string>) => run(async () => {
    const r = await api<{ workspace: string }>("/auth/invite", { body: { token: token(), ...v } });
    chooseWorkspace(r.workspace);
    enter();
  });
  return (
    <form className="grid gap-5" onSubmit={(e) => { void join(value(e)); }}>
      <h1 className="title">{t("Join the workspace")}</h1>
      <Problem error={error} />
      {error?.code === "sign_in_first" ? <ButtonLink href="/login">{t("Sign in")}</ButtonLink> : <>
        <Input label={t("Your name")} name="name" autoComplete="name" required />
        <Input label={t("Password")} name="password" type="password" autoComplete="new-password" minLength={10} hint={t("At least 10 characters")} required />
        <Button type="submit" kind="primary" busy={busy}>{t("Join")}</Button>
        <Button kind="plain" onClick={() => join({})}>{t("I am already signed in with this address")}</Button>
      </>}
    </form>
  );
}

export function Unsubscribe({ token }: { token: string }) {
  const { t } = useApp();
  const { data, error: failed, reload } = useApi<{ valid: boolean }>("/unsubscribe/" + encodeURIComponent(token));
  const { busy, error, run } = useAction();
  const [done, setDone] = useState(false);
  if (done) return <><h1 className="title mb-4">{t("Done. We will not email you again.")}</h1><p className="text-slate">{t("This applies to everything this company sends with Prospectra.")}</p></>;
  return (
    <div className="grid gap-5">
      <h1 className="title">{t("Stop these emails?")}</h1>
      <Problem error={error ?? failed} retry={failed ? reload : undefined} />
      {data?.valid === false ? <p>{t("This link is not valid.")}</p> : <Button kind="primary" busy={busy || !data} onClick={() => run(async () => { await api("/unsubscribe", { body: { token } }); setDone(true); })}>{t("Stop emailing me")}</Button>}
    </div>
  );
}

/** What the software does with data. The operator's own legal notice belongs beside it. */
export function Privacy() {
  const { t } = useApp();
  return (
    <article className="grid gap-8">
      <h1 className="title">{t("Privacy")}</h1>
      <section className="grid gap-2">
        <h2 className="font-serif text-xl">{t("Your account")}</h2>
        <p className="text-slate">{t("We keep your name, email address, language and the devices you signed in on. Your password is stored as a hash that nobody can read back.")}</p>
      </section>
      <section className="grid gap-2">
        <h2 className="font-serif text-xl">{t("Your workspace")}</h2>
        <p className="text-slate">{t("Companies, drafts, messages and notes belong to your workspace. The database itself keeps workspaces apart, and other customers cannot see yours.")}</p>
      </section>
      <section className="grid gap-2">
        <h2 className="font-serif text-xl">{t("Companies you research")}</h2>
        <p className="text-slate">{t("Agents read public pages of a company's own website and keep general business addresses such as info@ or sales@. They do not collect personal addresses, and every fact keeps its source and date.")}</p>
        <p className="text-slate">{t("Every email has a link to stop. An address that asks to stop is blocked for good.")}</p>
      </section>
      <section className="grid gap-2">
        <h2 className="font-serif text-xl">{t("Other services")}</h2>
        <p className="text-slate">{t("When the server owner has connected them, text for a draft goes to the AI gateway, search words go to the search provider, and payments go to the payment provider. Prospectra has no advertising and no tracking.")}</p>
      </section>
      <section className="grid gap-2">
        <h2 className="font-serif text-xl">{t("Your choices")}</h2>
        <p className="text-slate">{t("You can export a workspace as one file and delete it in Settings. It is erased seven days later. You can delete your account in the web and phone applications.")}</p>
        <p className="text-slate">{t("This browser keeps only your session, language and colours.")}</p>
      </section>
      <Link href="/login" className="inline-flex min-h-11 items-center text-sm underline">{t("Sign in")}</Link>
    </article>
  );
}
