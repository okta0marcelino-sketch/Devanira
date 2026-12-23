import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/source-serif-4/index.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { AppProvider } from "@/components/app";
import { isLocale, type Locale } from "@/lib/i18n";

export const metadata: Metadata = {
  title: { default: "Prospectra", template: "%s · Prospectra" },
  description: "Find the right companies, see the evidence, and contact them with permission.",
  robots: { index: false },
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-180.png" },
  appleWebApp: { title: "Prospectra", statusBarStyle: "default" },
};
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f8f7f4" }, { media: "(prefers-color-scheme: dark)", color: "#111715" }],
};

export default async function Layout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const wanted = jar.get("locale")?.value;
  const locale: Locale = isLocale(wanted) ? wanted : (await headers()).get("accept-language")?.toLowerCase().startsWith("id") ? "id" : "en";
  const theme = jar.get("theme")?.value;
  return (
    <html lang={locale} dir="ltr" data-theme={theme === "light" || theme === "dark" ? theme : undefined}>
      <body><AppProvider locale={locale}>{children}</AppProvider></body>
    </html>
  );
}
