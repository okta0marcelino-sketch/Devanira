# Security

| Risk | Protection | Test |
| --- | --- | --- |
| One customer reads another's data | Row level security, a role without table rights, composite keys | `test_isolation.py` |
| Requests to internal systems (SSRF, rebinding) | One fetcher, private addresses refused, connects to the address it checked | `test_security.py` |
| Instructions hidden in a website | Pages are data; policy uses no model; AI text with new claims is thrown away | `test_security.py` |
| Forged webhooks | Signature, age and single use | `test_business.py` |
| Stolen password | Argon2, limits on guessing, sessions can be ended, reset ends all sessions | `test_security.py` |
| Script injection | Nonce-based content policy, no inline script or style | browser test |
| Request forgery | SameSite cookie and an Origin check | `test_security.py` |
| Lost phone | Token encrypted with a hardware-backed key, no cloud backup, session can be ended | native tests cover the store's rules, not the hardware |
| Lost watch | Its token can only read a summary and stop | `test_security.py` |
| Leaked database copy | Email passwords encrypted with `PROSPECTRA_DATA_KEY`, tokens stored as hashes | `test_security.py` |

Containers run without root and extra rights, with read-only file systems, and only on
`127.0.0.1`. Error answers never repeat what was typed.

**Known gaps**

- No second factor. Do this before a public launch.
- No outside penetration test.
- Limits on guessing live in Redis. While Redis is down each API process counts for itself.
- Android stores tokens safely, but there is no certificate pinning.

Report a problem privately to the repository owner, not in a public issue.
