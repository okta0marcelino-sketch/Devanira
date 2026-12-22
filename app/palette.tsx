"use client";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { api, type T } from "./api";
type Hit = { type: string; id: string; title: string; note: string };
const target: Record<string, (id: string) => string> = {
  task: (id) => "tasks/" + id,
  result: (id) => "tasks/" + id,
  project: () => "projects",
  memory: () => "settings",
  agent: () => "agents",
  archive: () => "settings",
};
// Ctrl or Cmd+K: go to a page, start a task, or find anything in the workspace.
export function CommandPalette({
  open,
  pages,
  t,
  onClose,
  onGo,
  onNew,
}: {
  open: boolean;
  pages: string[];
  t: T;
  onClose: () => void;
  onGo: (where: string) => void;
  onNew: (text: string) => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (open) box.current?.showModal();
    else box.current?.close();
  }, [open]);
  const term = query.trim();
  useEffect(() => {
    if (term.length < 2) return;
    let current = true;
    const wait = setTimeout(
      () =>
        api("search?q=" + encodeURIComponent(term))
          .then((r) => {
            if (!current) return;
            setHits(r);
            setFailed(false);
          })
          .catch(() => current && setFailed(true)),
      180,
    );
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [term]);
  const lower = term.toLowerCase();
  const options = [
    ...pages
      .filter((p) => !lower || t(p).toLowerCase().includes(lower))
      .map((p) => ({
        key: p,
        title: t(p),
        note: t("goTo"),
        run: () => onGo(p),
      })),
    ...(term.length < 2 ? [] : hits).map((h) => ({
      key: h.type + h.id,
      title: h.title.slice(0, 120),
      note: t("found_" + h.type),
      run: () => onGo(target[h.type](h.id)),
    })),
    ...(term
      ? [
          {
            key: "new",
            title: term,
            note: t("startWith"),
            run: () => onNew(term),
          },
        ]
      : []),
  ];
  const chosen = Math.min(at, options.length - 1);
  const pick = (i: number) => {
    setQuery("");
    setAt(0);
    onClose();
    options[i]?.run();
  };
  return (
    <dialog
      ref={box}
      className="palette"
      aria-label={t("searchAll")}
      onClose={() => {
        setQuery("");
        setAt(0);
        onClose();
      }}
      onClick={(e) => e.target === box.current && box.current?.close()}
    >
      {open && (
        <>
          <label className="search">
            <Search aria-hidden />
            <input
              type="search"
              role="combobox"
              aria-expanded
              aria-controls="found"
              aria-activedescendant={
                options.length ? "found-" + chosen : undefined
              }
              aria-label={t("searchAll")}
              placeholder={t("searchAll")}
              autoComplete="off"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setAt(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const step = e.key === "ArrowDown" ? 1 : -1;
                  const next =
                    (chosen + step + options.length) % (options.length || 1);
                  setAt(next);
                  document
                    .getElementById("found-" + next)
                    ?.scrollIntoView({ block: "nearest" });
                } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  pick(chosen);
                }
              }}
            />
          </label>
          <div role="listbox" id="found" aria-label={t("searchAll")}>
            {options.map((o, i) => (
              <div
                key={o.key}
                id={"found-" + i}
                role="option"
                aria-selected={i === chosen}
                onMouseMove={() => i !== chosen && setAt(i)}
                onClick={() => pick(i)}
              >
                <span dir="auto">{o.title}</span>
                <small>{o.note}</small>
              </div>
            ))}
          </div>
          {failed && <p role="status">{t("searchFailed")}</p>}
        </>
      )}
    </dialog>
  );
}
