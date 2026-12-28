export function extractBusinessRules(requirements: Array<{ id: string; acceptanceCriteria?: Array<{ id: string; text: string }> }>) {
  return requirements.flatMap(r => (r.acceptanceCriteria ?? [])
    .filter(c => /\b(must|shall|cannot|at most|at least|maximum|minimum|limit|only|when|unless)\b/i.test(c.text))
    .map(c => ({ requirementId: r.id, criterionId: c.id, rule: c.text, status: 'suggested' as const })));
}
export function selectRegressionPlans(plans: Array<{ id: string; operationId: string; requirementId: string; status: string }>,
  changedOperations: string[], failedPlanIds: string[]) {
  const changed = new Set(changedOperations), failed = new Set(failedPlanIds);
  return plans.filter(p => p.status === 'Ready').map(p => ({
    id: p.id, requirementId: p.requirementId,
    score: (changed.has(p.operationId) ? 2 : 0) + (failed.has(p.id) ? 1 : 0),
  })).filter(p => p.score > 0).sort((a,b) => b.score-a.score || a.id.localeCompare(b.id));
}
