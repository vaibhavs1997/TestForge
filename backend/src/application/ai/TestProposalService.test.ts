import { describe, expect, it } from 'vitest';
import { TestDesignEntity } from '../../domain/requirements/TestDesignEntity.js';
import { makeProposal, decideProposal, applyProposal, suggestEdges, validateAssertions } from './TestProposalService.js';

const req = [{ id: 'r', projectId: 'p', approvalStatus: 'Approved' }];
const op = [{ id: 'o', projectId: 'p', sampleRequestBody: { age: 20 }, sourceOperation: {
  requestBody: { content: { 'application/json': { schema: { required: ['age'], properties: { age: { type: 'integer', minimum: 18 } } } } } },
} }];
const env = [{ id: 'e', projectId: 'p' }], data = [{ id: 'd', projectId: 'p' }];
const assertion = [{ type: 'status', operator: 'equals', path: '', expected: 400 }];
const input = { kind: 'create', requirementId: 'r', operationId: 'o', environmentId: 'e', datasetId: 'd', title: 'Age validation', assertions: assertion };
const design = () => new TestDesignEntity('design', 'p', 'r', 's', 'Age validation', 'o', 'e', 'd', '', {}, [],
  validateAssertions(assertion), [], 'Medium', 'Ready', 1, 1);
describe('reviewed proposals', () => {
  it('requires approval and preserves draft status and audit', () => {
    const proposal = makeProposal('p', input, 'author', req, op, env, data, []);
    expect(() => applyProposal(proposal, [], 'author')).toThrow();
    const approved = decideProposal(proposal, 'approved', 'reviewer');
    const applied = applyProposal(approved, [], 'operator');
    expect(applied.design.status).toBe('Draft');
    expect(applied.proposal.events.map(e => e.action)).toEqual(['proposed','approved','applied']);
    expect(() => decideProposal(approved, 'rejected', 'reviewer')).toThrow();
  });
  it('rejects foreign references, unsafe assertions and stale repairs', () => {
    expect(() => makeProposal('other', input, 'a', req, op, env, data, [])).toThrow();
    expect(() => validateAssertions([{ ...assertion[0], expected: 999 }])).toThrow();
    expect(() => validateAssertions([{ type: 'body', operator: 'matches', path: '', expected: '.*' }])).toThrow();
    const d = design();
    const proposal = decideProposal(makeProposal('p', { kind: 'repair', designId: d.id, assertions: assertion }, 'a', req, op, env, data, [d]), 'approved', 'b');
    expect(() => applyProposal(proposal, [{ ...d, updatedAt: 2 }], 'b')).toThrow();
    expect(applyProposal(proposal, [d], 'b').update).toBe(true);
  });
  it('derives and applies schema edges only against the reviewed baseline', () => {
    expect(suggestEdges(op[0]).map(e => e.strategy)).toEqual(['omit','boundary']);
    const proposal = decideProposal(makeProposal('p', { ...input, edge: { field: 'age', strategy: 'boundary' } }, 'a', req, op, env, data, []), 'approved', 'b');
    expect(applyProposal(proposal, [], 'b', op).design.requestOverrides.body).toEqual({ age: 17 });
    expect(() => applyProposal(proposal, [], 'b', [{ ...op[0], sampleRequestBody: { age: 21 } }])).toThrow();
    expect(() => makeProposal('p', { ...input, edge: { field: 'age', strategy: 'boundary' } }, 'a', req,
      [{ ...op[0], sampleRequestBody: { password: 'secret' } }], env, data, [])).toThrow();
  });
});
