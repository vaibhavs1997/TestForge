const requiredChecks = ['configuration', 'deployment-environment', 'cors-origins', 'shared-stores',
  'rate-limiting', 'database', 'volume-binding', 'registry-version', 'database-permissions',
  'schema-shape', 'migration-markers', 'secret-key', 'replica-topology'];
const requiredDrillChecks = ['migration-rollback', 'process-transaction-loss', 'job-lease-recovery',
  'stale-worker-fencing', 'scheduler-lease-fencing', 'project-isolation', 'database-restore'];

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Evaluate operator-supplied evidence. This cannot certify host identity or fencing. */
export function evaluateTopologyEvidence(input: unknown) {
  const evidence = object(input);
  const nodes = Array.isArray(evidence.nodes) ? evidence.nodes : [];
  const ids = new Set<string>();
  let validNodes = 0;
  const bindings = new Set<string>();
  for (const value of nodes) {
    const node = object(value);
    const report = object(node.preflight);
    const checks = Array.isArray(report.checks) ? report.checks.map(object) : [];
    if (typeof node.nodeId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(node.nodeId) ||
        ids.has(node.nodeId) || report.target !== 'single' || report.status !== 'ready' ||
        typeof report.bindingFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(report.bindingFingerprint) ||
        !requiredChecks.every(id => checks.filter(check => check.id === id).length === 1 &&
          checks.find(check => check.id === id)?.status === 'pass') ||
        checks.some(check => check.status === 'fail')) continue;
    ids.add(node.nodeId);
    bindings.add(report.bindingFingerprint);
    validNodes++;
  }
  const drill = object(evidence.recovery);
  const drillChecks = Array.isArray(drill.checks) ? drill.checks : [];
  const recoveryReported = drill.status === 'passed' && drill.scope === 'disposable-postgres' &&
    drill.topology === 'single-host' && requiredDrillChecks.every(check => drillChecks.includes(check));
  const benchmark = object(evidence.benchmark);
  const results = Array.isArray(benchmark.results) ? benchmark.results.map(object) : [];
  const benchmarkReported = benchmark.writesCommitted === false &&
    ['global', 'project'].every(mode => results.some(result => result.mode === mode &&
      typeof result.samples === 'number' && result.samples > 0 &&
      typeof result.p95Ms === 'number' && Number.isFinite(result.p95Ms) && result.p95Ms >= 0));
  const checks = [
    { id: 'node-preflights', status: validNodes >= 2 ? 'reported' : 'missing', count: validNodes },
    { id: 'registry-binding-match', status: validNodes < 2 ? 'missing' : bindings.size === 1 ? 'reported' : 'mismatch' },
    { id: 'recovery-drill', status: recoveryReported ? 'reported' : 'missing' },
    { id: 'workspace-benchmark', status: benchmarkReported ? 'reported' : 'missing' },
    { id: 'cross-host-fencing', status: 'unverified' },
    { id: 'runtime-topology-guard', status: 'blocked' },
  ];
  return { status: 'blocked' as const, checks,
    limitations: ['Evidence is operator supplied and does not authenticate hosts or distinguish cloned databases.',
      'Single-host drills cannot certify cross-host recovery.',
      'Runtime configuration and storage locks prohibit multiple backend replicas.'] };
}
