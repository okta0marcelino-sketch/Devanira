"""The only way to outbound delivery. Deterministic; no model takes part.

`evaluate` is a pure function: it gets facts and returns every check in the
order of the specification. The first failing check decides. Anything unknown,
missing or stale blocks.
"""

import hashlib
import json
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

ALLOW, BLOCK, DEFER = "ALLOW", "BLOCK", "DEFER"
MODES_THAT_SEND = ("draft", "assisted", "autonomous")


@dataclass
class Rule:
    """The reviewed policy of the recipient's country."""

    version: str
    enabled: bool
    recipient_types: list[str]
    requires_permission: bool
    window_start: int
    window_end: int
    weekdays_only: bool
    expires_at: datetime
    sandbox_only: bool


@dataclass
class Facts:
    now: datetime
    live: bool
    # platform and workspace
    global_stop: bool
    tenant_stop: bool
    tenant_active: bool
    mode: str
    live_platform: bool = False
    live_tenant: bool = False
    plan_live: bool = False
    # sender
    legal_name: str = ""
    postal_address: str = ""
    sender_verified: bool = False
    sender_healthy: bool = False
    domain_checks_ok: bool = False
    # campaign
    campaign_status: str = ""
    campaign_autonomous: bool = False
    # recipient
    country: str | None = None
    recipient_tz: str | None = None
    recipient_type: str | None = None
    rule: Rule | None = None
    has_permission: bool = False
    regulated: bool = False
    public_body: bool = False
    regulated_reviewed: bool = False
    source_current: bool = False
    # history
    suppressed: bool = False
    replied: bool = False
    already_contacted: bool = False
    sent_today: int = 0
    daily_quota: int = 0
    # content
    approval_hash: str | None = None
    approval_policy: str | None = None
    approval_automatic: bool = False
    content_hash: str = ""
    provenance_ok: bool = False
    needs_approval: bool = True


@dataclass
class Check:
    name: str
    ok: bool
    detail: str


@dataclass
class Decision:
    outcome: str
    reason: str = ""
    detail: str = ""
    not_before: datetime | None = None
    checks: list[Check] = field(default_factory=list)

    def rows(self) -> list[dict]:
        return [asdict(c) for c in self.checks]


def content_hash(recipient: str, sender: str, subject: str, body: str, campaign: str, policy: str) -> str:
    raw = json.dumps([recipient.strip().lower(), sender.strip().lower(), subject, body, campaign, policy],
                     ensure_ascii=False)
    return hashlib.sha256(raw.encode()).hexdigest()


def next_window(now: datetime, tz: str, rule: Rule) -> datetime:
    """The first moment, from now on, inside the recipient's working hours."""
    local = now.astimezone(ZoneInfo(tz))
    for day in range(8):
        d = (local + timedelta(days=day)).replace(minute=0, second=0, microsecond=0)
        if rule.weekdays_only and d.weekday() >= 5:
            continue
        opens = d.replace(hour=rule.window_start)
        closes = d.replace(hour=0) + timedelta(hours=rule.window_end)
        moment = max(local, opens)
        if moment < closes:
            return moment.astimezone(now.tzinfo)
    raise ValueError("The country policy has no usable sending window")


def evaluate(f: Facts) -> Decision:
    d = Decision(ALLOW)

    def check(name: str, ok: bool, bad: str, good: str = "") -> bool:
        d.checks.append(Check(name, bool(ok), good if ok else bad))
        if not ok and d.outcome == ALLOW:
            d.outcome, d.reason, d.detail = BLOCK, name, bad
        return bool(ok)

    # 1. Switches, sender, plan, campaign
    check("global_stop", not f.global_stop, "The platform has stopped all sending.")
    check("workspace_stop", not f.tenant_stop, "Emergency stop is on in this workspace.")
    check("workspace_active", f.tenant_active, "This workspace is not active.")
    check("mode", f.mode in MODES_THAT_SEND, "Research Only mode never sends.")
    check("sender_identity", bool(f.legal_name.strip() and f.postal_address.strip()),
          "Add your legal name and postal address in Settings.")
    check("sender_verified", f.sender_verified, "The sender address is not verified.")
    check("sender_health", f.sender_healthy, "The sender is paused after bounces or complaints.")
    if f.live:
        check("live_platform", f.live_platform, "Real email is switched off on this server.")
        check("live_workspace", f.live_tenant, "Real email is not activated for this workspace.")
        check("plan", f.plan_live, "The current plan does not include real email.")
        check("domain_authentication", f.domain_checks_ok, "SPF, DKIM or DMARC is missing or not checked recently.")
    check("campaign", f.campaign_status in ("approved", "running"), "The campaign is not approved.")

    # 2. Country and recipient
    known = check("country_known", bool(f.country), "The recipient's country is unknown, so this lead is research only.")
    has_rule = check("country_policy", bool(f.rule and f.rule.enabled),
                     "No reviewed policy exists for this country." if known else "Country unknown.")
    rule = f.rule if has_rule else None
    if rule:
        check("policy_current", rule.expires_at > f.now, "The country policy has expired and needs a new review.")
        check("policy_scope", not f.live or not rule.sandbox_only, "This country policy covers sandbox delivery only.")
        check("recipient_type", f.recipient_type in rule.recipient_types,
              "The policy does not allow this kind of recipient.")
        check("permission", not rule.requires_permission or f.has_permission,
              "This country needs recorded consent or another documented basis.")
    check("official_channel", not f.public_body,
          "Public bodies are approached through official procurement channels, not by email.")
    check("regulated_review", not f.regulated or f.regulated_reviewed,
          "This regulated industry needs a compliance review first.")
    check("source_current", f.source_current, "The source of this address is missing or too old. Research it again.")

    # 3. History and volume
    check("suppression", not f.suppressed, "This address opted out, bounced or complained.")
    check("no_reply_yet", not f.replied, "The company has already replied. Continue in the inbox.")
    check("not_duplicate", not f.already_contacted, "This company was already contacted.")
    check("daily_quota", f.sent_today < f.daily_quota, "Today's sending quota is used up.")

    # 4. Approval and content
    check("provenance", f.provenance_ok, "A statement in the draft has no source.")
    if f.needs_approval:
        ok = bool(f.approval_hash) and f.approval_hash == f.content_hash and bool(
            rule and f.approval_policy == rule.version)
        check("approval", ok, "The draft is not approved, or it changed after approval.")
        if f.approval_automatic:
            check("autonomous", f.mode == "autonomous" and f.campaign_autonomous,
                  "Automatic approval needs Autonomous mode and an approved autonomous campaign.")

    # 5. Time comes last: a wait must not hide a real block.
    if d.outcome == ALLOW and rule and f.recipient_tz:
        start = next_window(f.now, f.recipient_tz, rule)
        ok = start <= f.now
        d.checks.append(Check("local_time", ok, "" if ok else "Outside the recipient's working hours."))
        if not ok:
            d.outcome, d.reason, d.not_before = DEFER, "local_time", start
            d.detail = "Waiting for the recipient's working hours."
    return d
