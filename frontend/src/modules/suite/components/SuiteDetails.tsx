import React, { useState } from 'react';
import { Archive, CheckCircle, ArrowDown, ArrowUp, Copy, Play, Trash2 } from 'lucide-react';
import { ActionMenu } from '../../../components/ui/ActionMenu';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import type { CaseSummary, TestSuite } from '../types';

interface SuiteDetailsProps {
  suite: TestSuite;
  cases: CaseSummary[];
  unavailable: boolean;
  busy: boolean;
  running: boolean;
  initialPlan?: string;
  run: () => void;
  duplicate: () => void;
  activate: () => void;
  archive: () => void;
  deleteSuite: () => void;
  move: (index: number, direction: 'up' | 'down') => void;
  remove: (id: string) => void;
  add: (id: string) => Promise<boolean>;
}

export function SuiteDetails({ suite, cases, unavailable, busy, running, initialPlan, run, duplicate,
  activate, archive, deleteSuite, move, remove, add }: SuiteDetailsProps) {
  const [search, setSearch] = useState('');
  const [chosen, choose] = useState(initialPlan ?? '');
  const [manual, setManual] = useState(false);
  const [typed, setTyped] = useState('');
  const plans = [...suite.executionPlans].sort((a, b) => a.order - b.order);
  const members = new Set(plans.map(p => p.executionPlanId));
  const options = cases.flatMap(item => item.plans.map(plan => ({
    id: plan.id, title: item.title, requirement: item.requirement, status: plan.status, version: plan.version,
  })));
  const catalog = new Map(options.map(option => [option.id, option]));
  const available = options.filter(p => !members.has(p.id) &&
    [p.title, p.requirement, p.id].some(s => s.toLowerCase().includes(search.trim().toLowerCase())));
  const id = manual ? typed.trim() : available.some(p => p.id === chosen) ? chosen : '';
  const field = 'min-w-0 w-full rounded-lg border border-border bg-surface px-3 h-10 text-sm text-text';
  return (
    <Card className="min-w-0 space-y-5 p-5 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="text-lg font-semibold">{suite.name}</h2>
          <p className="mt-1 text-text-secondary">{suite.status} · {suite.executionPolicy} · {plans.length} plans</p>
          {suite.description && <p className="mt-2">{suite.description}</p>}
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" onClick={run} disabled={busy || suite.status !== 'Active' || !plans.length}>
            <Play className="mr-2 h-4 w-4" aria-hidden />{running ? 'Running suite…' : 'Run entire suite'}
          </Button>
          <ActionMenu label="Suite options" align="auto" actions={[
            { label: 'Duplicate suite', icon: Copy, onSelect: duplicate, disabled: busy },
            ...(suite.status === 'Draft' && plans.length ? [{
              label: 'Activate suite', icon: CheckCircle, onSelect: activate, disabled: busy,
            }] : []),
            { label: 'Archive suite', icon: Archive, onSelect: archive, disabled: busy || suite.status === 'Archived' },
            { label: 'Delete suite', icon: Trash2, onSelect: deleteSuite, destructive: true, disabled: busy },
          ]} />
        </div>
      </div>
      <details className="text-text-secondary">
        <summary className="cursor-pointer font-medium text-text">Suite information</summary>
        <div className="mt-2 space-y-1">
          <p>Suite ID · {suite.id}</p>
          <p>Tags · {suite.tags.map(t => t.name).join(', ') || 'None'}</p>
          <p>Default environment · {suite.defaultEnvironmentId || 'None'}</p>
          <p>Estimated duration · {suite.estimatedDuration ? suite.estimatedDuration + ' seconds' : 'Not estimated'}</p>
        </div>
      </details>
      <div className="border-t border-border pt-4">
        <h3 className="font-semibold">Execution order</h3>
        {!plans.length && <p className="mt-2 text-text-secondary">Add an execution plan to get started.</p>}
        <ol className="divide-y divide-border">
          {plans.map(({ executionPlanId }, index) => {
            const plan = catalog.get(executionPlanId);
            return (
              <li key={executionPlanId} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{index + 1}. {plan?.title || executionPlanId}</p>
                  {plan && <p className="text-xs text-text-secondary">{plan.status} · {executionPlanId}</p>}
                </div>
                {suite.status !== 'Active' && <ActionMenu label={'Plan ' + (index + 1) + ' options'} actions={[
                  { label: 'Move up', icon: ArrowUp, disabled: busy || !index, onSelect: () => move(index, 'up') },
                  { label: 'Move down', icon: ArrowDown, disabled: busy || index === plans.length - 1, onSelect: () => move(index, 'down') },
                  { label: 'Remove from suite', icon: Trash2, destructive: true, disabled: busy, onSelect: () => remove(executionPlanId) },
                ]} />}
              </li>
            );
          })}
        </ol>
      </div>
      {suite.status === 'Active' ? (
        <p className="text-text-secondary">Active suites are locked. Duplicate this suite to edit a draft.</p>
      ) : (
        <form className="space-y-3 rounded-lg bg-background p-4" onSubmit={async event => {
          event.preventDefault();
          if (!busy && id && !members.has(id) && await add(id)) { choose(''); setTyped(''); setSearch(''); }
        }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Add execution plan</h3>
            <button type="button" className="text-primary hover:underline" onClick={() => setManual(!manual)}>
              {manual ? 'Choose by case' : 'Enter plan ID'}
            </button>
          </div>
          {manual ? <input className={field} aria-label="Execution plan ID" placeholder="Execution plan ID"
            value={typed} onChange={e => setTyped(e.target.value)} /> : (
            <>
              {unavailable && <p role="alert">Case lookup unavailable. You can still enter a plan ID.</p>}
              <input className={field} aria-label="Find a case" type="search" placeholder="Search by case, requirement or ID"
                value={search} onChange={e => { setSearch(e.target.value); choose(''); }} />
              <select aria-label="Execution plan" className={field} value={id} onChange={e => choose(e.target.value)}>
                <option value="">{available.length ? 'Choose a plan' : 'No matching plans'}</option>
                {available.map(p => <option key={p.id} value={p.id}>
                  {p.title} · {p.status} {p.version ? 'v' + p.version : ''} · {p.id.slice(0, 8)}
                </option>)}
              </select>
              {chosen && members.has(chosen) && <p role="status">This plan is already in the suite.</p>}
            </>
          )}
          <Button type="submit" variant="outline" disabled={busy || !id || members.has(id)}>Add plan</Button>
        </form>
      )}
    </Card>
  );
}
