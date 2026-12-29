import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { useServices, useApiOperations } from '../../api/hooks';
import { useEnvironments } from '../../environment/hooks/useEnvironments';
import { useRequirements } from '../../requirements/hooks';
import { useExecution } from '../../execution/hooks';
import { useReports } from '../../report/hooks';
import { useKnowledgeFlows } from '../../knowledge/hooks';
import { datasetService } from '../../test-data/services/datasetService';
import { projectModulePath } from '../../../routes/paths';
import {
  FolderOpen,
  Database,
  BookOpen,
  ListChecks,
  Play,
  BarChart3,
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronUp,
  Workflow,
} from 'lucide-react';

interface PipelineDashboardProps {
  projectId: string;
}

type StepKey = 'apis' | 'testdata' | 'knowledge' | 'requirements' | 'execution' | 'reports';

interface GoldenStep {
  key: StepKey;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  done: boolean;
  detail: string;
  path: string;
  actionLabel: string;
}

const formatAgo = (timestamp: number | null | undefined): string => {
  if (!timestamp) return '—';
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

export const PipelineDashboard: React.FC<PipelineDashboardProps> = ({ projectId }) => {
  const navigate = useNavigate();
  const [showFullPipeline, setShowFullPipeline] = React.useState(false);

  const { services } = useServices(projectId);
  const serviceIds = React.useMemo(() => services.map((s) => s.id), [services]);
  const { operations } = useApiOperations(projectId, serviceIds);
  const { environments } = useEnvironments(projectId);
  const { activeRequirements, suggested, approved } = useRequirements(projectId);
  const { runs } = useExecution(projectId);
  const { reports } = useReports(projectId);
  const { flows } = useKnowledgeFlows(projectId);
  const { data: datasets = [] } = useQuery({
    queryKey: ['project-datasets', projectId],
    queryFn: () => datasetService.listDatasets(projectId),
    enabled: !!projectId,
    staleTime: 30_000,
  });

  const opCount = operations?.length ?? 0;
  const sharedOperationCount = opCount;
  const displayedOperationCount = sharedOperationCount;
  const hasApis = displayedOperationCount > 0;
  const apiImportIsSyncing = false;
  const hasEnv = environments.length > 0;
  const hasTestData = datasets.length > 0;
  const hasKnowledge = flows.length > 0;
  const hasRequirements = activeRequirements.length > 0;
  const hasRuns = runs.length > 0;
  const hasReports = reports.length > 0;

  const latestRun = runs.length > 0 ? [...runs].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] : null;
  const latestReport = reports.length > 0 ? [...reports].sort((a, b) => (b.generatedAt || 0) - (a.generatedAt || 0))[0] : null;

  const steps: GoldenStep[] = React.useMemo(
    () => [
      {
        key: 'apis',
        label: 'Import API contract',
        description: 'OpenAPI, Postman, or Swagger — we map tests to your endpoints.',
        icon: FolderOpen,
        done: hasApis,
        detail: hasApis
          ? apiImportIsSyncing
            ? `${displayedOperationCount} operation(s) imported locally — syncing to the project workspace`
            : `${services.length} service(s), ${displayedOperationCount} operation(s)${hasEnv ? ` · ${environments.length} environment(s)` : ''}`
          : 'No API imported yet',
        path: projectModulePath(projectId, 'apis'),
        actionLabel: hasApis ? 'Manage APIs' : 'Import APIs',
      },
      {
        key: 'testdata',
        label: 'Test Data',
        description: 'Manage datasets and execution values for your API scenarios.',
        icon: Database,
        done: hasTestData,
        detail: hasTestData ? `${datasets.length} dataset(s)` : 'No test data configured',
        path: projectModulePath(projectId, 'testdata'),
        actionLabel: hasTestData ? 'Manage test data' : 'Add test data',
      },
      {
        key: 'knowledge',
        label: 'Knowledge',
        description: 'Capture project flows and context used for mapping and execution.',
        icon: BookOpen,
        done: hasKnowledge,
        detail: hasKnowledge ? `${flows.length} knowledge flow(s)` : 'No knowledge captured',
        path: projectModulePath(projectId, 'knowledge'),
        actionLabel: hasKnowledge ? 'Manage knowledge' : 'Add knowledge',
      },
      {
        key: 'requirements',
        label: 'Capture requirements & test cases',
        description: 'Paste acceptance criteria, import from Jira, generate and curate cases.',
        icon: ListChecks,
        done: hasRequirements,
        detail: hasRequirements
          ? `${activeRequirements.length} requirement(s) · ${suggested.length} suggested`
          : 'No requirements yet',
        path: projectModulePath(projectId, 'requirements'),
        actionLabel: hasRequirements ? 'Open requirements' : 'Add requirement',
      },
      {
        key: 'execution',
        label: 'Run tests',
        description: 'Execute ready plans from your requirements.',
        icon: Play,
        done: hasRuns,
        detail: latestRun
          ? `Last run ${latestRun.status} · ${formatAgo(latestRun.updatedAt)}`
          : 'No runs yet',
        path: projectModulePath(projectId, 'execution'),
        actionLabel: hasRuns ? 'View runs' : 'Run tests',
      },
      {
        key: 'reports',
        label: 'Review report',
        description: 'Share results — export or post to Jira when linked.',
        icon: BarChart3,
        done: hasReports,
        detail: latestReport
          ? `${latestReport.overallStatus} · ${formatAgo(latestReport.generatedAt)}`
          : 'No reports yet',
        path: latestReport
          ? projectModulePath(projectId, 'reports', latestReport.id)
          : projectModulePath(projectId, 'reports'),
        actionLabel: hasReports ? 'Open latest report' : 'View reports',
      },
    ],
    [
      projectId,
      hasApis,
      services.length,
      displayedOperationCount,
      apiImportIsSyncing,
      hasEnv,
      environments.length,
      hasTestData,
      datasets.length,
      hasKnowledge,
      flows.length,
      hasRequirements,
      activeRequirements.length,
      suggested.length,
      hasRuns,
      hasReports,
      latestRun,
      latestReport,
    ],
  );

  const requiredSteps = steps.filter(step => step.key !== 'testdata' && step.key !== 'knowledge');
  const optionalSteps = steps.filter(step => step.key === 'testdata' || step.key === 'knowledge');
  const nextStep = requiredSteps.find(step => !step.done) ?? requiredSteps[requiredSteps.length - 1];
  const completedCount = requiredSteps.filter(step => step.done).length;
  const progressPercent = Math.round((completedCount / requiredSteps.length) * 100);

  return (
    <div className="w-full px-4 py-8 lg:px-8">
      {!hasApis && <div className="mb-6 rounded-xl border border-border bg-surface p-4">
        <h2 className="font-semibold text-text">Start with an API contract</h2>
        <p className="mt-1 text-sm text-text-secondary">Import your contract or download an example to explore the workflow. Configure an authorized environment before running tests.</p>
        <a href="/example-inventory.yaml" download className="mt-2 inline-block text-sm text-primary underline">Download example contract</a>
      </div>}
      <div className="mb-4 flex items-center justify-between">
        <span className="text-sm font-medium text-text">Progress</span>
        <span className="text-sm text-text-secondary">
          {completedCount} of {requiredSteps.length} · {progressPercent}%
        </span>
      </div>
      <div className="mb-8 h-2 w-full overflow-hidden rounded-full bg-border">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <div className="space-y-3">
        {[...requiredSteps, ...optionalSteps].map((step, index) => {
          const Icon = step.icon;
          return (
            <Card
              key={step.key}
              className={`transition-colors ${step.key === nextStep.key && !step.done ? 'border-primary/40' : ''}`}
            >
              <CardContent className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface">
                    {step.done ? (
                      <CheckCircle2 className="h-5 w-5 text-green-600" />
                    ) : (
                      <Circle className="h-5 w-5 text-text-secondary" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-text-secondary">{index < requiredSteps.length ? `Step ${index + 1}` : 'Optional'}</span>
                      <Icon className="h-4 w-4 text-text-secondary" />
                    </div>
                    <p className="font-semibold text-text">{step.label}</p>
                    <p className="text-sm text-text-secondary">{step.detail}</p>
                  </div>
                </div>
                <Button variant={step.key === nextStep.key && !step.done ? "default" : "outline"} size="sm" onClick={() => navigate(step.path)}>
                  {step.actionLabel}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {false && <Card className="mt-8">
        <CardHeader className="pb-2">
          <button
            type="button"
            className="flex w-full items-center justify-between text-left"
            onClick={() => setShowFullPipeline((v) => !v)}
          >
            <CardTitle className="flex items-center gap-2 text-base">
              <Workflow className="h-4 w-4" />
              Full pipeline &amp; administration
            </CardTitle>
            {showFullPipeline ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </CardHeader>
        {showFullPipeline && (
          <CardContent className="space-y-3 text-sm text-text-secondary">
            <p>
              Analysis, knowledge flows, suites, readiness, and strategy tools live in the sidebar under{' '}
              <strong className="text-text">Administration</strong> and inside{' '}
              <strong className="text-text">Requirements → More</strong> when you need them.
            </p>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">{approved.length} approved requirements</Badge>
              <Badge variant="outline">{runs.length} execution runs</Badge>
              <Badge variant="outline">{reports.length} reports</Badge>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate(projectModulePath(projectId, 'pipeline'))}>
              Open pipeline view
            </Button>
          </CardContent>
        )}
      </Card>}
    </div>
  );
};

export default PipelineDashboard;
