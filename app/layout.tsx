import type { ReactNode } from "react";
import "@fontsource-variable/manrope/index.css";
import "@fontsource-variable/source-serif-4/index.css";
import "./tokens.css";
import "./style.css";
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8F5ED" },
    { media: "(prefers-color-scheme: dark)", color: "#101D18" },
  ],
};
export const metadata = {
  // The page renders its own <title>, which follows the open section.
  appleWebApp: {
    capable: true,
    title: "Devanira",
    statusBarStyle: "default" as const,
  },
  description:
    "Your personal workspace for tasks, documents and creative projects.",
  icons: { icon: "/mark.svg", apple: "/icon-192.png" },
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
