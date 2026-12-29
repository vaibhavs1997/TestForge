import { describe, expect, it, vi } from 'vitest';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import { IncidentDiagnostics } from './IncidentDiagnostics.js';
import { AlertDelivery, DependencyHistory, evaluateObjectives, observabilityObjectives,
  OperationalMonitor, readJobSignals, webhookDelivery, type DependencyStates, type JobSignals } from './OperationalObservability.js';

const healthy: DependencyStates = { projects: 'healthy', mongodb: 'disabled', rag: 'healthy' };
const jobs: JobSignals = { state: 'available', queued: 0, running: 0, failed: 0, expiredLeases: 0,
  oldestQueuedMs: null, activeSchedulerLeases: 0, recentWorkers: null };
const objectives = observabilityObjectives({});

describe('operational observability', () => {
  it('validates configuration and HTTPS webhook settings', () => {
    expect(objectives).toMatchObject({ minimumRequests: 20, errorRate: .05, sampleIntervalMs: 30000 });
    expect(observabilityObjectives({ OBS_ERROR_RATE: '.2' }).errorRate).toBe(.2);
    for (const value of ['NaN', '-1', '2']) expect(() => observabilityObjectives({ OBS_ERROR_RATE: value })).toThrow();
    for (const url of ['http://example.org', 'https://user:pass@example.org', 'bad']) {
      expect(() => webhookDelivery({ OBS_WEBHOOK_URL: url })).toThrow();
    }
    expect(webhookDelivery({})).toBeUndefined();
  });
  it('retains bounded dependency transitions and records recovery', () => {
    const history = new DependencyHistory();
    history.record(healthy, 1);
    history.record({ ...healthy, projects: 'unhealthy' }, 2);
    history.record(healthy, 3);
    expect(history.snapshot().transitions).toEqual([
      { dependency: 'projects', from: 'healthy', to: 'unhealthy', atMs: 2 },
      { dependency: 'projects', from: 'unhealthy', to: 'healthy', atMs: 3 },
    ]);
    for (let i = 0; i < 50; i++) history.record({ ...healthy, projects: i % 2 ? 'healthy' : 'unhealthy' }, i + 4);
    expect(history.snapshot().transitions).toHaveLength(32);
  });
  it('evaluates service, job and scheduler objectives without alerting on disabled workers', () => {
    const http = new IncidentDiagnostics(() => 0);
    for (let i = 0; i < 19; i++) http.record(500, 1200);
    expect(evaluateObjectives(http.snapshot(), healthy, jobs, objectives)).toEqual([]);
    http.record(null, 0);
    const alerts = evaluateObjectives(http.snapshot(), { ...healthy, rag: 'unhealthy' },
      { ...jobs, queued: 1, expiredLeases: 1, oldestQueuedMs: objectives.queueAgeMs, recentWorkers: 0 },
      objectives, { scope: 'process', lastEvaluationAtMs: 1, lastEvaluationStatus: 'failed', evaluationFailures: 1 });
    expect(alerts).toEqual(['dependency_rag', 'http_error_rate', 'scheduler_evaluation_failed',
      'job_expired_lease', 'job_queue_age', 'job_workers_absent']);
    http.record(200, 1200);
    expect(evaluateObjectives(http.snapshot(), healthy, jobs, objectives)).toContain('http_slow_rate');
    expect(evaluateObjectives(http.snapshot(), healthy, { ...jobs, state: 'unavailable' }, objectives)).toContain('job_storage_unavailable');
  });
  it('deduplicates, retries failed delivery, repeats after cooldown and resolves', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue(undefined);
    const delivery = new AlertDelivery(1000, send);
    await delivery.update(['test'], 0);
    expect(delivery.snapshot()).toMatchObject({ pending: 1, lastDelivery: { status: 'failed' } });
    await delivery.update(['test'], 100);
    await delivery.update(['test'], 200);
    expect(send).toHaveBeenCalledTimes(2);
    await delivery.update(['test'], 1000);
    await delivery.update([], 1100);
    expect(send.mock.calls.map(call => call[0].state)).toEqual(['firing', 'firing', 'firing', 'resolved']);
    expect(delivery.snapshot()).toMatchObject({ active: [], pending: 0 });
  });
  it('summarizes only aggregate storage signals and handles missing storage', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ version: 3 }] }).mockResolvedValueOnce({
      rows: [{ queued: 2, running: 1, failed: 4, expired: 1, oldest: '1000', leases: 1, workers: null }],
    });
    const db = { query } as unknown as PostgresConnection;
    expect(await readJobSignals(db)).toMatchObject({ state: 'available', queued: 2, expiredLeases: 1, recentWorkers: null });
    expect(query.mock.calls[1][0]).not.toContain('payload');
    expect(query.mock.calls[1][0]).not.toContain('worker_heartbeats');
    expect(await readJobSignals()).toMatchObject({ state: 'disabled' });
    query.mockRejectedValueOnce(new Error('secret'));
    expect(await readJobSignals(db)).toMatchObject({ state: 'unavailable' });
  });
  it('coalesces samples and reports dependency failure and recovery', async () => {
    const check = vi.fn().mockRejectedValueOnce(new Error('secret')).mockResolvedValue(healthy);
    const monitor = new OperationalMonitor(objectives, check, async () => jobs);
    const first = monitor.sample();
    expect(monitor.sample()).toBe(first);
    await first;
    expect(monitor.snapshot().alerts).toContain('dependency_projects');
    await monitor.sample();
    expect(monitor.snapshot().alerts).not.toContain('dependency_projects');
    expect(monitor.snapshot().dependencies.transitions.length).toBeGreaterThan(0);
    await monitor.stop();
  });
});
