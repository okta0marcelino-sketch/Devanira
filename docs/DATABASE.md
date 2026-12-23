# Database

PostgreSQL 16, 59 tables, defined in `backend/app/models.py` and changed only through
Alembic (`backend/migrations`). A test fails when models and migrations disagree.

| Area | Tables |
| --- | --- |
| People | users, sessions, account_tokens, devices, workspaces, memberships, invitations, roles |
| Business | businesses, products, approved_claims, industry_taxonomy, country_config, country_policies |
| Research | agent_configs, schedules, agent_runs, agent_tasks, outbox, dead_letter_jobs, companies, company_sources, audits, technology_signals, business_contacts, contact_permissions, lead_scores |
| Outreach | campaigns, campaign_leads, drafts, approvals, policy_decisions, email_accounts, messages, email_events, suppression_list, followup_tasks |
| Sales | opportunities, meetings, proposals, customers, revenue_records, notes, tasks, notifications, reports |
| Money | plans, subscriptions, entitlements, store_transactions, budget_limits, credit_ledger, usage_logs |
| Platform | platform_flags, audit_logs, webhook_events, idempotent_replies, abuse_cases, deletion_requests |

**Rules the database keeps itself**

- Row level security on every table with a `tenant_id`, forced for all roles.
- `audit_logs` and `credit_ledger` accept inserts only.
- One message per approval, one task per key, one webhook event per provider id.
- A confirmed or observed finding needs a source.

Migrations add and do not remove, so the previous version still works during a rollback.
Deleting a workspace waits seven days, then erases its rows.
