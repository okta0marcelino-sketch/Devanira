"use client";
import type { ReactNode } from "react";
import { Symbol, Wordmark } from "./brand";
import { Languages } from "lucide-react";
import type { T } from "./api";
// The page a visitor sees before signing in.
export function Landing({
  t,
  language,
  setLanguage,
  children,
}: {
  t: T;
  language: string;
  setLanguage: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <main className="locked">
      <header>
        <span className="lockup">
          <Symbol size={28} />
          <Wordmark height={20} />
        </span>
        <span className="spacer" />
        <button
          className="link"
          lang={language === "id" ? "en" : "id"}
          onClick={() => setLanguage(language === "id" ? "en" : "id")}
        >
          <Languages aria-hidden />
          {language === "id" ? "English" : "Bahasa Indonesia"}
        </button>
      </header>
      <div className="landing">
        <section>
          <h1 lang="en">Intelligence that works.</h1>
          <p>{t("landingLine")}</p>
          <ul>
            {[1, 2, 3].map((n) => (
              <li key={n}>{t("landing" + n)}</li>
            ))}
          </ul>
        </section>
        {children}
      </div>
      <footer>
        <a href="/privacy">{t("privacy")}</a>
        <a href="/terms">{t("terms")}</a>
        <a href="/changelog">{t("changelog")}</a>
        <a href="/status">Status</a>
      </footer>
    </main>
  );
}
