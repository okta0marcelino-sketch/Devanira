import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { Problem } from "./tasks";
const same = (a: string, b: string) =>
  a.length === b.length &&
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
const sign = (until: string) =>
  createHmac("sha256", secret())
    .update("owner:" + until)
    .digest("hex");
export function login(value: string) {
  if (!same(secret(), value)) throw new Problem("Access denied", 401);
  const until = String(Date.now() + 86400000);
  return until + "." + sign(until);
}
export function authenticate(req: NextRequest, local: boolean) {
  if (local) return "owner";
  const bearer = req.headers.get("authorization");
  if (bearer && same(bearer, "Bearer " + secret())) return "owner";
  const [until, mac] =
    req.cookies.get("__Host-devanira")?.value.split(".") ?? [];
  if (until && mac && Number(until) > Date.now() && same(mac, sign(until)))
    return "owner";
  throw new Problem("Sign in", 401);
}
