# Phase 9 AI intelligence

## Delivered

Open **Execution → Quality intelligence → Workbench** for the following workflows.

- Draft tests from a conversation using an explicit HTTP status locally or a
  configured AI provider. Select a project requirement, operation, environment
  and dataset first.
- Review proposals, approve or reject them, then apply approved proposals to
  draft designs. Applying a repair checks the original design fingerprint.
  Each applied design is recorded as a review-required test case version.
  Existing execution plans are not changed.
- Inspect failed assertion evidence before proposing a repair. Review the
  intended contract before changing expected values.
- Generate reviewable schema edge cases for required fields, enums and numeric
  boundaries using a safe example request body. Changed examples invalidate
  pending edge proposals.
- Rank ready plans using changed operations and up to 20 recent completed
  steps per plan. Maintenance also flags duplicate settings and untested plans.
- Configure an ordered provider chain, monthly estimated USD and token budgets,
  and output limits. Conversation drafting can fall back through the chain.
  Pinned legacy calls remain pinned and respect the configured budget and
  provider allowlist. Without a routing policy, existing calls retain their
  previous behavior and are not metered.
- Benchmark configured providers against a saved evaluation dataset. Results
  include evidence precision, recall, latency, tokens, estimated cost and errors.
- Review proposal actor and timestamp history. Interrupted file-backed
  applications can be recovered explicitly after two minutes.

## Governance and limitations

AI generation requires `AI_ENABLED=true`. Existing local-only and redaction
policies apply. Budget reservations are serialized and failed attempts retain
their estimates. Provider token counts and prices are estimates and can differ
from invoices. The budget is a preflight limit based on estimates, so actual
charges can exceed it. Usage is recorded for configured projects. Never put
credentials in prompts or test assertions.

The existing test case version store is file-backed. Multi-host deployments
must share its durable storage or migrate that store before using versioned
workflows across replicas. File-backed design and version writes span files.
Use the recovery action after an interrupted application and review any
conflicts manually. PostgreSQL workspace transactions cover workspace records,
while the version store remains separate.

## Cloud identity

Azure OpenAI and Bedrock retain their existing API-key modes. Deployment
identities are opt-in and restricted to projects listed in
`TESTFORGE_CLOUD_IDENTITY_PROJECT_IDS` (comma separated).

For Azure set `TESTFORGE_AZURE_IDENTITY=true`, `AZURE_TENANT_ID`,
`AZURE_CLIENT_ID`, and either `AZURE_CLIENT_SECRET` or
`AZURE_FEDERATED_TOKEN_FILE`. Set `TESTFORGE_AZURE_IDENTITY_HOSTS` to the
exact resource hostnames permitted to receive tokens. The identity needs
appropriate Azure OpenAI permissions. Token exchange uses the outbound policy.

For Bedrock set `TESTFORGE_AWS_IDENTITY=true` and supply either
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` with optional
`AWS_SESSION_TOKEN`, or `AWS_ROLE_ARN` and `AWS_WEB_IDENTITY_TOKEN_FILE`.
Web identity credentials are exchanged with regional STS and refreshed before
expiry. Grant only the required Bedrock model invocation permissions. Configure
outbound access to the identity endpoints and the selected resource. Credentials
and token files are deployment secrets and must stay on the server.

## API

All routes are under `/api/projects/:projectId/quality`.

| Method | Route | Purpose |
|---|---|---|
| GET | /workbench-context | Project resource choices |
| POST | /conversation-draft | Create a pending draft from messages and resource IDs |
| GET, POST | /test-proposals | List or create proposals |
| POST | /test-proposals/:id/decision | Approve or reject |
| POST | /test-proposals/:id/apply | Apply an approved proposal to a draft |
| POST | /test-proposals/:id/recover | Recover an interrupted application |
| GET | /assertion-evidence/:designId | Inspect failed assertion metadata |
| GET | /edge-cases/:operationId | List schema-derived mutations |
| POST | /risk-ranking | Rank plans using history and changed operation IDs |
| GET, PUT | /ai-routing | Read or configure routing and budgets |
| GET | /ai-usage | View recorded usage |
| POST | /benchmark | Compare routing providers against a saved dataset |

The existing Phase 4 evaluation and review endpoints remain available.
Automated tests use mocked providers and identity exchanges. Live cloud
permissions, billing and production identity federation require deployment
verification.
