import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { authenticate, login, origin } from "../lib/auth";
import { randomUUID } from "node:crypto";
test("owner key and cookies require exact host, origin, expiry and MAC", () => {
  process.env.OWNER_KEY = randomUUID();
  process.env.APP_ORIGIN = "https://private.example";
  const req = (custom: Record<string, string> = {}) =>
    new NextRequest("https://private.example/api/v1/workspace", {
      headers: { host: "private.example", ...custom },
    });
  assert.equal(origin(req()), false);
  assert.throws(() => origin(req({ host: "malicious.example" })));
  assert.throws(() => origin(req({ origin: "https://evil.example" })));
  assert.throws(() => login("wrong"));
  assert.throws(() => authenticate(req(), false));
  const cookie = "__Host-devanira=" + login(process.env.OWNER_KEY);
  assert.equal(authenticate(req({ cookie }), false), "owner");
  assert.throws(() => authenticate(req({ cookie: cookie + "00" }), false));
  assert.throws(() =>
    authenticate(req({ cookie: cookie.replace(/=\d+/, "=1") }), false),
  );
  assert.equal(
    authenticate(
      req({ authorization: "Bearer " + process.env.OWNER_KEY }),
      false,
    ),
    "owner",
  );
});
