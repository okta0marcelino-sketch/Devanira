# Requirements and evidence

Status words: **Done** = works and is tested here. **Partly** = the named part is missing.
**Waiting** = needs an account, key, device or decision we do not have. **Not built** = no code.

## Release gates

| Gate | Status | Evidence |
| --- | --- | --- |
| T01 Taxonomy | Done | `test_taxonomy_covers_every_sector`, `test_custom_taxonomy` |
| T02 Evidence | Done | `test_what_is_not_seen_is_unknown_not_absent`, `test_the_database_refuses_a_finding_without_a_source` |
| T03 Tenant | Done | `test_isolation.py`: API, database and queue. Prospectra has no file storage; the browser and phone caches keep each workspace apart |
| T04 Policy | Done | `test_policy.py`, including every combination with a missing fact |
| T05 Idempotency | Done | `test_twenty_workers_send_once`, `test_twenty_requests_make_one_message` |
| T06 Budget | Done | `test_twenty_reservations_never_pass_the_limit`, `test_the_platform_limit_holds_across_workspaces` |
| T07 Security | Done | `test_security.py`; forged webhooks in `test_business.py`. No outside penetration test |
| T08 Billing | Partly | Purchase, renewal, refund and expiry with signed test data. Never tried with a real Stripe, Apple or Google account |
| T09 Devices | Partly | Web in five sizes; phone, tablet, foldable and Wear OS in screen tests; the confirmed stop. Not tried on physical devices. iPhone, iPad and Apple Watch were never built |
| T10 Accessibility | Partly | Automated axe checks on every web screen, keyboard, reduced motion, 200 % text and touch sizes. No session with a person using a screen reader |
| T11 Recovery | Done | Dead worker, repeated queue, emergency stop; backup and restore tried on a full installation; a broken update rolled back |
| T12 Live safety | Done | `test_the_sandbox_reaches_no_network`, `test_real_email_needs_every_switch` |

## Scope

| Requirement | Status | Note |
| --- | --- | --- |
| Accounts, invitations, five roles, workspaces | Done | Second factor not built |
| Google and Apple sign-in | Partly | The API verifies both. No buttons, because client IDs are missing |
| Business, catalog, approved prices | Done | Approved claims can be stored but drafts do not use them yet |
| Discovery | Partly | Pasting a list and demo data work. Web search and OpenStreetMap are built and need a key or address |
| Website evidence, score, contacts | Done | Reads the public pages of a company, respects robots.txt |
| Drafts, versions, approval | Done | With templates; the AI gateway is off until a key is set |
| Sandbox delivery | Done | |
| Real email | Waiting | Built and tested against a local mail server. Needs a verified sender, a reviewed country policy and the owner's activation |
| Replies | Partly | Pasted or sent by a webhook. Reading a mailbox (IMAP) is not built |
| Follow-up, meetings, proposals, pipeline, won value | Done | Calendar as an `.ics` file; no Google or Microsoft calendar |
| Reports, notifications, audit log | Done | |
| Plans and limits | Done | Prices are hypotheses |
| Export and deletion | Done | |
| Platform administration | Done | API tests; its screen is not in the browser test |
| Web and PWA | Done | |
| Android phone, tablet, foldable | Done | Notifications by checking every 15 minutes; instant ones need Firebase |
| Wear OS | Done | Application and tile |
| iPhone, iPad, Apple Watch | Partly | SwiftUI sources on the shared code. Only the syntax was checked. Needs a Mac |
| English and Indonesian | Done | |
| Right-to-left languages | Not built | |
| CRM connectors, public API keys, own AI key | Not built | Later phase in the blueprint |
| Enterprise sign-on, template marketplace, custom branding | Not built | Later phase in the blueprint |
| 47 countries | Partly | Research only. No legal review exists |
| Deployment on the real server | Waiting | Install, update, restore and removal were tried in a simulation |
