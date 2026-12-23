#!/bin/sh
# First start only. The application signs in as a role that owns nothing, so
# PostgreSQL itself keeps the workspaces apart.
set -e
psql -v ON_ERROR_STOP=1 -U postgres -d prospectra -v pw="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE prospectra_app LOGIN PASSWORD :'pw' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
SQL
