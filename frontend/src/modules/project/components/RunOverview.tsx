import React from 'react';
import { Link } from 'react-router-dom';
import type { ExecutionRunDto } from '../../../types/moduleContracts';
import type { Report } from '../../report/types';
import { projectModulePath } from '../../../routes/paths';
import { runOutcome } from '../utils/overview';

interface Props {
  projectId: string;
  runs: ExecutionRunDto[];
  reports: Report[];
  requirements: { id: string; title: string }[];
  pending: number;
}

export function RunOverview({ projectId, runs, reports, requirements, pending }: Props) {
  const latest = runs[0];
  const { passed, totalSteps, failed } = latest.summary;
  const metrics = [
    { label: 'Steps passed', value: passed + ' / ' + totalSteps, path: 'execution' },
    { label: 'Failed steps', value: failed, path: 'execution' },
    { label: 'Pending review', value: pending, path: 'requirements' },
  ] as const;

  return (
    <div className="space-y-6">
      <section aria-label="Latest run and reviews" className="grid grid-cols-3 divide-x rounded-lg border bg-surface">
        {metrics.map(metric => <Link key={metric.label} to={projectModulePath(projectId, metric.path)}
          className="flex flex-col justify-between gap-2 px-3 py-4 hover:bg-surface-secondary sm:p-5">
          <span className="text-support text-text-secondary">{metric.label}</span>
          <span className={'text-lg font-semibold tabular-nums sm:text-2xl ' +
            (metric.label === 'Failed steps' && failed ? 'text-error' : 'text-heading')}>{metric.value}</span>
        </Link>)}
      </section>
      <section aria-label="Recent runs" className="rounded-lg border bg-surface">
        <div className="flex items-center justify-between p-5">
          <h2>Recent runs</h2>
          <Link className="font-medium text-primary hover:underline" to={projectModulePath(projectId, 'execution')}>View all runs</Link>
        </div>
        <ul className="divide-y border-t">
          {runs.slice(0, 5).map(run => {
            const report = reports.find(r => r.executionRunId === run.id);
            const requirement = requirements.find(r => r.id === run.requirementId);
            const outcome = runOutcome(run);
            const color = outcome === 'Passed' ? 'text-success' :
              outcome === 'Failed' ? 'text-error' : outcome === 'Blocked' ? 'text-warning' : 'text-text';
            return (
              <li key={run.id}>
                <Link state={report ? undefined : { overviewRunId: run.id }} to={report ? projectModulePath(projectId, 'reports', report.id) : projectModulePath(projectId, 'execution')}
                  className="flex items-center gap-4 px-5 py-3 hover:bg-surface-secondary">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{requirement?.title || 'Run ' + run.id.slice(0, 8)}</span>
                    <time className="text-text-secondary">{new Date(run.createdAt).toLocaleString()}</time>
                  </span>
                  <span className="hidden text-support text-text-secondary sm:inline">{run.summary.passed} of {run.summary.totalSteps} steps passed</span>
                  <span className={'w-20 text-right font-medium ' + color}>{outcome}</span>
                  <span className="hidden w-24 text-right text-support text-primary md:inline">{report ? 'Open report' : 'View run'}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
