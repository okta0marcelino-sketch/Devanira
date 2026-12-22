# Private evaluation only

Configure an explicit HTTPS origin and high entropy owner key via the operator secret store. Never include keys in source, build artifacts, URLs, logs or support requests. Web sign-in exchanges the key (and a code, when two-step verification is on) for a random session token in a Secure, HttpOnly, SameSite=Strict cookie. It lasts one day; the app's lasts 90. Only an HMAC of the token is stored. Sessions can be listed and revoked in Settings. Rotate the owner key to revoke bearer access and cookies. Clear browser storage on shared computers. The unsent draft is plaintext local storage. Native keys use the platform secure storage plugin. A private evaluation bearer grants full owner access. Replace this credential with short lived scoped device sessions before beta.

Only enable DEVANIRA_LOCAL=1 while binding to 127.0.0.1 in a trusted development environment. Host header checks alone do not prove the network peer. Never forward this mode through a proxy. Keep this flag unset on published hosts. Deny framing and MIME sniffing. Enforce JSON and matching browser origins. Add gateway body, login and rate limits. Keep the signing key out of worker environments. Isolate database roles and enable row security before admitting another owner. Application queries bind an owner. The current worker and database role remain trusted across records.

Text input is UTF-8 and bounded. Office and PDF files are parsed in the browser; only their text is uploaded. HTML and SVG are escaped and downloaded as attachments with sandbox policies. Fixed filenames prevent traversal. CSV is intentionally simple and escapes common formula prefixes. Review untrusted text before opening it elsewhere. Do not add agent-controlled URL fetching, executable HTML previews, provider keys or shell tools. The worker needs no Internet egress unless the owner enables the Kilatin gateway. Then allow only api.kilatin.store on port 443. The key belongs in the worker environment only. The model has no tools and its answer is stored as a Markdown attachment. Deny network traffic outside its database connection, block metadata and private networks, run with read-only app files and a quota-limited temporary directory. Keep the container daemon socket and deployment credentials inaccessible. No external publishing, destructive infrastructure changes, arbitrary shell commands, spending or deployment are allowed by these tools.

An off-host copy of the audit log, encryption at rest for the database, backups and Kilatin key, an independent penetration test, sandbox enforcement on a real host and incident response drills are outstanding. Deleting a memory does not erase exports already created from it. Remove an agent to revoke future runs. A dispatched task must be cancelled separately. Never expose an unverified build publicly.

Push notifications carry a title, counts and a task ID only, encrypted to each device with RFC 8291. They never include task text, memory or file names. The worker sends only to HTTPS endpoints of known browser push services, without redirects, and removes subscriptions the service reports as gone. Device endpoints and keys stay on the server. Clients see the device label and push-service host only.

Native notifications go through FCM, so Google and Apple can read their title and body. That text is limited to counts. The worker signs a short-lived OAuth token with the service account and sends only to oauth2.googleapis.com and fcm.googleapis.com. It never sends to a client-supplied URL. Device tokens are stored per owner, and uninstalled apps are removed when FCM reports them as unregistered. The weekly recap card contains counts only and is meant to be shared publicly.

The worker unit allows outbound IPv4 and IPv6 so that the AI gateway, Web Push and FCM can work when the owner turns them on. The code contacts only api.kilatin.store, the listed push services, oauth2.googleapis.com and fcm.googleapis.com. Limit egress at the firewall where possible. A Kilatin key saved from the website is stored in the PostgreSQL `runtime` table and is never sent back to the browser. Anyone with database access can read it, so protect database credentials and backups accordingly.

Imported chat archives (ChatGPT, Claude, Gemini) are parsed in the browser and stored per owner in the PostgreSQL `archive` table. They are never used for training. AI requests include archive excerpts only after the owner turns on "Let staff use the archive". At most three excerpts of up to 1,500 characters each are attached as reference data, and each one is recorded as an `archive_shared` audit event that appears on the weekly privacy receipt. The full-text query is built only from letters and digits. "Delete the whole archive" removes every row for the owner.

## Two-step verification

RFC 6238 codes, each accepted once, plus eight single-use recovery codes. Ten wrong codes in 15 minutes stop further attempts. The secret is encrypted with a key derived from the workspace key. While it is on, the bare workspace key no longer opens the API, so apps from before 1.1 stop connecting. `ops/reset-key.sh` is the way back in and turns it off.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting for this repository if it is enabled. Otherwise open an issue that asks for a private contact, without details. Do not test against someone else's workspace.

## Incident steps

1. **Contain:** turn AI off in Settings, sign out all devices, or stop the services.
2. **Keep evidence:** copy the database and service logs before changing them. Run the activity log check.
3. **Replace secrets:** `ops/reset-key.sh`, a new Kilatin key, then push keys.
4. **Assess:** list what was reachable and who must be told.
5. **Recover** from a known good release and backup, then write down the cause and the test that would catch it.

These steps have not been rehearsed.
