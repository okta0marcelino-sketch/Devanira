"use client";

import { useApp } from "./app";
import { Button, ButtonLink } from "./ui";

const box = "mx-auto grid max-w-md justify-items-start gap-5 px-5 py-24";

export function NotFound() {
  const { t } = useApp();
  return <main id="main" className={box}><h1 className="title">{t("This page does not exist")}</h1><ButtonLink href="/">{t("Go to the overview")}</ButtonLink></main>;
}

export function Fault({ reset }: { reset: () => void }) {
  const { t } = useApp();
  return <main id="main" className={box}><h1 className="title">{t("Something went wrong on this page")}</h1><p className="text-slate">{t("Your work on the server is not affected.")}</p><Button onClick={reset}>{t("Try again")}</Button></main>;
}
