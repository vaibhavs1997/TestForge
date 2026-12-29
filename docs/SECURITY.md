# Security model

This documents protections present in the current implementation, not a target-state security plan.

## Authentication and authorization

- `/api` is protected by `backend/src/interfaces/middleware/auth.ts` when `TESTFORGE_AUTH_ENABLED` resolves to enabled. Credentials are `x-api-key` or `Authorization: Bearer ...`; API-key comparison uses `timingSafeEqual`, and JWTs are verified with `TESTFORGE_JWT_SECRET`.
- JWT context carries subject, tenant, role, and project scope. `authorizeProject` checks project IDs, then verified project ownership via the project repository. Tenant claims alone never grant access; new registrations receive independent UUID tenant IDs. Sharing requires explicit signed project scopes until a verified membership workflow exists. Global backup/metrics operations require global scope and an admin/owner role.
- Enterprise login is enabled by `MONGODB_URI` (unless explicitly disabled), with JWT required. Deployment validation requires authentication and 32-byte minimum API/JWT secrets where configured (`backend/src/config.ts`).
- The no-auth path is intended for local development only. Compose development explicitly enables single-node JSON; staging uses production validation and authentication.

## Secrets and sensitive state

`LocalSecretStore` encrypts stored values with AES-256-GCM. In staging/production `TESTFORGE_SECRET_STORE_KEY` must be an externally supplied base64-encoded 32-byte key; development may generate a local key under `backend/data/runtime`. `SensitiveDataRedactionService` redacts sensitive keys and known values for persistence/logging/export paths. AI provider credentials are stored as references to encrypted secret-store entries. Startup migrates legacy plaintext AI provider keys before accepting traffic or starting jobs; preserve the existing secret-store key for this migration. Secret resolution verifies project ownership before decryption. Opt-in PostgreSQL secret storage uses the same AES-256-GCM format with a key fingerprint check and supports offline transactional rotation. See [Phase 10 durability](PHASE10_DURABILITY.md).

The frontend stores the JWT through `frontend/src/services/authSession` and uses session/browser storage for API workspace state. Logout clears the JWT, selected project, and sensitive browser state. Do not place new long-lived credentials in browser storage or logs.

## Network and input boundaries

`backend/src/infrastructure/security/OutboundNetworkPolicy.ts` validates URL scheme, DNS resolution, metadata/link-local/private/loopback destinations, allowed hosts, ports, and environment policy. Preserve the validation immediately before server-side outbound calls; do not substitute a string-only URL check. Development fixtures explicitly allow loopback/private destinations in tests.

Express sets `nosniff`, `DENY` frame protection, `no-referrer`, CSP `default-src 'none'`, and production HSTS in `backend/src/index.ts`. CORS uses an explicit comma-separated origin list; production/staging reject missing or wildcard `CORS_ORIGIN` in config validation. `/metrics` is authenticated and internal-only by default when auth is disabled.

Request validation is implemented in feature DTOs/domain validators and frontend Zod/utilities. File imports use Multer and parser adapters; preserve size/type validation present in the receiving route. Script execution is isolated to the frontend API-execution sandbox utility; do not add `eval` or server-side arbitrary code execution.

## Rate limiting, logging, webhooks, and backups

Non-development `/api` requests use an in-memory IP rate limiter (100 requests per 15 minutes) unless `RATE_LIMIT_ENABLED=false`. It is not shared across replicas. Logging is centralized under `backend/src/infrastructure/logging` and should receive redacted data. Project resource parameters and control-plane body/query references are checked by the shared route authorizer before controllers run. Webhook routes and backup/restore code require dedicated review. Backups use a separate raw format with SHA-256 integrity manifests; exports remain redacted. Restore is offline-only and retains the previous data directory. Backups are not additionally encrypted by TestForge.

## Invariants

- Every project-scoped read/write must pass backend project authorization and preserve project/tenant ownership.
- Never expose secret plaintext in API responses, logs, reports, exports, or client persistence when a secret reference/redacted form is sufficient.
- Never permit metadata/link-local destinations or bypass DNS/private-network rechecks for convenience.
- Preserve explicit production CORS, authentication, secret-store-key, and single-node configuration gates.

## Known gaps

- The rate limiter is process-local. Client addresses come from Express, which ignores forwarded headers unless explicit proxy IPs or CIDRs are configured using `TESTFORGE_TRUSTED_PROXIES`. Configure only controlled proxy hops and restrict direct backend access. Use a shared store or edge rate limiting for multiple replicas.
- The current single-node JSON/file persistence, scheduler, activity hub, and durable worker are not suitable for multi-replica deployment.
- TestForge does not additionally encrypt backup archives; deployment storage/off-host backup encryption is required operationally.
- The frontend API workspace can hold request credentials in browser/session state for the active workflow; this is a deliberate compatibility behavior and requires care when changing persistence.

## Backup and restore operations

Stop the server before offline maintenance. From the repository root, run `npm run backup:create --workspace=backend` or `npm run backup:restore --workspace=backend -- <backup-id>`. The server and maintenance commands share a single-node storage lock. The HTTP restore endpoint refuses live replacement. Online JSON snapshots fail if a storage lock is active; SQLite WAL/journal snapshots require the offline command. MongoDB and optional PostgreSQL require their own database backups. After the [workspace upgrade](POSTGRES_WORKSPACES.md), coordinate PostgreSQL and volume snapshots while offline. Protect both copies of the workspace data, including legacy JSON files. An external DB_PATH outside the application data directory is rejected by file backup creation.

Raw backups preserve exact bytes, including the encrypted secret store and any development key file. Treat the entire backup as sensitive, restrict filesystem access, and encrypt deployment/off-host storage. In production the external secret-store key must be restored separately. Never share raw backups as project exports. Legacy redacted backups cannot be restored as recoverable snapshots.

Restore checks the backup ID, schema, size, file count and manifest. It stages data outside the live directory and verifies the staged copy before swapping directories. It preserves nested backups and retains `data.restore-previous-*` for rollback. Restart TestForge after restore; remove old rollback copies only after verifying recovery.

## PostgreSQL project registry

Keep `TESTFORGE_PROJECT_DATABASE_URL` server-side. Use a dedicated database and a
separate migration account with DDL privileges. Staging and production enforce verified
TLS. Preserve the volume binding and original JSON file. Back up the registry database
and the application volume together while writes are stopped. File snapshots alone
cannot restore the PostgreSQL registry. See [the migration guide](POSTGRES_PROJECTS.md).

For version 3, protect the job payload tables and coordinate database and volume backups. See [job migration and recovery](POSTGRES_JOBS.md).

Separate execution workers share the application volume and secrets. Restrict access to both processes and stop both before offline maintenance. See [worker deployment](EXECUTION_WORKER.md).

Project-scoped team roles and API usage are documented in [Project teams](PROJECT_TEAMS.md).


## Automation security

Automation routes require the same project authorization as other project APIs. Mock routes serve configured JSON and do not perform outbound requests. Workflow bindings accept body and query fields only and reject prototype properties. History records are redacted and digest-checked. Administrators with storage access can rewrite records and hashes, so regulated retention requires independently controlled immutable storage.


## Quality intelligence

Quality intelligence uses project-scoped providers. External generation requires explicit enablement and respects local-only governance. Azure and Bedrock credentials are restricted to validated public cloud origins. Knowledge citations are checked against retrieved project evidence.

## Phase 9 cloud identity

Deployment cloud identities are opt-in and restricted by project allowlists.
Azure identity tokens are sent only to explicitly allowlisted resource hosts.
AWS web identity exchange uses regional STS endpoints. Token exchange and
inference retain outbound validation. Store identity credentials and workload
token files on the server. See [Phase 9](PHASE9_AI.md) for configuration.


The [Phase 11 restore rehearsal](PHASE11_DEPLOYMENT_VERIFICATION.md) copies
sensitive volume data into a temporary directory. Run it on a protected
filesystem. It leaves source backups intact and does not verify PostgreSQL
or MongoDB restores.


The Phase 12 diagnostics endpoint requires global administrative access.
When authentication is disabled it accepts loopback requests only. Its
bounded aggregates omit request paths, identities and payloads.
