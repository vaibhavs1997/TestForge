# Testing

## Test layers

- Backend unit/integration tests live beside source as `backend/src/**/*.test.ts`, run in Node by `backend/vitest.config.ts`; they cover domain validation, middleware, repositories, security policy, use cases, and serialization.
- Frontend tests live beside source as `frontend/src/**/*.test.ts`/`.test.tsx`, run in jsdom by `frontend/vitest.config.js`; they cover utilities, shared components, and selected feature/page behavior.
- `e2e/production-golden.spec.ts` is a Playwright production-artifact gate. `e2e/fixture-api-server.mjs` provides controlled external API behavior. Playwright builds both workspaces, starts compiled backend plus Vite preview, and tests through `http://127.0.0.1:3101`.

## Commands

From the repository root:

```text
npm test
npm run test:frontend
npm run test:backend
npm run lint
npm run typecheck
npm run build:backend
npm run build:frontend
npm run test:e2e
npm run test:e2e:ui
```

Workspace-specific coverage is `npm run test:coverage --workspace frontend` or `npm run test:coverage --workspace backend`. Backend thresholds are 60% statements, 50% branches, 70% functions, 60% lines. Frontend thresholds are 60%, 45%, 55%, 62% respectively for the explicitly included reusable-core paths. CI also runs backend compiled startup smoke, npm high-severity dependency audits, and Docker/Compose config validation.

## What to add

- Add focused backend tests for new domain rules, application use cases, repositories, middleware, auth/project isolation, egress policy, and error mappings.
- Add frontend tests for reusable UI behavior, validation, state transitions, accessibility behavior, and API mapping utilities. Use existing UI/test helpers and avoid testing implementation details.
- Add or extend Playwright coverage when a change crosses the browser/API boundary, affects production startup, execution/scheduling, imports, auth, or user-visible workflow integration.
- Security-sensitive changes need regression tests for allowed and blocked cases, including tenant/project separation and secret redaction.

## Fixtures and infrastructure

Unit tests use in-memory/mocked collaborators where appropriate. E2E uses isolated runtime files and the fixture API server; it supplies a test JWT secret, disables rate limiting, and enables only the fixture-safe local egress policy. PostgreSQL/pgvector is optional and is not the primary application test database. Do not use committed `.env` credentials or real external providers in tests.

## Completion criteria

Run relevant tests plus typecheck/lint. For cross-layer or production-affecting work run build and `npm run test:e2e`; for persistence/config changes also run the applicable Docker Compose config check. Investigate failures rather than weakening thresholds or disabling tests.

## P0 regression coverage

Regression tests cover organization-name isolation, project resource parameters and nested request references, project-bound secret resolution, provider credential migration, corrupt JSON preservation, concurrent updates, raw backup integrity and staged restore, execution profile isolation, overlapping worker ticks and shutdown draining, status regex/header/response-time assertions, large reports, and the actual script worker interpreter.

Playwright starts the compiled backend with an isolated temporary working directory shared through TESTFORGE_E2E_DATA_ROOT. It clears MongoDB and shared API-key configuration and uses explicit test credentials. Durable-job evidence reads this isolated directory. The production-preview test captures a screenshot and checks browser runtime errors. Developer project data is never an E2E fixture.

CI and container builders use Node 22, with built-in node:sqlite (minimum 22.13 on the 22.x line). The E2E launcher owns its server processes directly so Windows teardown does not depend on shell process-tree termination.

## Single-node release checks

Run `npm run preflight` after local setup. Run `npm run smoke:docker` against a
Linux Docker engine with Compose v2. It uses disposable credentials, project names,
loopback ports and a fresh data volume. It checks the SPA, anonymous denial,
authenticated project creation and retrieval after a backend restart. It cleans up
the temporary stack. The browser tests use a short-lived fixture JWT and local
API server. See [Phase 1 verification](PHASE1.md).

## PostgreSQL integration

`npm run smoke:postgres` builds the backend and starts a disposable PostgreSQL 16
container. The test uses a temporary directory, random credentials and loopback-only
ports. It checks migration rollback and retries, concurrent project allocation,
ownership preservation, scoped HTTP access, storage lock contention and readiness
during an interrupted database connection to the project table. CI runs the same
script after compiling the backend. The smoke test also checks
workspace upgrade rollback, retries, concurrent entity writes, reload and missing
table behavior. The normal Playwright run still exercises JSON. Run
`npm run test:e2e:postgres` separately for the same flows on a temporary PostgreSQL
16 database with authentication and local development TLS settings.

The PostgreSQL smoke test also exercises job deduplication, competing claims, lease ownership, retries and scheduler lease expiry. PostgreSQL browser tests use registry version 3.

The split-process PostgreSQL browser gate runs with `node e2e/run-e2e.mjs --postgres --split` after building.

The project team E2E test verifies role changes, revocation and tenant isolation.


The Phase 11 preflight has deterministic tests for missing privileges,
migration state, invalid keys, unavailable databases and blocked replica
targets. A live preflight requires the intended runtime configuration and
a migrated PostgreSQL database.


Phase 11 recovery tests cover corrupted backups, foreign ownership,
rolled-back benchmark writes and topology evidence. Run
`npm run drill:postgres` with Docker for the disposable PostgreSQL drill.
The drill exercises process loss on one host.


Phase 12 tests cover minute-bucket expiry, alert thresholds, invalid
samples and administrator access to the diagnostics endpoint.
