# Phase 4 AI quality intelligence

## Available capabilities

- Project-scoped failure evidence and optional model-assisted analysis.
- Structured findings must cite observed evidence identifiers. Raw response
  bodies, headers, URLs and error messages are excluded from model input.
- Requirement coverage gaps and execution summaries.
- Suggested business rules from acceptance criteria and risk-ranked regression
  plans based on supplied changed operations and failed plan IDs.
- A limited natural-language assistant for coverage and recent execution questions.
- Contract maintenance suggestions and evidence-coverage evaluation utilities.
- Claude and Gemini adapters use the existing outbound network policy. OpenAI,
  Groq and Ollama remain available. Azure OpenAI and AWS Bedrock remain simulated.

## API

All routes are under `/api/projects/:projectId`.

| Method | Route | Purpose |
|---|---|---|
| POST | `/executions/:runId/failure-analysis` | Analyze stored failures, optionally with a project provider ID |
| GET | `/quality-summary` | Count results and identify approved requirements without ready plans |
| GET | `/business-rule-suggestions` | Extract reviewable rules from acceptance criteria |
| POST | `/regression-selection` | Rank ready plans using changedOperationIds and failedPlanIds |
| POST | `/quality-assistant` | Ask a coverage or execution question using a question string |

AI calls require `AI_ENABLED=true` and an explicit enabled provider ID.
Local-only governance permits Ollama with a loopback endpoint. Model findings
are suggestions for human review. No test definitions or execution verdicts
are changed by the analysis.

## Remaining work

Provider integration for Azure OpenAI and AWS Bedrock, broader knowledge-grounded
question answering, persistent evaluation datasets and model comparisons,
automated review workflows and AI-generated release narratives remain open.
Live provider connectivity requires separately configured credentials and
network access. Automated tests use mocked HTTP responses.
