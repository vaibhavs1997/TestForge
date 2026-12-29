import { describe, expect, it } from 'vitest';
import { evaluateTopologyEvidence } from './TopologyEvidence.js';

const ids = ['configuration', 'deployment-environment', 'cors-origins', 'shared-stores',
  'rate-limiting', 'database', 'volume-binding', 'registry-version', 'database-permissions',
  'schema-shape', 'migration-markers', 'secret-key', 'replica-topology'];
const preflight = { target: 'single', status: 'ready', bindingFingerprint: 'a'.repeat(64), checks: ids.map(id => ({ id, status: 'pass' })) };
const recovery = { status: 'passed', scope: 'disposable-postgres', topology: 'single-host',
  checks: ['migration-rollback', 'process-transaction-loss', 'job-lease-recovery',
    'stale-worker-fencing', 'scheduler-lease-fencing', 'project-isolation', 'database-restore'] };

describe('topology evidence', () => {
  it('reports supplied evidence while retaining the deployment guard', () => {
    const report = evaluateTopologyEvidence({ nodes: [{ nodeId: 'a', preflight }, { nodeId: 'b', preflight }],
      recovery, benchmark: { writesCommitted: false, results: [
        { mode: 'global', samples: 10, p95Ms: 2 }, { mode: 'project', samples: 10, p95Ms: 1 },
      ] } });
    expect(report.status).toBe('blocked');
    expect(report.checks.map(c => c.status)).toEqual(['reported', 'reported', 'reported', 'reported', 'unverified', 'blocked']);
  });
  it('detects mismatched registry bindings across reported hosts', () => {
    const report = evaluateTopologyEvidence({ nodes: [{ nodeId: 'a', preflight },
      { nodeId: 'b', preflight: { ...preflight, bindingFingerprint: 'b'.repeat(64) } }] });
    expect(report.checks[1].status).toBe('mismatch');
  });
  it('rejects duplicate nodes, missing checks and incomplete drills', () => {
    const report = evaluateTopologyEvidence({ nodes: [{ nodeId: 'a', preflight }, { nodeId: 'a', preflight },
      { nodeId: 'b', preflight: { ...preflight, checks: [] } }], recovery: { ...recovery, checks: [] } });
    expect(report.checks[0]).toMatchObject({ status: 'missing', count: 1 });
    expect(report.checks[2].status).toBe('missing');
    expect(evaluateTopologyEvidence(null).status).toBe('blocked');
  });
});
