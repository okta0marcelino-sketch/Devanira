"use client";
import { useCallback, useEffect, useState } from "react";
import { api, type T } from "./api";
type Hold = {
  call: string;
  sku: string;
  reserved: number;
  created: string;
  prompt: string;
};
type Info = { calls: Hold[]; count: number; idrPerUsd: number | null };
// "1.250", "1.250,50" and "1250" in rupiah; "0.05" and "0,05" in dollars.
export function amount(text: string, rupiah: boolean) {
  const s = text.trim().replace(/^(rp\.?|us\$|\$)\s*/i, "");
  if (rupiah)
    return /^(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(s)
      ? Number(s.replaceAll(".", "").replace(",", "."))
      : NaN;
  return /^\d+([.,]\d+)?$/.test(s) ? Number(s.replace(",", ".")) : NaN;
}
// Closes reserved AI cost with the amount on the Kilatin bill.
export function Holds({
  t,
  date,
  money,
  changed,
}: {
  t: T;
  date: (s: string) => string;
  money: (n: number) => string;
  changed: () => Promise<unknown>;
}) {
  const [info, setInfo] = useState<Info>();
  const [open, setOpen] = useState(false);
  const [skip, setSkip] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [currency, setCurrency] = useState("");
  const [note, setNote] = useState("");
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      api("usage/holds")
        .then((r: Info) => {
          setInfo(r);
          setCurrency((c) => c || (r.idrPerUsd ? "idr" : "usd"));
        })
        .catch(() => {
          setBad(true);
          setNote("offline");
        }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const chosen = info?.calls.filter((c) => !skip.includes(c.call)) ?? [];
  const sum = chosen.reduce((n, c) => n + c.reserved, 0);
  const typed = amount(text, currency === "idr");
  const total = Math.ceil(
    (currency === "idr" ? typed / (info?.idrPerUsd ?? NaN) : typed) * 1e6 -
      1e-6,
  );
  async function save() {
    setBad(true);
    if (!Number.isFinite(total)) return setNote("holdsAmountBad");
    if (total > sum) return setNote("holdsTooMuch");
    if (
      !confirm(
        t("holdsAsk")
          .replace("{total}", money(total))
          .replace("{n}", String(chosen.length))
          .replace("{free}", money(sum - total)),
      )
    )
      return setNote("");
    setBusy(true);
    try {
      await api("usage/holds", { calls: chosen.map((c) => c.call), total });
      setBad(false);
      setNote("holdsDone");
      setText("");
      setSkip([]);
      setOpen(false);
      await changed();
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setNote(
        m === "conflict" ? "holdsChanged" : m === "error" ? "holdsTooMuch" : m,
      );
    } finally {
      await load();
      setBusy(false);
    }
  }
  const message = note && <p role={bad ? "alert" : "status"}>{t(note)}</p>;
  if (!info?.count) return message || null;
  return (
    <section className="holds">
      <h2>{t("holdsTitle")}</h2>
      <p>{t("holdsAbout")}</p>
      {!open && message}
      {!info.calls.length ? (
        <p role="status">{t("holdsWait")}</p>
      ) : !open ? (
        <button
          className="secondary"
          onClick={() => {
            setNote("");
            setOpen(true);
          }}
        >
          {t("holdsOpen").replace("{n}", String(info.calls.length))}
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset>
            <legend>{t("holdsPick")}</legend>
            {info.calls.map((c) => (
              <label className="hold" key={c.call}>
                <input
                  type="checkbox"
                  checked={!skip.includes(c.call)}
                  onChange={(e) =>
                    setSkip((s) =>
                      e.target.checked
                        ? s.filter((x) => x !== c.call)
                        : [...s, c.call],
                    )
                  }
                />
                <span>
                  {c.prompt || t("holdsErased")}
                  <small>
                    {date(c.created)} · {c.sku}
                  </small>
                </span>
                <strong>{money(c.reserved)}</strong>
              </label>
            ))}
          </fieldset>
          <p role="status">
            {t("holdsSum")
              .replace("{n}", String(chosen.length))
              .replace("{sum}", money(sum))}
          </p>
          <label>
            {t("holdsAmount")} ({currency === "idr" ? "Rp" : "US$"})
            <input
              name="billed"
              required
              inputMode="decimal"
              autoComplete="off"
              maxLength={20}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {info.idrPerUsd && (
            <label>
              {t("holdsCurrency")}
              <select
                name="currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                <option value="idr">Rupiah (Rp)</option>
                <option value="usd">Dollar (US$)</option>
              </select>
            </label>
          )}
          {currency === "idr" && Number.isFinite(total) && (
            <p role="status">≈ {money(total)}</p>
          )}
          {message}
          <div className="actions">
            <button className="primary" disabled={busy || !chosen.length}>
              {t("holdsSave")}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setNote("");
                setOpen(false);
              }}
            >
              {t("cancel")}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
