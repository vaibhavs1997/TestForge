import { collectFailureEvidence } from './AnalyzeExecutionFailures.js';
import type { ExecutionRunEntity } from '../../domain/execution/ExecutionRunEntity.js';
import type { ExecutionPlanEntity } from '../../domain/requirements/ExecutionPlanEntity.js';

export function rankRegression(projectId: string, plans: ExecutionPlanEntity[], runs: ExecutionRunEntity[], changed: string[]) {
  const change = new Set(changed);
  const history = new Map<string, Array<{ id: string; failed: boolean }>>();
  for (const run of runs.filter(r => r.projectId === projectId && ['Completed','Failed'].includes(r.status))
    .sort((a,b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))) {
    const failures = new Set(collectFailureEvidence(run).map(e => e.stepId));
    const seen = new Set<string>();
    for (const step of run.stepResults || []) {
      if (seen.has(step.stepId) || !['Passed','Failed'].includes(step.status)) continue;
      seen.add(step.stepId);
      const entries = history.get(step.stepId) ?? [];
      if (entries.length < 20) entries.push({ id: run.id, failed: step.status === 'Failed' || failures.has(step.stepId) });
      history.set(step.stepId, entries);
    }
  }
  return plans.filter(p => p.projectId === projectId && p.status === 'Ready').map(p => {
    const entries = history.get(p.id) ?? [];
    const failed = entries.filter(e => e.failed).length;
    const recent = entries[0]?.failed ?? false;
    const reasons = [
      ...(change.has(p.operationId) ? ['Operation changed'] : []),
      ...(recent ? ['Latest completed step failed'] : []),
      ...(failed >= 2 ? ['Repeated failures'] : []),
      ...(!entries.length ? ['No completed history'] : []),
    ];
    const score = (change.has(p.operationId) ? 50 : 0) + (recent ? 25 : 0) +
      (entries.length ? Math.round(20 * failed / entries.length) : 10) + (failed >= 2 ? 5 : 0);
    return { planId: p.id, score, reasons, failures: failed, samples: entries.length, runIds: entries.map(e => e.id) };
  }).sort((a,b) => b.score - a.score || a.planId.localeCompare(b.planId)).slice(0, 200);
}
