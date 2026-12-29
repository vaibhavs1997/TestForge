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
- Claude, Gemini, Azure OpenAI and AWS Bedrock use the existing outbound
  network policy. OpenAI, Groq and Ollama remain available.
- Project knowledge answers with source citations, saved evaluation datasets
  and model comparisons, review decisions and release narratives.
- Failed executions and uncovered approved requirements automatically queue
  review suggestions. The review generation action can reconcile older records.
- Open **Execution → Quality intelligence** for the workspace.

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

## Quality workspace API

Routes below are under `/api/projects/:projectId/quality`.

| Method | Route | Purpose |
|---|---|---|
| POST | `/knowledge-answer` | Retrieve cited project knowledge, optionally using a provider |
| POST | `/evaluation-fixture` | Preview a labeled fixture from project execution runs |
| GET, POST | `/evaluation-datasets` | List or save reviewed evaluation fixtures |
| POST | `/evaluation-datasets/:id/compare` | Compare up to three providers and save scores |
| GET | `/evaluation-runs` | List saved comparison results |
| GET | `/reviews` | List review decisions |
| POST | `/reviews/generate` | Propose missing coverage and failed-run reviews |
| POST | `/reviews/:id/decision` | Approve or reject a pending review |
| POST | `/release-narrative` | Produce a factual or provider-assisted narrative |

Knowledge answers require the optional project knowledge index and embedding
configuration. AI generation requires `AI_ENABLED=true` and an enabled
project provider. Local-only governance still applies. Model output is checked
for references to supplied evidence and remains subject to human review.
Evaluation fixtures generated from runs should be reviewed before saving.
Review decisions do not modify tests or approve releases.

## Cloud providers

For Azure OpenAI, enter the resource HTTPS origin and deployment name as the
model, with the resource API key. The adapter uses the versioned chat
completions endpoint. For Bedrock, enter the regional runtime HTTPS origin,
model or inference profile ID, and a Bedrock API bearer key. Its health check
performs a one-token inference and may incur a charge. The adapters restrict
credential destinations to the corresponding public cloud hostnames.

Live connectivity requires configured credentials, model access and network
permission. Automated tests use mocked HTTP responses. IAM role signing,
Azure private cloud endpoints and Microsoft Entra token refresh are not
implemented.

## Provider references

- [Microsoft Azure OpenAI REST reference](https://learn.microsoft.com/en-us/rest/api/aifoundry/azureopenai/chat)
- [Amazon Bedrock API key usage](https://docs.aws.amazon.com/bedrock/latest/userguide/api-keys-use.html)
