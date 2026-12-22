# Paid inference is closed by default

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

## Metered gateway · 21 December 2026

lib/gateway.ts implements the call path. It stays closed unless KILATIN_ENABLED=1, a sk-kilat- key and an unexpired price for KILATIN_MODEL are all present in the worker environment. Prices are read on every call, so removing or expiring one closes the gate at once.

- **Before the request**: the worker reserves the worst case. Input is bounded by UTF-8 bytes of the system text, prompt and attachment plus 64. Output is bounded by KILATIN_MAX_OUTPUT (default 1,200 tokens), which is also sent as max_tokens. The per-task cap defaults to USD 0.25. A refused reservation blocks the task without any network request.
- **The request**: one POST to https://api.kilatin.store/v1/chat/completions with no tools, no streaming, no redirects and a 60-second limit. Economy mode never uses it. Memory is never sent. The prompt and attachment are.
- **After the request**: by default the full hold stays until you reconcile it with the Kilatin invoice. With KILATIN_SETTLE=reported the worker settles from the usage in the response, but only when the response names the requested model and the computed charge fits the reservation. A substituted fallback model, missing usage, an HTTP error, a timeout or a cancellation always keeps the full hold.
- **Retries**: a dispatched call is never retried automatically. After a worker crash the re-claimed task is blocked instead of resent. A manual Retry makes a new reservation under a new call ID.
- **Exchange rate**: npm run kilatin:prices -- --idr-per-usd <your rate> converts the public IDR catalog to micro-USD with a 25% margin and a 30-day expiry. Choose a rate that covers fees and movement. Variable-price models such as jev-router are refused.

### Activation checklist

1. In the Kilatin dashboard, turn off automatic top-up and fund a dedicated account with no more than you are willing to lose.
2. Create a key for this installation only. Put it in the worker's secret store, never in the web process, source or logs.
3. Generate KILATIN_PRICES with your own exchange rate and set KILATIN_MODEL to a fixed-price model.
4. Run npm run kilatin:check. It lists models with your key and sends no completion.
5. Set KILATIN_ENABLED=1, restart the worker and send one short Expert task. Compare the reserved amount, the Kilatin usage page and the invoice before relying on KILATIN_SETTLE=reported.
6. Allow worker egress to api.kilatin.store:443 only. To close the gateway again, unset KILATIN_ENABLED or KILATIN_API_KEY and restart the worker.

Still unverified: Kilatin's real response format beyond the OpenAI-compatible error shape seen without a key, whether max_tokens is enforced, fallback billing, and invoice timing. No paid request was sent while building this.

### Owner form (Settings › AI Kilatin)

The owner can also configure the gateway on the website under Settings › AI Kilatin, without editing files on the server.
- **Settings:** a switch, the API key, a fixed-price chat model from Kilatin's public catalog, the exchange rate in rupiah per US dollar and the settlement policy.
- **Prices:** on save, the server fetches the public catalog and converts the model's IDR prices to micro-USD with a 25% margin, valid for 30 days. Save again to refresh them. Variable-price models are rejected.
- **The key:** stored in PostgreSQL (`runtime` row `gateway-config`) and never returned to the browser. Only its last four characters are shown. Leaving the field empty keeps the saved key.
- **Worker:** it reads this row before every model call and publishes its status every 30 seconds.
- **Precedence:** if `KILATIN_API_KEY` or `KILATIN_ENABLED` is set in the worker environment, the environment wins and the form is ignored.

## Policy · 1.1.0

- **Development spend so far: US$0.** No request was sent to a Kilatin model. Tests use a fake server.
- **Limits:** per task (default US$0.25), per day (owner's choice), and US$5 per month. The day limit counts reservations made since 00:00 UTC (07:00 WIB).
- **Routing:** a request is "hard" in Expert mode, over 1,500 characters, with an attachment over 6,000, for the Developer, or when it asks for analysis and similar work. Hard requests use the second model if one is chosen.
- **Backup:** at most one extra attempt, after a server error, timeout, 404, 408 or 429. The failed attempt keeps its full hold, because it may still be billed. Budget for two attempts.
- **Rest:** three failures in a row pause a model for five minutes.
- **Estimate:** the composer shows the most a request can cost. The real charge is usually lower.
- Image and video models stay closed. Never sell unlimited use.
- **Holds:** a hold never expires. The owner closes it on the Usage page by entering what Kilatin charged for the chosen calls. The total is spread over them, cannot exceed what was reserved, counts in the current month and is written to the activity log. It cannot be undone.
