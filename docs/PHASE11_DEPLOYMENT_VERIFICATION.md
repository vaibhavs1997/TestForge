# Phase 11 deployment verification

Phase 11 is proposed as the operational verification phase following the
shared runtime stores in Phase 10. It does not enable distributed execution.

## 11.1 Read-only deployment preflight

Build and run with the intended runtime environment, database role and bound
application volume. The command loads the same environment file as the backend.
Use staging credentials for rehearsals. The checks execute read-only queries
and inspect the local registry binding. They do not apply migrations.

```sh
npm run build:backend
npm run deployment:preflight --workspace backend -- --single
npm run --silent deployment:preflight --workspace backend -- --single --json
npm run --silent deployment:preflight --workspace backend -- --multi --json
```

Exit 0 means the single-backend shared-storage profile passed the checks.
Exit 1 means the profile is blocked. Invalid arguments exit 2. JSON output
contains check IDs, statuses and safe descriptions. It excludes database URLs,
keys and raw driver errors. The multi-replica target always reports blocked
because runtime storage locks and configuration still enforce one backend.

The preflight checks the runtime configuration, deployment environment,
shared store flags, rate limiting, database connection, volume binding,
registry version, runtime table privileges, required columns, migration
markers and secret-key compatibility. It expects the Phase 10 shared profile
and the Phase 8 rate-limit schema. If worker heartbeats are enabled, their
table and privileges are checked too. See [Phase 10](PHASE10_DURABILITY.md)
and [Phase 8](PHASE8_SCALABILITY.md) for offline migrations and grants.

A ready result covers these checks only. It cannot establish that backups
restore successfully, that a second host shares the correct volume, or that
external integrations recover safely. It does not exercise writes or verify
that the running services use identical settings.

## Remaining increments

- **11.2** Add an isolated backup and restore rehearsal with integrity and
  project ownership verification.
- **11.3** Exercise process loss, lease recovery and cross-host configuration
  in a disposable PostgreSQL deployment. Record operational evidence.
- **11.4** Benchmark representative workspace writes and evaluate narrower
  locking for remaining collection replacement paths.
- **11.5** Review topology and fencing requirements before enabling multiple
  replicas. Keep the existing single-backend guard until verified.
