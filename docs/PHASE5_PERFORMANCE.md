# Phase 5 frontend performance

## Implemented

- Route-level loading for API execution, requirements, test data, execution,
  knowledge, reports and their major subpages.
- Bounded lists for requirements, suites, audit logs, versions, notifications,
  plugins, AI providers and datasets.
- Scrollable table virtualization with spacer rows and accessible pagination.
- Project-scoped row search, sorting and pagination. The existing unpaginated
  row endpoint remains available when no limit is supplied.
- One project mapping-summary request replaces one request per requirement.
  Design prefetching is limited to the active or expanded requirement.
- Bundle size budget and repeatable row-processing benchmark.

## Verify

From the repository root run

```sh
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run performance:bundle
npm run benchmark:rows
```

Build the frontend before checking the bundle. The bundle check measures the
initial static JavaScript and CSS dependency graph with gzip and checks the
largest JavaScript chunks. It excludes dynamically loaded routes. Budgets are
400 KiB initial gzip and 450 KiB per JavaScript chunk. Benchmark output measures
in-memory filtering and sorting only and varies by machine.

## Limits

Row pages currently read the project workspace into memory before filtering and
sorting. This reduces response and browser rendering costs, while storage reads
still scale with workspace size. Other paginated lists use the existing full-list
API. Large deployments should add indexed database-side filtering and paging and
measure real workloads before setting latency targets.

Row search is sent as a query parameter. Configure reverse proxies and access
logs to omit query strings if search terms may contain sensitive values.
