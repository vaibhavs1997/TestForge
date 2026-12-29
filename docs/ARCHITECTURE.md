# Architecture

## Current system

TestForge is a browser application backed by an Express API. It imports API contracts and documentation, manages project-scoped test data and requirements, generates/maps test designs, executes requests, schedules suites, and produces reports.

```mermaid
flowchart LR
  Browser[React/Vite frontend] -->|HTTP /api| API[Express interfaces]
  API --> Auth[Auth middleware]
  API --> Controllers[Controllers]
  Controllers --> App[Application use cases/services]
  App --> Domain[Domain entities/contracts]
  App --> Infra[Infrastructure repositories/providers]
  Infra --> JSON[JSON files]
  Infra --> SQLite[SQLite]
  Infra --> Mongo[MongoDB auth]
  Infra --> PG[(PostgreSQL + pgvector, optional RAG)]
  Infra --> Projects[(PostgreSQL project registry, opt-in)]
  App --> Worker[Scheduler + durable job worker]
  Worker --> App
  App --> External[Validated external APIs / AI / Jira / SMTP]
```

## Repository layout

- `frontend/src/app`, `routes`, `modules`, `components`, `layouts`, `services`, `hooks`, `store`, `utils`: UI bootstrap, feature modules, shared UI, API access, client state, and helpers.
- `backend/src/interfaces`: Express route registration, controllers, middleware, and DTO boundaries.
- `backend/src/application`: use cases, orchestration, dependency container, execution, RAG, and services.
- `backend/src/domain`: entities, value/validation rules, repository contracts, and provider-neutral types.
- `backend/src/infrastructure`: JSON/SQLite/in-memory repositories, auth/Mongo, logging, security, database, embeddings, and external adapters.
- `e2e`: Playwright production-artifact tests and a local fixture API server.
- `docs`, `.github/workflows`, and Docker Compose files document deployment and CI.

## Request and frontend flow

`frontend/src/app/main.tsx` mounts `App` in `React.StrictMode`, imports `styles/index.css`, and `App.tsx` installs `QueryClientProvider`, `BrowserRouter`, auth bootstrap, and routes. Axios/API service modules call `/api`; TanStack Query owns server cache and Zustand owns selected project, auth, theme, notifications, and execution state. A user change clears the Query cache.

The backend loads the root `.env`, validates configuration, installs CORS/security headers, optional rate limiting, JSON parsing, metrics, auth, project authorization, then registers feature routes and final 404/error handlers. Most API routes are mounted under `/api`; `/health`, `/ready`/`/readiness`, and `/metrics` are process endpoints.

## Backend boundaries

The normal dependency direction is:

```text
HTTP route -> controller/interface -> application service/use case -> domain contract/entity -> infrastructure adapter -> storage/provider
```

`backend/src/application/ApplicationContainer.ts` composes modules. Routes should remain thin; business rules belong in application/domain code, and persistence/provider details belong in infrastructure. AI code uses provider-neutral application contracts such as `ChatModelProvider`, `StructuredAiGenerator`, `AiModelResolver`, and `AiInvocationPolicy`; embeddings are a separate `EmbeddingProvider` path.

## Persistence and runtime execution

The default repository set is file-based JSON under `backend/data`, with per-file locking. Selected modules use SQLite (`DB_PATH`), and some services are in-memory. MongoDB is used for enterprise user accounts when `MONGODB_URI` is configured. Optional RAG uses `RAG_DATABASE_URL` PostgreSQL with pgvector migrations and optional Ollama embeddings; it is separate from primary application persistence.

The opt-in `postgres` driver uses a [project registry](POSTGRES_PROJECTS.md)
at version 1. [Version 2](POSTGRES_WORKSPACES.md) adds ordered JSONB workspace
records and persistent entities. Each repository call reuses the active transaction
for nested operations. Writers acquire a shared advisory lock key to serialize
read-modify-write operations. The registry and RAG pools are independent.
Project deletion cascades to workspace records and retires the identifier.

The scheduler and durable job worker start during bootstrap. The activity stream hub is also process-local. Jobs, scheduler leases, audit records, and local secrets depend on the persistent application data volume in the documented single-node topology. Graceful shutdown stops these services and closes Mongo/Postgres connections.

Production/staging currently support an explicitly single-node JSON deployment (`TESTFORGE_ALLOW_SINGLE_NODE_JSON=true`). Distributed mode and replica counts other than one are rejected for every driver and the current JSON repository set is not a multi-instance architecture; database-backed repositories/job/lease adapters are required before HA.

## Auth and authorization

`authenticate` accepts a constant-time compared `x-api-key` or a verified JWT bearer token. JWTs must provide `sub` and either a `projects` scope (`string[]` or `*`) or `tenantId`. Project routes use `authorizeProject`, which checks token scope and then owner lookup (tenant labels do not establish membership). Global operations such as backups and metrics use `assertGlobalAccess`. Enterprise login is MongoDB-backed and issues JWT sessions. Local auth-disabled development is an intentional compatibility path; deployment config requires auth.

## External integrations

The backend contains adapters for API execution, Jira, SMTP, AI providers, Ollama embeddings, MongoDB, and PostgreSQL. Server-side outbound execution passes through `OutboundNetworkPolicy`; environment policies may allow explicit hosts/ports and development loopback/private access. The frontend also performs direct API-test requests from the browser for the API workspace. Webhooks, plugins, imports, backups, and reports are separate interfaces registered from `backend/src/index.ts`.

## Transitional/legacy paths

- JSON/file persistence is current and intentionally single-node, while SQLite and optional RAG are partial/selected subsystems rather than one uniform database architecture.
- The legacy environment page redirects to the API workspace; environment management remains part of API execution.
- Local development may run without authentication; staging/production must not.

## P0 execution and persistence guarantees

JSON writes hold an exclusive file lock and replace the destination using a flushed temporary file. Lock failures, invalid JSON, and updater exceptions propagate; there is no unlocked fallback or reset to empty data. Repository read-modify-write operations must use `updateJsonArray` to make the entire mutation atomic; separate reads and writes are not transactions.

Execution profile settings live in an AsyncLocalStorage context per public execution call. Worker slots are reserved before asynchronous job claims, and shutdown drains active jobs. Failed, blocked, skipped, or empty runs finish as Failed; ContinueOnFailure controls whether later steps execute, not whether failures disappear. Report evidence preserves structural arrays while applying payload limits to bodies, and verdicts reflect failed validations and incomplete runs.

AI provider configuration stores encrypted secret references. Startup migrates old credentials before starting workers and serving requests. Recoverable raw backups are distinct from redacted exports; restore is staged and offline-only. See SECURITY.md for key recovery and commands.

Report generation version 1.1.0 recalculates cached legacy reports when Generate Report is requested, retaining their report ID. Regenerate historical reports to apply corrected verdict rules.

PostgreSQL registry version 3 adds [durable jobs and scheduler leases](POSTGRES_JOBS.md). The single-node deployment restriction remains in effect.

Phase 2.4 adds an optional [dedicated execution worker](EXECUTION_WORKER.md). The API retains scheduling. Shared-volume locks limit this topology to one API and one worker.

Phase 2 operational controls are documented in [Permissions, monitoring, audit and backup](PHASE2_OPERATIONS.md).


## Automation

Project-scoped workflows use the existing execution engine and safety checks. Synthetic rows use existing dataset repositories. Mock routes serve stored responses without network forwarding. Terminal evidence is recorded in the execution history collection. See [Phase 3 automation](PHASE3_AUTOMATION.md).


## Quality intelligence

The quality workspace uses project-scoped records for evaluation datasets, comparison runs and review decisions. Grounded answers reuse the optional knowledge retrieval service. See [Phase 4 AI quality intelligence](PHASE4_AI.md).


## Frontend performance

Workspaces and major subpages load on demand. Project mapping summaries are
batched, and dataset row pages are filtered within the authorized project.
See [Phase 5 performance](PHASE5_PERFORMANCE.md) for budgets and limitations.

## Phase 9 AI workbench

The quality workbench stores proposals, routing policies and usage records in
the existing project-scoped workspace collections. The application governance
layer meters configured provider generation through the shared provider
manager. Proposal application writes draft designs and records test case
versions. The version store remains file-backed and requires shared durable
storage for multi-host deployments. See [Phase 9](PHASE9_AI.md) for recovery
and deployment limits.

## Phase 10 shared test history

An asynchronous history boundary can use PostgreSQL workspace snapshots per project. The legacy file-backed mode remains available until an explicit offline migration and activation. See [Phase 10](PHASE10_DURABILITY.md) for storage and rollback constraints.


### Shared runtime durability

Phase 10 adds opt-in PostgreSQL secret storage, execution evidence and
project-scoped test history locks. Audit events use the existing PostgreSQL
adapter. The legacy workspace writer lock remains for collection replacement.
See [Phase 10 durability](PHASE10_DURABILITY.md) for migration and topology limits.


### Deployment verification

The Phase 11 preflight is a separate read-only CLI. It checks the configured
runtime role, PostgreSQL schemas and volume binding. It never enables
distributed operation. See [Phase 11](PHASE11_DEPLOYMENT_VERIFICATION.md).


Phase 11 adds isolated volume restoration, disposable recovery drills and
workspace lock benchmarks. Operator-supplied topology evidence cannot
override the runtime guard. See [Phase 11](PHASE11_DEPLOYMENT_VERIFICATION.md).


### Phase 12 diagnostics

HTTP instrumentation feeds fixed-size, process-local minute buckets.
The global administrative API exposes aggregate diagnostics without request
identifiers. See [Phase 12](PHASE12_OBSERVABILITY.md).
