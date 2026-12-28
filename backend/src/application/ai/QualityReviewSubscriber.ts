import type { EventBus, DomainEvent } from '../../domain/events/EventBus.js';
import type { ExecutionPlanRepository } from '../../domain/requirements/ExecutionPlanRepository.js';
import type { WorkspaceStore } from '../../infrastructure/persistence/WorkspaceStore.js';
import { QualityRecordRepository } from '../../infrastructure/quality/QualityRecordRepository.js';
import { proposeReviews } from './QualityReviewService.js';
import { logger } from '../../infrastructure/logging/Logger.js';

/** Queue review suggestions when quality evidence changes. Decisions remain manual. */
export class QualityReviewSubscriber {
  constructor(bus: EventBus, private readonly store: WorkspaceStore,
    private readonly plans: ExecutionPlanRepository, private readonly records = new QualityRecordRepository()) {
    bus.subscribe('FAILED', 'execution', event => this.onFailure(event));
    bus.subscribe('APPROVED', 'requirements', event => this.onApproval(event));
    bus.subscribe('IMPORTED', 'requirements', async event => {
      const value = event.payload?.newValue as { approvalStatus?: string } | undefined;
      if (value?.approvalStatus === 'Approved') await this.onApproval(event);
    });
  }
  private async save(event: DomainEvent, kind: 'failure' | 'coverage') {
    try {
      const requirements = kind === 'coverage' ? [{ id: event.entityId, approvalStatus: 'Approved' }] : [];
      const plans = kind === 'coverage' ? await this.plans.findByProject(event.projectId) : [];
      const runs = kind === 'failure' ? [{ id: event.entityId, status: 'Failed', createdAt: event.timestamp }] : [];
      const candidates = proposeReviews(event.projectId, requirements, plans, runs);
      if (candidates.length) await this.store.run(() => this.records.mergeReviews(event.projectId, candidates));
    } catch {
      logger.warn('Quality review suggestion could not be queued.');
    }
  }
  private async onFailure(event: DomainEvent) {
    const metadata = event.payload?.metadata as { status?: string } | undefined;
    if (metadata?.status === 'Failed') await this.save(event, 'failure');
  }
  private async onApproval(event: DomainEvent) { await this.save(event, 'coverage'); }
}
