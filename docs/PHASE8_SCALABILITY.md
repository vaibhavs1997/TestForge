# Phase 8 scalability

## 8.1 PostgreSQL default row pagination

For PostgreSQL workspace storage, paginated dataset requests ordered by creation
time now select the requested page and count in SQL. Project and dataset filters
are applied in the query. JSON storage and legacy unpaginated requests retain
their existing behavior. Search and custom value sorting still use the
in-memory implementation to preserve its comparison semantics.

For larger PostgreSQL installations, the database administrator can add the
following index using a separate connection outside a transaction. Review the
query plan and disk capacity first.

```sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS workspace_dataset_row_page
ON testforge.workspace_records (
  project_id, (payload->>'datasetId'),
  ((payload->>'createdAt')::double precision), (payload->>'id') COLLATE "C"
) WHERE collection = 'test-data/rows';
```

Validate on a database copy with representative row counts and
EXPLAIN (ANALYZE, BUFFERS). The index assumes valid numeric creation timestamps.
This change leaves the existing single-node deployment constraint in place.

## Remaining

- SQL search and custom sorting with parity tests.
- Indexed uniqueness checks and other large collections.
- Measure concurrent workloads and replace whole-workspace writes.
- Evaluate distributed coordination, rate limiting and worker monitoring.
- Run PostgreSQL integration and load tests on a configured database.
