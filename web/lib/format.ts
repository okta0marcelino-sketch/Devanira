import type { Locale } from "./i18n";

const tag = (l: Locale) => (l === "id" ? "id-ID" : "en-GB");
export const number = (l: Locale, n: number) => new Intl.NumberFormat(tag(l)).format(n);
export const day = (l: Locale, d: string) => new Intl.DateTimeFormat(tag(l), { dateStyle: "medium" }).format(new Date(d));
export const moment = (l: Locale, d: string, timeZone?: string) =>
  new Intl.DateTimeFormat(tag(l), { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(d));
const scale = (currency: string) => 10 ** (new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2);
/** Amounts are stored in the currency's smallest unit. */
export const money = (l: Locale, minor: number, currency: string) =>
  new Intl.NumberFormat(tag(l), { style: "currency", currency, trailingZeroDisplay: "stripIfInteger" } as Intl.NumberFormatOptions).format(minor / scale(currency));
export const toMinor = (text: string, currency: string) => Math.round(Number(text.replace(",", ".")) * scale(currency));
export const fromMinor = (minor: number, currency: string) => String(minor / scale(currency));
export const usd = (l: Locale, micro: number) =>
  new Intl.NumberFormat(tag(l), { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: micro && micro < 10_000 ? 4 : 2 }).format(micro / 1_000_000);
