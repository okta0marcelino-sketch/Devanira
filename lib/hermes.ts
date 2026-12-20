// A loopback-only adapter. The run interface is closed until per-call gateway metering is verified.
import { kilatin } from "./budget";
const base = "http://127.0.0.1:8642/v1";
async function hermes(path: string, method = "GET") {
  const token = process.env.HERMES_API_KEY;
  if (!token) throw Error("Hermes is not configured");
  const r = await fetch(base + path, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { Authorization: "Bearer " + token },
  });
  if (!r.ok) throw Error("Hermes request failed");
  return r.json();
}
export const capabilities = () => hermes("/capabilities");
export function runStatus(run: string, stop = false) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(run)) throw Error("Invalid run");
  return hermes("/runs/" + run + (stop ? "/stop" : ""), stop ? "POST" : "GET");
}
export function startRun(model: string): never {
  if (!kilatin.has(model)) throw Error("Unknown price");
  throw Error("Per-call proxy enforcement has not been verified");
}
