import { describe, expect, it } from 'vitest';
import { suggestMaintenance } from './PlanMaintenanceSuggestions.js';

type Plans = Parameters<typeof suggestMaintenance>[1];
type Runs = Parameters<typeof suggestMaintenance>[2];
function plan(id: string, overrides: Partial<Plans[number]> = {}): Plans[number] {
  return { id, projectId: 'p', requirementId: 'r', operationId: 'op', environmentId: 'env', datasetId: 'd',
    status: 'Ready', requestTemplate: { method: 'GET', path: '/private', headers: { Authorization: 'secret-value' } },
    assertions: [], cleanupSteps: [], runtimeBindings: [], prerequisiteDesignIds: [], ...overrides };
}
function run(id: string, time: number, stepId: string, failed: boolean, assertion = false, projectId = 'p'): Runs[number] {
  return { id, projectId, createdAt: time, status: failed ? 'Failed' : 'Completed', stepResults: [{
    stepId, executionOrder: 1, status: failed ? 'Failed' : 'Passed',
    request: { method: 'GET', url: 'https://private.example', headers: { Authorization: 'secret-value' } },
    response: { status: failed ? 500 : 200, statusText: '', headers: {}, body: 'secret-value', duration: 1 },
    assertions: assertion ? [{ type: 'status', operator: 'equals', path: '', expected: 200, actual: 500, passed: false }] : [],
    capturedVariables: {}, error: null, startedAt: 1, completedAt: 2, validations: [],
  }] };
}
describe('plan maintenance suggestions', () => {
  it('ranks recurring failures and cites assertion evidence without exposing request data', () => {
    const result = suggestMaintenance('p', [plan('a'), plan('b')], [
      run('r1', 1, 'a', true, true), run('r2', 2, 'a', true), run('r3', 3, 'a', false),
    ]);
    expect(result.suggestions.map(s => s.kind)).toEqual(['recurring-failure', 'assertion-review', 'duplicate-plan', 'untested-plan']);
    expect(result.suggestions[0].evidenceIds).toEqual(['r2:0', 'r1:0']);
    expect(result.suggestions[1].evidenceIds).toEqual(['r1:0']);
    expect(JSON.stringify(result)).not.toMatch(/secret-value|private\.example|Authorization/);
  });
  it('isolates projects, ignores disabled plans and distinguishes execution settings', () => {
    const result = suggestMaintenance('p', [plan('a'), plan('b', { environmentId: 'other' }),
      plan('foreign', { projectId: 'other' }), plan('disabled', { status: 'Disabled' })],
    [run('foreign-run', 1, 'a', true, true, 'other')]);
    expect(result.suggestions.map(s => s.planIds)).toEqual([['a'], ['b']]);
    expect(result.suggestions.every(s => s.kind === 'untested-plan')).toBe(true);
  });
  it('uses only the latest ten completed steps and treats object key order consistently', () => {
    const runs = Array.from({ length: 11 }, (_, i) => run('r' + i, i, 'a', i === 0, i === 0));
    const result = suggestMaintenance('p', [plan('a'), plan('b', {
      requestTemplate: { headers: { Authorization: 'secret-value' }, path: '/private', method: 'GET' },
    })], runs);
    expect(result.suggestions.map(s => s.kind)).toEqual(['duplicate-plan', 'untested-plan']);
  });
  it('bounds results while reporting the full count', () => {
    const result = suggestMaintenance('p', Array.from({ length: 110 }, (_, i) => plan('p' + i, { operationId: 'op' + i })), []);
    expect(result.total).toBe(110);
    expect(result.suggestions).toHaveLength(100);
  });
});
