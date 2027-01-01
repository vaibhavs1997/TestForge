import { expect, it, vi } from 'vitest';
import { ListTestCases } from './ListTestCases.js';

it('returns only matching project and requirement summaries, excluding unfinished generation and sensitive fields', async () => {
  const requirement = { id: 'r', projectId: 'p', title: 'Checkout', approvalStatus: 'Approved' };
  const design = { id: 'd', projectId: 'p', requirementId: 'r', title: 'Pay', requestOverrides: { body: 'private' } };
  const plan = { id: 'run', projectId: 'p', requirementId: 'r', testDesignId: 'd', requestTemplate: { headers: 'private' } };
  const requirements = { findByProject: vi.fn().mockResolvedValue([
    requirement, { ...requirement, id: 'pending', generationPending: true },
  ]) };
  const designs = { findByProject: vi.fn().mockResolvedValue([
    design, { ...design, projectId: 'other' }, { ...design, requirementId: 'pending' },
  ]) };
  const plans = { findByProject: vi.fn().mockResolvedValue([
    plan, { ...plan, projectId: 'other' }, { ...plan, requirementId: 'other' },
  ]) };
  const result = await new ListTestCases(requirements, designs, plans).execute('p');
  for (const reader of [requirements, designs, plans]) expect(reader.findByProject).toHaveBeenCalledWith('p');
  expect(result).toHaveLength(1);
  expect(result[0].plans).toHaveLength(1);
  expect(result[0]).toMatchObject({ title: 'Pay', requirement: 'Checkout', plans: [{ id: 'run' }] });
  expect(JSON.stringify(result)).not.toContain('private');
});
