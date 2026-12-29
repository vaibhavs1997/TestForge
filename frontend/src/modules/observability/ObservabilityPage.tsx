import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../../services/apiRequest';
import { API_BASE_URL } from '../../constants/api';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card';

type Health = 'healthy' | 'unhealthy' | 'disabled';
type Dependency = 'projects' | 'mongodb' | 'rag';
interface ObservabilityData {
  scope: 'process';
  dependencies: { current: Record<Dependency, Health> | null; checkedAtMs: number | null;
    transitions: { dependency: Dependency; from: Health; to: Health; atMs: number }[] };
  jobs: { state: 'available' | 'disabled' | 'unavailable'; queued: number; running: number; failed: number;
    expiredLeases: number; oldestQueuedMs: number | null; activeSchedulerLeases: number; recentWorkers: number | null };
  scheduler: { lastEvaluationAtMs: number | null; lastEvaluationStatus: string | null; evaluationFailures: number } | null;
  objectives: { minimumRequests: number; errorRate: number; slowRate: number; queueAgeMs: number };
  alerts: string[];
  delivery: { enabled: boolean; pending: number; lastDelivery: { atMs: number; status: string } | null };
  http: { requests: number; completed: number; aborted: number; serverErrors: number; slowRequests: number;
    latencyMsUpperBounds: { p50: number | null; p95: number | null } };
}
const date = (ms: number | null) => ms === null ? 'Not yet observed' : new Date(ms).toLocaleString();
const duration = (ms: number | null) => ms === null ? '—' : ms < 1000 ? ms + ' ms' : Math.round(ms / 1000) + ' s';
const labels: Record<Dependency, string> = { projects: 'Project storage', mongodb: 'MongoDB', rag: 'RAG database' };
const CardBlock = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent className="space-y-3">{children}</CardContent></Card>
);

export default function ObservabilityPage() {
  const [windowMinutes, setWindowMinutes] = useState(5);
  const query = useQuery({
    queryKey: ['admin-observability', windowMinutes],
    queryFn: () => apiRequest.get<ObservabilityData>(API_BASE_URL.replace(/\/$/, '') + '/admin/observability', { params: { windowMinutes } }),
    refetchInterval: 30000, retry: false,
  });
  const data = query.data;
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 text-text md:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Operational observability</h1>
          <p className="mt-1 text-sm text-text-secondary">Global administrator view. HTTP and scheduler signals are local to this API process.</p></div>
        <div className="flex items-center gap-3">
          <label className="text-sm">HTTP window{' '}
            <select className="rounded-lg border border-border bg-surface p-2" value={windowMinutes} onChange={e => setWindowMinutes(Number(e.target.value))}>
              {[1, 5, 15].map(n => <option key={n} value={n}>{n} min</option>)}
            </select>
          </label>
          <Button type="button" onClick={() => void query.refetch()} disabled={query.isFetching}>Refresh</Button>
        </div>
      </div>
      {query.isLoading && <p role="status">Loading operational data…</p>}
      {query.isError && <p role="alert" className="rounded-lg border border-border p-4">Unable to load observability. Verify global administrator access and try refreshing.</p>}
      {data && !query.isError && <>
        <div className="grid gap-4 md:grid-cols-2">
          <CardBlock title="Dependency health">
            <p className="text-xs text-text-secondary">Last checked {date(data.dependencies.checkedAtMs)}</p>
            {data.dependencies.current ? (Object.keys(labels) as Dependency[]).map(key =>
              <div key={key} className="flex justify-between gap-3"><span>{labels[key]}</span><strong>{data.dependencies.current?.[key]}</strong></div>
            ) : <p>Awaiting first sample.</p>}
          </CardBlock>
          <CardBlock title="HTTP requests">
            <p>Requests {data.http.requests} · Completed {data.http.completed}</p>
            <p>Server errors {data.http.serverErrors} · Aborted {data.http.aborted} · Slow {data.http.slowRequests}</p>
            <p>p50 {duration(data.http.latencyMsUpperBounds.p50)} · p95 {duration(data.http.latencyMsUpperBounds.p95)}</p>
          </CardBlock>
          <CardBlock title="Durable jobs and scheduler">
            <p>Storage {data.jobs.state}</p>
            {data.jobs.state === 'available' && <>
              <p>Queued {data.jobs.queued} · Running {data.jobs.running} · Failed {data.jobs.failed}</p>
              <p>Expired leases {data.jobs.expiredLeases} · Oldest queued {duration(data.jobs.oldestQueuedMs)}</p>
              <p>Active scheduler leases {data.jobs.activeSchedulerLeases} · Recent workers {data.jobs.recentWorkers ?? 'Not monitored'}</p>
            </>}
            {data.scheduler && <p>Local scheduler {data.scheduler.lastEvaluationStatus ?? 'Not yet observed'} · Failures {data.scheduler.evaluationFailures}</p>}
          </CardBlock>
          <CardBlock title="Objectives and notifications">
            <p>Error rate {Math.round(data.objectives.errorRate * 100)}% · Slow rate {Math.round(data.objectives.slowRate * 100)}%</p>
            <p>Minimum requests {data.objectives.minimumRequests} · Queue age {duration(data.objectives.queueAgeMs)}</p>
            <p>Webhook {data.delivery.enabled ? 'Enabled' : 'Disabled'} · Pending {data.delivery.pending}</p>
            <p>Last delivery {data.delivery.lastDelivery ? data.delivery.lastDelivery.status + ' at ' + date(data.delivery.lastDelivery.atMs) : 'None'}</p>
            <div aria-live="polite"><strong>Active alerts</strong>
              {data.alerts.length ? <ul className="list-inside list-disc">{data.alerts.map(a => <li key={a}>{a.replace(/_/g, ' ')}</li>)}</ul> : <p>None</p>}
            </div>
          </CardBlock>
        </div>
        <CardBlock title="Recent dependency transitions">
          {data.dependencies.transitions.length ? <ul className="space-y-2">{[...data.dependencies.transitions].reverse().map((t, i) =>
            <li key={t.atMs + '-' + t.dependency + '-' + i}>{labels[t.dependency]} · {t.from} → {t.to} · {date(t.atMs)}</li>
          )}</ul> : <p>No transitions recorded in this process.</p>}
        </CardBlock>
      </>}
    </main>
  );
}
