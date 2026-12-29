import { randomUUID } from 'node:crypto';
import type { ScheduleRepository } from '../../domain/scheduler/ScheduleRepository.js';
import type { ScheduleEntity } from '../../domain/scheduler/ScheduleEntity.js';
import type { DurableJobRepository } from '../../domain/jobs/DurableJob.js';
import type { DistributedLeaseRepository } from '../../domain/jobs/DistributedLease.js';
import { newJob } from '../../infrastructure/jobs/JsonDurableJobRepository.js';
import { logger } from '../../infrastructure/logging/Logger.js';
import { CronExpression } from './CronExpression.js';
import { EventPublisher } from '../EventPublisher.js';

export class SchedulerService {
  private intervalId: NodeJS.Timeout | null = null;
  private readonly ownerId = randomUUID();
  private evaluation: Promise<ScheduleEntity[]> | null = null;
  private lastEvaluationAtMs: number | null = null;
  private lastEvaluationStatus: 'success' | 'failed' | null = null;
  private evaluationFailures = 0;
  snapshot() {
    return { scope: 'process' as const, lastEvaluationAtMs: this.lastEvaluationAtMs,
      lastEvaluationStatus: this.lastEvaluationStatus, evaluationFailures: this.evaluationFailures };
  }
  constructor(private readonly schedules: ScheduleRepository, private readonly jobs: DurableJobRepository,
    private readonly leases: DistributedLeaseRepository, private readonly events: EventPublisher) {}

  evaluate(): Promise<ScheduleEntity[]> {
    if (this.evaluation) return this.evaluation;
    const pending = this.evaluateOwned().then(result => {
      this.lastEvaluationAtMs = Date.now();
      this.lastEvaluationStatus = 'success';
      return result;
    }, error => {
      this.lastEvaluationAtMs = Date.now();
      this.lastEvaluationStatus = 'failed';
      this.evaluationFailures++;
      throw error;
    });
    this.evaluation = pending;
    void pending.finally(() => { if (this.evaluation === pending) this.evaluation = null; }).catch(() => undefined);
    return pending;
  }

  private async evaluateOwned(): Promise<ScheduleEntity[]> {
    const key = 'scheduler:ownership';
    if (!await this.leases.acquire(key, this.ownerId, 30000)) return [];
    try {
      const now = Date.now();
      const due = (await this.schedules.list()).filter(s => s.enabled && s.nextRun !== null && s.nextRun <= now);
      for (const schedule of due) {
        // Renew before each occurrence so a long evaluation cannot outlive its lease.
        if (!await this.leases.renew(key, this.ownerId, 30000)) break;
        await this.enqueue(schedule, schedule.nextRun!, 'schedule');
      }
      return due;
    } finally { await this.leases.release(key, this.ownerId); }
  }

  async runNow(id: string) {
    const schedule = await this.schedules.findById(id);
    if (!schedule) throw new Error(`Schedule with id ${id} not found`);
    await this.enqueue(schedule, Date.now(), 'manual');
    return schedule;
  }

  start(ms = 60000) {
    if (this.intervalId) return;
    const poll = () => void this.evaluate().catch(error => logger.error('Scheduler evaluation failed', { error }));
    this.intervalId = setInterval(poll, ms);
    poll();
  }

  stop(): Promise<void> {
    if (this.intervalId) { clearInterval(this.intervalId); this.intervalId = null; }
    return this.evaluation?.then(() => undefined, () => undefined) ?? Promise.resolve();
  }

  private async enqueue(s: ScheduleEntity, occurrence: number, source: string) {
    const key = `schedule:${s.id}:occurrence:${occurrence}:suite:${s.suiteId}:environment:${s.environmentId || 'default'}`;
    const job = await this.jobs.enqueue(newJob({
      projectId: s.projectId, jobType: 'SUITE_EXECUTION',
      payload: { scheduleId: s.id, suiteId: s.suiteId, environmentId: s.environmentId,
        executionProfileId: s.executionProfileId, occurrence, source },
      createdBy: 'scheduler', maxAttempts: 3, idempotencyKey: key,
    }));
    let nextRun: number | null = null;
    try { nextRun = new CronExpression(s.cronExpression).nextRun(new Date(occurrence)); } catch { /* Invalid legacy expression. */ }
    await this.schedules.update(s.id, { lastStatus: 'running', lastRun: occurrence, nextRun });
    await this.events.executed('scheduler', s.id, s.projectId, 'Schedule', job.status === 'QUEUED' ? 'queued' : 'duplicate');
    return job;
  }
}
