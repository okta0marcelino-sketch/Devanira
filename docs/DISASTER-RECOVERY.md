# Disaster recovery

The installer schedules `ops/backup.sh` every day at 02:15 server time into `/var/backups/devanira`. That folder is on the same server, so a lost server loses the backups too. **Copy them elsewhere, encrypted.** Nothing deletes old backups; watch disk space, and delete old copies after erasing data you must not keep.

| Goal | Proposed target | Status |
|---|---|---|
| Data loss | At most 24 hours | Depends on the daily job; not verified on the server |
| Time to restore | At most 2 hours | Not measured on a new server |

## Restore

1. Stop the services: `systemctl stop devanira-worker devanira-web`.
2. Restore into a **new** database, never over the old one:
   `createdb devanira_restore && pg_restore --exit-on-error --no-owner -d devanira_restore FILE.dump`
3. Check it: open the workspace against the new database, compare task counts, and press Settings › Data and privacy › Check.
4. Point `PGDATABASE` in `/etc/devanira/` to the new database and start the services.
5. AI calls made after the backup are missing from the restored ledger. Compare with the Kilatin bill before turning AI on again.

Practise with `PGHOST=… scripts/restore-drill.sh DATABASE`. It copies the named database into a temporary one, checks it and removes the copy.

## Other incidents

- **Bad release:** `ops/deploy.sh` goes back by itself when the health check fails. 1.0.0 also runs on the 1.1.0 database.
- **Lost phone:** Settings › Security › sign the device out.
- **Lost authenticator and codes, or a leaked key:** as root, `bash ops/reset-key.sh`. It makes a new key, signs everyone out and turns two-step verification off.
- **Leaked Kilatin key:** delete it in the Kilatin dashboard first, then save a new one in Settings.
