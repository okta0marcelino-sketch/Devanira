# Billing

Three doors lead to one entitlement: Stripe on the web, App Store and Google Play. The server
verifies every purchase itself; a client's word is never enough. A subscription belongs to one
workspace, renewals extend it, refunds and expiry end it, and a repeated event changes nothing.

**Status.** The adapters are tested with signed test data. No account is connected, no price
exists at a provider and no real payment was ever made. Until keys are set the screens say that
online payment is not connected, and the platform owner can assign a plan in Admin.

**To connect Stripe**

1. Create products and prices, and store each price id with its plan:
   `update plans set store_products = '{"stripe": ["price_…"]}' where code = 'starter';`
   (`docker exec -it prospectra-db-1 psql -U postgres prospectra`).
2. Set `PROSPECTRA_STRIPE_KEY` and `PROSPECTRA_STRIPE_WEBHOOK_SECRET`.
3. Point a webhook at `https://DOMAIN/v1/webhooks/stripe`.
4. Buy, renew, refund and cancel in Stripe's test mode first.

**Cost control.** Research and AI cost are reserved before work and settled after it, under a lock.
Work that would pass a limit waits; there is never an extra charge. The platform has its own
monthly limit across all workspaces.
