import type { ReactNode } from "react";
import "@fontsource-variable/manrope/index.css";
import "@fontsource-variable/source-serif-4/index.css";
import "./tokens.css";
import "./style.css";
export const metadata = {
  title: "Devanira · Letsngoffice",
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
            __html: `try{let d=document.documentElement,p=localStorage.getItem('theme')||'system';d.dataset.theme=p==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):p;d.lang=localStorage.getItem('language')||'en';d.dir=localStorage.getItem('dir')||'ltr'}catch{}`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
