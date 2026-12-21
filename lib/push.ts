// Web Push for the installed web app. Payloads are encrypted to each device
// (RFC 8291), so the push service only sees ciphertext. They carry counts and a
// task ID, never task text, so a locked screen reveals nothing private.
import webpush from "web-push";
import { z } from "zod";
import { migrate, type Tx } from "./db";

// The worker only posts to known browser push services, never to arbitrary URLs.
const services = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];
const b64 = z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/);
export const device = z
  .object({
    endpoint: z
      .url()
      .max(1000)
      .refine((u) => {
        const url = new URL(u);
        return (
          url.protocol === "https:" &&
          !url.port &&
          !url.username &&
          services.some((s) => s.test(url.hostname))
        );
      }, "Unsupported push service"),
    keys: z
      .object({ p256dh: b64.min(80).max(120), auth: b64.min(16).max(40) })
      .strict(),
    label: z.string().trim().min(1).max(60).default("Device"),
  })
  .strict();

export function vapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
  const subject = process.env.VAPID_SUBJECT ?? "";
  const ok =
    /^[A-Za-z0-9_-]{80,100}$/.test(publicKey) &&
    /^[A-Za-z0-9_-]{40,50}$/.test(privateKey) &&
    /^(mailto:|https:\/\/)/.test(subject);
  return ok ? { publicKey, privateKey, subject } : undefined;
}
// The public key is safe to show to the browser. The private key stays in the worker.
export const publicKey = () =>
  /^[A-Za-z0-9_-]{80,100}$/.test(process.env.VAPID_PUBLIC_KEY ?? "")
    ? process.env.VAPID_PUBLIC_KEY!
    : null;

const copy = {
  en: {
    title: "Your daily brief is ready",
    review: "need review",
    working: "in progress",
    done: "finished",
    clear: "All clear today.",
  },
  id: {
    title: "Ringkasan harian siap",
    review: "perlu ditinjau",
    working: "berjalan",
    done: "selesai",
    clear: "Semua beres hari ini.",
  },
};
export async function summary(
  q: Tx,
  owner: string,
  self: string,
  language: "en" | "id",
) {
  const c = copy[language];
  const [n] = await q`select
      count(*) filter (where state in ('blocked','failed','paused'))::int as review,
      count(*) filter (where state in ('queued','planning','running','validating'))::int as working,
      count(*) filter (where state='completed' and created>now()-interval '24 hours')::int as done
    from tasks where owner=${owner} and id<>${self} and kind<>'brief' and detail<>'brief'`;
  const parts = [
    n.review && `${n.review} ${c.review}`,
    n.working && `${n.working} ${c.working}`,
    n.done && `${n.done} ${c.done}`,
  ].filter(Boolean);
  return {
    title: c.title,
    body: parts.length ? parts.join(" · ") : c.clear,
    task: self,
  };
}

export type Message = { title: string; body: string; task: string };
// Sends to every device of the owner. Failures never affect the task.
export async function notify(owner: string, message: Message) {
  const keys = vapid();
  if (!keys) return { sent: 0, removed: 0, failed: 0 };
  const sql = await migrate();
  const devices =
    await sql`select id, data from records where owner=${owner} and collection='devices' limit 20`;
  let sent = 0,
    removed = 0,
    failed = 0;
  for (const d of devices) {
    try {
      const sub = device.parse(d.data);
      const req = webpush.generateRequestDetails(sub, JSON.stringify(message), {
        vapidDetails: keys,
        TTL: 12 * 3600,
        urgency: "normal",
        topic: "brief",
      });
      const r = await fetch(req.endpoint, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: req.headers as Record<string, string>,
        body: new Uint8Array(req.body as Buffer),
      });
      if (r.status === 404 || r.status === 410) {
        // The browser revoked this subscription.
        await sql`delete from records where owner=${owner} and collection='devices' and id=${d.id}`;
        removed++;
      } else if (r.ok) sent++;
      else failed++;
    } catch {
      failed++;
    }
  }
  await sql`insert into audit(owner,subject,action) values(${owner},${message.task},${`push sent=${sent} removed=${removed} failed=${failed}`})`;
  return { sent, removed, failed };
}
