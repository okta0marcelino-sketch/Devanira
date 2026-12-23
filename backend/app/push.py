"""Phone notifications through Firebase. The text says that something waits,
never which company or what was written: a lock screen is a public place."""

import json
import logging
from datetime import timedelta

import httpx
from sqlalchemy import select

from .billing import google_token
from .config import settings
from .db import now, system_tx
from .models import Device, Notification

log = logging.getLogger("prospectra.push")
TEXT = {
    "draft_ready": ("A draft is ready", "Open Prospectra to review it."),
    "lead_blocked": ("A lead needs attention", "A rule stopped it. Open Prospectra to see why."),
    "replies_waiting": ("Replies are waiting", "Open your inbox to answer."),
    "meeting_soon": ("You have a meeting soon", "Open Prospectra for the details."),
    "daily_report": ("Your daily report is ready", "Open Prospectra to read it."),
    "budget_exceeded": ("A monthly limit is reached", "Agents paused. Open Billing for options."),
}


def flush(client: httpx.Client | None = None) -> int:
    s = settings()
    if not s.fcm_service_account:
        return 0
    http = client or httpx.Client(timeout=10)
    with system_tx() as db:
        rows = db.execute(
            select(Notification, Device).join(Device, Device.user_id == Notification.user_id)
            .where(Notification.pushed_at.is_(None), Notification.created_at > now() - timedelta(minutes=30),
                   Notification.kind.in_(TEXT)).limit(200).with_for_update(of=Notification, skip_locked=True)
        ).all()
        if not rows:
            return 0
        project = json.loads(s.fcm_service_account)["project_id"]
        token = google_token(s.fcm_service_account, "https://www.googleapis.com/auth/firebase.messaging", http)
        sent = 0
        for n, d in rows:
            title, body = TEXT[n.kind]
            r = http.post(f"https://fcm.googleapis.com/v1/projects/{project}/messages:send",
                          headers={"Authorization": f"Bearer {token}"},
                          json={"message": {"token": d.push_token, "notification": {"title": title, "body": body},
                                            "data": {"kind": n.kind}}})
            if r.status_code == 404:
                db.delete(d)
            sent += r.status_code == 200
            n.pushed_at = now()
        return sent
