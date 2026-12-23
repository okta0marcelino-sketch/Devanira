"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ApiError, api, chooseWorkspace, workspaceId } from "@/lib/api";
import { translate, type Locale } from "@/lib/i18n";
import type { Me, Permission, Space } from "@/lib/types";

type App = {
  me: Me | null;
  space: Space | null;
  /** The session could not be read, for example while offline. */
  failure: ApiError | null;
  locale: Locale;
  t: (text: string, values?: Record<string, string | number>) => string;
  can: (p: Permission) => boolean;
  reload: () => Promise<void>;
  switchTo: (id: string) => void;
  say: (text: string) => void;
};
const Context = createContext<App | null>(null);
export const useApp = () => {
  const c = useContext(Context);
  if (!c) throw new Error("useApp outside its provider");
  return c;
};

/** Pages that work without an account. */
const OPEN = ["/login", "/register", "/verify", "/forgot", "/reset", "/invite", "/unsubscribe"];
export const isOpen = (path: string) => OPEN.some((p) => path === p || path.startsWith(p + "/"));

export function AppProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const path = usePathname();
  const router = useRouter();
  const open = isOpen(path);

  const reload = useCallback(async () => {
    try {
      const m = await api<Me>("/me");
      const known = m.workspaces.find((w) => w.id === workspaceId()) ?? m.workspaces[0];
      chooseWorkspace(known?.id ?? null);
      setChosen(known?.id ?? null);
      setMe(m);
      setFailure(null);
      if (!known && !location.pathname.startsWith("/start") && !location.pathname.startsWith("/admin")) router.replace("/start");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        const back = location.pathname + location.search;
        router.replace("/login" + (back.length > 1 ? "?next=" + encodeURIComponent(back) : ""));
      } else setFailure(e as ApiError);
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!open && !me) void reload();
  }, [open, me, reload]);
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") void navigator.serviceWorker.register("/sw.js");
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 5000);
    return () => clearTimeout(timer);
  }, [note]);

  const value = useMemo<App>(() => {
    const space = me?.workspaces.find((w) => w.id === chosen) ?? null;
    return {
      me, space, failure, locale, reload,
      t: (text, values) => translate(locale, text, values),
      can: (p) => !!space?.permissions.includes(p),
      // Every list belongs to one workspace, so start clean in the other one.
      switchTo: (id) => { chooseWorkspace(id); location.assign("/"); },
      say: setNote,
    };
  }, [me, chosen, failure, locale, reload]);

  return (
    <Context value={value}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-6">
        {note && <p className="rounded-md bg-ink px-4 py-2.5 text-sm text-canvas shadow-lg">{note}</p>}
      </div>
    </Context>
  );
}
