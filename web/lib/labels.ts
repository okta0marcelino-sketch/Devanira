import type { Tone } from "@/components/ui";

/** Words for the codes the API uses. Translated where they are shown. */
export const STAGE: Record<string, string> = {
  DISCOVERED: "Found", RESEARCHING: "Being researched", AUDITED: "Researched", QUALIFIED: "Qualified", POLICY_CHECKED: "Rules checked", DRAFTED: "Draft ready",
  APPROVED: "Approved", SCHEDULED: "Scheduled", CONTACTED: "Contacted", REPLIED: "Replied", MEETING: "Meeting", PROPOSAL: "Proposal", NEGOTIATION: "Negotiation",
  WON: "Won", LOST: "Lost", REJECTED: "Rejected", DUPLICATE: "Duplicate", OPTED_OUT: "Opted out", BOUNCED: "Bounced", POLICY_BLOCKED: "Stopped by a rule",
  NEEDS_REVIEW: "Needs a look", BUDGET_PAUSED: "Paused by quota",
};
export const stageTone = (s: string): Tone =>
  ["OPTED_OUT", "BOUNCED", "POLICY_BLOCKED", "LOST"].includes(s) ? "bad" : ["NEEDS_REVIEW", "BUDGET_PAUSED", "DRAFTED", "REPLIED"].includes(s) ? "warn" : ["WON", "APPROVED", "CONTACTED", "MEETING"].includes(s) ? "good" : "neutral";
export const BAND: Record<string, string> = { Hot: "Very strong", Warm: "Strong", Potential: "Possible", Low: "Weak" };
export const PART: Record<string, string> = { need: "Visible need", product_fit: "Product fit", evidence: "Evidence", channel: "Business contact", commercial: "Commercial potential", activity: "Activity" };
export const LEVEL: Record<string, string> = { CONFIRMED: "Confirmed", OBSERVED: "Observed", INFERRED: "Inferred", UNKNOWN: "Unknown" };
export const SIGNAL: Record<string, string> = {
  SITE_READ: "Website answered", NO_HTTPS: "Served without https", NO_MOBILE_VIEWPORT: "No setting for small screens", SLOW_RESPONSE: "Slow to load", BUILT_WITH: "Built with",
  MULTILINGUAL_SEEN: "Several languages", ONE_LANGUAGE_SEEN: "One language", NEED_PARTNER: "Looking for a partner", NEED_TENDER: "Published a tender", NEED_PROJECT: "Looking for a project partner",
  BOOKING_SEEN: "Online booking", ORDERING_SEEN: "Online ordering", CATALOG_SEEN: "Product list", BOOKING_NOT_FOUND: "Booking not found", ORDERING_NOT_FOUND: "Ordering not found", CATALOG_NOT_FOUND: "Product list not found",
  WEBSITE_NOT_FOUND: "No website found by us", NOT_READABLE: "Website could not be read",
};
export const NEED: Record<string, string> = {
  website: "Website", booking: "Booking", ordering: "Ordering", catalog: "Catalog", inventory: "Inventory", crm: "Customer management", dashboard: "Dashboards", automation: "Automation",
  multilingual: "Several languages", maintenance: "Maintenance", partner: "Development partner", qa: "Testing", procurement: "Tenders",
};
export const CATEGORY: Record<string, string> = {
  interested: "Interested", pricing: "Asks for a price", proposal: "Wants a proposal", meeting: "Wants to meet", partnership: "Partnership", information: "Has a question",
  not_interested: "Not interested", unsubscribe: "Opt-out", bounce: "Not delivered", out_of_office: "Out of office", unknown: "Not sorted",
};
export const RUN: Record<string, string> = { QUEUED: "Waiting", RUNNING: "Working", SUCCEEDED: "Done", FAILED: "Failed", CANCELLED: "Cancelled", BLOCKED: "Stopped by a rule" };
export const runTone = (s: string): Tone => ({ SUCCEEDED: "good", RUNNING: "warn", QUEUED: "neutral", FAILED: "bad", BLOCKED: "bad" })[s] as Tone ?? "neutral";
export const TASK: Record<string, string> = {
  orchestrator: "Plan", market: "Market", discovery: "Discovery", website_audit: "Website", technology: "Findings", opportunity: "Needs", contact: "Contact", qualification: "Score", compliance: "Rules",
  product: "Product", pricing: "Price", copywriting: "Writing", translation: "Language", delivery: "Delivery", followup: "Follow-up", inbox: "Inbox", meeting: "Meetings", proposal: "Proposals", crm: "Customers", growth: "Report",
};
export const DELIVERY: Record<string, string> = { RESERVED: "Waiting to be sent", DISPATCHING: "Being sent", SENT: "Sent", FAILED: "Not sent", UNCERTAIN: "Outcome unclear", CANCELLED: "Taken back", BLOCKED: "Stopped by a rule", RECEIVED: "Received" };
export const MODE: Record<string, [string, string]> = {
  research_only: ["Research only", "Agents find and score companies. Nothing is written or sent."],
  draft: ["Draft", "Agents also write drafts. A person approves every email."],
  assisted: ["Assisted", "Like Draft, for teams that approve many drafts each day."],
  autonomous: ["Autonomous", "Campaigns you mark as autonomous approve their own drafts. Every rule still applies."],
};
export const CHECK: Record<string, string> = {
  global_stop: "Platform is running", workspace_stop: "Emergency stop is off", workspace_active: "Workspace is active", mode: "Mode allows sending", sender_identity: "Legal name and address", sender_verified: "Sender verified",
  sender_health: "Sender in good standing", live_platform: "Real email on this server", live_workspace: "Real email in this workspace", plan: "Plan includes real email", domain_authentication: "SPF, DKIM and DMARC",
  campaign: "Campaign running", country_known: "Country known", country_policy: "Country reviewed", policy_current: "Review still valid", policy_scope: "Review covers this delivery", recipient_type: "Business recipient",
  permission: "Permission recorded", official_channel: "Email is the right channel", regulated_review: "Regulated industry reviewed", source_current: "Source is recent", suppression: "Not opted out", no_reply_yet: "No reply yet",
  not_duplicate: "Not contacted before", daily_quota: "Within today's limit", provenance: "Every statement has a source", approval: "Approved as it stands", autonomous: "Automatic approval allowed", local_time: "Recipient's working hours",
  product: "Active product", server: "Server setting", platform: "Platform switch", identity: "Legal name and address", sender: "Verified sender with SPF, DKIM and DMARC",
};
export const POLICY: Record<string, [string, Tone]> = { research_only: ["Research only", "neutral"], expired: ["Review expired", "bad"], sandbox_only: ["Sandbox only", "warn"], reviewed: ["Reviewed", "good"] };
export const ROLE: Record<string, string> = { owner: "Owner", manager: "Manager", operator: "Operator", compliance: "Compliance", viewer: "Viewer" };
export const EVENT: Record<string, [string, string]> = {
  draft_ready: ["A draft is ready to review", "/campaigns"], lead_blocked: ["A rule stopped a lead", "/discover"], replies_waiting: ["Replies have waited for a day", "/inbox"], meeting_soon: ["A meeting is coming up", "/pipeline"],
  proposal_expiring: ["A proposal expires soon", "/pipeline"], renewal_soon: ["A customer renewal is due in 30 days", "/customers"], daily_report: ["The daily report is ready", "/reports"], budget_exceeded: ["A monthly limit is reached", "/billing"],
};
