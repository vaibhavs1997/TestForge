# Phase 2 permissions, monitoring, audit and backup

## Permissions

Project teams accept an optional `permissions` array. It restricts the
permissions allowed by the role and must include `project:read`.
Available permissions are `project:read`, `project:write`, `execution:run`,
`team:manage` and `project:delete`. Omitting the array uses the role defaults.
Multiple team memberships combine their allowed permissions. Owners and
explicit signed project scopes retain their existing access. Team changes
produce audit events.

## Monitoring

The authenticated `/metrics` endpoint exposes Prometheus counters, gauges
and cumulative latency histograms. Request labels use route templates to avoid
recording resource IDs. PostgreSQL job status counts are available on the API
metrics endpoint. Process-local worker counters are not aggregated there.
Scrape each service with appropriate access controls. Readiness checks verify
configured database connectivity.

## PostgreSQL audit

Stop the API and worker and back up the database and volume together. With
PostgreSQL configured, run

```sh
npm run audit:migrate --workspace backend
npm run audit:migrate --workspace backend -- --apply
```

The first command validates and rolls back. Set `TESTFORGE_POSTGRES_AUDIT=true`
on both processes after migration. Grant the runtime role SELECT and INSERT on
`testforge.audit_events`. The adapter disallows deletion and retains events
after project deletion. Restrict database privileges separately to prevent
updates and deletes by other roles. File audit remains the default.

## Encrypted volume backups

Stop both processes. Set `TESTFORGE_BACKUP_KEY` to a securely generated base64
encoding of 32 random bytes. Keep the key in a separate secret manager.
Use the same key for restore.

```sh
npm run backup:encrypted --workspace backend -- create /secure/path/volume.tfb
npm run backup:encrypted --workspace backend -- restore /secure/path/volume.tfb
```

Archives use AES-256-GCM with a random nonce. The command authenticates the
archive before staging a restore. The encrypted command limits source data to
256 MiB and creates a temporary plaintext snapshot on the local machine.
Protect the temporary filesystem. Existing backup commands remain available
and produce plaintext snapshots. These archives cover the application volume
only. Back up PostgreSQL and MongoDB separately, coordinate snapshots while
offline and rehearse recovery before use. The restore retains the previous
volume for rollback. A lost backup key makes the archive unrecoverable.
