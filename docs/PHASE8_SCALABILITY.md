# Phase 8 scalability

## Implemented

- PostgreSQL dataset pages push filtering, sorting, counts and limits into SQL
  for ASCII strings, booleans and null values. Complex, numeric and non-ASCII
  values fall back to the existing in-memory path to preserve coercion.
- String sorting uses UTF-8 byte order consistently in both storage paths.
  This changes the ordering of some values compared with locale-based sorting.
- Duplicate checks use scoped SQL. Dataset inserts, updates, deletion and
  reservation write individual records inside the existing workspace transaction.
- Optional PostgreSQL shared rate limits use atomic upserts and hashed keys.
- Optional worker heartbeats expose aggregate live-worker gauges on the
  authenticated metrics endpoint.

## Deployment

Apply docs/ci/phase8-rate-limits.sql using the migration role. Grant the runtime
role SELECT, INSERT, UPDATE and DELETE on the new tables. Enable
TESTFORGE_SHARED_RATE_LIMIT=true on API processes and
TESTFORGE_WORKER_HEARTBEATS=true on API and worker processes. The shared limiter
fails closed when storage is unavailable. Periodically delete expired rate-limit
rows and stale heartbeat records using the database maintenance role.

An optional row paging index can be created outside a transaction

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS workspace_dataset_row_page
ON testforge.workspace_records (
  project_id, (payload->>'datasetId'),
  ((payload->>'createdAt')::double precision), (payload->>'id') COLLATE "C"
) WHERE collection = 'test-data/rows';
```

Build the backend and run the read-only benchmark against a staging database

```sh
npm run build:backend
node scripts/benchmark-postgres-rows.mjs PROJECT DATASET
```

Set TESTFORGE_PROJECT_DATABASE_URL in the environment. Use verified TLS for
deployment databases. Inspect EXPLAIN (ANALYZE, BUFFERS) on representative data.

## Remaining constraints

The existing workspace writer lock still serializes writes. Other collections
continue to use whole-list operations. Multi-host operation remains disabled
because secrets, runtime history and storage locks still depend on a shared
local volume. Shared rate limiting and heartbeats do not remove that constraint.
A full distributed rollout requires a shared secret store, durable event and
history storage, revised locking and multi-host failure tests. PostgreSQL
integration and load testing require a configured database.
