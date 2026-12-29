import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiAxios } from '../../services/apiAxios';
import { Button } from '../../components/ui/Button';

type Proposal = { id: string; kind: string; status: string; title: string; designId?: string; assertions: unknown[];
  edge?: { field: string; strategy: string }; events: Array<{ action: string; actor: string; at: number }> };
type Policy = { providerIds: string[]; monthlyTokenLimit: number; monthlyUsdLimit: number; maxOutputTokens: number };
type Usage = { tokens: number; usd: number; records: Array<{ id: string; providerId: string; task: string; state: string; tokens: number; usd: number }> };
type Risk = { planId: string; score: number; reasons: string[]; samples: number; failures: number };
type Choice = { id: string; label: string };
type Context = { requirements: Choice[]; operations: Choice[]; environments: Choice[]; datasets: Choice[]; designs: Choice[] };
type Edge = { field: string; strategy: string; reason: string };
const field = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-text';
const panel = 'space-y-3 rounded-xl border border-border bg-surface p-4';
const initialAssertions = JSON.stringify([{ type: 'status', operator: 'equals', path: '', expected: 200 }], null, 2);

export function AiWorkbench({ projectId, base, providers }: { projectId: string; base: string; providers: Array<{ id: string; name: string; enabled: boolean }> }) {
  const client = useQueryClient();
  const context = useQuery({ queryKey: ['quality', projectId, 'workbench-context'], queryFn: async () =>
    (await apiAxios.get(base + '/workbench-context')).data.data as Context });
  const proposals = useQuery({ queryKey: ['quality', projectId, 'proposals'], queryFn: async () =>
    (await apiAxios.get(base + '/test-proposals')).data.data as Proposal[] });
  const routing = useQuery({ queryKey: ['quality', projectId, 'routing'], queryFn: async () =>
    (await apiAxios.get(base + '/ai-routing')).data.data as Policy | null });
  const usage = useQuery({ queryKey: ['quality', projectId, 'usage'], queryFn: async () =>
    (await apiAxios.get(base + '/ai-usage')).data.data as Usage });
  const [section, setSection] = useState<'drafts' | 'risk' | 'routing'>('drafts');
  const [refs, setRefs] = useState({ requirementId: '', operationId: '', environmentId: '', datasetId: '' });
  const [message, setMessage] = useState('');
  const [conversation, setConversation] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const [title, setTitle] = useState('');
  const [designId, setDesignId] = useState('');
  const [assertions, setAssertions] = useState(initialAssertions);
  const [useAI, setUseAI] = useState(false);
  const [edge, setEdge] = useState('');
  const [evidence, setEvidence] = useState<unknown>(null);
  const [benchmarkDataset, setBenchmarkDataset] = useState('');
  const [benchmark, setBenchmark] = useState<unknown>(null);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [changed, setChanged] = useState('');
  const [risk, setRisk] = useState<Risk[] | null>(null);
  const [providerIds, setProviderIds] = useState('');
  const [tokens, setTokens] = useState('100000');
  const [usd, setUsd] = useState('10');
  const [maxTokens, setMaxTokens] = useState('1024');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function request(path: string, body?: unknown, method: 'post' | 'put' | 'get' = 'post') {
    setBusy(true); setNotice('');
    try {
      const response = method === 'get' ? await apiAxios.get(base + path) :
        method === 'put' ? await apiAxios.put(base + path, body) : await apiAxios.post(base + path, body);
      await client.invalidateQueries({ queryKey: ['quality', projectId] });
      setNotice('Request completed.');
      return response.data.data;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Request failed.');
      return undefined;
    } finally { setBusy(false); }
  }
  const parseAssertions = () => {
    try { return JSON.parse(assertions); } catch { setNotice('Assertions must be valid JSON.'); return undefined; }
  };
  return <section className='space-y-4'>
    <nav aria-label='AI workbench sections' className='flex flex-wrap gap-2'>
      {(['drafts','risk','routing'] as const).map(s => <Button key={s} size='sm' variant={section === s ? 'default' : 'outline'}
        onClick={() => { setSection(s); setNotice(''); }}>{s[0].toUpperCase() + s.slice(1)}</Button>)}
    </nav>
    {notice && <p role='status' className='text-sm'>{notice}</p>}
    {section === 'drafts' && <>
      <section className={panel}><h2 className='font-semibold'>Create a reviewable test draft</h2>
        <p className='text-sm text-text-secondary'>Select project resources by ID. Proposals require approval and a separate apply action.</p>
        {(Object.keys(refs) as Array<keyof typeof refs>).map(key => {
          const choices = key === 'requirementId' ? context.data?.requirements : key === 'operationId' ? context.data?.operations :
            key === 'environmentId' ? context.data?.environments : context.data?.datasets;
          return <label key={key} className='block text-sm'>{key}
            <select className={field} value={refs[key]} onChange={e => setRefs({ ...refs, [key]: e.target.value })}>
              <option value=''>Select resource</option>{choices?.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select></label>;
        })}
        {context.error && <p role='alert'>Could not load project resources.</p>}
        <label className='block text-sm'>Conversation<textarea className={field} value={message} onChange={e => setMessage(e.target.value)}
          placeholder='Describe the test and expected HTTP status' maxLength={1000} /></label>
        <label className='flex items-center gap-2 text-sm'><input type='checkbox' checked={useAI} onChange={e => setUseAI(e.target.checked)} /> Use configured AI routing</label>
        {!!conversation.length && <div className='space-y-1 text-sm' aria-label='Conversation history'>
          {conversation.map((entry, index) => <p key={index} className='break-words'>{entry.role} · {entry.content}</p>)}
          <Button size='sm' variant='outline' onClick={() => setConversation([])}>Clear conversation</Button>
        </div>}
        <Button disabled={busy || !message.trim() || Object.values(refs).some(v => !v)} onClick={() => void (async () => {
          const messages = [...conversation, { role: 'user' as const, content: message }].slice(-9);
          const draft = await request('/conversation-draft', { ...refs, messages, useAI });
          if (draft) {
            setConversation([...messages, { role: 'assistant' as const, content: ('Draft: ' + draft.title + ' · ' + JSON.stringify(draft.assertions)).slice(0, 1000) }].slice(-9));
            setMessage('');
          }
        })()}>Draft from conversation</Button>
        <label className='block text-sm'>Test title<input className={field} value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label className='block text-sm'>Assertions JSON<textarea className={field + ' min-h-28'} value={assertions} onChange={e => setAssertions(e.target.value)} /></label>
        <Button variant='outline' disabled={busy || !title || Object.values(refs).some(v => !v)} onClick={() => {
          const parsed = parseAssertions(); if (parsed) void request('/test-proposals', { ...refs, kind: 'create', title, assertions: parsed });
        }}>Propose test</Button>
        <Button variant='outline' disabled={busy || !refs.operationId} onClick={() => void (async () => {
          const data = await request('/edge-cases/' + encodeURIComponent(refs.operationId), undefined, 'get');
          if (data) setEdges(data);
        })()}>Find schema edges</Button>
        {!!edges.length && <label className='block text-sm'>Edge mutation<select className={field} value={edge} onChange={e => setEdge(e.target.value)}>
          <option value=''>Select mutation</option>{edges.map((e,i) => <option key={i} value={String(i)}>{e.field} · {e.reason}</option>)}</select></label>}
        {edge !== '' && edges[Number(edge)] && <Button disabled={busy || !title} onClick={() => {
          const parsed = parseAssertions(); const selected = edges[Number(edge)];
          if (parsed) void request('/test-proposals', { ...refs, kind: 'create', title, assertions: parsed,
            edge: { field: selected.field, strategy: selected.strategy } });
        }}>Propose edge case</Button>}
      </section>
      <section className={panel}><h2 className='font-semibold'>Propose assertion repair</h2>
        <label className='block text-sm'>Existing design<select className={field} value={designId} onChange={e => { setDesignId(e.target.value); setEvidence(null); }}>
          <option value=''>Select design</option>{context.data?.designs.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
        <Button variant='outline' disabled={busy || !designId} onClick={() => void (async () => {
          const data = await request('/assertion-evidence/' + encodeURIComponent(designId), undefined, 'get'); if (data) setEvidence(data);
        })()}>Inspect failed assertions</Button>
        {evidence != null && <pre className='overflow-auto whitespace-pre-wrap text-xs'>{JSON.stringify(evidence, null, 2)}</pre>}
        <p className='text-sm text-text-secondary'>Edit the assertions JSON above to describe the intended contract. Changes create a draft requiring review.</p>
        <Button disabled={busy || !designId} onClick={() => { const parsed = parseAssertions();
          if (parsed) void request('/test-proposals', { kind: 'repair', designId, assertions: parsed }); }}>Propose repair</Button>
      </section>
      <section className={panel}><h2 className='font-semibold'>Proposal review and audit</h2>
        {proposals.error && <p role='alert'>Could not load proposals.</p>}
        {proposals.data?.length === 0 && <p className='text-sm'>No proposals yet.</p>}
        {proposals.data?.map(p => <article key={p.id} className='space-y-2 border-t border-border py-3 text-sm'>
          <h3 className='font-semibold'>{p.title} · {p.kind} · {p.status}</h3>
          {p.edge && <p>Mutation: {p.edge.field} · {p.edge.strategy}</p>}
          <pre className='overflow-auto whitespace-pre-wrap'>{JSON.stringify(p.assertions, null, 2)}</pre>
          <p className='text-text-secondary'>{p.events.map(e => e.action + ' by ' + e.actor + ' at ' + new Date(e.at).toLocaleString()).join(' / ')}</p>
          {p.status === 'pending' && (['approved','rejected'] as const).map(decision => <Button key={decision} size='sm' variant='outline'
            disabled={busy} onClick={() => void request('/test-proposals/' + p.id + '/decision', { decision })}>{decision === 'approved' ? 'Approve' : 'Reject'}</Button>)}
          {p.status === 'applying' && <Button disabled={busy} variant='outline' onClick={() =>
            void request('/test-proposals/' + p.id + '/recover')}>Recover interrupted application</Button>}
          {p.status === 'approved' && <Button disabled={busy} onClick={() => void request('/test-proposals/' + p.id + '/apply')}>Apply to draft</Button>}
        </article>)}
      </section>
    </>}
    {section === 'risk' && <section className={panel}><h2 className='font-semibold'>Historical regression ranking</h2>
      <label className='block text-sm'>Changed operation IDs, comma separated<input className={field} value={changed} onChange={e => setChanged(e.target.value)} /></label>
      <Button disabled={busy} onClick={() => void (async () => { const data = await request('/risk-ranking',
        { changedOperationIds: changed.split(',').map(s => s.trim()).filter(Boolean) }); if (data) setRisk(data); })()}>Rank ready plans</Button>
      {risk?.map(r => <p key={r.planId} className='border-t border-border py-2 text-sm'>{r.planId} · score {r.score} · {r.failures}/{r.samples} failures · {r.reasons.join(', ')}</p>)}
    </section>}
    {section === 'routing' && <section className={panel}><h2 className='font-semibold'>Provider routing and budget</h2>
      <p className='text-sm text-text-secondary'>Configure up to three enabled providers in fallback order. Budgets apply to governed workbench calls.</p>
      <p className='text-sm'>{providers.filter(p => p.enabled).map(p => p.name + ' · ' + p.id).join(' / ')}</p>
      <label className='block text-sm'>Provider IDs in order<input className={field} value={providerIds} onChange={e => setProviderIds(e.target.value)} /></label>
      <label className='block text-sm'>Monthly token limit<input className={field} type='number' value={tokens} onChange={e => setTokens(e.target.value)} /></label>
      <label className='block text-sm'>Monthly estimated USD limit<input className={field} type='number' value={usd} onChange={e => setUsd(e.target.value)} /></label>
      <label className='block text-sm'>Maximum output tokens<input className={field} type='number' value={maxTokens} onChange={e => setMaxTokens(e.target.value)} /></label>
      <Button disabled={busy} onClick={() => void request('/ai-routing', { providerIds: providerIds.split(',').map(s => s.trim()).filter(Boolean),
        monthlyTokenLimit: Number(tokens), monthlyUsdLimit: Number(usd), maxOutputTokens: Number(maxTokens) }, 'put')}>Save routing</Button>
      {routing.data && <p className='text-sm'>Current routing: {routing.data.providerIds.join(' → ')} · {routing.data.monthlyTokenLimit} tokens · ${routing.data.monthlyUsdLimit}/month</p>}
      {usage.data && <><h3 className='font-semibold'>Recorded usage</h3><p className='text-sm'>{usage.data.tokens} tokens · ${usage.data.usd.toFixed(4)} estimated</p>
        {usage.data.records.map(r => <p key={r.id} className='text-sm'>{r.task} · {r.providerId} · {r.state} · {r.tokens} tokens · ${r.usd.toFixed(4)}</p>)}</>}
      <h3 className='font-semibold'>Governed model benchmark</h3>
      <label className='block text-sm'>Evaluation dataset ID<input className={field} value={benchmarkDataset} onChange={e => setBenchmarkDataset(e.target.value.trim())} /></label>
      <Button disabled={busy || !benchmarkDataset || !routing.data} onClick={() => void (async () => {
        const data = await request('/benchmark', { datasetId: benchmarkDataset, providerIds: routing.data?.providerIds }); if (data) setBenchmark(data);
      })()}>Benchmark configured providers</Button>
      {benchmark != null && <pre className='overflow-auto whitespace-pre-wrap text-xs'>{JSON.stringify(benchmark, null, 2)}</pre>}
      {(routing.error || usage.error) && <p role='alert'>Could not load AI settings or usage.</p>}
    </section>}
  </section>;
}
