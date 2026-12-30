import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronRight, Download } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { ErrorAlert } from '../../../components/shared/ErrorAlert';
import { useServices, useApiOperations } from '../../api/hooks';
import { useEnvironments } from '../../environment/hooks/useEnvironments';
import { useRequirements } from '../../requirements/hooks';
import { useExecution } from '../../execution/hooks';
import { useReports } from '../../report/hooks';
import { useKnowledgeFlows } from '../../knowledge/hooks';
import { datasetService } from '../../test-data/services/datasetService';
import { projectModulePath } from '../../../routes/paths';
import { nextAction } from '../utils/overview';
import { RunOverview } from './RunOverview';

export function PipelineDashboard({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const services = useServices(projectId);
  const ids = React.useMemo(() => services.services.map(s => s.id), [services.services]);
  const operations = useApiOperations(projectId, ids);
  const environments = useEnvironments(projectId);
  const requirements = useRequirements(projectId);
  const execution = useExecution(projectId);
  const results = useReports(projectId);
  const knowledge = useKnowledgeFlows(projectId);
  const datasets = useQuery({
    queryKey: ['project-datasets', projectId],
    queryFn: () => datasetService.listDatasets(projectId),
    enabled: !!projectId,
    staleTime: 30_000,
  });

  const sources = [services, operations, environments, requirements, execution, results];
  const loading = sources.some(source => source.isLoading);
  const error = sources.some(source => source.isError);
  const runs = [...execution.runs].sort((a, b) => b.createdAt - a.createdAt);
  const reports = [...results.reports].sort((a, b) => b.generatedAt - a.generatedAt);
  const latest = runs[0];
  const latestReport = latest && reports.find(r => r.executionRunId === latest.id);
  const pending = requirements.suggested.length;
  const action = nextAction(latest, pending, latestReport?.id);
  const count = operations.operations?.length ?? 0;
  const approved = requirements.approved.length;
  const hasTests = requirements.activeRequirements.length > 0;
  const steps = [
    { title: 'Import an API contract', detail: count ? count + (count === 1 ? ' operation available' : ' operations available') :
      'Choose Import API in the API workspace to load an OpenAPI, Swagger or Postman file.',
      done: count > 0, path: projectModulePath(projectId, 'apis'), label: 'Open APIs' },
    { title: 'Configure an environment', detail: environments.environments.length ?
      environments.environments.length + ' configured' : 'Set the base URL of an environment you are authorized to test.',
      done: environments.environments.length > 0, path: projectModulePath(projectId, 'apis'),
      state: { openEnvironmentManager: true }, label: 'Set up environment' },
    { title: 'Prepare and approve tests', detail: approved ? approved + ' approved' :
      hasTests ? 'Review the requirements and approve the tests you want to run.' : 'Add acceptance criteria or import requirements from Jira.',
      done: approved > 0, path: projectModulePath(projectId, 'requirements'), label: hasTests ? 'Review tests' : 'Add requirements' },
    { title: 'Run your tests', detail: latest ? 'Latest run: ' + latest.status : 'Choose the suite and verify the environment before starting.',
      done: !!latest, path: projectModulePath(projectId, 'execution'), label: 'Go to runs' },
    { title: 'Review results', detail: reports.length ? 'Open the latest generated report.' : 'Generate a report from a completed run.',
      done: !!reports.length, path: projectModulePath(projectId, 'reports', reports[0]?.id), label: 'Go to reports' },
  ];
  const next = steps.find(step => !step.done);
  const completed = steps.filter(step => step.done).length;
  const checklist = (
    <ol className="divide-y">
      {steps.map((step, index) => (
        <li key={step.title}>
          {!latest && next === step ? (
            <div className="flex flex-wrap items-center gap-3 bg-selected/50 px-4 py-5 sm:px-6">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-on-primary">{index + 1}</span>
              <div className="min-w-0 flex-1 basis-48">
                <h3>{step.title}</h3>
                <p className="text-support text-text-secondary">{step.detail}</p>
                {!count && <a className="mt-2 inline-flex items-center gap-2 text-support text-primary hover:underline"
                  href="/example-inventory.yaml" download><Download size={15} />Download example contract</a>}
              </div>
              <Button onClick={() => navigate(step.path, { state: step.state })}>{step.label}<ArrowRight size={16} className="ml-2" /></Button>
            </div>
          ) : (
            <Link to={step.path} state={step.state} className="flex items-center gap-3 px-4 py-4 hover:bg-surface-secondary sm:px-6">
              <span className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-support font-medium ' +
                (step.done ? 'bg-selected text-primary' : 'bg-background text-text-secondary')}>
                {step.done ? <><Check size={16} /><span className="sr-only">Complete</span></> : index + 1}
              </span>
              <span className="flex-1">
                <span className="block font-medium text-heading">{step.title}</span>
                <span className="text-support text-text-secondary">{step.detail}</span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-text-secondary" />
            </Link>
          )}
        </li>
      ))}
    </ol>
  );
  const resources = [
    { label: 'Test data', module: 'testdata', query: datasets, count: datasets.data?.length, unit: 'datasets' },
    { label: 'Knowledge', module: 'knowledge', query: knowledge, count: knowledge.flows.length, unit: 'flows' },
  ] as const;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader title="Overview" description={!latest && !loading && !error ? 'Follow the steps below to get your first test report. You can return to any step.' : undefined} />
      {error ? <ErrorAlert title="Could not load the full overview" message="Retry to refresh project progress. You can still open each workspace from the sidebar."
        onRetry={() => void client.refetchQueries({ type: 'active', predicate: q => q.state.status === 'error' && q.queryKey.includes(projectId) })} />
        : loading ? <p role="status">Loading project progress…</p> :
        <div className="space-y-6">
          {latest && <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-surface p-5 sm:p-6">
            <div>
              <p className="mb-1 text-support font-medium text-primary">Next action</p>
              <h2>{action.title}</h2>
            </div>
            <Button onClick={() => navigate(projectModulePath(projectId, action.module,
              'reportId' in action ? action.reportId : undefined))}>{action.label}<ArrowRight size={16} className="ml-2" /></Button>
          </section>}
          {latest && <RunOverview projectId={projectId} runs={runs} reports={reports} requirements={requirements.activeRequirements} pending={pending} />}
          <details key={latest ? 'active' : 'new'} open={!latest} className="rounded-lg border bg-surface">
            <summary className="cursor-pointer p-5 font-medium text-heading">
              Project setup <span className="ml-2 text-support font-normal text-text-secondary">{completed} of {steps.length} complete</span>
              <span className="mt-3 flex gap-1" role="progressbar" aria-label="Project setup progress"
                aria-valuemin={0} aria-valuenow={completed} aria-valuemax={steps.length}>
                {steps.map((step, i) => <span key={step.title} className={'h-1.5 flex-1 rounded-full ' + (i < completed ? 'bg-primary' : 'bg-border')} />)}
              </span>
            </summary>
            {checklist}
            {latest && !count && <a href="/example-inventory.yaml" download className="inline-block px-6 pb-4 text-primary hover:underline">Download example contract</a>}
          </details>
          <section aria-label="Optional resources" className="grid gap-3 sm:grid-cols-2">
            {resources.map(({ label, module, query, count: total, unit }) => (
              <Link key={module} to={projectModulePath(projectId, module)} className="flex items-center gap-3 rounded-lg border bg-surface p-4 hover:border-primary">
                <span className="flex-1 font-medium">{label}</span>
                <span className="text-support text-text-secondary">{query.isError ? 'Count unavailable' : query.isLoading ? 'Loading…' : total + ' ' + (total === 1 ? unit.slice(0, -1) : unit)}</span>
                <ChevronRight size={16} />
              </Link>
            ))}
          </section>
        </div>}
    </div>
  );
}

export default PipelineDashboard;
