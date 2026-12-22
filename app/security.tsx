"use client";
import { useCallback, useEffect, useState } from "react";
import { api, type T } from "./api";
import { DeviceIcon } from "./icons";
type Session = {
  id: string;
  label: string;
  kind: string;
  seen: string;
  current: boolean;
};
type Info = {
  twoFactor: boolean;
  recoveryLeft: number;
  sessions: Session[];
  history: { action: string; created: string }[];
};
type Props = { t: T; date: (s: string) => string; local: boolean };
const reason = (e: unknown) =>
  e instanceof Error && ["offline", "tooMany"].includes(e.message)
    ? e.message
    : "securityRefused";

export function SecuritySettings({ t, date, local }: Props) {
  const [info, setInfo] = useState<Info>();
  const [setup, setSetup] = useState<{
    secret: string;
    uri: string;
    qr: string;
  }>();
  const [recovery, setRecovery] = useState<string[]>();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      api("security")
        .then(setInfo)
        .catch(() => setNote("offline")),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote("");
    try {
      await fn();
      await load();
    } catch (e) {
      setNote(reason(e));
    } finally {
      setBusy(false);
    }
  };
  if (!info) return <p role="status">{t(note || "loading")}</p>;
  const code = (
    <label>
      {t("codeLabel")}
      <input
        name="code"
        required
        inputMode={info.twoFactor ? "text" : "numeric"}
        autoComplete="one-time-code"
        maxLength={40}
      />
    </label>
  );
  return (
    <>
      <p
        className={"status " + (info.twoFactor ? "completed" : "")}
        role="status"
      >
        {info.twoFactor
          ? t("twoFactorOn").replace("{n}", String(info.recoveryLeft))
          : t("twoFactorOff")}
      </p>
      {recovery && (
        <div className="record" role="alert">
          <strong>{t("recoveryTitle")}</strong>
          <p>{t("recoveryAbout")}</p>
          <pre className="codes">{recovery.join("\n")}</pre>
          <div className="actions">
            <button
              className="secondary"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(recovery.join("\n"))
                  .then(() => setNote("copied"))
              }
            >
              {t("copy")}
            </button>
            <button className="primary" onClick={() => setRecovery(undefined)}>
              {t("recoverySaved")}
            </button>
          </div>
        </div>
      )}
      {!info.twoFactor && !setup && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () =>
              setSetup(
                await api("security/authenticator", {
                  token: String(f.get("token") ?? "").trim(),
                }),
              ),
            );
          }}
        >
          <p>{t("twoFactorAbout")}</p>
          {!local && (
            <label>
              {t("key")}
              <input
                name="token"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
          )}
          <button className="primary" disabled={busy}>
            {t("twoFactorStart")}
          </button>
        </form>
      )}
      {!info.twoFactor && setup && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(async () => {
              const r = await api("security/enable", {
                code: String(f.get("code") ?? ""),
              });
              setSetup(undefined);
              setRecovery(r.recovery);
            });
          }}
        >
          <p>{t("twoFactorScan")}</p>
          <img className="qr" src={setup.qr} alt={t("twoFactorQr")} />
          <a className="secondary" href={setup.uri}>
            {t("twoFactorOpen")}
          </a>
          <p>
            {t("twoFactorManual")}{" "}
            <code>{setup.secret.replace(/(.{4})/g, "$1 ")}</code>
          </p>
          {code}
          <button className="primary" disabled={busy}>
            {t("twoFactorConfirm")}
          </button>
        </form>
      )}
      {info.twoFactor && !recovery && (
        <details>
          <summary>{t("twoFactorStop")}</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run(async () => {
                await api("security/disable", {
                  code: String(f.get("code") ?? ""),
                });
              });
            }}
          >
            {code}
            <button className="secondary" disabled={busy}>
              {t("twoFactorStop")}
            </button>
          </form>
        </details>
      )}
      {note && <p role="status">{t(note)}</p>}
      <h3>{t("sessionsTitle")}</h3>
      {!info.sessions.length && (
        <p>{t(local ? "sessionsLocal" : "sessionsNone")}</p>
      )}
      {info.sessions.map((s) => (
        <div className="row" key={s.id}>
          <DeviceIcon app={s.kind === "app"} />
          <span className="title">
            {s.label || t("sessionUnknown")}
            <small>
              {s.current
                ? t("sessionCurrent")
                : t("sessionSeen").replace("{date}", date(s.seen))}
            </small>
          </span>
          {!s.current && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api("sessions/" + s.id, {}, "DELETE");
                })
              }
            >
              {t("sessionEnd")}
            </button>
          )}
        </div>
      ))}
      {info.sessions.filter((s) => !s.current).length > 1 && (
        <button
          className="secondary"
          disabled={busy}
          onClick={() =>
            confirm(t("sessionsEndAsk")) &&
            run(async () => {
              await api("sessions", {}, "DELETE");
            })
          }
        >
          {t("sessionsEnd")}
        </button>
      )}
      <details>
        <summary>{t("historyTitle")}</summary>
        <ul>
          {info.history.map((h, i) => (
            <li key={i}>
              {t("log_" + h.action)} <small>{date(h.created)}</small>
            </li>
          ))}
        </ul>
        {!info.history.length && <p>{t("historyNone")}</p>}
      </details>
    </>
  );
}

export function DataSettings({ t }: { t: T }) {
  const [days, setDays] = useState<number>();
  const [log, setLog] = useState<{ ok: boolean; entries: number }>();
  const [word, setWord] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    api("security/retention")
      .then((r) => setDays(r.days))
      .catch(() => setNote("offline"));
  }, []);
  const sure = word.trim().toUpperCase();
  return (
    <>
      <label className="row">
        <span>
          {t("retentionLabel")}
          <small>{t("retentionAbout")}</small>
        </span>
        <select
          name="retention"
          disabled={days === undefined}
          value={days ?? 0}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (next && !confirm(t("retentionAsk"))) return;
            api("security/retention", { days: next })
              .then((r) => setDays(r.days))
              .catch((x) => setNote(reason(x)));
          }}
        >
          {[0, 30, 90, 180, 365].map((n) => (
            <option key={n} value={n}>
              {n
                ? t("retentionDays").replace("{n}", String(n))
                : t("retentionOff")}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <span>
          {t("logTitle")}
          <small role="status">
            {log
              ? t(log.ok ? "logOk" : "logBroken").replace(
                  "{n}",
                  String(log.entries),
                )
              : t("logAbout")}
          </small>
        </span>
        <button
          className="secondary"
          onClick={() =>
            api("security/log")
              .then(setLog)
              .catch(() => setNote("offline"))
          }
        >
          {t("logCheck")}
        </button>
      </div>
      <details className="danger">
        <summary>{t("eraseTitle")}</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            api("security/erase", { confirm: sure })
              .then(() => {
                for (const k of ["draft", "started"])
                  localStorage.removeItem(k);
                for (const k of Object.keys(localStorage))
                  if (k.startsWith("ticks:")) localStorage.removeItem(k);
                location.hash = "home";
                location.reload();
              })
              .catch((x) => setNote(reason(x)));
          }}
        >
          <p>{t("eraseAbout")}</p>
          <label>
            {t("eraseConfirm")}
            <input
              value={word}
              onChange={(e) => setWord(e.target.value)}
              autoComplete="off"
            />
          </label>
          <button
            className="secondary destructive"
            disabled={!["HAPUS", "DELETE"].includes(sure)}
          >
            {t("eraseButton")}
          </button>
        </form>
      </details>
      {note && <p role="status">{t(note)}</p>}
    </>
  );
}

type Report = {
  id: string;
  created: string;
  data: { kind: string; text: string };
};
export function Feedback({
  t,
  date,
  about,
}: {
  t: T;
  date: (s: string) => string;
  about: string;
}) {
  const [list, setList] = useState<Report[]>([]);
  const [note, setNote] = useState("");
  useEffect(() => {
    api("feedback")
      .then(setList)
      .catch(() => {});
  }, []);
  return (
    <>
      <p>{t("reportAbout")}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form);
          const kind = String(f.get("kind")),
            text = String(f.get("text")).trim();
          api("feedback", { kind, text, about: kind === "bug" ? about : "" })
            .then((r) => {
              setList([r, ...list]);
              form.reset();
              setNote("reportSaved");
            })
            .catch((x) => setNote(reason(x)));
        }}
      >
        <label>
          {t("reportKind")}
          <select name="kind">
            <option value="bug">{t("reportBug")}</option>
            <option value="idea">{t("reportIdea")}</option>
          </select>
        </label>
        <label>
          {t("reportText")}
          <textarea name="text" required minLength={3} maxLength={4000} />
        </label>
        <button className="primary">{t("reportSave")}</button>
      </form>
      {note && <p role="status">{t(note)}</p>}
      {list.map((r) => (
        <div className="row" key={r.id}>
          <span className="title" dir="auto">
            {r.data.text}
            <small>
              {t(r.data.kind === "bug" ? "reportBug" : "reportIdea")} ·{" "}
              {date(r.created)}
            </small>
          </span>
        </div>
      ))}
    </>
  );
}
