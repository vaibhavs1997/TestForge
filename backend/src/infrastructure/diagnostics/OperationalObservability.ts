import type { PostgresConnection } from '../database/PostgresConnection.js';
import { secureHttpExecutor } from '../http/SecureHttpExecutor.js';
import { incidentDiagnostics } from './IncidentDiagnostics.js';

export type HealthState = 'healthy' | 'unhealthy' | 'disabled';
export type DependencyStates = Record<'projects' | 'mongodb' | 'rag', HealthState>;
export interface JobSignals {
  state: 'available' | 'disabled' | 'unavailable';
  queued: number; running: number; failed: number; expiredLeases: number;
  oldestQueuedMs: number | null; activeSchedulerLeases: number;
  recentWorkers: number | null;
}
const emptyJobs = (state: JobSignals['state']): JobSignals => ({
  state, queued: 0, running: 0, failed: 0, expiredLeases: 0,
  oldestQueuedMs: null, activeSchedulerLeases: 0, recentWorkers: null,
});

/** Aggregate only. Never select job payloads, project identifiers or lease owners. */
export async function readJobSignals(db?: PostgresConnection, heartbeatEnabled = false): Promise<JobSignals> {
  if (!db) return emptyJobs('disabled');
  try {
    const version = (await db.query('SELECT version FROM testforge.project_registry')).rows[0]?.version;
    if (version !== 3) return emptyJobs('disabled');
    const result = await db.query<{ queued: number; running: number; failed: number; expired: number;
      oldest: string | null; leases: number; workers: number | null }>(`
      SELECT count(*) FILTER (WHERE status='QUEUED')::int AS queued,
        count(*) FILTER (WHERE status='RUNNING')::int AS running,
        count(*) FILTER (WHERE status='FAILED')::int AS failed,
        count(*) FILTER (WHERE status='RUNNING' AND lease_expires_at < extract(epoch from clock_timestamp())*1000)::int AS expired,
        (min(created_at) FILTER (WHERE status='QUEUED'))::text AS oldest,
        (SELECT count(*)::int FROM testforge.scheduler_leases WHERE expires_at > clock_timestamp()) AS leases,
        ${heartbeatEnabled ? "(SELECT count(*)::int FROM testforge.worker_heartbeats WHERE seen_at > clock_timestamp() - interval '45 seconds')" : 'NULL::int'} AS workers
      FROM testforge.durable_jobs
    `);
    const r = result.rows[0];
    if (!r) return emptyJobs('unavailable');
    return { state: 'available', queued: r.queued, running: r.running, failed: r.failed,
      expiredLeases: r.expired, oldestQueuedMs: r.oldest === null ? null : Math.max(0, Date.now() - Number(r.oldest)),
      activeSchedulerLeases: r.leases, recentWorkers: r.workers };
  } catch { return emptyJobs('unavailable'); }
}

export interface Objectives {
  minimumRequests: number; errorRate: number; slowRate: number; queueAgeMs: number;
  sampleIntervalMs: number; notificationCooldownMs: number;
}
function numberSetting(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number) {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error('Invalid observability setting: ' + name);
  return n;
}
export function observabilityObjectives(env: NodeJS.ProcessEnv): Objectives {
  return {
    minimumRequests: numberSetting(env, 'OBS_MIN_REQUESTS', 20, 1, 1000000),
    errorRate: numberSetting(env, 'OBS_ERROR_RATE', .05, .001, 1),
    slowRate: numberSetting(env, 'OBS_SLOW_RATE', .05, .001, 1),
    queueAgeMs: numberSetting(env, 'OBS_QUEUE_AGE_MS', 300000, 1000, 86400000),
    sampleIntervalMs: numberSetting(env, 'OBS_SAMPLE_INTERVAL_MS', 30000, 5000, 300000),
    notificationCooldownMs: numberSetting(env, 'OBS_NOTIFICATION_COOLDOWN_MS', 300000, 1000, 86400000),
  };
}

type Transition = { dependency: keyof DependencyStates; from: HealthState; to: HealthState; atMs: number };
export class DependencyHistory {
  private current: DependencyStates | null = null;
  private transitions: Transition[] = [];
  private checkedAtMs: number | null = null;
  record(states: DependencyStates, atMs: number) {
    if (this.current) {
      for (const dependency of Object.keys(states) as (keyof DependencyStates)[]) {
        if (this.current[dependency] !== states[dependency]) {
          this.transitions.push({ dependency, from: this.current[dependency], to: states[dependency], atMs });
        }
      }
      this.transitions = this.transitions.slice(-32);
    }
    this.current = { ...states };
    this.checkedAtMs = atMs;
  }
  snapshot() {
    return { current: this.current && { ...this.current }, checkedAtMs: this.checkedAtMs,
      transitions: this.transitions.map(t => ({ ...t })) };
  }
}
export type SchedulerSignals = { scope: 'process'; lastEvaluationAtMs: number | null; lastEvaluationStatus: 'success' | 'failed' | null; evaluationFailures: number };
export function evaluateObjectives(
  http: ReturnType<typeof incidentDiagnostics.snapshot>, dependencies: DependencyStates | null,
  jobs: JobSignals, objectives: Objectives, scheduler?: SchedulerSignals,
): string[] {
  const alerts: string[] = [];
  if (dependencies) for (const name of Object.keys(dependencies) as (keyof DependencyStates)[]) {
    if (dependencies[name] === 'unhealthy') alerts.push('dependency_' + name);
  }
  if (http.requests >= objectives.minimumRequests &&
      (http.serverErrors + http.aborted) / http.requests >= objectives.errorRate) alerts.push('http_error_rate');
  if (http.completed >= objectives.minimumRequests &&
      http.slowRequests / http.completed >= objectives.slowRate) alerts.push('http_slow_rate');
  if (scheduler?.lastEvaluationStatus === 'failed') alerts.push('scheduler_evaluation_failed');
  if (jobs.state === 'unavailable') alerts.push('job_storage_unavailable');
  if (jobs.state === 'available') {
    if (jobs.expiredLeases > 0) alerts.push('job_expired_lease');
    if (jobs.oldestQueuedMs !== null && jobs.oldestQueuedMs >= objectives.queueAgeMs) alerts.push('job_queue_age');
    if (jobs.queued > 0 && jobs.recentWorkers === 0) alerts.push('job_workers_absent');
  }
  return alerts;
}

export type AlertEvent = { alert: string; state: 'firing' | 'resolved'; atMs: number };
export class AlertDelivery {
  private active = new Map<string, number>();
  private pending = new Map<string, AlertEvent>();
  private lastDelivery: { atMs: number; status: 'sent' | 'failed' } | null = null;
  private busy = false;
  constructor(private readonly cooldown: number, private readonly send?: (event: AlertEvent) => Promise<void>) {}
  async update(alerts: string[], now: number) {
    if (this.busy) return;
    this.busy = true;
    try {
      const next = new Set(alerts);
      for (const alert of next) {
        const last = this.active.get(alert);
        if (last === undefined || now - last >= this.cooldown) {
          this.pending.set(alert, { alert, state: 'firing', atMs: now });
          this.active.set(alert, now);
        }
      }
      for (const alert of this.active.keys()) {
        if (!next.has(alert)) {
          this.active.delete(alert);
          this.pending.set(alert, { alert, state: 'resolved', atMs: now });
        }
      }
      if (!this.send) { this.pending.clear(); return; }
      for (const [key, event] of this.pending) {
        try {
          await this.send(event);
          this.lastDelivery = { atMs: now, status: 'sent' };
          this.pending.delete(key);
        } catch {
          this.lastDelivery = { atMs: now, status: 'failed' };
          // Retain the latest transition for retry at the next sample.
        }
      }
    } finally { this.busy = false; }
  }
  snapshot() {
    return { enabled: Boolean(this.send), active: [...this.active.keys()], pending: this.pending.size,
      lastDelivery: this.lastDelivery && { ...this.lastDelivery } };
  }
}

export function webhookDelivery(env: NodeJS.ProcessEnv) {
  const url = env.OBS_WEBHOOK_URL;
  if (!url) return undefined;
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error('Invalid OBS_WEBHOOK_URL.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash) {
    throw new Error('OBS_WEBHOOK_URL must be an HTTPS URL without credentials or fragments.');
  }
  const token = env.OBS_WEBHOOK_TOKEN;
  return async (event: AlertEvent) => {
    await secureHttpExecutor.execute({ url, method: 'POST', timeout: 5000, proxy: false,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      data: { source: 'qualyntra', ...event }, maxContentLength: 16384, maxBodyLength: 16384,
    });
  };
}

export class OperationalMonitor {
  readonly dependencies = new DependencyHistory();
  private jobs: JobSignals = emptyJobs('disabled');
  private alerts: string[] = [];
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private readonly delivery: AlertDelivery;
  constructor(readonly objectives: Objectives, private readonly check: () => Promise<DependencyStates>,
    private readonly readJobs: () => Promise<JobSignals>, send?: (event: AlertEvent) => Promise<void>,
    private readonly readScheduler?: () => SchedulerSignals) {
    this.delivery = new AlertDelivery(objectives.notificationCooldownMs, send);
  }
  sample(): Promise<void> {
    if (this.running) return this.running;
    this.running = (async () => {
      let states: DependencyStates;
      try { states = await this.check(); }
      catch { states = { projects: 'unhealthy', mongodb: 'unhealthy', rag: 'unhealthy' }; }
      const now = Date.now();
      this.dependencies.record(states, now);
      try { this.jobs = await this.readJobs(); } catch { this.jobs = emptyJobs('unavailable'); }
      this.alerts = evaluateObjectives(incidentDiagnostics.snapshot(5), states, this.jobs, this.objectives, this.readScheduler?.());
      await this.delivery.update(this.alerts, now);
    })().finally(() => { this.running = undefined; });
    return this.running;
  }
  start() {
    if (this.timer) return;
    void this.sample();
    this.timer = setInterval(() => { void this.sample(); }, this.objectives.sampleIntervalMs);
    this.timer.unref();
  }
  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.running;
  }
  snapshot() {
    return { scope: 'process' as const, dependencies: this.dependencies.snapshot(), jobs: { ...this.jobs },
      scheduler: this.readScheduler?.() ?? null, objectives: { ...this.objectives }, alerts: [...this.alerts], delivery: this.delivery.snapshot() };
  }
}
