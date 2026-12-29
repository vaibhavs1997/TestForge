# Phase 11 deployment verification

Phase 11 provides operational verification tools after the shared runtime work
in Phase 10. Multi-replica execution remains disabled.

## 11.1 Read-only deployment preflight

Build and run with the intended runtime environment, database role and bound
application volume. The command loads the backend environment file. Use
staging credentials for rehearsals. Checks execute read-only queries and
inspect the local registry binding. They do not apply migrations.

```sh
npm run build:backend
npm run deployment:preflight --workspace backend -- --single
npm run --silent deployment:preflight --workspace backend -- --single --json
npm run --silent deployment:preflight --workspace backend -- --multi --json
```

Exit 0 means the single-backend shared-storage profile passed the checks.
Exit 1 means the profile is blocked. Invalid arguments exit 2. Reports omit
database URLs, keys and raw driver errors. The multi-replica target always
reports blocked because runtime storage locks and configuration enforce one
backend.

The preflight checks runtime configuration, HTTPS origins, shared store flags,
rate limiting, database connection, volume binding, registry version, runtime
table privileges, required columns, migration markers and secret-key
compatibility. It expects the Phase 10 shared profile and Phase 8 rate-limit
schema. Enabled worker heartbeats are checked too. See
[Phase 10](PHASE10_DURABILITY.md) and [Phase 8](PHASE8_SCALABILITY.md).

A ready result covers these checks only. It cannot establish that backups
restore successfully, hosts share the correct volume, or external integrations
recover safely. It does not exercise writes or prove running services use
identical settings.

## 11.2 Isolated volume restore rehearsal

```sh
npm run --silent recovery:rehearse --workspace backend -- <absolute-backup-directory> <backup-id>
```

The command restores a raw-v2 backup into a new temporary directory, verifies
the manifest and checks restored project and dataset ownership. It removes
the temporary copy when finished. The original backup and live data remain
untouched. The backup directory must already exist. Treat restored data as
sensitive and use a protected temporary filesystem.

This verifies the volume snapshot only. PostgreSQL and MongoDB require
separate coordinated database backups and isolated restores. A passing volume
drill does not certify database restoration or consistency between snapshots.

## 11.3 Disposable PostgreSQL recovery drill

```sh
npm run drill:postgres
```

Requires Docker and a disposable PostgreSQL container. The smoke harness
checks migration rollback, transaction loss, independent process contention,
job lease recovery after a worker is killed, stale-worker fencing, scheduler
lease fencing and project isolation. It takes a logical PostgreSQL dump of
the disposable database, restores it into a second disposable database and
compares counts, ownership and secret decryption. It also exercises the benchmark and
preflight against the temporary database. On success the drill emits a JSON
summary with scope `disposable-postgres` and topology `single-host`.
To capture just the summary after building, run
`node scripts/postgres-smoke.mjs --recovery-drill`.

This is a single-host process drill. Repeat preflight on each intended host
and independently verify shared database identity, volume binding, clock
behavior, network partitions and external side-effect idempotency before
considering any topology change.

## 11.4 Workspace write benchmark

Use a migrated, disposable PostgreSQL database with a development or test
environment. Set `TESTFORGE_BENCHMARK_DATABASE_URL` through the environment
and keep it separate from the application database URL.

```sh
npm run --silent benchmark:workspace --workspace backend -- --confirm-disposable
```

Optional `BENCHMARK_REQUESTS` (1–1000), `BENCHMARK_CONCURRENCY` (1–5) and
`BENCHMARK_RECORDS` (1–1000) control the workload. Synthetic projects and
workspace records are written inside transactions that always roll back.
The report compares global and project advisory locks across independent
synthetic projects using p50, p95 and elapsed time. It does not change
production locking. Legacy collection replacement still requires the global
lock. Benchmark representative workloads and inspect database contention
before changing that behavior.

## 11.5 Topology evidence review

Collect single-node preflight JSON from each intended host, the disposable
recovery summary and the workspace benchmark JSON. Assemble an evidence
file with this structure

```json
{
  "nodes": [
    { "nodeId": "host-a", "preflight": {} },
    { "nodeId": "host-b", "preflight": {} }
  ],
  "recovery": {},
  "benchmark": {}
}
```

Replace the empty objects with the corresponding reports, then run

```sh
npm run --silent topology:evaluate --workspace backend -- <evidence-json-file>
```

The report identifies missing evidence, duplicate node IDs, failed
preflights and mismatched registry binding fingerprints. The fingerprint
hashes the volume ID and source registry hash. Cloned databases can share
that fingerprint. Node IDs and reports are operator supplied. They do not
authenticate host identity or prove that hosts share the same database.
The command exits 1 for a blocked topology and 2 for invalid input.

Multi-replica deployment remains blocked. The runtime configuration and
storage locks enforce a single backend, legacy workspace writes serialize
globally, and external side effects require fencing or idempotency. A
cross-host partition and recovery exercise plus an explicit topology design
review are required before changing those controls. No evidence file can
override the guard.
