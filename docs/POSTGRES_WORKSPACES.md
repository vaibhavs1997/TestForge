# Phase 2.2 PostgreSQL workspace upgrade

This optional offline upgrade moves the application from registry version 1 to 2.
JSON and SQLite installations retain their existing behavior. Direct SQLite import
is unsupported.

## Upgrade

1. Complete the [registry migration](POSTGRES_PROJECTS.md). Retain its volume
   binding, original registry file and database configuration. Rehearse on a copy.
2. Stop the backend and workers. Back up the database and entire volume together.
   Preserve the secret-store key separately. Allow space for the data and transaction log.
3. Use the migration role with schema creation rights and permission to update
   the registry. From the repository root run the following commands in order.
   Review the validation count before applying.

```sh
npm run build:backend
npm run workspaces:migrate --workspace backend
npm run workspaces:migrate --workspace backend -- --apply
```

Validation imports into a transaction and rolls it back. Apply creates the tables,
checks the count and updates the registry in one commit. Repeating the command
on version 2 skips import. On failure check for locks, symlinks, unexpected JSON
files, malformed arrays, orphaned project or dataset IDs and legacy AI provider
keys. Resolve issues at the source and validate again. Keep credentials in the
secret store. Validation checks storage structure and ownership, not every domain field.

4. Grant the runtime role SELECT, INSERT, UPDATE and DELETE on
   `testforge.workspace_records` and `testforge.workspace_entities` in addition
   to its registry grants. Start one backend with `PERSISTENCE_DRIVER=postgres`.
   Verify `/ready`, open an existing project and confirm a test edit survives restart.
   Keep verified TLS enabled in staging and production.

## Data and recovery

Workspace records include APIs, environments, knowledge, test data, requirements,
analysis, strategies, designs, plans, execution profiles and runs, suites,
assertions, schedules, reports, pipelines, webhooks and provider configuration.
Plugins, prompts, notifications, entity versions and dataset relationships persist
from activation onward. Previously memory-only state cannot be recovered after exit.
Deleting a project cascades to its PostgreSQL workspace rows.

The original workspace files remain on disk and receive no further workspace updates.
For rollback stop all processes and restore a matching database, volume and application
release. Reconcile any writes since the backup before reopening access. Switching
drivers alone would expose stale data.

Keep the persistent volume for secrets, jobs, scheduler leases, audit logs and runtime
test-case history. Repository calls are transactional. Multi-call workflows may span
transactions. Some operations still load whole collections and workspace writers
serialize across projects. Benchmark large imports and concurrent writes before
increasing load. This release still requires a single backend.

For durable PostgreSQL jobs and leases, continue with the [version 3 upgrade](POSTGRES_JOBS.md).
