"""Subscriptions from Stripe, the App Store and Google Play become one
entitlement. Only data a provider signed, or that we fetched from it, counts."""

import base64
import hashlib
import hmac
import json
import time
from datetime import UTC, datetime
from urllib.parse import quote
from uuid import UUID, uuid4

import httpx
import jwt
from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ec import ECDSA, EllipticCurvePublicKey
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .config import settings
from .db import lock, now, system_tx
from .errors import Problem
from .governance import audit
from .models import Entitlement, Plan, StoreTransaction, Subscription, WebhookEvent, Workspace

WORKS = ("active", "grace", "cancelled")  # Cancelled keeps working until the period ends.


def ready() -> dict[str, bool]:
    s = settings()
    return {
        "stripe": bool(s.stripe_key and s.stripe_webhook_secret),
        "app_store": bool(s.apple_bundle_id and s.apple_root_pem),
        "play": bool(s.play_package and s.play_service_account),
    }


def resolve(db: Session, tenant: UUID) -> None:
    """The best subscription still in force decides. None means Free."""
    ranks = {p.code: (p.research_quota, p) for p in db.scalars(select(Plan))}
    db.flush()
    best = None
    for s in db.scalars(select(Subscription).where(Subscription.tenant_id == tenant)):
        if s.status in WORKS and (s.period_end is None or s.period_end > now()):
            if best is None or ranks[s.plan][0] > ranks[best.plan][0]:
                best = s
    values = dict(plan=best.plan if best else "free", source=best.provider if best else "default",
                  valid_until=best.period_end if best else None)
    db.execute(insert(Entitlement).values(id=uuid4(), tenant_id=tenant, **values)
               .on_conflict_do_update(index_elements=["tenant_id"], set_=values))


def record(db: Session, tenant: UUID, provider: str, external_id: str, plan: str, status: str,
           period_end: datetime | None, event_at: datetime, transaction: str | None = None) -> bool:
    """Stores a provider's state. An older event never replaces a newer one."""
    lock(db, "subscription", provider, external_id)
    if not db.scalar(select(Workspace.id).where(Workspace.id == tenant)):
        raise Problem(404, "not_found", "Workspace not found.")
    s = db.scalar(select(Subscription).where(Subscription.provider == provider, Subscription.external_id == external_id))
    if s and s.tenant_id != tenant:
        raise Problem(409, "purchase_in_use", "This purchase belongs to another workspace.")
    if s and s.event_at > event_at:
        return False
    if s:
        s.plan, s.status, s.period_end, s.event_at = plan, status, period_end, event_at
    else:
        db.add(Subscription(tenant_id=tenant, provider=provider, external_id=external_id, plan=plan, status=status,
                            period_end=period_end, event_at=event_at))
    if transaction:
        db.execute(insert(StoreTransaction).values(id=uuid4(), tenant_id=tenant, provider=provider,
                                                   external_id=transaction, data={}).on_conflict_do_nothing())
    resolve(db, tenant)
    audit(db, provider, "subscription_" + status, external_id, tenant=tenant, plan=plan)
    return True


def first_time(db: Session, provider: str, event_id: str) -> bool:
    """Belongs in the transaction that applies the event: if that fails, the
    provider's next attempt counts as the first again."""
    return bool(db.scalar(insert(WebhookEvent).values(id=uuid4(), provider=provider, external_id=event_id)
                          .on_conflict_do_nothing().returning(WebhookEvent.id)))


def plan_for(db: Session, store: str, product: str) -> str:
    for p in db.scalars(select(Plan)):
        if product and product in (p.store_products.get(store) or []):
            return p.code
    raise Problem(422, "unknown_product", "This product is not connected to a plan.")


def _time(seconds) -> datetime | None:
    return datetime.fromtimestamp(float(seconds), UTC) if seconds else None


# ---- Stripe ----


def stripe_event(body: bytes, header: str) -> dict:
    parts = [p.split("=", 1) for p in header.split(",") if "=" in p]
    stamp = next((v for k, v in parts if k == "t"), "")
    secret = settings().stripe_webhook_secret
    want = hmac.new(secret.encode(), stamp.encode() + b"." + body, hashlib.sha256).hexdigest()
    good = secret and any(k == "v1" and hmac.compare_digest(v, want) for k, v in parts)
    if not good or not stamp.isdigit() or abs(time.time() - int(stamp)) > 300:
        raise Problem(400, "bad_signature", "The signature is not valid.")
    return json.loads(body)


def stripe_apply(e: dict) -> None:
    states = {"active": "active", "trialing": "active", "past_due": "grace", "canceled": "expired",
              "unpaid": "expired", "incomplete_expired": "expired", "paused": "expired", "incomplete": "expired"}
    with system_tx() as db:
        if not first_time(db, "stripe", e["id"]):
            return
        o = e["data"]["object"]
        if e["type"].startswith("customer.subscription."):
            item = o["items"]["data"][0]
            status = states.get(o["status"], "expired")
            if status == "active" and o.get("cancel_at_period_end"):
                status = "cancelled"
            record(db, UUID(o["metadata"]["workspace"]), "stripe", o["id"], plan_for(db, "stripe", item["price"]["id"]),
                   status, _time(item.get("current_period_end") or o.get("current_period_end")), _time(e["created"]))


def stripe_checkout(tenant: UUID, plan: Plan, email: str, client: httpx.Client | None = None) -> str:
    prices = plan.store_products.get("stripe") or []
    if not ready()["stripe"] or not prices:
        raise Problem(409, "billing_unavailable", "Payment is not connected on this server yet.")
    http = client or httpx.Client(timeout=20)
    r = http.post(
        "https://api.stripe.com/v1/checkout/sessions",
        auth=(settings().stripe_key, ""),
        data={"mode": "subscription", "line_items[0][price]": prices[0], "line_items[0][quantity]": "1",
              "customer_email": email, "subscription_data[metadata][workspace]": str(tenant),
              "success_url": settings().origin + "/billing?paid=1", "cancel_url": settings().origin + "/billing"},
    )
    if r.status_code != 200:
        raise Problem(502, "billing_failed", "The payment provider did not accept the request.")
    return r.json()["url"]


# ---- App Store ----


def apple_payload(jws: str) -> dict:
    """Checks the certificate chain up to the pinned Apple root, then the signature."""
    try:
        head = jwt.get_unverified_header(jws)
        chain = [x509.load_der_x509_certificate(base64.b64decode(c)) for c in head["x5c"]]
        root = x509.load_pem_x509_certificate(settings().apple_root_pem.replace("\\n", "\n").encode())
        if len(chain) != 3 or head.get("alg") != "ES256" or chain[2] != root:
            raise ValueError("chain")
        for cert, issuer in ((chain[0], chain[1]), (chain[1], chain[2])):
            if not cert.not_valid_before_utc <= now() <= cert.not_valid_after_utc or cert.issuer != issuer.subject:
                raise ValueError("certificate")
            key = issuer.public_key()
            if not isinstance(key, EllipticCurvePublicKey):
                raise ValueError("key")
            key.verify(cert.signature, cert.tbs_certificate_bytes, ECDSA(cert.signature_hash_algorithm))
        # Apple marks the certificates that may sign receipts.
        chain[0].extensions.get_extension_for_oid(x509.ObjectIdentifier("1.2.840.113635.100.6.11.1"))
        chain[1].extensions.get_extension_for_oid(x509.ObjectIdentifier("1.2.840.113635.100.6.2.1"))
        return jwt.decode(jws, chain[0].public_key(), algorithms=["ES256"], options={"verify_aud": False, "verify_exp": False})
    except (ValueError, KeyError, TypeError, InvalidSignature, jwt.PyJWTError, x509.ExtensionNotFound) as e:
        raise Problem(400, "bad_signature", "This receipt could not be checked.") from e


def apple_transaction(jws: str, expected: UUID | None = None, in_grace: bool = False, event: str | None = None) -> None:
    if not ready()["app_store"]:
        raise Problem(409, "billing_unavailable", "App Store purchases are not connected yet.")
    t = apple_payload(jws)
    if t.get("bundleId") != settings().apple_bundle_id or (settings().env == "production" and t.get("environment") != "Production"):
        raise Problem(400, "wrong_app", "This receipt is for another application.")
    try:
        tenant = UUID(t["appAccountToken"])
    except (KeyError, ValueError) as e:
        raise Problem(422, "no_workspace", "This purchase is not connected to a workspace.") from e
    if expected and tenant != expected:
        raise Problem(409, "purchase_in_use", "This purchase belongs to another workspace.")
    end = _time(t["expiresDate"] / 1000)
    status = "refunded" if t.get("revocationDate") else "active" if end > now() else "grace" if in_grace else "expired"
    with system_tx() as db:
        if event and not first_time(db, "app_store", event):
            return
        record(db, tenant, "app_store", t["originalTransactionId"], plan_for(db, "app_store", t["productId"]), status,
               None if status == "grace" else end, _time(t["signedDate"] / 1000), t["transactionId"])


def apple_notification(body: dict) -> None:
    n = apple_payload(body.get("signedPayload", ""))
    signed = (n.get("data") or {}).get("signedTransactionInfo")
    if signed:
        apple_transaction(signed, in_grace=n.get("subtype") == "GRACE_PERIOD", event=n["notificationUUID"])


# ---- Google Play ----


def google_token(account_json: str, scope: str, client: httpx.Client) -> str:
    a = json.loads(account_json)
    t = int(time.time())
    assertion = jwt.encode({"iss": a["client_email"], "scope": scope, "aud": "https://oauth2.googleapis.com/token",
                            "iat": t, "exp": t + 3600}, a["private_key"], algorithm="RS256")
    r = client.post("https://oauth2.googleapis.com/token", data={
        "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": assertion})
    if r.status_code != 200:
        raise Problem(502, "provider_failed", "Google did not accept the service account.")
    return r.json()["access_token"]


def play_purchase(token: str, expected: UUID | None = None, client: httpx.Client | None = None, event: str | None = None) -> None:
    if not ready()["play"]:
        raise Problem(409, "billing_unavailable", "Google Play purchases are not connected yet.")
    http = client or httpx.Client(timeout=20)
    s = settings()
    access = google_token(s.play_service_account, "https://www.googleapis.com/auth/androidpublisher", http)
    asked = now()
    r = http.get(
        f"https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{s.play_package}"
        f"/purchases/subscriptionsv2/tokens/{quote(token, safe='')}",
        headers={"Authorization": f"Bearer {access}"},
    )
    if r.status_code != 200:
        raise Problem(422, "purchase_invalid", "Google Play does not know this purchase.")
    p = r.json()
    try:
        tenant = UUID(p["externalAccountIdentifiers"]["obfuscatedExternalAccountId"])
    except (KeyError, ValueError) as e:
        raise Problem(422, "no_workspace", "This purchase is not connected to a workspace.") from e
    if expected and tenant != expected:
        raise Problem(409, "purchase_in_use", "This purchase belongs to another workspace.")
    status = {"SUBSCRIPTION_STATE_ACTIVE": "active", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD": "grace",
              "SUBSCRIPTION_STATE_CANCELED": "cancelled"}.get(p["subscriptionState"], "expired")
    line = p["lineItems"][0]
    end = datetime.fromisoformat(line["expiryTime"].replace("Z", "+00:00")) if line.get("expiryTime") else None
    with system_tx() as db:
        if event and not first_time(db, "play", event):
            return
        # The purchase token changes on an upgrade; hashing keeps it out of the table.
        record(db, tenant, "play", hashlib.sha256(token.encode()).hexdigest(), plan_for(db, "play", line["productId"]),
               status, end, asked, p.get("latestOrderId"))
        old = p.get("linkedPurchaseToken")
        if old:
            db.query(Subscription).filter_by(provider="play", external_id=hashlib.sha256(old.encode()).hexdigest()).update(
                {"status": "expired"})
            resolve(db, tenant)
    if p.get("acknowledgementState") == "ACKNOWLEDGEMENT_STATE_PENDING":
        http.post(f"https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{s.play_package}"
                  f"/purchases/subscriptions/{line['productId']}/tokens/{quote(token, safe='')}:acknowledge",
                  headers={"Authorization": f"Bearer {access}"})


def play_notification(authorization: str, body: dict) -> None:
    """Pub/Sub push, signed by Google for our own service account."""
    from .accounts import signing_key

    s = settings()
    try:
        token = authorization.removeprefix("Bearer ")
        c = jwt.decode(token, signing_key("google", token), algorithms=["RS256"], audience=s.origin)
    except jwt.PyJWTError as e:
        raise Problem(400, "bad_signature", "The signature is not valid.") from e
    if not s.play_push_account or c.get("email") != s.play_push_account or not c.get("email_verified"):
        raise Problem(400, "bad_signature", "The signature is not valid.")
    m = body["message"]
    data = json.loads(base64.b64decode(m["data"]))
    note = data.get("subscriptionNotification")
    if note and data.get("packageName") == s.play_package:
        play_purchase(note["purchaseToken"], event=m["messageId"])
