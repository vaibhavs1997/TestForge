import { describe, expect, it } from 'vitest';
import { MetricsCollector } from './Metrics.js';

describe('Prometheus metrics', () => {
  it('reports distinct counters and bounded cumulative histogram buckets', () => {
    const metrics = new MetricsCollector();
    metrics.increment('jobs_total', { result: 'ok' });
    metrics.increment('jobs_total', { result: 'failed' });
    metrics.setGauge('active', 2);
    metrics.observe('duration_seconds', 0.08);
    metrics.observe('duration_seconds', 2);
    const text = metrics.getMetrics();
    expect(text).toContain('testforge_jobs_total{result="ok"} 1');
    expect(text).toContain('testforge_active 2');
    expect(text).toContain('testforge_duration_seconds_bucket{le="0.05"} 0');
    expect(text).toContain('testforge_duration_seconds_bucket{le="+Inf"} 2');
    expect(text).toContain('testforge_duration_seconds_sum 2.08');
  });
});
