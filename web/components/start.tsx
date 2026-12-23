"use client";

import { useState } from "react";
import { api, chooseWorkspace, useAction } from "@/lib/api";
import { useApp } from "./app";
import { Brand } from "./shell";
import { Zones } from "./settings";
import { Button, Input, Loading, Problem, TextArea, Tick } from "./ui";

export function Start() {
  const { t, me, failure, reload } = useApp();
  const { busy, error, run } = useAction();
  const [lestari, setLestari] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  if (!me) return <main id="main" className="mx-auto max-w-xl px-5 py-16">{failure ? <Problem error={failure} retry={reload} /> : <Loading />}</main>;
  return (
    <main id="main" className="mx-auto grid max-w-xl gap-8 px-5 py-10 sm:py-16">
      <Brand />
      <header><h1 className="title">{t("Tell us about your business")}</h1><p className="mt-2 text-slate">{t("Agents compare companies with what you offer. You can change everything later.")}</p></header>
      <form className="grid gap-5" onSubmit={(e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        void run(async () => {
          // Keeps the workspace if only the second step failed.
          const id = made ?? (await api<{ id: string }>("/workspaces", { body: { name: v.name, timezone: v.timezone } })).id;
          setMade(id);
          chooseWorkspace(id);
          await api("/business", { method: "PUT", body: { name: v.name, domain: v.domain || null, description: v.description, template: lestari ? "lestari" : null } });
          location.assign("/agents/new");
        });
      }}>
        <Problem error={error} />
        <Input label={t("Business name")} name="name" required maxLength={200} key={String(lestari)} defaultValue={lestari ? "Lestari Informatika Indonesia" : ""} />
        <Input label={t("Website")} name="domain" placeholder="example.com" />
        <TextArea label={t("What you do")} name="description" hint={t("One or two sentences. It appears in the drafts.")} />
        <Zones value={Intl.DateTimeFormat().resolvedOptions().timeZone} />
        <Tick checked={lestari} onChange={(e) => setLestari(e.target.checked)} label={t("Start with the Lestari Informatika Indonesia catalog")} hint={t("Fills in the software services of the pilot company. They stay inactive until you check them.")} />
        <Button type="submit" kind="primary" busy={busy}>{t("Continue")}</Button>
      </form>
    </main>
  );
}
