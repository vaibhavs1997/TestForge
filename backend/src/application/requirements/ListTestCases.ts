import type { RequirementEntity } from '../../domain/requirements/RequirementEntity.js';
import type { TestDesignEntity } from '../../domain/requirements/TestDesignEntity.js';
import type { ExecutionPlanEntity } from '../../domain/requirements/ExecutionPlanEntity.js';

type ProjectReader<T> = { findByProject(projectId: string): Promise<T[]> };

export class ListTestCases {
  constructor(
    private readonly requirements: ProjectReader<RequirementEntity>,
    private readonly designs: ProjectReader<TestDesignEntity>,
    private readonly plans: ProjectReader<ExecutionPlanEntity>,
  ) {}

  async execute(projectId: string) {
    const [requirements, designs, plans] = await Promise.all([
      this.requirements.findByProject(projectId),
      this.designs.findByProject(projectId),
      this.plans.findByProject(projectId),
    ]);
    const parents = new Map(requirements.filter(r => r.projectId === projectId && !r.generationPending).map(r => [r.id, r]));
    const byDesign = new Map<string, ExecutionPlanEntity[]>();
    for (const plan of plans) {
      if (plan.projectId !== projectId) continue;
      const group = byDesign.get(plan.testDesignId) ?? [];
      group.push(plan);
      byDesign.set(plan.testDesignId, group);
    }
    // Only return display metadata. Requests, bindings and assertion values stay out of the catalog.
    return designs.flatMap(design => {
      const parent = parents.get(design.requirementId);
      if (!parent || design.projectId !== projectId) return [];
      return [{
        id: design.id, title: design.title || parent.title, requirement: parent.title,
        approval: parent.approvalStatus, priority: design.priority, status: design.status,
        type: design.testCaseType, expected: design.expectedHttpStatus, mapping: design.mappingState,
        plans: (byDesign.get(design.id) ?? []).filter(p => p.requirementId === parent.id)
          .map(p => ({ id: p.id, status: p.status, version: p.testCaseVersion })),
      }];
    });
  }
}
