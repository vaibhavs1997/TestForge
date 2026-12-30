import type { ExecutionRunDto } from '../../../types/moduleContracts';

export type RunSnapshot = Pick<ExecutionRunDto, 'status' | 'summary'>;

export function runOutcome(run: RunSnapshot) {
  if (run.status === 'Running' || run.status === 'Pending' || run.status === 'Cancelled') return run.status;
  if (run.status === 'Failed' || run.summary.failed > 0 || run.summary.validationFailed > 0) return 'Failed';
  if (run.summary.blocked) return 'Blocked';
  if (run.summary.totalSteps && run.summary.passed === run.summary.totalSteps) return 'Passed';
  return 'Completed';
}

export function nextAction(latest: RunSnapshot | undefined, pending: number, reportId?: string) {
  const outcome = latest && runOutcome(latest);
  if (outcome === 'Running' || outcome === 'Pending') {
    return { title: 'Your latest run is ' + outcome.toLowerCase(), label: 'Monitor run', module: 'execution' } as const;
  }
  if (outcome === 'Failed' || outcome === 'Blocked') {
    return reportId
      ? { title: 'The latest run needs attention', label: 'Review report', module: 'reports', reportId } as const
      : { title: 'The latest run needs attention', label: 'Investigate run', module: 'execution' } as const;
  }
  if (pending) return {
    title: pending + (pending === 1 ? ' requirement needs review' : ' requirements need review'),
    label: 'Review requirements', module: 'requirements',
  } as const;
  if (outcome === 'Cancelled') return { title: 'The latest run was cancelled', label: 'View runs', module: 'execution' } as const;
  if (reportId) return { title: 'Your latest report is ready', label: 'Open report', module: 'reports', reportId } as const;
  return { title: 'Review your latest results', label: 'Go to reports', module: 'reports' } as const;
}
