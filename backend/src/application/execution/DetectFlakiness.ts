export interface OutcomeRun {
  id: string;
  suiteId?: string | null;
  suiteSnapshot?: Record<string, unknown> | null;
  executionPlanId?: string;
  status: string;
  createdAt: number;
}
export function detectFlakiness(runs: OutcomeRun[], minimum = 3) {
  const groups = new Map<string, OutcomeRun[]>();
  for (const run of runs) {
    if (!['Completed','Failed'].includes(run.status)) continue;
    const workflow = run.suiteSnapshot?.workflow as { id?: string } | undefined;
    const key = workflow?.id ? 'workflow:' + workflow.id : run.suiteId ? 'suite:' + run.suiteId : 'plan:' + (run.executionPlanId || '');
    if (key === 'plan:') continue;
    groups.set(key, [...(groups.get(key) || []), run]);
  }
  return [...groups.entries()].flatMap(([key, items]) => {
    const passed = items.filter(r => r.status === 'Completed').length;
    const failed = items.length - passed;
    if (items.length < minimum || !passed || !failed) return [];
    return [{ key, passed, failed, sampleSize: items.length, runIds: items.sort((a,b) => b.createdAt-a.createdAt).map(r => r.id) }];
  });
}
