# Phase 9 AI intelligence

## Implemented in 9.1

The **Quality intelligence → Maintenance** workspace provides read-only,
project-scoped suggestions from ready execution plans and the latest ten
completed steps per plan. It identifies recurring failures, assertion failures
that warrant contract review, plans without completed execution history, and
plans with identical execution settings within a requirement. Suggestions are
ranked by priority and include plan and failure evidence identifiers. The API
returns at most 100 suggestions and reports the full count.

The endpoint is `GET /api/projects/:projectId/quality/maintenance-suggestions`.
Request bodies, headers, URLs and assertion values are excluded from the
response. Duplicate detection compares a local digest of execution settings.
Suggestions are heuristic and require human review. No tests are modified.

## Remaining work

- Conversational test creation with validated drafts and explicit approval.
- Version-aware maintenance and assertion repair proposals with a reviewed
  change preview and safe application workflow.
- Historical risk scoring and automatic regression prioritization.
- Context-aware edge-case generation and broader duplicate detection.
- Provider routing, fallback, budget controls and token/cost dashboards.
- Expanded model benchmarking and cloud identity integrations.
- End-to-end approval auditing and evaluation against representative projects.

Existing Phase 4 quality analysis, provider governance, review queues and
model evaluation remain available. This increment does not call a model or
apply suggested changes.
