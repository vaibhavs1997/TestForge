const MINUTE = 60_000;
const CAPACITY = 15;
const LATENCY_BOUNDS_MS = [50, 100, 250, 500, 1000, 2000, 5000, 10000, 30000];
export type DiagnosticWindow = 1 | 5 | 15;

interface Bucket {
  minute: number;
  completed: number;
  aborted: number;
  serverErrors: number;
  clientErrors: number;
  slow: number;
  latency: number[];
}
function emptyBucket(minute: number): Bucket {
  return { minute, completed: 0, aborted: 0, serverErrors: 0, clientErrors: 0, slow: 0,
    latency: Array(LATENCY_BOUNDS_MS.length + 1).fill(0) };
}

/** Fixed-size, process-local HTTP aggregates. No URLs, identities or payloads are retained. */
export class IncidentDiagnostics {
  private readonly buckets: (Bucket | undefined)[] = Array(CAPACITY);
  constructor(private readonly now: () => number = Date.now) {}

  record(status: number | null, durationMs: number) {
    if (!Number.isFinite(durationMs) || durationMs < 0 ||
        (status !== null && (!Number.isInteger(status) || status < 100 || status > 599))) return;
    const minute = Math.floor(this.now() / MINUTE);
    const index = ((minute % CAPACITY) + CAPACITY) % CAPACITY;
    let bucket = this.buckets[index];
    if (!bucket || bucket.minute !== minute) this.buckets[index] = bucket = emptyBucket(minute);
    if (status === null) { bucket.aborted++; return; }
    bucket.completed++;
    if (status >= 500) bucket.serverErrors++;
    else if (status >= 400) bucket.clientErrors++;
    if (durationMs >= 1000) bucket.slow++;
    const bound = LATENCY_BOUNDS_MS.findIndex(limit => durationMs <= limit);
    bucket.latency[bound < 0 ? LATENCY_BOUNDS_MS.length : bound]++;
  }

  snapshot(windowMinutes: DiagnosticWindow = 5) {
    if (![1, 5, 15].includes(windowMinutes)) throw new Error('Invalid diagnostics window.');
    const now = this.now();
    const minute = Math.floor(now / MINUTE);
    const first = minute - windowMinutes + 1;
    const sum = emptyBucket(first);
    for (const bucket of this.buckets) {
      if (!bucket || bucket.minute < first || bucket.minute > minute) continue;
      sum.completed += bucket.completed;
      sum.aborted += bucket.aborted;
      sum.serverErrors += bucket.serverErrors;
      sum.clientErrors += bucket.clientErrors;
      sum.slow += bucket.slow;
      bucket.latency.forEach((count, index) => { sum.latency[index] += count; });
    }
    const quantile = (fraction: number): number | null => {
      if (!sum.completed) return null;
      const target = Math.ceil(sum.completed * fraction);
      let count = 0;
      for (let i = 0; i < sum.latency.length; i++) {
        count += sum.latency[i];
        if (count >= target) return LATENCY_BOUNDS_MS[i] ?? null;
      }
      return null;
    };
    const total = sum.completed + sum.aborted;
    const alerts: string[] = [];
    if (total >= 20 && sum.serverErrors / total >= .05) alerts.push('high_server_error_rate');
    if (total >= 20 && sum.aborted / total >= .05) alerts.push('high_abort_rate');
    if (sum.completed >= 20 && sum.slow / sum.completed >= .05) alerts.push('high_slow_request_rate');
    return { scope: 'process' as const, windowMinutes, windowStartMs: first * MINUTE, capturedAtMs: now,
      requests: total, completed: sum.completed, aborted: sum.aborted, serverErrors: sum.serverErrors,
      clientErrors: sum.clientErrors, slowRequests: sum.slow,
      latencyMsUpperBounds: { p50: quantile(.5), p95: quantile(.95) }, alerts };
  }
}

export const incidentDiagnostics = new IncidentDiagnostics();

export function parseDiagnosticWindow(value: unknown): DiagnosticWindow {
  if (value === undefined) return 5;
  if (value === '1') return 1;
  if (value === '5') return 5;
  if (value === '15') return 15;
  throw new Error('Window must be 1, 5 or 15 minutes.');
}
