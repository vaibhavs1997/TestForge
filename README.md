# Qualyntra

AI-powered API validation platform for creating, managing, and testing API endpoints with automated test case generation from acceptance criteria.

## Project Structure

This monorepo contains the frontend and backend for Qualyntra.

```text
TestForge/
|-- frontend/         # React + TypeScript + Vite + Tailwind CSS
|   `-- src/
|       |-- modules/              # Feature modules
|       |   |-- api-execution/    # Standalone API explorer and request runner
|       |   |-- knowledge/        # Documentation and project context
|       |   |-- test-data/        # Datasets, mappings, and runtime test data
|       |   |-- project/          # Project management
|       |   |-- requirements/     # Acceptance criteria and AI test generation
|       |   |-- settings/         # Application settings
|       |   |-- suite/            # Test suites
|       |   `-- testcase/         # Test cases
|       |-- components/           # Shared UI components
|       |-- layouts/              # Layout components
|       |-- store/                # State management
|       `-- utils/                # Utilities
|-- backend/          # Express + TypeScript
`-- package.json      # Root workspace configuration
```

## Key Features

- Project management for testing workspaces
- Standalone API workspace for importing, editing, and executing requests
- OpenAPI, Swagger, Postman, environment, and GraphQL import workflows
- Environment selection with variable substitution and base-URL resolution
- OAuth/Bearer token reuse across authenticated API requests
- Scheduled suite runs with optional automatic bearer-token API generation
- Persistent request configuration, endpoint responses, headers, cookies, and history
- Postman-style API explorer with expandable folders and endpoint names
- Test Data synchronization with API payload fields, mappings, reservations, and runtime generators
- Knowledge documentation import with tagging and API/Test Data project summaries
- Requirements import from Jira/files with AI test generation
- Knowledge-assisted endpoint mapping with deterministic fallback selection
- Test suites for positive, negative, boundary, security, and performance coverage
- Live request-body mutation for mapped test scenarios while preserving untouched fields
- HTML, JSON, CSV, and print-to-PDF report exports
- Project overview cards synchronized with APIs, Test Data, Knowledge, Requirements, Test Review, Execution, and Reports
- Knowledge documents with categories, tags, and replace/remove workflows
- Dark and light theme support

## Platform capabilities

- **Operations** — Project team permissions, monitoring, durable audit records,
  encrypted backup tooling and an optional dedicated execution worker.
  See [Phase 2 operations](docs/PHASE2_OPERATIONS.md),
  [project teams](docs/PROJECT_TEAMS.md) and [worker deployment](docs/EXECUTION_WORKER.md).
- **Automation** — Project workflows, synthetic data, mock routes, execution
  evidence, contract impact analysis and CI integration.
  See [Phase 3 automation](docs/PHASE3_AUTOMATION.md).
- **Quality intelligence** — Failure analysis, cited project knowledge answers,
  model comparisons, review decisions and release narratives under
  **Execution → Quality intelligence**. See [Phase 4 AI](docs/PHASE4_AI.md)
  for provider configuration and limitations.
- **Performance** — On-demand workspaces, paged lists and dataset rows,
  batched mapping summaries and a CI bundle budget.
  See [Phase 5 performance](docs/PHASE5_PERFORMANCE.md).

PostgreSQL upgrades are optional and require offline migration and recovery
planning. The supported deployment remains single-node.

## Tech Stack

### Frontend
- React 18 + TypeScript
- Vite
- Tailwind CSS
- React Router
- TanStack Query
- Lucide React
- Zustand

### Backend
- Express.js + TypeScript
- Clean Architecture (Domain -> Application -> Infrastructure -> Interfaces)
- Mixed persistence depending on module:
  - File-based JSON persistence with per-file locking
  - SQLite-backed repositories for selected data stores
  - Optional PostgreSQL registry, workspace storage, durable jobs and scheduler leases
  - In-memory repositories for ephemeral services
- API key / JWT authentication and project-scoped team permissions

## Engineering Standards

### Frontend
- Feature/module-based architecture with barrel exports
- Module independence and self-contained features
- Composition over inheritance
- Separation of concerns
- Single responsibility per file

### Backend
- Clean Architecture with clear layer separation
- Dependency injection for use cases
- Single responsibility per class

## Getting Started

### Prerequisites
- Node.js 22.13+ (22.x) or 24+ with built-in SQLite. CI and containers use Node 22.
- npm
- Docker Desktop (optional, for local PostgreSQL + pgvector)

### Installation

```bash
npm ci
npm run setup:local
npm run preflight
npm run build
```

Start the two development servers in separate terminals. The local setup preserves
existing configuration and creates a loopback-only development environment without login
on a clean checkout. Keep that environment local. For authenticated deployments follow
the staging guide and provision independent secrets. Run the commands from the workspace root.

```bash
npm run dev:backend
npm run dev:frontend
```

Run `npm run smoke:docker` with Docker Desktop running to build an isolated
staging stack, check authenticated access and persistence across a restart, and
remove the disposable stack. See [Phase 1 verification](docs/PHASE1.md) for
the test scope and limitations.

### PostgreSQL application storage

Start with the [project registry](docs/POSTGRES_PROJECTS.md), then optionally
[upgrade workspace storage](docs/POSTGRES_WORKSPACES.md). Existing installations
keep their configured driver and storage version until explicitly migrated.
Run `npm run smoke:postgres` and `npm run test:e2e:postgres` with Docker to
verify PostgreSQL 16 on disposable data. The knowledge database has separate settings.

### Local PostgreSQL + pgvector

The application can run its existing JSON/SQLite persistence without PostgreSQL.
For local pgvector development, start the isolated database service:

```bash
docker compose -f docker-compose.local.yml up -d
```

It exposes PostgreSQL on `localhost:5432` by default, stores data in the
`testforge-postgres-data` Docker volume, and enables the `vector` extension on
first initialization. Override `POSTGRES_PORT`, `POSTGRES_DB`,
`POSTGRES_USER`, and `POSTGRES_PASSWORD` in your local `.env` as needed.

To stop it while preserving data:

```bash
docker compose -f docker-compose.local.yml down
```

### Single-node staging deployment

The supported staging topology serves the frontend behind HTTPS and proxies the
same-origin `/api` path to a private backend container with a persistent volume.
See [the single-node staging deployment guide](docs/single-node-staging-deployment.md)
for the required secrets, startup, health checks, backup location, and upgrade/
rollback procedure. The current JSON/file repositories are deliberately
single-node only.

## API Endpoints

### API Management
- `GET /api/projects/:projectId/services`
- `POST /api/projects/:projectId/services`
- `GET /api/projects/:projectId/services/:serviceId`
- `PATCH /api/projects/:projectId/services/:serviceId`
- `DELETE /api/projects/:projectId/services/:serviceId`
- `GET /api/projects/:projectId/services/:serviceId/apis`
- `POST /api/projects/:projectId/services/:serviceId/apis`
- `GET /api/projects/:projectId/services/:serviceId/apis/:apiId`
- `PATCH /api/projects/:projectId/services/:serviceId/apis/:apiId`
- `DELETE /api/projects/:projectId/services/:serviceId/apis/:apiId`

### Response Format

```json
{
  "success": true,
  "data": { }
}
```

```json
{
  "success": false,
  "message": "Error message",
  "details": null
}
```

## Design System

- Semantic color tokens
- Automatic dark/light mode
- Mobile-first responsive layout
- Semantic HTML and keyboard-friendly interactions

## State Management

- Local state with React hooks
- Server state with TanStack Query
- Project selection with Zustand
- Request and environment workspace state may use browser storage during the active workflow. See [security guidance](docs/SECURITY.md) for sensitive state and logout behavior.
- Backend persistence for datasets, rows, mappings, reservations, and knowledge documents
- Runtime-generated root-level snapshots are ignored and are not source fixtures

## Primary Workflows

### API Workspace

The API workspace is the primary surface for API work. Users can import an API contract and environment files, browse endpoints by their original folder structure, edit request details, select an environment, configure authorization and body formats, execute requests, and inspect response bodies, headers, cookies, and timing information.

### Test Data

Test Data identifies fields used by imported API endpoints and supports reusable datasets, field mappings, runtime value generation, row reservation, and consumption. This allows values such as unique emails or existing login credentials to be supplied without manually editing every request.

### Knowledge

Knowledge is a documentation workspace independent from API contract parsing. Users can import documentation files, organize them with tags, replace or remove documents, and view project-level relationships with imported APIs and Test Data.

The Environment navigation entry now redirects to the API workspace, where environment import and management are available alongside request execution.

### Requirements and mapping

Test-case generation is based on the supplied requirement or Jira content. During
mapping, project knowledge flows and business rules are used to rank candidate
API operations and enrich dependency and fallback decisions. Generated scenarios
retain their API mapping and mutation metadata for execution.

### Execution and scheduling

Execution uses the approved suite and the current API request configuration. For
negative scenarios, only the selected field is mutated while the remaining
request body is preserved. A schedule can optionally point to a token-generation
operation; the scheduler runs that operation first and reuses the resulting token
for the suite requests.

### Project overview and reports

The project overview mirrors the primary sidebar workflow with synchronized
cards for APIs, Test Data, Knowledge, Requirements, Test Review, Execution, and
Reports. Reports can be exported as structured HTML, JSON, CSV, or printed to a
PDF using the browser print dialog.

## Scripts

```bash
npm ci
npm run setup:local
npm run preflight
npm run build
```

Start the two development servers in separate terminals. The local setup preserves
existing configuration and creates a loopback-only development environment without login
on a clean checkout. Keep that environment local. For authenticated deployments follow
the staging guide and provision independent secrets. Run the commands from the workspace root.

```bash
npm run dev:backend
npm run dev:frontend
npm test
npm run lint
npm run typecheck
npm run test:e2e
```

After `npm run build:frontend`, check the bundle budget with
`npm run performance:bundle`. Run `npm run benchmark:rows` for the
synthetic row-processing benchmark.

Frontend checks can also be run directly from the frontend workspace:

```bash
cd frontend
npm run lint
npm run typecheck
```

## Maintenance Notes

- API execution, Test Data, and Knowledge are the active project workspaces.
- The legacy standalone environment page now redirects to the API workspace.
- Legacy unused route wrappers, barrels, and dataset hooks have been removed.
- The Test Data row editor implementation is retained for the dataset data-editing workflow.
- Keep API, Test Data, and Knowledge changes project-scoped so imported contracts, datasets, and documents remain synchronized within the selected project.

## Backend Architecture

### Data Flow

```text
HTTP Request -> Route -> Controller -> Use Case -> Repository -> Storage
```

### Persistence Strategy

- Most feature data uses file-based JSON storage under `backend/data/` with per-file locking
- Some repositories use SQLite or in-memory storage depending on the module
- API data is stored per project in paths such as `backend/data/apis/{projectId}/services.json` and `operations.json`

## Deployment Workflow

Qualyntra uses `master` for staging integration and `main` for production
promotion. A branch merge does not by itself verify that an environment has
deployed successfully.

| Branch | Purpose | Promotion path |
|--------|---------|----------------|
| `master` | Staging integration | Feature and fix PRs run CI here |
| `main` | Production release | Release PRs must originate from this repository's `master` |

### Release process

1. Open a PR to `master` and review its CI results before merging.
2. Verify the staging environment and its deployment evidence.
3. Open a PR from `master` to `main`. Review the release diff and all CI checks.
4. Merge the approved release PR, then create an appropriate version tag on
   the production commit to run the release packaging workflow.
5. Verify the production deployment through the configured hosting system.
   The release workflow packages artifacts and creates a GitHub Release; it
   does not itself deploy the application.

See the [staging deployment guide](docs/single-node-staging-deployment.md) for
runtime configuration and verification.
### Vercel frontend previews

See [Vercel previews](docs/VERCEL_PREVIEWS.md) for the API URL, CORS and
persistent backend requirements. A preview without a configured API displays
a setup notice.

## Website launch readiness

See the [website launch checklist](docs/LAUNCH_CHECKLIST.md) for the 20-item review, deployment settings and remaining launch decisions.

## Phase 9 AI workbench

See [Phase 9 AI intelligence](docs/PHASE9_AI.md) for workflows, budgets and cloud identity configuration.

## Phase 10 runtime durability

See [Phase 10 shared runtime durability](docs/PHASE10_DURABILITY.md) for the first increment and offline upgrade instructions.


### Shared runtime durability

For opt-in PostgreSQL secret storage, execution history and key rotation,
see [Phase 10 durability](docs/PHASE10_DURABILITY.md). Multi-replica deployment
remains disabled pending deployment-specific verification.


### Phase 11 deployment verification

Run `npm run deployment:preflight --workspace backend -- --single` to check
the configured shared-storage profile. See
[Phase 11](docs/PHASE11_DEPLOYMENT_VERIFICATION.md) for scope and limitations.

Phase 11 also includes isolated volume restore rehearsals, disposable
PostgreSQL recovery drills, workspace benchmarks and topology evidence review.
Multi-replica deployment remains blocked. See the linked guide for commands
and verification limits.


### Phase 12 operational diagnostics

The admin diagnostics endpoint provides bounded, process-local HTTP incident
signals. See [Phase 12](docs/PHASE12_OBSERVABILITY.md) for access and limitations.

## Product branding

Qualyntra is the product name. Existing TestForge environment variables, package names, browser storage keys and CLI commands remain supported for deployment compatibility.
