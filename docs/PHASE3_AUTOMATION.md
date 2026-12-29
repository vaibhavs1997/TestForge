# Phase 3 advanced test automation

Open **Execution → Automation** in a project to design workflows, generate
synthetic dataset rows, configure mock routes and inspect recorded history.

## Workflows

Add ready execution plans in order. Place each plan's prerequisites earlier.
A step can bind a previous response field to a request body or query parameter.
Use paths such as `$.id`, `$.items[0].id`, `body.parentId` and
`queryParams.parentId`. Query bindings require scalar values. A missing binding
blocks the step. A condition can compare a response field or `$status` with a
value, or check that it exists. Unmatched steps are recorded as skipped.
Supported statuses include Passed, Failed, Blocked and Skipped. A workflow
continues after failures and retains the normal execution safety checks.
Saving or running a workflow never changes its underlying plans.

## Synthetic data

Choose a dataset, count and seed, then preview or save. Supported column types
include text, numbers, boolean, email, phone, UUID, date, date-time and JSON.
Column rules may specify choices, integer bounds or a parent dataset column.
For example, `{"parentId":{"reference":{"datasetId":"ID","column":"id"}}}`.
References must belong to the same project. Unique values are checked against
existing rows and the generated batch. Change the seed to generate a new batch.
A batch is limited to 500 rows.

## Mock routes

Create a method, path such as `/users/:id`, status and JSON response. Call
`/api/projects/PROJECT/automation/mock/users/123` with the project's normal
authentication. Static paths take precedence over parameter paths. Routes
serve configured fixtures and never forward requests to external addresses.

## History

Terminal runs created after this feature is enabled receive a redacted,
write-once application-level evidence record with a SHA-256 digest. The
history view verifies the digest on read. Deleting a run leaves its evidence
record in place. Existing historical runs are not backfilled. Storage
administrators can alter files or database records and recompute hashes.
Regulated retention requires separately controlled, immutable external storage.
Project deletion and backup retention follow the deployment's storage policy.

## Contract impact and flaky detection

POST `/api/projects/:projectId/services/:serviceId/contract-impact` with
`{"contract": {...}}` to compare a candidate OpenAPI contract. The response
includes affected operations and plans. Contract imports also return automatic transitive plan
impact analysis for material changes. External references are not fetched.
GET `/api/projects/:projectId/execution-insights/flaky` identifies mixed
outcomes across at least three terminal runs. Changes in the tested system
can also produce mixed outcomes.

## CI

Set `TESTFORGE_URL` and `TESTFORGE_TOKEN` through your CI secret store.

```sh
node scripts/testforge.mjs run --project PROJECT --suite SUITE --report junit --output report.xml
node scripts/testforge.mjs run --project PROJECT --workflow WORKFLOW --report junit --output report.xml
```

Exit codes are 0 for passing runs, 1 for failed runs and 2 for configuration or
API errors. Use HTTPS outside loopback. A GitHub composite action is available
at `.github/actions/testforge`. GitLab, Jenkins and Azure examples are in
`docs/ci`. Publish the JUnit file using your CI system's test reporting step.
