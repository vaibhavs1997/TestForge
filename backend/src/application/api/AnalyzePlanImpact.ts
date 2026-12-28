export interface ImpactPlan {
  id: string;
  testDesignId?: string;
  operationId?: string;
  prerequisiteDesignIds?: string[];
  dependencies?: Array<{ sourceOperationId: string }>;
}
/** Follow prerequisite and response links until no additional plans are affected. */
export function analyzePlanImpact<T extends ImpactPlan>(plans: T[], changedOperations: Iterable<string>): T[] {
  const operations = new Set(changedOperations);
  const impacted = new Map<string, T>();
  const references = new Set<string>();
  const add = (plan: T) => {
    impacted.set(plan.id, plan); references.add(plan.id);
    if (plan.testDesignId) references.add(plan.testDesignId);
    if (plan.operationId) operations.add(plan.operationId);
  };
  for (const plan of plans) if (plan.operationId && operations.has(plan.operationId)) add(plan);
  let changed = true;
  while (changed) {
    changed = false;
    for (const plan of plans) {
      if (impacted.has(plan.id)) continue;
      if ((plan.prerequisiteDesignIds || []).some(id => references.has(id)) ||
          (plan.dependencies || []).some(d => operations.has(d.sourceOperationId))) {
        add(plan); changed = true;
      }
    }
  }
  return [...impacted.values()];
}
