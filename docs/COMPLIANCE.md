# Permission to contact

This describes what the software enforces. It is not legal advice, and no country has been
reviewed by a lawyer.

**Seven switches for real email.** All must be on:

1. `PROSPECTRA_OUTBOUND_LIVE=true` on the server
2. The platform owner's switch in Admin
3. A plan that includes real email
4. Legal name and postal address
5. A sender verified by a DNS record, with SPF, DKIM and DMARC
6. A current, reviewed policy for the recipient's country
7. The workspace owner types `SEND REAL EMAIL`

Turning it on is written to the log. After that each message still passes the full policy,
twice: at approval and right before it leaves.

**A country policy** states the allowed recipient types, whether recorded permission is
needed, sending hours, the legal source, the reviewer and an expiry date. Expired means
blocked. Add one in Admin after a qualified person reviewed the law.

**First campaign**

1. Fill in legal name, address, products and approved prices.
2. Try the whole path in the sandbox.
3. Have one country reviewed and record it.
4. Verify the sender. Start with a daily limit of 5–10.
5. Turn on real email. Read every draft yourself for the first weeks.

**Always**

- Addresses come only from the company's own website, and only general ones such as `info@`.
  Nothing is guessed or bought.
- Every message has the sender's identity and a link to stop. An opt-out is permanent.
- A public address is not permission. The policy decides, and unknown means no.
- robots.txt is respected; website checks only read public pages.
