import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import {
  authenticate,
  base32,
  beginFactor,
  disableFactor,
  enableFactor,
  login,
  logout,
  origin,
  revoke,
  security,
  totp,
} from "../lib/auth";
import { migrate } from "../lib/db";
if (process.env.TEST_DATABASE !== "isolated")
  throw Error("Set TEST_DATABASE=isolated and PGDATABASE for this suite");
const sql = await migrate();
after(() => sql.end());
process.env.OWNER_KEY = randomUUID();
process.env.APP_ORIGIN = "https://private.example";
const key = () => process.env.OWNER_KEY!;
const req = (custom: Record<string, string> = {}) =>
  new NextRequest("https://private.example/api/v1/workspace", {
    headers: { host: "private.example", ...custom },
  });
const cookie = (value: string) => req({ cookie: "__Host-devanira=" + value });
const bearer = (value: string) => req({ authorization: "Bearer " + value });
const bytes = (code: string) =>
  Buffer.from(
    code
      .split("")
      .map((c) =>
        "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
          .indexOf(c)
          .toString(2)
          .padStart(5, "0"),
      )
      .join("")
      .match(/.{8}/g)!
      .map((b) => parseInt(b, 2)),
  );
const denied = (status: number) => (e: { status?: number }) =>
  e.status === status;

test("sessions require the exact host, origin and key, and can be revoked", async () => {
  assert.equal(origin(req()), false);
  assert.throws(() => origin(req({ host: "malicious.example" })));
  assert.throws(() => origin(req({ origin: "https://evil.example" })));
  await assert.rejects(login({ token: "wrong" }), denied(401));
  await assert.rejects(authenticate(req(), false), denied(401));
  const web = await login({ token: key(), label: "Chrome" });
  assert.equal((await authenticate(cookie(web.value), false)).owner, "owner");
  await assert.rejects(authenticate(cookie(web.value + "x"), false));
  // The token itself is never stored.
  assert.equal(
    (await sql`select 1 from sessions where hash=${web.value}`).length,
    0,
  );
  const app = await login({ token: key(), app: true, label: "Android" });
  const { session } = await authenticate(bearer(app.value), false);
  const list = (await security(session)).sessions;
  assert.equal(list.length, 2);
  assert.equal(list.filter((s) => s.current).length, 1);
  // Revoking the others keeps this device signed in.
  assert.equal((await revoke(null, session)).revoked, 1);
  await assert.rejects(authenticate(cookie(web.value), false));
  await authenticate(bearer(app.value), false);
  await logout(session);
  await assert.rejects(authenticate(bearer(app.value), false));
  // Expired sessions stop working without a cleanup job.
  const old = await login({ token: key() });
  await sql`update sessions set expires=now()-interval '1 second'`;
  await assert.rejects(authenticate(cookie(old.value), false));
  // Apps from before 1.1 send the key itself.
  assert.equal((await authenticate(bearer(key()), false)).session, null);
  // A new workspace key signs out every device.
  const last = await login({ token: key() });
  const previous = key();
  process.env.OWNER_KEY = randomUUID();
  await assert.rejects(authenticate(cookie(last.value), false));
  process.env.OWNER_KEY = previous;
});

test("authenticator codes follow RFC 6238, work once, and close key-only access", async (t) => {
  // Appendix B, SHA-1, last six digits.
  const rfc = Buffer.from("12345678901234567890");
  for (const [time, code] of [
    [59, "287082"],
    [1111111109, "081804"],
    [20000000000, "353130"],
  ] as const)
    assert.equal(totp(rfc, Math.floor(time / 30)), code);
  const sample = randomBytes(20);
  assert.deepEqual(bytes(base32(sample)), sample);

  await assert.rejects(beginFactor({ token: "wrong" }, false), denied(403));
  const setup = await beginFactor({ token: key() }, false);
  assert.match(setup.uri, /^otpauth:\/\/totp\/Devanira\?secret=[A-Z2-7]{32}/);
  // Until it is confirmed, sign-in is unchanged and the secret is not readable.
  await login({ token: key() });
  const [row] =
    await sql`select data::text as d from runtime where name='two-factor'`;
  assert.ok(!row.d.includes(setup.secret));
  await assert.rejects(enableFactor({ code: "000000" }), denied(422));
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const code = () => totp(bytes(setup.secret), Math.floor(now / 30000));
  const first = code();
  const { recovery } = await enableFactor({ code: first });
  assert.equal(recovery.length, 8);

  await assert.rejects(login({ token: key() }), /Code required/);
  await assert.rejects(login({ token: key(), code: first }), /Wrong code/);
  now += 30000;
  const signed = await login({ token: key(), code: code() });
  // The bare key no longer opens the workspace; the session does.
  await assert.rejects(authenticate(bearer(key()), false), denied(401));
  await authenticate(cookie(signed.value), false);
  // A recovery code works once, in any case and with or without the dash.
  await login({
    token: key(),
    code: recovery[0].toLowerCase().replace("-", " "),
  });
  await assert.rejects(login({ token: key(), code: recovery[0] }));
  assert.equal((await security(null)).recoveryLeft, 7);
  // Guessing stops after ten wrong codes, even for a correct one.
  for (let i = 0; i < 12; i++)
    await login({ token: key(), code: "123456" }).catch(() => {});
  now += 30000;
  await assert.rejects(login({ token: key(), code: code() }), denied(429));
  // Fifteen minutes later the owner can switch it off with a code.
  // (The entries' real times come back at the end: the log's chain would
  // otherwise rightly report them as changed.)
  const refused = (
    await sql`select seq from audit where action='code_refused'`
  ).map((r) => r.seq);
  const shift = async (by: string) => {
    await sql`alter table audit disable trigger audit_append_only`;
    await sql`update audit set created=created+${by}::interval where seq in ${sql(refused)}`;
    await sql`alter table audit enable trigger audit_append_only`;
  };
  await shift("-16 minutes");
  await assert.rejects(disableFactor({ code: "abc" }), denied(422));
  await disableFactor({ code: code() });
  await login({ token: key() });
  // A replaced workspace key drops the old authenticator.
  const again = await beginFactor({ token: key() }, false);
  now += 60000;
  await enableFactor({
    code: totp(bytes(again.secret), Math.floor(now / 30000)),
  });
  process.env.OWNER_KEY = randomUUID();
  await login({ token: key() });
  await shift("16 minutes");
});
