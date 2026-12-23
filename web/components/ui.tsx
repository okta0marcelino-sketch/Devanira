"use client";

import Link from "next/link";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ComponentProps, type ReactNode } from "react";
import { ArrowLeft, CircleAlert, X } from "lucide-react";
import type { ApiError } from "@/lib/api";
import { useApp } from "./app";

const look = {
  primary: "px-4 bg-brand text-on-brand hover:opacity-90",
  quiet: "px-4 border border-edge bg-surface text-ink hover:bg-sunken",
  plain: "text-ink underline decoration-gold decoration-2 underline-offset-4 hover:decoration-ink",
  danger: "px-4 border border-wine text-wine hover:bg-wine-soft",
};
const shape = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md py-2 text-sm font-medium transition-opacity duration-150 disabled:cursor-not-allowed disabled:opacity-50";
type Look = keyof typeof look;

export function Button({ kind = "quiet", busy, className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Look; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || busy} aria-busy={busy || undefined} className={`${shape} ${look[kind]} ${className}`}>
      {children}
    </button>
  );
}

export function ButtonLink({ kind = "quiet", className = "", ...rest }: ComponentProps<typeof Link> & { kind?: Look }) {
  return <Link {...rest} className={`${shape} ${look[kind]} ${className}`} />;
}

type FieldProps = { label: string; hint?: ReactNode; error?: string; children: (p: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode };
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const about = hint || error ? id + "-about" : undefined;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children({ id, "aria-describedby": about, "aria-invalid": error ? true : undefined })}
      {about && <p id={about} className={`text-sm ${error ? "text-wine" : "text-slate"}`}>{error || hint}</p>}
    </div>
  );
}

export function Input({ label, hint, error, ...rest }: ComponentProps<"input"> & Omit<FieldProps, "children">) {
  return <Field {...{ label, hint, error }}>{(p) => <input {...rest} {...p} className="field" />}</Field>;
}
export function TextArea({ label, hint, error, ...rest }: ComponentProps<"textarea"> & Omit<FieldProps, "children">) {
  return <Field {...{ label, hint, error }}>{(p) => <textarea rows={3} {...rest} {...p} className="field" />}</Field>;
}
export function Select({ label, hint, error, children, ...rest }: ComponentProps<"select"> & Omit<FieldProps, "children">) {
  return <Field {...{ label, hint, error }}>{(p) => <select {...rest} {...p} className="field">{children}</select>}</Field>;
}
export function Tick({ label, hint, ...rest }: ComponentProps<"input"> & { label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" {...rest} className="mt-0.5 size-5 shrink-0 accent-(--brand)" />
      <span><span className="font-medium">{label}</span>{hint && <span className="block text-sm text-slate">{hint}</span>}</span>
    </label>
  );
}

const tones = { neutral: "border-line text-slate", good: "border-transparent bg-green-soft text-ink", warn: "border-transparent bg-gold-soft text-ink", bad: "border-transparent bg-wine-soft text-wine" };
export type Tone = keyof typeof tones;
export function Tag({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}
export function Demo() {
  const { t } = useApp();
  return <Tag tone="warn">{t("Demo")}</Tag>;
}

export function Note({ tone = "neutral", title, children }: { tone?: Tone; title?: ReactNode; children?: ReactNode }) {
  const edge = { neutral: "border-edge", good: "border-brand", warn: "border-gold", bad: "border-wine" }[tone];
  return (
    <div className={`border-s-2 ${edge} py-1 ps-4`}>
      {title && <p className="font-medium">{title}</p>}
      {children && <div className="text-slate">{children}</div>}
    </div>
  );
}

/** What went wrong and what the person can do about it. */
export function Problem({ error, retry }: { error: ApiError | null | undefined; retry?: () => void }) {
  const { t, locale } = useApp();
  if (!error) return null;
  const fields = (error.details.fields as { field: string; message: string }[] | undefined) ?? [];
  const billing = ["budget_exceeded", "agents_used", "seats_used"].includes(error.code);
  return (
    <div role="alert" className="flex gap-3 rounded-md bg-wine-soft p-4">
      <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-wine" />
      <div className="grid gap-1">
        <p className="font-medium">{t(error.message)}</p>
        {fields.map((f) => <p key={f.field} className="text-sm">{locale === "en" ? `${f.field}: ${f.message}` : t("Check: {field}", { field: f.field })}</p>)}
        {error.status >= 500 && error.requestId && <p className="num text-xs text-slate">{t("Reference")}: {error.requestId}</p>}
        {billing && <p><Link href="/billing" className="underline">{t("See plans and usage")}</Link></p>}
        {retry && error.status !== 403 && error.status !== 404 && <p><button type="button" onClick={retry} className="min-h-11 underline">{t("Try again")}</button></p>}
      </div>
    </div>
  );
}

export function Loading({ rows = 4 }: { rows?: number }) {
  const { t } = useApp();
  return (
    <div role="status" className="grid gap-3">
      <span className="sr-only">{t("Loading")}</span>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="pulse h-12 rounded-md bg-sunken" />)}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border-y border-line py-10">
      <p className="heading">{title}</p>
      {children && <p className="mt-1 max-w-prose text-slate">{children}</p>}
      {action && <div className="mt-5 flex flex-wrap gap-3">{action}</div>}
    </div>
  );
}

export function Head({ title, children, back, actions }: { title: ReactNode; children?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode }) {
  return (
    <header className="mb-8 grid gap-4 sm:flex sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && <Link href={back.href} className="mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm text-slate hover:text-ink"><ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />{back.label}</Link>}
        <h1 className="title break-words">{title}</h1>
        {children && <div className="mt-2 max-w-prose text-slate">{children}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-3">{actions}</div>}
    </header>
  );
}

export function Section({ title, hint, actions, children, id }: { title: ReactNode; hint?: ReactNode; actions?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="mb-10 scroll-mt-20">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div><h2 className="heading">{title}</h2>{hint && <p className="mt-0.5 max-w-prose text-sm text-slate">{hint}</p>}</div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export const Panel = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`rounded-lg border border-line bg-surface ${className}`}>{children}</div>
);

export function Meter({ value, max, label, limit = true }: { value: number; max: number; label: string; limit?: boolean }) {
  const part = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <svg role="img" aria-label={label} viewBox="0 0 100 3" preserveAspectRatio="none" className="h-1.5 w-full overflow-hidden rounded-full bg-sunken">
      <rect width={part} height="3" className={limit && part >= 90 ? "fill-wine" : "fill-brand"} />
    </svg>
  );
}

/** A native dialog: focus stays inside, Escape closes it. */
export function Dialog({ title, open, close, children }: { title: string; open: boolean; close: () => void; children: ReactNode }) {
  const { t } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && !d?.open) d?.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={close} className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-0 text-ink">
      {open && (
        <div className="p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={id} className="heading">{title}</h2>
            <button type="button" onClick={close} aria-label={t("Close")} className="-m-2 grid size-11 place-items-center rounded-md hover:bg-sunken"><X aria-hidden className="size-5" /></button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Choices<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-md bg-sunken p-1">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className="min-h-9 rounded-sm px-3 text-sm aria-pressed:bg-surface aria-pressed:font-medium aria-pressed:shadow-xs">
          {o.label}
        </button>
      ))}
    </div>
  );
}
