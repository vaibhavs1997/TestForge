import { useClientPagination } from '../../../hooks/useClientPagination';
import { ClientPageControls } from '../../../components/tables/ClientPageControls';
import React from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { PageHeader } from '../../../components/layout/PageHeader';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ConfirmDialog } from '../../../components/shared/ConfirmDialog';
import { RightDrawer } from '../../../layouts/RightDrawer';
import { ProjectContextMissing } from '../../../components/shared/ProjectContextMissing';
import { projectStore } from '../../../store/projectStore';
import { projectModulePath } from '../../../routes/paths';
import { getApiErrorMessage } from '../../../services/apiHelpers';
import { useSuites, useTestCases } from '../hooks';
import { SuiteDetails } from '../components/SuiteDetails';
import type { TestSuite, TestSuiteFormData, SuiteExecutionPolicy, SuiteStatus } from '../types';

export function SuitePage() {
  const { projectId } = useParams();
  const selected = projectStore(state => state.selectedProjectId);
  const id = projectId ?? selected;
  return id ? <SuitePageContent key={id} projectId={id} /> : <ProjectContextMissing />;
}

function SuitePageContent({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const api = useSuites(projectId);
  const cases = useTestCases(projectId);
  const busy = api.isCreating || api.isUpdating || api.isDeleting || api.isAddingExecutionPlan ||
    api.isRemovingExecutionPlan || api.isReordering || api.isExecuting;
  const [search, setSearch] = React.useState('');
  const [filter, setFilter] = React.useState('All');
  const [selectedId, select] = React.useState('');
  const [error, setError] = React.useState('');
  const report = (reason: unknown) => setError(getApiErrorMessage(reason, 'Suite action failed. Please try again.'));
  const [toActivate, setToActivate] = React.useState<TestSuite>();
  const [toDelete, setToDelete] = React.useState<TestSuite>();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newSuiteName, setNewSuiteName] = React.useState('');
  const [newSuiteDescription, setNewSuiteDescription] = React.useState('');
  const [newSuiteTags, setNewSuiteTags] = React.useState('');
  const [newSuitePolicy, setNewSuitePolicy] = React.useState<SuiteExecutionPolicy>('Sequential');
  const [newSuiteStatus, setNewSuiteStatus] = React.useState<SuiteStatus>('Draft');
  const term = search.trim().toLowerCase();
  const matches = api.suites.filter(suite => (filter === 'All' || suite.status === filter) &&
    [suite.name, suite.description, ...suite.tags.map(tag => tag.name)].some(text => text?.toLowerCase().includes(term)));
  matches.sort((a, b) => b.createdAt - a.createdAt);
  const page = useClientPagination(matches);
  const suite = page.items.find(item => item.id === selectedId) ?? page.items[0];

  // When filters hide the selected suite, keep the visible replacement selected on reset.
  const visibleId = suite?.id;
  React.useEffect(() => {
    if (visibleId) select(visibleId);
  }, [visibleId]);

  const create = async (payload: TestSuiteFormData) => {
    setError('');
    try {
      const created = await api.createAsync({ projectId, ...payload });
      setFilter('All');
      setSearch('');
      select(created.id);
      page.onPageChange(1);
      return true;
    } catch (reason) { report(reason); return false; }
  };

  const handleCreateSuite = async () => {
    if (!newSuiteName.trim()) return;
    const tags = newSuiteTags
      .split(',')
      .map(t => t.trim())
      .filter(Boolean)
      .map((name, index) => ({ id: `tag-${Date.now()}-${index}`, name }));

    const payload: TestSuiteFormData = {
      name: newSuiteName,
      description: newSuiteDescription,
      tags,
      executionPlans: [],
      defaultEnvironmentId: '',
      executionPolicy: newSuitePolicy,
      estimatedDuration: 0,
      status: newSuiteStatus,
    };

    if (!await create(payload)) return;
    setNewSuiteName('');
    setNewSuiteDescription('');
    setNewSuiteTags('');
    setNewSuitePolicy('Sequential');
    setNewSuiteStatus('Draft');
    setCreateOpen(false);
  };

  const handleDuplicateSuite = (suite: TestSuite) => {
    const payload: TestSuiteFormData = {
      name: `${suite.name} (Copy)`,
      description: suite.description,
      tags: suite.tags.map(t => ({ ...t, id: `tag-${Date.now()}-${t.name}` })),
      executionPlans: suite.executionPlans.map(item => ({ ...item })),
      defaultEnvironmentId: suite.defaultEnvironmentId,
      executionPolicy: suite.executionPolicy,
      estimatedDuration: suite.estimatedDuration,
      status: 'Draft',
    };
    void create(payload);
  };

  const handleMovePlan = (suite: TestSuite, index: number, direction: 'up' | 'down') => {
    const plans = [...suite.executionPlans].sort((a, b) => a.order - b.order);
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= plans.length) return;

    const [moved] = plans.splice(index, 1);
    plans.splice(targetIndex, 0, moved);
    const orderedPlanIds = plans.map(p => p.executionPlanId);
    api.reorderExecutionPlans({ projectId, suiteId: suite.id, orderedPlanIds }, { onError: report });
  };

  const message = error && <p role="alert" className="my-3 text-sm text-error">{error}</p>;
  return (
    <div className="mx-auto max-w-7xl px-1 pb-8 sm:px-4">
      <PageHeader title="Test suites" description="Group execution plans for batch or scheduled runs.">
        <Link className="mr-2 text-sm text-primary hover:underline" to={projectModulePath(projectId, 'requirements', 'cases')}>Test cases</Link>
        <Button onClick={() => { setError(''); setCreateOpen(true); }}><Plus className="mr-2 h-4 w-4" aria-hidden />Create suite</Button>
      </PageHeader>
      {!createOpen && message}
      {api.isLoading ? <p role="status">Loading suites…</p> : api.isError ?
        <EmptyState title="Unable to load suites" action={{ label: 'Retry', onClick: () => void api.refetch() }} /> :
        !api.suites.length ? <EmptyState title="No test suites yet" description="Create a suite to run multiple plans together, or run tests directly."
          action={{ label: 'Run tests', onClick: () => navigate(projectModulePath(projectId, 'execution')) }}
          secondaryAction={{ label: 'Go to requirements', onClick: () => navigate(projectModulePath(projectId, 'requirements')) }} /> : (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
              <input type="search" aria-label="Search suites" value={search} placeholder="Search suites, descriptions or tags"
                className="h-10 min-w-0 flex-1 basis-60 rounded-lg border border-border bg-surface px-3 text-text"
                onChange={e => { setSearch(e.target.value); page.onPageChange(1); }} />
              <select aria-label="Suite status" value={filter} className="h-10 rounded-lg border border-border bg-surface px-3 text-text"
                onChange={e => { setFilter(e.target.value); page.onPageChange(1); }}>
                {['All', 'Active', 'Draft', 'Archived'].map(status =>
                  <option key={status} value={status}>{status === 'All' ? 'All statuses' : status}</option>)}
              </select>
              <span role="status" className="text-text-secondary">{matches.length} of {api.suites.length} suites</span>
            </div>
            {!suite ? <EmptyState title="No matching suites"
              action={{ label: 'Clear filters', onClick: () => { setSearch(''); setFilter('All'); } }} /> :
              <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)]">
                <div className="min-w-0">
                  <div className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-surface xl:max-h-[60vh]">
                    {page.items.map(item => (
                      <button key={item.id} aria-pressed={item.id === suite.id} onClick={() => { setError(''); select(item.id); }}
                        className="block w-full border-l-2 border-transparent p-4 text-left text-sm hover:bg-surface-secondary aria-pressed:border-primary aria-pressed:bg-primary/10">
                        <span className="block font-semibold text-text [overflow-wrap:anywhere]">{item.name}</span>
                        <span className="text-xs text-text-secondary">{item.status} · {item.executionPlans.length} plans</span>
                      </button>
                    ))}
                  </div>
                  <ClientPageControls {...page} />
                </div>
                <SuiteDetails key={suite.id} suite={suite} cases={cases.data ?? []} unavailable={cases.isError}
                  busy={busy} running={api.isExecuting} initialPlan={params.get('plan') ?? undefined}
                  run={async () => {
                    setError('');
                    try {
                      await api.executeAsync({ suiteId: suite.id });
                      navigate(projectModulePath(projectId, 'execution'));
                    } catch (reason) { report(reason); }
                  }}
                  duplicate={() => handleDuplicateSuite(suite)}
                  activate={() => setToActivate(suite)}
                  archive={() => { setError(''); api.update({ projectId, suiteId: suite.id, status: 'Archived' }, { onError: report }); }}
                  deleteSuite={() => setToDelete(suite)}
                  move={(index, direction) => { setError(''); handleMovePlan(suite, index, direction); }}
                  remove={executionPlanId => {
                    setError('');
                    api.removeExecutionPlan({ projectId, suiteId: suite.id, executionPlanId }, { onError: report });
                  }}
                  add={async executionPlanId => {
                    setError('');
                    try {
                      await api.addExecutionPlanAsync({ projectId, suiteId: suite.id, executionPlanId });
                      if (params.has('plan')) setParams(current => { current.delete('plan'); return current; }, { replace: true });
                      return true;
                    } catch (reason) { report(reason); return false; }
                  }} />
              </div>}
          </>
        )}
      <div className="mt-5 flex flex-wrap gap-4 text-sm text-primary">
        <Link to={projectModulePath(projectId, 'overview')}>Get started</Link>
        {!!api.suites.length && <Link to={projectModulePath(projectId, 'execution')}>Run tests</Link>}
      </div>
      {createOpen && (
        <RightDrawer title="Create test suite" onClose={() => { if (!api.isCreating) { setError(''); setCreateOpen(false); } }}>
          <form className="space-y-4" onSubmit={e => { e.preventDefault(); void handleCreateSuite(); }}>
            {message}
            <div>
              <label htmlFor="suite-Name" className='text-sm font-medium text-text'>Name *</label>
              <input
                id="suite-Name" data-initial-focus required value={newSuiteName}
                onChange={(e) => setNewSuiteName(e.target.value)}
                placeholder='Suite name'
                className='mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text'
              />
            </div>
            <div>
              <label htmlFor="suite-Description" className='text-sm font-medium text-text'>Description</label>
              <textarea
                id="suite-Description" value={newSuiteDescription}
                onChange={(e) => setNewSuiteDescription(e.target.value)}
                placeholder='Suite description'
                rows={3}
                className='mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text'
              />
            </div>
            <div>
              <label htmlFor="suite-Tags" className='text-sm font-medium text-text'>Tags (comma separated)</label>
              <input
                id="suite-Tags" value={newSuiteTags}
                onChange={(e) => setNewSuiteTags(e.target.value)}
                placeholder='Auth, Security, Critical'
                className='mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text'
              />
            </div>
            <div className='grid grid-cols-2 gap-4'>
              <div>
                <label htmlFor="suite-Policy" className='text-sm font-medium text-text'>Execution Policy</label>
                <select
                  id="suite-Policy" value={newSuitePolicy}
                  onChange={(e) => setNewSuitePolicy(e.target.value as SuiteExecutionPolicy)}
                  className='mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text'
                >
                  <option value='Sequential'>Sequential</option>
                  <option value='FailFast'>Fail Fast</option>
                  <option value='ContinueOnError'>Continue on Error</option>
                </select>
              </div>
              <div>
                <label htmlFor="suite-Status" className='text-sm font-medium text-text'>Status</label>
                <select
                  id="suite-Status" value={newSuiteStatus}
                  onChange={(e) => setNewSuiteStatus(e.target.value as SuiteStatus)}
                  className='mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text'
                >
                  <option value='Draft'>Draft</option>
                  <option value='Active'>Active</option>
                  <option value='Archived'>Archived</option>
                </select>
              </div>
            </div>
            <div className='flex justify-end gap-2 pt-2'>
              <Button type="button" variant="outline" disabled={api.isCreating} onClick={() => { setError(''); setCreateOpen(false); }}>Cancel</Button>
              <Button type="submit" disabled={api.isCreating || !newSuiteName.trim()}>Create suite</Button>
            </div>
          </form>
        </RightDrawer>
      )}

      <ConfirmDialog
        open={Boolean(toActivate)}
        title="Activate suite?"
        message={'Activating "' + toActivate?.name + '" locks its execution order and makes it available for runs.'}
        confirmLabel="Activate"
        onConfirm={() => {
          if (!toActivate) return;
          setError('');
          api.update({ projectId, suiteId: toActivate.id, status: 'Active' }, { onError: report });
          setToActivate(undefined);
        }}
        onCancel={() => setToActivate(undefined)}
      />
      <ConfirmDialog
        open={Boolean(toDelete)}
        title='Delete Test Suite'
        message={`Deleting "${toDelete?.name}" cannot be undone.`}
        confirmLabel='Delete'
        cancelLabel='Cancel'
        variant='destructive'
        onConfirm={() => {
          if (!toDelete) return;
          setError('');
          api.remove({ projectId, suiteId: toDelete.id }, { onError: report });
          setToDelete(undefined);
        }}
        onCancel={() => setToDelete(undefined)}
      />
    </div>
  );
};

export default SuitePage;
