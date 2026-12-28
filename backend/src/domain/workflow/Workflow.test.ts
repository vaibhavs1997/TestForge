import { describe, expect, it } from 'vitest';
import { bindWorkflowRequest, conditionMatches, readWorkflowPath, validateWorkflow } from './Workflow.js';

describe('workflow definitions', () => {
  const nodes = [
    { planId: 'a', bindings: [] },
    { planId: 'b', when: { sourcePlanId: 'a', path: '$.items[0].id', operator: 'equals', value: 7 }, bindings: [
      { sourcePlanId: 'a', responsePath: '$.items[0].id', targetPath: 'body.parentId' },
    ] },
  ];
  it('accepts earlier sources and rejects cycles and unsafe targets', () => {
    expect(validateWorkflow({ name: ' Flow ', nodes }).name).toBe('Flow');
    expect(() => validateWorkflow({ name: 'x', nodes: [nodes[1], nodes[0]] })).toThrow();
    expect(() => validateWorkflow({ name: 'x', nodes: [nodes[0], nodes[0]] })).toThrow();
    expect(() => validateWorkflow({ name: 'x', nodes: [nodes[0], { planId: 'b', bindings: [
      { sourcePlanId: 'a', responsePath: '$', targetPath: 'body.__proto__.polluted' },
    ] }] })).toThrow();
    expect(() => readWorkflowPath({}, '$.constructor')).toThrow();
  });
  it('evaluates conditions and clones bound requests', () => {
    const responses = { a: { items: [{ id: 7 }] } };
    expect(conditionMatches(nodes[1].when as any, responses)).toBe(true);
    expect(conditionMatches(nodes[1].when as any, {})).toBe(false);
    const template = { body: { original: true } };
    expect(bindWorkflowRequest(template, nodes[1].bindings as any, responses)).toEqual({ body: { original: true, parentId: 7 } });
    expect(template).toEqual({ body: { original: true } });
    expect(() => bindWorkflowRequest(template, nodes[1].bindings as any, {})).toThrow();
    expect(() => bindWorkflowRequest(template, [{ sourcePlanId: 'a', responsePath: '$', targetPath: 'queryParams.x' }], responses)).toThrow();
  });
});
