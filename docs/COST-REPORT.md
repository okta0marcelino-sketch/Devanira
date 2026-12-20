# Paid inference remains disabled

Personal ceiling is USD 5.00 per UTC month, expressed as 5,000,000 integer microdollars. Hosting, signing and development subscriptions are separate. No inference, top-up or billable tool calls were issued. This ledger does not measure spending outside this installation. Public signup and shared funding are unavailable.

## Public catalog observation · 20 December 2026

The public [text catalog](https://api.kilatin.store/api/models) listed 352 entries. The [media catalog](https://api.kilatin.store/api/media/models) listed 234. These observations are in rupiah and have no authorization effect.

| Model | Input IDR per million | Output IDR per million | Advertises tools |
|---|---:|---:|---|
| gpt-4o-mini | 4,200 | 16,800 | yes |
| gemini-flash | 8,400 | 69,900 | yes |
| claude-haiku | 28,000 | 139,700 | yes |

google/gemini-3-pro-image was listed at IDR 3,742.62 per image. jev-router has variable pricing. No USD conversion was assumed. The [documentation](https://kilatin.store/docs#fallback) describes retries followed by substitution, including gpt-4o-mini to gemini-flash. GET https://api.kilatin.store/v1/models returned 401 without a key. Provider tool responses, usage reporting, fallback controls and media charges are unverified.

## Safety model and opening gates

- A PostgreSQL advisory transaction lock serializes each owner's reservations. Sum settled charges plus unresolved holds, including tool, retry and media calls. Check the task lifetime cap too. The first reservation pins the maximum task budget across retries. Unsettled holds carry forward across UTC months. If a prior hold settles this month the charge counts toward this month’s ceiling. The Usage screen shows an in-app warning at 50%, 75%, 90% and 100% of available funds consumed or reserved. New retries need new call IDs. Duplicate IDs cannot dispatch twice. The estimate rounds up. Reconcile only authoritative charges against existing reservations. An ambiguous response keeps its full hold. Invalid or excessive settlement requires manual investigation and blocks enabling the gateway.
- No production prices are registered. Expert and unsupported prompts return a blocked event. Local tools have no paid network path. The provider dashboard's top-up setting could not be inspected or changed.
- Before unblocking, disable automatic funding on a dedicated account, obtain a guaranteed USD ceiling including FX, taxes, rounding, fallback models, reasoning and failed requests. Verify hard output limits and all tool fees. If any are absent leave it closed. Obtain spending approval, compare an authenticated model listing and a bounded test call with invoiced usage, test streaming cancellation, duplicate delivery and a tool call. Only then allow a metering proxy with exclusive egress to api.kilatin.store and forced reservations for each outbound call. Keep Hermes without provider keys or other network access. Add independent spend cutoffs, out-of-app notifications and account-ledger reconciliation. The PRD's category allocations are targets only.
