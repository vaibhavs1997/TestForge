import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiAxios } from '../../services/apiAxios';
import { API_BASE_URL } from '../../constants/api';
import { Button } from '../../components/ui/Button';

type Condition = { sourcePlanId: string; path: string; operator: 'equals' | 'notEquals' | 'exists'; value?: string | number | boolean | null };
type Binding = { sourcePlanId: string; responsePath: string; targetPath: string };
type Node = { planId: string; when?: Condition; bindings: Binding[] };
type Workflow = { id: string; name: string; nodes: Node[] };
type Plan = { id: string; operationId: string };
type Mock = { id: string; method: string; path: string; status: number; body: unknown };
type History = { runId: string; recordedAt: number; integrityValid: boolean; evidence: unknown };
type Dataset = { id: string; name: string };
const field = 'h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-text';
const panel = 'space-y-3 rounded-xl border border-border bg-surface p-4';
const read = async <T,>(url: string): Promise<T> => (await apiAxios.get(url)).data.data as T;
const send = async <T,>(method: 'post' | 'put' | 'delete', url: string, body?: unknown): Promise<T> =>
  (await apiAxios.request({ method, url, data: body })).data.data as T;
function message(error: unknown) {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as { response?: { data?: { message?: string } } }).response;
    if (response?.data?.message) return response.data.message;
  }
  return error instanceof Error ? error.message : 'Request failed';
}
function useAutomationQuery<T>(projectId: string, key: string, url: string) {
  return useQuery({ queryKey: ['automation', projectId, key], queryFn: () => read<T>(url) });
}
export function AutomationPage({ projectId }: { projectId: string }) {
  const base = API_BASE_URL + '/projects/' + encodeURIComponent(projectId) + '/automation';
  const client = useQueryClient();
  const workflows = useAutomationQuery<Workflow[]>(projectId, 'workflows', base + '/workflows');
  const plans = useAutomationQuery<Plan[]>(projectId, 'plans', base + '/plans');
  const mocks = useAutomationQuery<Mock[]>(projectId, 'mocks', base + '/mocks');
  const history = useAutomationQuery<History[]>(projectId, 'history', base + '/history');
  const datasets = useAutomationQuery<Dataset[]>(projectId, 'datasets', API_BASE_URL + '/projects/' + encodeURIComponent(projectId) + '/test-data/datasets');
  const [tab, setTab] = useState<'workflows' | 'data' | 'mocks' | 'history'>('workflows');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [nodes, setNodes] = useState<Node[]>([]);
  const [nextPlan, setNextPlan] = useState('');
  const [dataset, setDataset] = useState('');
  const [count, setCount] = useState(10);
  const [seed, setSeed] = useState('example');
  const [rules, setRules] = useState('{}');
  const [preview, setPreview] = useState('');
  const [method, setMethod] = useState('GET');
  const [mockPath, setMockPath] = useState('/items/:id');
  const [status, setStatus] = useState(200);
  const [body, setBody] = useState('{"id": 1}');
  const [selectedHistory, setSelectedHistory] = useState('');
  async function action(work: () => Promise<void>) {
    setBusy(true); setNotice('');
    try { await work(); } catch (error) { setNotice(message(error)); } finally { setBusy(false); }
  }
  async function refresh() { await client.invalidateQueries({ queryKey: ['automation', projectId] }); }
  function edit(workflow?: Workflow) {
    setId(workflow?.id || ''); setName(workflow?.name || ''); setNodes(structuredClone(workflow?.nodes || [])); setNextPlan('');
  }
  function changeNode(index: number, node: Node) { setNodes(current => current.map((n, i) => i === index ? node : n)); }
  function move(index: number, delta: number) {
    setNodes(current => { const next = [...current]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; return next; });
  }
  const label = (planId: string) => {
    const plan = plans.data?.find(p => p.id === planId);
    return plan ? plan.operationId + ' · ' + plan.id : planId;
  };
  const loadError = [workflows, plans, mocks, history, datasets].find(q => q.error)?.error;
  return <main className='space-y-5 p-4 lg:p-6'>
    <header><h1 className='text-2xl font-semibold text-text'>Test automation</h1>
      <p className='text-sm text-text-secondary'>Design workflows, generate data, serve mock responses and inspect recorded runs.</p></header>
    <nav className='flex flex-wrap gap-2' aria-label='Automation sections'>
      {(['workflows','data','mocks','history'] as const).map(t => <Button key={t} size='sm' variant={tab === t ? 'default' : 'outline'} onClick={() => { setTab(t); setNotice(''); }}>{t === 'data' ? 'Synthetic data' : t[0].toUpperCase() + t.slice(1)}</Button>)}
    </nav>
    {(notice || loadError) && <p role='status' className='rounded-lg border border-border p-3 text-sm'>{notice || message(loadError)}</p>}
    {tab === 'workflows' && <div className='grid gap-4 xl:grid-cols-[16rem_1fr]'>
      <aside className={panel}><h2 className='font-semibold'>Workflows</h2><Button size='sm' variant='outline' onClick={() => edit()}>New workflow</Button>
        {(workflows.data || []).map(w => <button type='button' key={w.id} className='block w-full rounded-lg border border-border p-2 text-left text-sm' onClick={() => edit(w)}>{w.name}</button>)}
      </aside>
      <section className={panel}><h2 className='font-semibold'>Workflow designer</h2>
        <label className='block text-sm'>Name<input className={field} value={name} onChange={e => setName(e.target.value)} /></label>
        {nodes.map((node, index) => <React.Fragment key={node.planId}>
          {index > 0 && <div aria-hidden='true' className='text-center text-primary'>↓</div>}
          <section className='space-y-3 rounded-lg border border-primary/40 bg-background/50 p-3'>
            <div className='flex flex-wrap items-center gap-2'><strong className='min-w-0 flex-1 break-all text-sm'>Step {index + 1} · {label(node.planId)}</strong>
              <Button size='sm' variant='outline' disabled={index === 0} onClick={() => move(index, -1)}>Up</Button>
              <Button size='sm' variant='outline' disabled={index === nodes.length - 1} onClick={() => move(index, 1)}>Down</Button>
              <Button size='sm' variant='ghost' onClick={() => setNodes(nodes.filter((_, i) => i !== index))}>Remove</Button></div>
            {index > 0 && <label className='flex items-center gap-2 text-sm'><input type='checkbox' checked={!!node.when} onChange={e => changeNode(index, { ...node, when: e.target.checked ? { sourcePlanId: nodes[index - 1].planId, path: '$', operator: 'exists' } : undefined })} />Run only when a response condition matches</label>}
            {node.when && <div className='grid gap-2 md:grid-cols-2'>
              <select aria-label='Condition source' className={field} value={node.when.sourcePlanId} onChange={e => changeNode(index, { ...node, when: { ...node.when!, sourcePlanId: e.target.value } })}>
                {nodes.slice(0, index).map(n => <option key={n.planId} value={n.planId}>{label(n.planId)}</option>)}</select>
              <input aria-label='Condition response path' className={field} value={node.when.path} placeholder='$.id or $status' onChange={e => changeNode(index, { ...node, when: { ...node.when!, path: e.target.value } })} />
              <select aria-label='Condition operator' className={field} value={node.when.operator} onChange={e => changeNode(index, { ...node, when: { ...node.when!, operator: e.target.value as Condition['operator'] } })}>
                <option value='exists'>Exists</option><option value='equals'>Equals</option><option value='notEquals'>Does not equal</option></select>
              {node.when.operator !== 'exists' && <input aria-label='Condition value' className={field} placeholder='JSON value' value={String(node.when.value ?? '')} onChange={e => {
                let value: Condition['value'] = e.target.value; try { const parsed: unknown = JSON.parse(e.target.value); if (parsed === null || ['string','number','boolean'].includes(typeof parsed)) value = parsed as Condition['value']; } catch { /* text value */ }
                changeNode(index, { ...node, when: { ...node.when!, value } });
              }} />}
            </div>}
            {node.bindings.map((b, bi) => <div key={bi} className='grid gap-2 rounded border border-border p-2 md:grid-cols-3'>
              <select aria-label='Binding source' className={field} value={b.sourcePlanId} onChange={e => changeNode(index, { ...node, bindings: node.bindings.map((x, j) => j === bi ? { ...x, sourcePlanId: e.target.value } : x) })}>
                {nodes.slice(0, index).map(n => <option key={n.planId} value={n.planId}>{label(n.planId)}</option>)}</select>
              {(['responsePath','targetPath'] as const).map(key => <input key={key} aria-label={key} className={field} placeholder={key === 'responsePath' ? '$.id' : 'body.id'} value={b[key]} onChange={e => changeNode(index, { ...node, bindings: node.bindings.map((x, j) => j === bi ? { ...x, [key]: e.target.value } : x) })} />)}
              <Button size='sm' variant='ghost' onClick={() => changeNode(index, { ...node, bindings: node.bindings.filter((_, j) => j !== bi) })}>Remove binding</Button>
            </div>)}
            {index > 0 && <Button size='sm' variant='outline' onClick={() => changeNode(index, { ...node, bindings: [...node.bindings, { sourcePlanId: nodes[index - 1].planId, responsePath: '$.id', targetPath: 'body.id' }] })}>Bind response</Button>}
          </section>
        </React.Fragment>)}
        <div className='flex gap-2'><select aria-label='Add execution plan' className={field} value={nextPlan} onChange={e => setNextPlan(e.target.value)}><option value=''>Select a ready plan</option>
          {(plans.data || []).filter(p => !nodes.some(n => n.planId === p.id)).map(p => <option key={p.id} value={p.id}>{label(p.id)}</option>)}</select>
          <Button size='sm' disabled={!nextPlan} onClick={() => { setNodes([...nodes, { planId: nextPlan, bindings: [] }]); setNextPlan(''); }}>Add step</Button></div>
        <div className='flex flex-wrap gap-2'>
          <Button disabled={busy || !name.trim() || !nodes.length} onClick={() => void action(async () => {
            const saved = await send<Workflow>(id ? 'put' : 'post', base + '/workflows' + (id ? '/' + id : ''), { name, nodes });
            edit(saved); await refresh(); setNotice('Workflow saved.');
          })}>Save workflow</Button>
          {id && <><Button variant='outline' disabled={busy} onClick={() => void action(async () => {
            const run = await send<{ id: string; status: string }>('post', base + '/workflows/' + id + '/execute');
            await refresh(); setNotice('Run ' + run.id + ' · ' + run.status);
          })}>Run saved workflow</Button>
          <Button variant='ghost' disabled={busy} onClick={() => { if (window.confirm('Delete this workflow?')) void action(async () => { await send('delete', base + '/workflows/' + id); edit(); await refresh(); }); }}>Delete</Button></>}
        </div>
      </section>
    </div>}
    {tab === 'data' && <section className={panel}><h2 className='font-semibold'>Synthetic dataset rows</h2>
      <label>Dataset<select className={field} value={dataset} onChange={e => setDataset(e.target.value)}><option value=''>Select dataset</option>
        {(datasets.data || []).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Row count<input type='number' min={1} max={500} className={field} value={count} onChange={e => setCount(Number(e.target.value))} /></label>
      <label>Seed<input className={field} value={seed} onChange={e => setSeed(e.target.value)} /></label>
      <label>Column rules as JSON<textarea className={field + ' h-24'} value={rules} onChange={e => setRules(e.target.value)} /></label>
      <p className='text-xs text-text-secondary'>Rules can include choices, min, max or a reference with datasetId and column.</p>
      <div className='flex gap-2'>{[false, true].map(persist => <Button key={String(persist)} disabled={!dataset || busy} variant={persist ? 'default' : 'outline'} onClick={() => void action(async () => {
        const result = await send('post', base + '/datasets/' + dataset + '/generate', { count, seed, rules: JSON.parse(rules), persist });
        setPreview(JSON.stringify(result, null, 2)); if (persist) { await refresh(); setNotice('Rows saved.'); }
      })}>{persist ? 'Generate and save' : 'Preview'}</Button>)}</div>
      {preview && <pre className='overflow-auto text-xs'>{preview}</pre>}
    </section>}
    {tab === 'mocks' && <section className={panel}><h2 className='font-semibold'>Mock routes</h2>
      <div className='grid gap-2 md:grid-cols-3'><select className={field} value={method} onChange={e => setMethod(e.target.value)}>{['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].map(m => <option key={m}>{m}</option>)}</select>
      <input aria-label='Mock path' className={field} value={mockPath} onChange={e => setMockPath(e.target.value)} />
      <input aria-label='Response status' type='number' className={field} value={status} onChange={e => setStatus(Number(e.target.value))} /></div>
      <label>Response JSON<textarea className={field + ' h-24'} value={body} onChange={e => setBody(e.target.value)} /></label>
      <Button disabled={busy} onClick={() => void action(async () => { await send('post', base + '/mocks', { method, path: mockPath, status, body: JSON.parse(body) }); await refresh(); setNotice('Mock created.'); })}>Create mock</Button>
      <p className='break-all text-xs text-text-secondary'>Endpoint prefix {base + '/mock/'} · Project authentication applies.</p>
      {(mocks.data || []).map(m => <div key={m.id} className='flex items-center justify-between border-t border-border py-2'><span>{m.method} {m.path} · {m.status}</span>
        <Button size='sm' variant='ghost' disabled={busy} onClick={() => void action(async () => { await send('delete', base + '/mocks/' + m.id); await refresh(); })}>Delete</Button></div>)}
    </section>}
    {tab === 'history' && <section className={panel}><h2 className='font-semibold'>Recorded execution history</h2>
      {(history.data || []).map(h => <div key={h.runId} className='border-t border-border py-2'><button type='button' className='text-left text-sm' onClick={() => setSelectedHistory(selectedHistory === h.runId ? '' : h.runId)}>
        {h.runId} · {new Date(h.recordedAt).toLocaleString()} · {h.integrityValid ? 'Digest verified' : 'Integrity mismatch'}</button>
        {selectedHistory === h.runId && <pre className='overflow-auto text-xs'>{JSON.stringify(h.evidence, null, 2)}</pre>}</div>)}
    </section>}
  </main>;
}
