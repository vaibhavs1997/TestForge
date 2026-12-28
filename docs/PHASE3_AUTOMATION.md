# Phase 3 advanced test automation

## Implemented in this increment

- Compare an uploaded OpenAPI candidate with a stored service contract and
  preview affected operations and dependent execution plans.
- Identify suites or plans with mixed historical outcomes.
- Preserve approved suite snapshots and references during run updates.
- Run an approved suite through the CLI and produce a JUnit report.

## API

POST `/api/projects/:projectId/services/:serviceId/contract-impact` with
`{"contract": {...}}`. The response includes changes, affected operations and
plans, and a review flag. Comparison does not modify the stored contract.
References and some schema changes require manual review. External references
are not fetched.

GET `/api/projects/:projectId/execution-insights/flaky` returns mixed outcomes
with at least three completed or failed runs per suite or plan. This is a
heuristic that can also identify genuine changes in application behavior.

## CLI

Set `TESTFORGE_URL` and, when required, `TESTFORGE_TOKEN` in the environment.

```sh
node scripts/testforge.mjs run --project PROJECT_ID --suite SUITE_ID --report junit --output report.xml
```

Exit codes are 0 for passing runs, 1 for failing runs and 2 for configuration
or API errors. Use HTTPS outside loopback. Configure CI secrets for the token.

## Remaining work

Visual workflow editing, general conditional execution, richer request chaining,
complete synthetic data generation, mock server, packaged CI integrations and
full immutable history retention still require implementation. Existing
dependency chaining and input snapshots remain available.
