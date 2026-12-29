export interface WorkflowCondition {
  sourcePlanId: string;
  path: string;
  operator: 'equals' | 'notEquals' | 'exists';
  value?: string | number | boolean | null;
}
export interface WorkflowBinding {
  sourcePlanId: string;
  responsePath: string;
  targetPath: string;
}
export interface WorkflowNode {
  planId: string;
  when?: WorkflowCondition;
  bindings: WorkflowBinding[];
}
export interface WorkflowDefinition {
  id: string;
  projectId: string;
  name: string;
  nodes: WorkflowNode[];
  createdAt: number;
  updatedAt: number;
}

const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
export function safeParts(path: string): string[] {
  if (typeof path !== 'string' || path.length > 200) throw new Error('Invalid field path');
  const normalized = path.replace(/^\$\.?/, '').replace(/\[(\d+)\]/g, '.$1');
  const parts = normalized.split('.');
  if (!parts.length || parts.length > 16 || parts.some(p => !/^(?:[A-Za-z_][A-Za-z0-9_-]*|\d+)$/.test(p) || forbidden.has(p))) throw new Error('Invalid field path');
  return parts;
}
export function readWorkflowPath(value: unknown, path: string): unknown {
  if (path === '$') return value;
  return safeParts(path).reduce<unknown>((current, part) =>
    current !== null && typeof current === 'object' && Object.prototype.hasOwnProperty.call(current, part)
      ? (current as Record<string, unknown>)[part] : undefined, value);
}
export function conditionMatches(condition: WorkflowCondition, responses: Record<string, unknown>, statuses: Record<string, string> = {}): boolean {
  const actual = condition.path === '$status' ? statuses[condition.sourcePlanId] : readWorkflowPath(responses[condition.sourcePlanId], condition.path);
  if (condition.operator === 'exists') return actual !== undefined && actual !== null;
  if (actual === undefined) return false;
  return condition.operator === 'equals' ? actual === condition.value : actual !== condition.value;
}
export function bindWorkflowRequest(template: Record<string, any>, bindings: WorkflowBinding[], responses: Record<string, unknown>): Record<string, any> {
  const next = structuredClone(template);
  for (const binding of bindings) {
    const parts = safeParts(binding.targetPath);
    if (!['body', 'queryParams'].includes(parts[0]) || parts.length < 2 || (parts[0] === 'queryParams' && parts.length !== 2)) throw new Error('Bindings must target body or query parameters');
    const value = readWorkflowPath(responses[binding.sourcePlanId], binding.responsePath);
    if (value === undefined || value === null) throw new Error('Workflow response value is missing');
    if (parts[0] === 'queryParams' && typeof value === 'object') throw new Error('Query bindings must be scalar');
    let cursor = next;
    for (const [index, part] of parts.slice(0, -1).entries()) {
      if (!cursor[part] || typeof cursor[part] !== 'object') cursor[part] = /^\d+$/.test(parts[index + 1]) ? [] : {};
      cursor = cursor[part];
    }
    cursor[parts[parts.length - 1]] = structuredClone(value);
  }
  return next;
}
export function validateWorkflow(input: unknown): { name: string; nodes: WorkflowNode[] } {
  if (!input || typeof input !== 'object') throw new Error('Workflow is required');
  const { name, nodes } = input as { name: unknown; nodes: unknown };
  if (typeof name !== 'string' || !name.trim() || name.length > 120 || !Array.isArray(nodes) || !nodes.length || nodes.length > 50) throw new Error('Provide a name and 1–50 steps');
  const seen = new Set<string>();
  for (const node of nodes) {
    if (!node || typeof node.planId !== 'string' || !/^[\w-]{1,128}$/.test(node.planId) || forbidden.has(node.planId) || seen.has(node.planId)) throw new Error('Each step needs a distinct plan');
    const checkSource = (id: unknown) => { if (typeof id !== 'string' || !seen.has(id)) throw new Error('Sources must refer to an earlier step'); };
    if (node.when) {
      checkSource(node.when.sourcePlanId);
      if (!['equals','notEquals','exists'].includes(node.when.operator)) throw new Error('Invalid condition operator');
      if (node.when.path !== '$' && node.when.path !== '$status') safeParts(node.when.path);
      if (node.when.value !== undefined && node.when.value !== null && (!['string','number','boolean'].includes(typeof node.when.value) || String(node.when.value).length > 500 || (typeof node.when.value === 'number' && !Number.isFinite(node.when.value)))) throw new Error('Invalid condition value');
    }
    if (!Array.isArray(node.bindings) || node.bindings.length > 30) throw new Error('Invalid bindings');
    for (const binding of node.bindings) {
      checkSource(binding.sourcePlanId);
      if (binding.responsePath !== '$') safeParts(binding.responsePath);
      const parts = safeParts(binding.targetPath);
      if (parts.length < 2 || !['body','queryParams'].includes(parts[0]) || (parts[0] === 'queryParams' && parts.length !== 2)) throw new Error('Invalid binding target');
    }
    seen.add(node.planId);
  }
  return { name: name.trim(), nodes: (nodes as WorkflowNode[]).map(node => ({
    planId: node.planId,
    ...(node.when ? { when: { sourcePlanId: node.when.sourcePlanId, path: node.when.path, operator: node.when.operator,
      ...(node.when.value !== undefined ? { value: node.when.value } : {}) } } : {}),
    bindings: node.bindings.map(b => ({ sourcePlanId: b.sourcePlanId, responsePath: b.responsePath, targetPath: b.targetPath })),
  })) };
}
