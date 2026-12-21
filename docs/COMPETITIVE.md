# Devanira against Dots and Muse · 21 Dec 2026

OpenAI Dots (29 Sep 2026) and Meta Muse (8 Sep 2026) are always-on personal agents. Each runs on its own cloud computer and browser, connects to many apps and keeps working after the app closes. Sources: [Axios](https://axios.com/2026/09/29/openai-dots-ai-assistant-devday), [MacRumors](https://www.macrumors.com/2026/09/29/openai-launches-dots/), [Tom's Guide](https://www.tomsguide.com/ai/meta-muse-vs-chatgpt-dots-i-compared-the-new-ai-agents-and-theyre-not-as-similar-as-they-look). Their claims were not tested here.

Devanira competes on privacy, a hard spending ceiling and owner control. It runs on the owner's own host, has no ambient network access and cannot spend money without a verified reservation.

| Capability | Dots and Muse | Devanira today | Next step |
|---|---|---|---|
| Works while you are away | Yes, persistent cloud agent | **Recurring routines**: daily, weekdays or weekly, kept at local wall-clock time across DST. One task per occurrence. Missed occurrences are skipped. | Notifications on mobile and watch |
| Proactive check-in | Yes | **Daily brief**: tasks needing review, work in progress, results from the last 24 hours, next 7 days of routines, personal memory and budget. Read-only, no network, $0. Home shows a **Today** panel. | Push delivery of the brief |
| Natural-language reasoning | Frontier models | Off. Deterministic local tools only. | Enable the metered gateway after the gates in COST-REPORT.md |
| App connectors | Slack, Teams, email, thousands of apps | None | Read-only connectors behind per-connector approval |
| Browser and computer use | Yes | None by design | Isolated sandbox with per-action approval |
| Spending control | Subscription tiers | Hard $5 monthly ceiling with per-call reservations | Keep |
| Data location | Vendor cloud | Owner's PostgreSQL | Keep |

## Decision needed from the owner

Devanira cannot match Dots or Muse on general reasoning without a language model. Enabling one requires spending approval, a dedicated account without automatic top-up and the verification steps in COST-REPORT.md. Until then, routines and the brief use only local data.
