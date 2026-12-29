import { createHash } from 'node:crypto';
import type { ExecutionPlanEntity } from '../../domain/requirements/ExecutionPlanEntity.js';
import type { ExecutionRunEntity } from '../../domain/execution/ExecutionRunEntity.js';
import { collectFailureEvidence } from './AnalyzeExecutionFailures.js';

type Plan = Pick<ExecutionPlanEntity, 'id' | 'projectId' | 'requirementId' | 'operationId' | 'environmentId' |
  'datasetId' | 'status' | 'requestTemplate' | 'assertions' | 'cleanupSteps' | 'runtimeBindings' | 'prerequisiteDesignIds'>;
type Run = Pick<ExecutionRunEntity, 'id' | 'projectId' | 'createdAt' | 'status' | 'stepResults'>;
export type MaintenanceKind = 'assertion-review' | 'recurring-failure' | 'duplicate-plan' | 'untested-plan';
export interface MaintenanceSuggestion {
  kind: MaintenanceKind;
  priority: 'high' | 'medium' | 'low';
  planIds: string[];
  evidenceIds: string[];
  reason: string;
  action: string;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}';
  }
  return JSON.stringify(value) ?? 'undefined';
}

function fingerprint(plan: Plan): string {
  // Compare complete execution semantics within the same requirement and environment.
  // Only the digest is retained. Request data is never returned to the caller.
  return createHash('sha256').update(canonical([plan.requirementId, plan.operationId, plan.environmentId,
    plan.datasetId, plan.requestTemplate, plan.assertions, plan.cleanupSteps, plan.runtimeBindings,
    plan.prerequisiteDesignIds])).digest('hex');
}

export function suggestMaintenance(projectId: string, allPlans: Plan[], allRuns: Run[]) {
  const plans = allPlans.filter(p => p.projectId === projectId && p.status === 'Ready');
  const known = new Set(plans.map(p => p.id));
  const history = new Map<string, Array<{ runId: string; failed: boolean; assertionId?: string; evidenceId?: string }>>();
  const runs = allRuns.filter(r => r.projectId === projectId && (r.status === 'Completed' || r.status === 'Failed'))
    .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  for (const run of runs) {
    const failures = new Map(collectFailureEvidence(run).map(e => [e.stepId, e]));
    const seen = new Set<string>();
    for (const step of run.stepResults ?? []) {
      if (!known.has(step.stepId) || seen.has(step.stepId) || !['Passed', 'Failed'].includes(step.status)) continue;
      seen.add(step.stepId);
      const entries = history.get(step.stepId) ?? [];
      if (entries.length >= 10) continue;
      const failure = failures.get(step.stepId);
      entries.push({ runId: run.id, failed: step.status === 'Failed' || !!failure,
        ...(failure ? { evidenceId: failure.id } : {}),
        ...(failure?.category === 'assertion' ? { assertionId: failure.id } : {}) });
      history.set(step.stepId, entries);
    }
  }
  const suggestions: MaintenanceSuggestion[] = [];
  const groups = new Map<string, string[]>();
  for (const plan of plans) {
    const key = fingerprint(plan);
    const group = groups.get(key) ?? [];
    group.push(plan.id);
    groups.set(key, group);
    const entries = history.get(plan.id) ?? [];
    const failures = entries.filter(e => e.failed);
    const assertions = entries.filter(e => e.assertionId);
    if (!entries.length) suggestions.push({ kind: 'untested-plan', priority: 'low', planIds: [plan.id], evidenceIds: [],
      reason: 'No completed step in the available run history.', action: 'Run the plan in an appropriate test environment.' });
    if (assertions.length) suggestions.push({ kind: 'assertion-review', priority: 'medium', planIds: [plan.id],
      evidenceIds: assertions.map(e => e.assertionId!), reason: 'Assertions failed in recent executions.',
      action: 'Compare the expected contract with observed behavior before changing assertions.' });
    if (failures.length >= 2) suggestions.push({ kind: 'recurring-failure', priority: 'high', planIds: [plan.id],
      evidenceIds: failures.map(e => e.evidenceId ?? e.runId), reason: failures.length + ' of ' + entries.length + ' recent steps failed.',
      action: 'Investigate the recurring failure and prioritize this plan in regression runs.' });
  }
  for (const ids of groups.values()) {
    if (ids.length > 1) suggestions.push({ kind: 'duplicate-plan', priority: 'medium', planIds: ids.sort(), evidenceIds: [],
      reason: 'Ready plans have identical execution settings within the same requirement.',
      action: 'Review dependencies and coverage before retiring any duplicate.' });
  }
  const weight = { high: 0, medium: 1, low: 2 };
  suggestions.sort((a, b) => weight[a.priority] - weight[b.priority] ||
    a.kind.localeCompare(b.kind) || a.planIds[0].localeCompare(b.planIds[0]));
  return { total: suggestions.length, suggestions: suggestions.slice(0, 100), historyWindow: 10 };
}
