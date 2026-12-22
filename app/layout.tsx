import type { ReactNode } from "react";
import "@fontsource-variable/manrope/index.css";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "./tokens.css";
import "./style.css";
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F6F2" },
    { media: "(prefers-color-scheme: dark)", color: "#111512" },
  ],
};
export const metadata = {
  // The page renders its own <title>, which follows the open section.
  appleWebApp: {
    capable: true,
    title: "Devanira",
    statusBarStyle: "default" as const,
  },
  metadataBase: new URL(process.env.APP_ORIGIN || "http://localhost:3000"),
  description:
    "Ruang kerja AI milik Anda. Menulis, membalas pelanggan, merencanakan, dan menyiapkan dokumen.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "32x32" },
    ],
    apple: "/icon-180.png",
  },
  openGraph: {
    title: "Devanira",
    description: "Intelligence that works.",
    siteName: "Devanira",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Devanira" }],
  },
  twitter: { card: "summary_large_image" as const },
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{let d=document.documentElement,p=localStorage.getItem('theme')||'system';d.dataset.theme=p==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):p;d.lang=localStorage.getItem('language')||(/^(id|ms)\\b/i.test(navigator.language)?'id':'en');d.style.fontSize=localStorage.getItem('textsize')||'';d.dir=localStorage.getItem('dir')||'ltr'}catch{}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
