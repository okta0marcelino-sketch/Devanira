import { id, idPatterns } from "./id.ts";

export type Locale = "en" | "id";
export const isLocale = (v: unknown): v is Locale => v === "en" || v === "id";

/** English is the key, so a missing translation still reads as a sentence. */
export function translate(locale: Locale, text: string, values?: Record<string, string | number>): string {
  let found = text;
  if (locale === "id") {
    const rule = id[text] === undefined ? idPatterns.find(([re]) => re.test(text)) : undefined;
    found = rule ? text.replace(...rule) : (id[text] ?? text);
  }
  return values ? found.replace(/\{(\w+)\}/g, (whole, k: string) => String(values[k] ?? whole)) : found;
}
