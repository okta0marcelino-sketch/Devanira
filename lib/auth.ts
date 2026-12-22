// Sign-in for one workspace owner: a workspace key, an optional authenticator
// code, and sessions that can be listed and revoked one by one.
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { migrate } from "./db";
import { Problem } from "./tasks";

const same = (a: string, b: string) =>
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function origin(req: NextRequest) {
  const host = req.headers.get("host");
  const local =
    process.env.DEVANIRA_LOCAL === "1" &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host || "");
  const expected = local ? "http://" + host : process.env.APP_ORIGIN;
  if (
    !expected ||
    (!local &&
      (!expected.startsWith("https://") || new URL(expected).host !== host))
  )
    throw new Problem("Origin unavailable", 403);
  if (
    (req.headers.has("origin") && req.headers.get("origin") !== expected) ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    throw new Problem("Origin denied", 403);
  if (
    req.method !== "GET" &&
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    throw new Problem("Expected JSON", 415);
  return local;
}
function secret() {
  const key = process.env.OWNER_KEY;
  if (!key || key.length < 32) throw new Problem("Sign-in unavailable", 503);
  return key;
}
// Everything stored is bound to the current workspace key. Replacing the key
// (ops/reset-key.sh) therefore signs out every device and drops the old
// authenticator, which is the documented way back in after losing a phone.
const bind = (purpose: string, value = "") =>
  createHmac("sha256", process.env.OWNER_KEY || "local-development")
    .update(purpose + ":" + value)
    .digest();
const digest = (token: string) => bind("session", token).toString("hex");

// ---- Authenticator codes (RFC 6238, SHA-1, 30 seconds, 6 digits) ----

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes: Buffer) {
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? [])
    .map((s) => alphabet[parseInt(s.padEnd(5, "0"), 2)])
    .join("");
}
export function totp(key: Buffer, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", key).update(counter).digest();
  const at = mac[19] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, "0");
}
type Factor = {
  // Hash of the workspace key this factor belongs to.
  owner: string;
  sealed: string;
  enabled: boolean;
  // The last accepted time step, so one code works once.
  last: number;
  recovery: string[];
};
const seal = (value: Buffer) => {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", bind("totp-secret"), iv);
  const body = Buffer.concat([c.update(value), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
};
const open = (value: string) => {
  const raw = Buffer.from(value, "base64");
  const d = createDecipheriv(
    "aes-256-gcm",
    bind("totp-secret"),
    raw.subarray(0, 12),
  );
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]);
};
const mine = () => bind("factor-owner").toString("hex");
async function factor(enabled = true): Promise<Factor | undefined> {
  const sql = await migrate();
  const [row] = await sql`select data from runtime where name='two-factor'`;
  const f = row?.data as Factor | undefined;
  return f && f.owner === mine() && (!enabled || f.enabled) ? f : undefined;
}
const normal = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
const recoveryHash = (code: string) =>
  bind("recovery", normal(code)).toString("hex");

// Accepts an authenticator code or a one-time recovery code, each only once.
async function verify(code: string) {
  const sql = await migrate();
  // Only someone who already has the workspace key gets here, so this limit
  // cannot be used by a stranger to lock the owner out.
  const [{ n }] =
    await sql`select count(*)::int as n from audit where owner='owner' and action='code_refused' and created>now()-interval '15 minutes'`;
  if (n >= 10) throw new Problem("Too many codes. Wait 15 minutes.", 429);
  const ok = await sql.begin(async (q) => {
    const [row] =
      await q`select data from runtime where name='two-factor' for update`;
    const f = row?.data as Factor | undefined;
    if (!f || f.owner !== mine()) return false;
    const digits = code.replace(/\s/g, "");
    if (/^\d{6}$/.test(digits)) {
      const now = Math.floor(Date.now() / 30000);
      const key = open(f.sealed);
      const step = [now, now - 1, now + 1].find(
        (s) => s > f.last && same(totp(key, s), digits),
      );
      if (step === undefined) return false;
      f.last = step;
    } else {
      const hash = recoveryHash(code);
      if (!f.enabled || !f.recovery.includes(hash)) return false;
      f.recovery = f.recovery.filter((h) => h !== hash);
    }
    await q`update runtime set data=${q.json(f)}, updated=now() where name='two-factor'`;
    return true;
  });
  await sql`insert into audit(owner,action) values('owner',${ok ? "code_accepted" : "code_refused"})`;
  return ok;
}

// ---- Sessions ----

const day = 86400000;
export const signInput = z
  .object({
    token: z.string().max(512),
    code: z.string().max(40).optional(),
    // The app keeps its token in secure storage instead of a cookie.
    app: z.boolean().default(false),
    label: z.string().trim().max(80).default(""),
  })
  .strict();
export async function login(input: unknown) {
  const { token, code, app, label } = signInput.parse(input);
  const sql = await migrate();
  if (!same(secret(), token)) {
    await sql`insert into audit(owner,action) values('owner','sign_in_refused')`;
    throw new Problem("Access denied", 401);
  }
  if (await factor()) {
    if (!code) throw new Problem("Code required", 401);
    if (!(await verify(code))) throw new Problem("Wrong code", 401);
  }
  const value = "dvs_" + randomBytes(32).toString("base64url");
  const age = app ? 90 * day : day;
  await sql.begin(async (q) => {
    await q`delete from sessions where expires<now()`;
    const [row] =
      await q`insert into sessions(owner,hash,label,kind,expires) values('owner',${digest(value)},${label},${app ? "app" : "web"},${new Date(Date.now() + age)}) returning id`;
    await q`insert into audit(owner,subject,action) values('owner',${row.id},'sign_in')`;
  });
  return { value, age: age / 1000 };
}
export type Identity = { owner: string; session: string | null };
export async function authenticate(
  req: NextRequest,
  local: boolean,
): Promise<Identity> {
  if (local) return { owner: "owner", session: null };
  const bearer = req.headers.get("authorization")?.replace(/^Bearer /, "");
  const value = bearer ?? req.cookies.get("__Host-devanira")?.value ?? "";
  if (value.startsWith("dvs_")) {
    const sql = await migrate();
    const [row] =
      await sql`select id, seen < now()-interval '5 minutes' as stale from sessions where hash=${digest(value)} and expires>now()`;
    if (row) {
      if (row.stale)
        await sql`update sessions set seen=now() where id=${row.id}`;
      return { owner: "owner", session: row.id };
    }
  }
  // Apps from before 1.1 send the workspace key itself. That stops working once
  // an authenticator is on, because the key alone must no longer be enough.
  if (bearer && same(bearer, secret()) && !(await factor()))
    return { owner: "owner", session: null };
  throw new Problem("Sign in", 401);
}
export async function logout(session: string | null) {
  if (!session) return;
  const sql = await migrate();
  await sql`delete from sessions where id=${session}`;
}
export async function revoke(id: string | null, current: string | null) {
  const sql = await migrate();
  const rows = id
    ? await sql`delete from sessions where owner='owner' and id=${id} returning id`
    : await sql`delete from sessions where owner='owner' and id is distinct from ${current} returning id`;
  if (id && !rows.length) throw new Problem("Not found", 404);
  await sql`insert into audit(owner,subject,action) values('owner',${id},${id ? "session_revoked" : "sessions_revoked"})`;
  return { revoked: rows.length };
}

// ---- Settings › Security ----

export async function security(session: string | null) {
  const sql = await migrate();
  const f = await factor();
  return {
    twoFactor: !!f,
    recoveryLeft: f?.recovery.length ?? 0,
    sessions: (
      await sql`select id,label,kind,created,seen,expires from sessions where owner='owner' and expires>now() order by seen desc`
    ).map((s) => ({ ...s, current: s.id === session })),
    history:
      await sql`select action,created from audit where owner='owner' and action in ('sign_in','sign_in_refused','code_refused','session_revoked','sessions_revoked','two_factor_on','two_factor_off') order by created desc limit 20`,
  };
}
const confirmed = z.object({ token: z.string().max(512).default("") }).strict();
export async function beginFactor(input: unknown, local: boolean) {
  const { token } = confirmed.parse(input);
  // A borrowed, signed-in browser must not be able to lock the owner out.
  if (!local && !same(secret(), token)) throw new Problem("Access denied", 403);
  if (await factor()) throw new Problem("Already on", 409);
  const sql = await migrate();
  const key = randomBytes(20);
  const data: Factor = {
    owner: mine(),
    sealed: seal(key),
    enabled: false,
    last: 0,
    recovery: [],
  };
  await sql`insert into runtime(name,data) values('two-factor',${sql.json(data)}) on conflict(name) do update set data=excluded.data, updated=now()`;
  const code = base32(key);
  const { toString } = await import("qrcode");
  const uri = `otpauth://totp/Devanira?secret=${code}&issuer=Devanira`;
  return {
    secret: code,
    uri,
    qr:
      "data:image/svg+xml;base64," +
      Buffer.from(await toString(uri, { type: "svg", margin: 2 })).toString(
        "base64",
      ),
  };
}
const withCode = z.object({ code: z.string().max(40) }).strict();
export async function enableFactor(input: unknown) {
  const { code } = withCode.parse(input);
  if (await factor()) throw new Problem("Already on", 409);
  if (!(await factor(false)) || !(await verify(code)))
    throw new Problem("Wrong code", 422);
  const codes = Array.from({ length: 8 }, () =>
    Array.from({ length: 10 }, () => alphabet[randomInt(32)])
      .join("")
      .replace(/^(.{5})/, "$1-"),
  );
  const sql = await migrate();
  await sql.begin(async (q) => {
    await q`update runtime set data=data||${q.json({ enabled: true, recovery: codes.map(recoveryHash) })}, updated=now() where name='two-factor'`;
    await q`insert into audit(owner,action) values('owner','two_factor_on')`;
  });
  return { recovery: codes };
}
export async function disableFactor(input: unknown) {
  const { code } = withCode.parse(input);
  if (!(await factor())) throw new Problem("Not on", 409);
  if (!(await verify(code))) throw new Problem("Wrong code", 422);
  const sql = await migrate();
  await sql.begin(async (q) => {
    await q`delete from runtime where name='two-factor'`;
    await q`insert into audit(owner,action) values('owner','two_factor_off')`;
  });
  return { ok: true };
}
