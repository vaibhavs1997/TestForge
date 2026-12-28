# Phase 2.3 durable jobs and scheduler leases

PostgreSQL registry version 3 adds durable job and scheduler lease tables.
The existing JSON and SQLite configurations continue using file-backed jobs.
Versions 1 and 2 retain their previous job storage until explicitly upgraded.

## Offline upgrade

1. Complete the [workspace upgrade](POSTGRES_WORKSPACES.md) to version 2.
2. Stop the backend and workers. Back up the database and application volume
   together, including `data/runtime/jobs.json` and the secret-store key.
3. With the migration role and the same database and volume configured, run
   the following commands from the repository root.

```sh
npm run build:backend
npm run jobs:migrate --workspace backend
npm run jobs:migrate --workspace backend -- --apply
```

Validation rolls back the import. Apply imports jobs in a transaction and
updates the registry version. Interrupted running jobs are made eligible for
recovery. Existing scheduler leases are not imported because all workers must
be stopped. Source files remain on disk and are no longer updated by version 3.
Grant the runtime role SELECT, INSERT, UPDATE and DELETE on
`testforge.durable_jobs` and `testforge.scheduler_leases`. Check readiness
and verify a scheduled suite completes after startup.

## Behavior and recovery

Workers claim jobs with row locks and SKIP LOCKED. Leases use database time.
Updates require a live lease owned by the worker. Scheduler leases are acquired
atomically and renewed during evaluation. The occurrence key suppresses
duplicate enqueues. Graceful shutdown drains scheduler evaluation and workers.

Execution can be repeated after a crash or lost lease. External side effects
require their own idempotency controls. Jobs can be recovered after lease expiry.
Restore a matching database, application volume and release to roll back.
Reconcile changes made since the backup before reopening access.

The application still enforces single-node deployment. Workspace storage,
activity streams, local secrets and other components require further work before
multiple backend replicas are supported.
