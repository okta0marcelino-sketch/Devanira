"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    // The server's extra facts differ per code.
    readonly details: Record<string, unknown> = {},
    readonly requestId = "",
  ) {
    super(message);
  }
}

const KEY = "workspace";
export const workspaceId = () => (typeof window === "undefined" ? null : localStorage.getItem(KEY));
export function chooseWorkspace(id: string | null) {
  if (id) localStorage.setItem(KEY, id);
  else localStorage.removeItem(KEY);
}

type Options = { method?: string; body?: unknown; key?: string };

export async function api<T>(path: string, { method, body, key }: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const ws = workspaceId();
  if (ws) headers["X-Workspace"] = ws;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (key) headers["Idempotency-Key"] = key;
  let r: Response;
  try {
    r = await fetch("/v1" + path, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "offline", "You are offline. Nothing was sent.");
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) {
    const e = data?.error;
    throw new ApiError(r.status, e?.code ?? "server_error", e?.message ?? "The service is not reachable right now. Please try again.", e?.details, e?.request_id);
  }
  return data as T;
}

/** Loads a path and keeps showing the last answer while it reloads. */
export function useApi<T>(path: string | null, every = 0) {
  const [state, set] = useState<{ path: string | null; data?: T; error?: ApiError }>({ path });
  const turn = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const mine = ++turn.current;
    try {
      const data = await api<T>(path);
      if (mine === turn.current) set({ path, data });
    } catch (e) {
      if (mine === turn.current) set((s) => ({ path, data: s.path === path ? s.data : undefined, error: e as ApiError }));
    }
  }, [path]);
  useEffect(() => {
    void reload();
    const again = () => document.visibilityState === "visible" && void reload();
    addEventListener("online", again);
    const timer = every ? setInterval(again, every) : undefined;
    return () => {
      removeEventListener("online", again);
      clearInterval(timer);
    };
  }, [reload, every]);
  const current = state.path === path;
  return { data: current ? state.data : undefined, error: current ? state.error : undefined, reload, loading: !!path && !(current && (state.data || state.error)) };
}

/** One action at a time, with its error. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const running = useRef(false);
  const run = useCallback(async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      return await work();
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      setError(e);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, error, run, clear: () => setError(null) };
}

const watch = (f: () => void) => {
  addEventListener("online", f);
  addEventListener("offline", f);
  return () => {
    removeEventListener("online", f);
    removeEventListener("offline", f);
  };
};
export const useOnline = () => useSyncExternalStore(watch, () => navigator.onLine, () => true);
