import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../domain/events/EventBus.js';
import { QualityReviewSubscriber } from './QualityReviewSubscriber.js';

describe('automatic quality reviews', () => {
  it('queues failed runs and uncovered approvals, ignoring cancellations and covered requirements', async () => {
    const bus = new EventBus();
    const mergeReviews = vi.fn(async () => []);
    const store = { run: async (work: () => Promise<unknown>) => work() };
    const plans = { findByProject: vi.fn(async () => [{ requirementId: 'covered', status: 'Ready' }]) };
    new QualityReviewSubscriber(bus, store as any, plans as any, { mergeReviews } as any);
    const event = { projectId: 'p', entityId: 'run', timestamp: 1, module: 'execution' as const, type: 'FAILED' as const };
    await bus.publish({ ...event, payload: { metadata: { status: 'Cancelled' } } });
    expect(mergeReviews).not.toHaveBeenCalled();
    await bus.publish({ ...event, payload: { metadata: { status: 'Failed' } } });
    expect(mergeReviews).toHaveBeenCalledWith('p', [expect.objectContaining({ kind: 'failure', evidenceId: 'run' })]);
    await bus.publish({ ...event, module: 'requirements', type: 'APPROVED', entityId: 'covered' });
    expect(mergeReviews).toHaveBeenCalledTimes(1);
    await bus.publish({ ...event, module: 'requirements', type: 'APPROVED', entityId: 'uncovered' });
    expect(mergeReviews).toHaveBeenLastCalledWith('p', [expect.objectContaining({ kind: 'coverage', evidenceId: 'uncovered' })]);
    await bus.publish({ ...event, module: 'requirements', type: 'IMPORTED', entityId: 'draft', payload: { newValue: { approvalStatus: 'Draft' } } });
    expect(mergeReviews).toHaveBeenCalledTimes(2);
    await bus.publish({ ...event, module: 'requirements', type: 'IMPORTED', entityId: 'imported', payload: { newValue: { approvalStatus: 'Approved' } } });
    expect(mergeReviews).toHaveBeenLastCalledWith('p', [expect.objectContaining({ kind: 'coverage', evidenceId: 'imported' })]);
  });
});
