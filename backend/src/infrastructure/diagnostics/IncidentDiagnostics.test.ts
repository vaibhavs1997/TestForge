import { describe, expect, it } from 'vitest';
import { IncidentDiagnostics, parseDiagnosticWindow } from './IncidentDiagnostics.js';

describe('incident diagnostics', () => {
  it('aggregates bounded latency and error signals without request details', () => {
    const diagnostics = new IncidentDiagnostics(() => 120_000);
    for (let i = 0; i < 17; i++) diagnostics.record(200, 40);
    diagnostics.record(503, 1200);
    diagnostics.record(404, 120);
    diagnostics.record(null, 300);
    const snapshot = diagnostics.snapshot(5);
    expect(snapshot).toMatchObject({ scope: 'process', requests: 20, completed: 19,
      aborted: 1, serverErrors: 1, clientErrors: 1, slowRequests: 1,
      latencyMsUpperBounds: { p50: 50, p95: 2000 } });
    expect(snapshot.alerts).toEqual(['high_server_error_rate', 'high_abort_rate']);
    diagnostics.record(200, 1200);
    expect(diagnostics.snapshot().alerts).toContain('high_slow_request_rate');
  });
  it('expires minute buckets and handles empty traffic and overflow', () => {
    let now = 0;
    const diagnostics = new IncidentDiagnostics(() => now);
    diagnostics.record(200, 40_000);
    expect(diagnostics.snapshot(1).latencyMsUpperBounds.p95).toBeNull();
    now = 15 * 60_000;
    expect(diagnostics.snapshot(15).requests).toBe(0);
    diagnostics.record(200, 75);
    expect(diagnostics.snapshot(15)).toMatchObject({ requests: 1, latencyMsUpperBounds: { p95: 100 }, alerts: [] });
  });
  it('rejects invalid samples and window parameters', () => {
    const diagnostics = new IncidentDiagnostics(() => 1);
    diagnostics.record(999, 2);
    diagnostics.record(200, NaN);
    diagnostics.record(null, -1);
    expect(diagnostics.snapshot().requests).toBe(0);
    expect(parseDiagnosticWindow(undefined)).toBe(5);
    expect(parseDiagnosticWindow('15')).toBe(15);
    for (const value of ['0', '60', '1.0', ['1'], {}]) expect(() => parseDiagnosticWindow(value)).toThrow();
  });
});
