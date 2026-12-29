import { AiWorkbench } from './AiWorkbench';
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiAxios } from '../../services/apiAxios';
import { API_BASE_URL } from '../../constants/api';
import { Button } from '../../components/ui/Button';

type Provider = { id: string; name: string; enabled: boolean };
type Review = { id: string; kind: string; evidenceId: string; status: string; reviewer?: string };
type Dataset = { id: string; name: string };
type EvaluationRun = { id: string; datasetId: string; results: Array<{ providerId: string; meanPrecision: number; meanRecall: number; errors: number }> };
const field = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text';
const panel = 'space-y-3 rounded-xl border border-border bg-surface p-4';
function useQualityQuery<T>(projectId: string, key: string, url: string) {
  return useQuery({ queryKey: ['quality', projectId, key], queryFn: async () => (await apiAxios.get(url)).data.data as T });
}
type MaintenanceSuggestion = {
  kind: string; priority: 'high' | 'medium' | 'low'; planIds: string[]; evidenceIds: string[];
  reason: string; action: string;
};
function MaintenancePanel({ projectId, url }: { projectId: string; url: string }) {
  const query = useQualityQuery<{ total: number; suggestions: MaintenanceSuggestion[]; historyWindow: number }>(
    projectId, 'maintenance', url);
  return <section className={panel}>
    <h2 className='font-semibold'>Plan maintenance</h2>
    <p className='text-sm text-text-secondary'>Review suggestions from saved plans and recent execution evidence. No plans are changed automatically.</p>
    <Button variant='outline' disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh suggestions</Button>
    {query.isLoading && <p role='status'>Loading suggestions…</p>}
    {query.error && <p role='alert'>Could not load maintenance suggestions.</p>}
    {query.data && <>
      <p className='text-sm'>{query.data.total} suggestions found. Showing up to 100, using the latest {query.data.historyWindow} completed steps per plan.</p>
      {!query.data.suggestions.length && <p className='text-sm text-text-secondary'>No suggestions found.</p>}
      {query.data.suggestions.map(item => <article key={item.kind + ':' + item.planIds[0]} className='space-y-1 border-t border-border py-3 text-sm'>
        <h3 className='font-semibold'>{item.priority.toUpperCase()} · {item.kind.replace(/-/g, ' ')}</h3>
        <p>{item.reason}</p><p>{item.action}</p>
        <p className='break-words text-text-secondary'>Plans: {item.planIds.join(', ')}</p>
        {!!item.evidenceIds.length && <p className='break-words text-text-secondary'>Evidence: {item.evidenceIds.join(', ')}</p>}
      </article>)}
    </>}
  </section>;
}
export function QualityPage({ projectId }: { projectId: string }) {
  const root = API_BASE_URL + '/projects/' + encodeURIComponent(projectId);
  const base = root + '/quality';
  const client = useQueryClient();
  const providers = useQualityQuery<Provider[]>(projectId, 'providers', root + '/ai/providers');
  const summary = useQualityQuery<{ counts: Record<string, number>; uncoveredApprovedRequirements: Array<{ id: string; title: string }> }>(projectId, 'summary', root + '/quality-summary');
  const reviews = useQualityQuery<Review[]>(projectId, 'reviews', base + '/reviews');
  const datasets = useQualityQuery<Dataset[]>(projectId, 'datasets', base + '/evaluation-datasets');
  const runs = useQualityQuery<EvaluationRun[]>(projectId, 'runs', base + '/evaluation-runs');
  const [tab, setTab] = useState<'overview' | 'knowledge' | 'evaluations' | 'reviews' | 'release' | 'regression' | 'maintenance' | 'workbench'>('overview');
  const [provider, setProvider] = useState('');
  const [compareProviders, setCompareProviders] = useState<string[]>([]);
  const [operations, setOperations] = useState('');
  const [failedPlans, setFailedPlans] = useState('');
  const [runId, setRunId] = useState('');
  const [dataset, setDataset] = useState('');
  const [fixtureRuns, setFixtureRuns] = useState('');
  const [question, setQuestion] = useState('');
  const [output, setOutput] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [fixture, setFixture] = useState(JSON.stringify({ name: 'Server failure', cases: [{ id: 'case1',
    evidence: [{ id: 'run:0', stepId: 'step1', category: 'server', statusCode: 503, failedValidations: 0 }],
    expectedEvidenceIds: ['run:0'] }] }, null, 2));
  async function action(path: string, body: unknown, show = false, projectRoute = false) {
    setBusy(true); setNotice(''); setOutput('');
    try {
      const url = (projectRoute ? root : base) + path;
      const response = path === '/business-rule-suggestions' ? await apiAxios.get(url) : await apiAxios.post(url, body);
      const data = response.data.data;
      if (show) setOutput(JSON.stringify(data, null, 2)); else setNotice('Saved.');
      await client.invalidateQueries({ queryKey: ['quality', projectId] });
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Request failed.'); }
    finally { setBusy(false); }
  }
  const error = [providers, summary, reviews, datasets, runs].find(q => q.error)?.error;
  return <main className='space-y-4 p-4 lg:p-6'>
    <header><h1 className='text-2xl font-semibold text-text'>Quality intelligence</h1>
      <p className='text-sm text-text-secondary'>Review evidence, compare models and prepare release summaries.</p></header>
    <nav aria-label='Quality sections' className='flex flex-wrap gap-2'>
      {(['overview','knowledge','evaluations','reviews','regression','maintenance','workbench','release'] as const).map(t => <Button key={t} size='sm'
        variant={tab === t ? 'default' : 'outline'} onClick={() => { setTab(t); setOutput(''); setNotice(''); }}>{t[0].toUpperCase() + t.slice(1)}</Button>)}
    </nav>
    {(notice || error) && <p role='status' className='rounded-lg border border-border p-3 text-sm'>{notice || error?.message}</p>}
    {(tab === 'knowledge' || tab === 'release' || tab === 'overview') && <label className='block text-sm'>AI provider (optional)
      <select className={field} value={provider} onChange={e => setProvider(e.target.value)}><option value=''>Use local evidence summary</option>
        {(providers.data || []).filter(p => p.enabled).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    {tab === 'overview' && <section className={panel}><h2 className='font-semibold'>Execution overview</h2>
      <pre className='overflow-auto text-sm'>{JSON.stringify(summary.data?.counts || {}, null, 2)}</pre>
      <label className='block text-sm'>Execution run ID<input className={field} value={runId} onChange={e => setRunId(e.target.value)} /></label>
      <Button disabled={busy || !runId.trim()} onClick={() => void action('/executions/' + encodeURIComponent(runId.trim()) + '/failure-analysis', provider ? { providerId: provider } : {}, true, true)}>Analyze failures</Button>
      <h3 className='font-semibold'>Uncovered approved requirements</h3>
      {(summary.data?.uncoveredApprovedRequirements || []).map(r => <p key={r.id} className='text-sm'>{r.title} · {r.id}</p>)}</section>}
    {tab === 'knowledge' && <section className={panel}><h2 className='font-semibold'>Ask project knowledge</h2>
      <label className='block text-sm'>Question<input className={field} value={question} onChange={e => setQuestion(e.target.value)} /></label>
      <Button disabled={busy || !question.trim()} onClick={() => void action('/knowledge-answer', { question, ...(provider ? { providerId: provider } : {}) }, true)}>Find answer</Button>
      <p className='text-xs text-text-secondary'>Requires the project knowledge index. Answers include source citations.</p></section>}
    {tab === 'evaluations' && <section className={panel}><h2 className='font-semibold'>Model evaluations</h2>
      <label className='block text-sm'>Seed from execution run IDs<input className={field} value={fixtureRuns} onChange={e => setFixtureRuns(e.target.value)} /></label>
      <Button variant='outline' disabled={busy || !fixtureRuns.trim()} onClick={() => void (async () => {
        setBusy(true); setNotice('');
        try {
          const data = (await apiAxios.post(base + '/evaluation-fixture', { name: 'Failure evidence review',
            runIds: fixtureRuns.split(',').map(s => s.trim()).filter(Boolean) })).data.data;
          setFixture(JSON.stringify(data, null, 2)); setNotice('Review the expected evidence IDs before saving.');
        } catch (err) { setNotice(err instanceof Error ? err.message : 'Could not load fixture.'); }
        finally { setBusy(false); }
      })()}>Load evidence for review</Button>
      <label className='block text-sm'>Evaluation dataset JSON<textarea className={field + ' min-h-40'} value={fixture} onChange={e => setFixture(e.target.value)} /></label>
      <Button disabled={busy} onClick={() => { try { void action('/evaluation-datasets', JSON.parse(fixture)); } catch { setNotice('Invalid JSON.'); } }}>Save dataset</Button>
      <label className='block text-sm'>Dataset<select className={field} value={dataset} onChange={e => setDataset(e.target.value)}><option value=''>Select dataset</option>
        {(datasets.data || []).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <fieldset className='space-y-1'><legend className='text-sm'>Compare up to three providers</legend>
        {(providers.data || []).filter(p => p.enabled).map(p => <label key={p.id} className='flex items-center gap-2 text-sm'>
          <input type='checkbox' checked={compareProviders.includes(p.id)} disabled={!compareProviders.includes(p.id) && compareProviders.length >= 3}
            onChange={e => setCompareProviders(current => e.target.checked ? [...current, p.id] : current.filter(id => id !== p.id))} />{p.name}</label>)}
      </fieldset>
      <Button disabled={busy || !dataset || !compareProviders.length} onClick={() => void action('/evaluation-datasets/' + dataset + '/compare', { providerIds: compareProviders }, true)}>Compare models</Button>
      {(runs.data || []).map(r => <div key={r.id} className='border-t border-border py-2 text-sm'>{r.datasetId} · {r.results.map(x => x.providerId + ' P ' + x.meanPrecision.toFixed(2) + ' R ' + x.meanRecall.toFixed(2)).join(' / ')}</div>)}</section>}
    {tab === 'reviews' && <section className={panel}><h2 className='font-semibold'>Review queue</h2>
      <Button disabled={busy} onClick={() => void action('/reviews/generate', {})}>Generate reviews</Button>
      {(reviews.data || []).map(r => <div key={r.id} className='flex flex-wrap items-center gap-2 border-t border-border py-2 text-sm'>
        <span className='flex-1'>{r.kind} · {r.evidenceId} · {r.status}</span>
        {r.status === 'pending' && (['approved','rejected'] as const).map(decision => <Button key={decision} size='sm' variant='outline' disabled={busy}
          onClick={() => void action('/reviews/' + r.id + '/decision', { decision })}>{decision === 'approved' ? 'Approve' : 'Reject'}</Button>)}</div>)}
    </section>}
    {tab === 'regression' && <section className={panel}><h2 className='font-semibold'>Regression selection</h2>
      <label className='block text-sm'>Changed operation IDs<input className={field} value={operations} onChange={e => setOperations(e.target.value)} /></label>
      <label className='block text-sm'>Failed plan IDs<input className={field} value={failedPlans} onChange={e => setFailedPlans(e.target.value)} /></label>
      <Button disabled={busy} onClick={() => void action('/regression-selection', {
        changedOperationIds: operations.split(',').map(s => s.trim()).filter(Boolean),
        failedPlanIds: failedPlans.split(',').map(s => s.trim()).filter(Boolean),
      }, true, true)}>Rank plans</Button>
      <Button variant='outline' disabled={busy} onClick={() => void action('/business-rule-suggestions', {}, true, true)}>Suggest business rules</Button>
    </section>}
    {tab === 'workbench' && <AiWorkbench key={projectId} projectId={projectId} base={base} providers={providers.data || []} />}
    {tab === 'maintenance' && <MaintenancePanel projectId={projectId} url={base + '/maintenance-suggestions'} />}
    {tab === 'release' && <section className={panel}><h2 className='font-semibold'>Release narrative</h2>
      <Button disabled={busy} onClick={() => void action('/release-narrative', provider ? { providerId: provider } : {}, true)}>Generate narrative</Button>
      <p className='text-xs text-text-secondary'>Narratives support review and do not approve a release.</p></section>}
    {output && <section className={panel}><h2 className='font-semibold'>Result</h2><pre className='overflow-auto whitespace-pre-wrap break-words text-xs'>{output}</pre></section>}
  </main>;
}
