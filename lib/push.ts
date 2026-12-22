// Phone, tablet and watch notifications.
// - Web Push for the installed web app. Payloads are encrypted to each device
//   (RFC 8291), so the push service only sees ciphertext.
// - Firebase Cloud Messaging HTTP v1 for the native Flutter app on Android,
//   iPhone and iPad. Wear OS and Apple Watch mirror these from the paired phone.
// Every message carries counts and a task ID only, never task text, memory or
// file names, so a locked screen or a watch face reveals nothing private.
import { createSign } from "node:crypto";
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

// A native app registers its FCM registration token. FCM relays to APNs for iOS and iPadOS.
export const nativeDevice = z
  .object({
    kind: z.literal("fcm"),
    token: z.string().regex(/^[\w:-]{32,4096}$/),
    platform: z.enum(["android", "ios", "ipados"]),
    label: z.string().trim().min(1).max(60).default("Device"),
  })
  .strict();
export const anyDevice = z.union([nativeDevice, device]);

export function firebase() {
  const projectId = process.env.FCM_PROJECT_ID ?? "";
  const clientEmail = process.env.FCM_CLIENT_EMAIL ?? "";
  const privateKey = (process.env.FCM_PRIVATE_KEY ?? "").replaceAll(
    "\\n",
    "\n",
  );
  return /^[a-z][a-z0-9-]{4,40}$/.test(projectId) &&
    /^[^@\s]+@[a-z0-9.-]+\.iam\.gserviceaccount\.com$/.test(clientEmail) &&
    privateKey.includes("PRIVATE KEY")
    ? { projectId, clientEmail, privateKey }
    : undefined;
}
let cached: { token: string; until: number; email: string } | undefined;
// Service-account OAuth (RFC 7523). Cached until a minute before expiry.
async function accessToken(c: NonNullable<ReturnType<typeof firebase>>) {
  if (cached && cached.email === c.clientEmail && cached.until > Date.now())
    return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const part = (o: object) =>
    Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned =
    part({ alg: "RS256", typ: "JWT" }) +
    "." +
    part({
      iss: c.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    });
  const jwt =
    unsigned +
    "." +
    createSign("RSA-SHA256").update(unsigned).sign(c.privateKey, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!r.ok) throw Error("FCM authorization failed");
  const { access_token, expires_in } = z
    .object({ access_token: z.string().min(10), expires_in: z.number() })
    .parse(await r.json());
  cached = {
    token: access_token,
    until: Date.now() + (expires_in - 60) * 1000,
    email: c.clientEmail,
  };
  return access_token;
}
// The FCM message. Short title and body fit a watch face. Collapsing replaces
// yesterday's brief instead of stacking notifications.
export function fcmMessage(token: string, m: Message) {
  const kind = m.kind ?? "brief";
  // Each staff answer is its own notification; briefs and recaps replace the last one.
  const collapse = kind === "staff" ? m.task : kind;
  return {
    message: {
      token,
      notification: { title: m.title, body: m.body },
      data: { task: m.task, kind },
      android: {
        priority: "normal",
        ttl: "43200s",
        collapse_key: collapse,
        notification: {
          // Android has channels for the brief and the recap; staff use the brief's.
          channel_id: kind === "staff" ? "brief" : kind,
          tag: collapse,
          icon: "ic_notification",
        },
      },
      apns: {
        headers: {
          "apns-priority": "5",
          "apns-collapse-id": collapse,
          "apns-expiration": String(Math.floor(Date.now() / 1000) + 43200),
        },
        payload: {
          aps: {
            "thread-id": kind,
            category: kind.toUpperCase(),
            sound: "default",
          },
        },
      },
    },
  };
}
async function sendFcm(token: string, m: Message) {
  const c = firebase();
  if (!c) return "skipped" as const;
  const r = await fetch(
    `https://fcm.googleapis.com/v1/projects/${c.projectId}/messages:send`,
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + (await accessToken(c)),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(fcmMessage(token, m)),
    },
  );
  if (r.ok) return "sent" as const;
  const text = await r.text().catch(() => "");
  // The app was uninstalled or the token rotated.
  if (r.status === 404 || /UNREGISTERED/.test(text)) return "gone" as const;
  return "failed" as const;
}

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

export type Message = {
  title: string;
  body: string;
  task: string;
  kind?: "brief" | "recap" | "staff";
};
// Sends to every device of the owner. Failures never affect the task.
export async function notify(owner: string, message: Message) {
  const keys = vapid();
  const sql = await migrate();
  const devices =
    await sql`select id, data from records where owner=${owner} and collection='devices' limit 20`;
  let sent = 0,
    removed = 0,
    failed = 0;
  for (const d of devices) {
    try {
      let result: "sent" | "gone" | "failed" | "skipped";
      if (d.data.kind === "fcm")
        result = await sendFcm(nativeDevice.parse(d.data).token, message);
      else if (!keys) result = "skipped";
      else {
        const sub = device.parse(d.data);
        const req = webpush.generateRequestDetails(
          sub,
          JSON.stringify(message),
          {
            vapidDetails: keys,
            TTL: 12 * 3600,
            urgency: "normal",
            // A topic replaces an undelivered message; staff answers stay separate.
            topic:
              message.kind === "staff"
                ? message.task.replaceAll("-", "")
                : (message.kind ?? "brief"),
          },
        );
        const r = await fetch(req.endpoint, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: req.headers as Record<string, string>,
          body: new Uint8Array(req.body as Buffer),
        });
        // 404 and 410 mean the browser revoked this subscription.
        result = r.ok
          ? "sent"
          : [404, 410].includes(r.status)
            ? "gone"
            : "failed";
      }
      if (result === "gone") {
        await sql`delete from records where owner=${owner} and collection='devices' and id=${d.id}`;
        removed++;
      } else if (result === "sent") sent++;
      else if (result === "failed") failed++;
    } catch {
      failed++;
    }
  }
  if (devices.length)
    await sql`insert into audit(owner,subject,action) values(${owner},${message.task},${`push sent=${sent} removed=${removed} failed=${failed}`})`;
  return { sent, removed, failed };
}

export function recapNotice(
  s: { finished: number; streak: number },
  language: "en" | "id",
  task: string,
): Message {
  return language === "id"
    ? {
        title: "Rekap mingguanmu siap dibagikan",
        body: `${s.finished} tugas selesai · ${s.streak} hari beruntun`,
        task,
        kind: "recap",
      }
    : {
        title: "Your week is ready to share",
        body: `${s.finished} tasks finished · ${s.streak}-day streak`,
        task,
        kind: "recap",
      };
}
