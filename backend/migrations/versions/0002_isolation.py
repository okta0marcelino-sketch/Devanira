"""Tenant isolation, append-only logs and the application role's rights

The application connects as `prospectra_app`, which owns nothing. A new table
with tenant_id must get the same policy in its own migration; a test checks it.
"""

from alembic import op


revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

SHARED = ("industry_taxonomy", "suppression_list")
APPEND_ONLY = ("audit_logs", "credit_ledger")
OWNED = """
abuse_cases agent_configs agent_runs agent_tasks approvals approved_claims audit_logs audits
budget_limits business_contacts businesses campaign_leads campaigns companies company_sources
contact_permissions credit_ledger customers dead_letter_jobs deletion_requests drafts
email_accounts email_events entitlements followup_tasks industry_taxonomy invitations
lead_scores meetings memberships messages notes notifications opportunities outbox
policy_decisions products proposals reports revenue_records schedules store_transactions
subscriptions suppression_list tasks technology_signals usage_logs
""".split()


def upgrade() -> None:
    op.execute("""
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='prospectra_app') THEN
        CREATE ROLE prospectra_app NOLOGIN NOBYPASSRLS;
      END IF;
    END $$;
    CREATE FUNCTION app_tenant() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('app.tenant', true), '')::uuid $$;
    CREATE FUNCTION app_system() RETURNS boolean LANGUAGE sql STABLE AS
      $$ SELECT coalesce(current_setting('app.system', true), '') = 'on' $$;
    """)
    for t in OWNED:
        read = "tenant_id = app_tenant()" + (" OR tenant_id IS NULL" if t in SHARED else "")
        op.execute(f"""
        ALTER TABLE {t} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE {t} FORCE ROW LEVEL SECURITY;
        CREATE POLICY tenant_read ON {t} FOR SELECT USING (app_system() OR {read});
        CREATE POLICY tenant_insert ON {t} FOR INSERT WITH CHECK (app_system() OR tenant_id = app_tenant());
        CREATE POLICY tenant_update ON {t} FOR UPDATE USING (app_system() OR tenant_id = app_tenant())
          WITH CHECK (app_system() OR tenant_id = app_tenant());
        CREATE POLICY tenant_delete ON {t} FOR DELETE USING (app_system() OR tenant_id = app_tenant());
        """)
    op.execute("""
    ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
    ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
    CREATE POLICY tenant_all ON workspaces USING (app_system() OR id = app_tenant())
      WITH CHECK (app_system() OR id = app_tenant());
    """)
    # Shared rules are readable by all and changed only by platform code.
    for t in ("country_policies", "country_config", "plans", "platform_flags", "roles"):
        op.execute(f"""
        ALTER TABLE {t} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE {t} FORCE ROW LEVEL SECURITY;
        CREATE POLICY shared_read ON {t} FOR SELECT USING (true);
        CREATE POLICY system_write ON {t} USING (app_system()) WITH CHECK (app_system());
        """)
    op.execute("""
    CREATE FUNCTION append_only() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
    """)
    for t in APPEND_ONLY:
        op.execute(f"""
        CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON {t}
          FOR EACH ROW EXECUTE FUNCTION append_only();
        """)
    # The platform-wide AI total, without letting a workspace read other rows.
    op.execute("""
    CREATE FUNCTION platform_usage(wanted text, in_month date) RETURNS bigint
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
    DECLARE total bigint; before text := current_setting('app.system', true);
    BEGIN
      PERFORM set_config('app.system', 'on', true);
      SELECT coalesce(sum(CASE WHEN entry IN ('reserve','commit') THEN amount
                               WHEN entry = 'release' THEN -amount ELSE 0 END), 0)
        INTO total FROM credit_ledger WHERE unit = wanted AND month = in_month;
      PERFORM set_config('app.system', coalesce(before, ''), true);
      RETURN total;
    END $$;
    ALTER FUNCTION platform_usage(text, date) VOLATILE;
    GRANT USAGE ON SCHEMA public TO prospectra_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO prospectra_app;
    REVOKE UPDATE, DELETE ON audit_logs, credit_ledger FROM prospectra_app;
    REVOKE ALL ON alembic_version FROM prospectra_app;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO prospectra_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO prospectra_app;
    """)


def downgrade() -> None:
    raise NotImplementedError("Restore a backup instead: removing isolation is never safe")
