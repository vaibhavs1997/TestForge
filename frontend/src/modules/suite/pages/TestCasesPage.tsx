import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '../../../components/layout/PageHeader';
import { ClientPageControls } from '../../../components/tables/ClientPageControls';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useClientPagination } from '../../../hooks/useClientPagination';
import { projectModulePath } from '../../../routes/paths';
import { useTestCases } from '../hooks';

export default function TestCasesPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const { data: cases = [], isLoading, isError, refetch } = useTestCases(projectId);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const term = search.trim().toLowerCase();
  const matches = cases.filter(item =>
    [item.title, item.requirement, item.type, item.priority, ...item.plans.map(plan => plan.id)]
      .some(value => value?.toLowerCase().includes(term)) &&
    (filter === 'All' || (filter === 'No plan' ? !item.plans.length : item.status === filter)));
  const page = useClientPagination(matches);
  const suites = projectModulePath(projectId, 'execution', 'suites');
  const requirements = projectModulePath(projectId, 'requirements');
  const field = 'h-10 rounded-lg border border-border bg-surface px-3 text-sm text-text';
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="Test cases" description="Review generated cases and choose execution plans for a suite.">
        <Link className="text-sm font-medium text-primary hover:underline" to={suites}>Manage suites</Link>
      </PageHeader>
      {isLoading ? <p role="status">Loading test cases…</p> : isError ?
        <EmptyState title="Unable to load test cases" action={{ label: 'Retry', onClick: () => void refetch() }} /> :
        !cases.length ? <EmptyState title="No test cases yet" description="Generate cases from a requirement to see them here."
          action={{ label: 'Go to requirements', onClick: () => navigate(requirements) }} /> : (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <input type="search" aria-label="Search test cases" placeholder="Search cases, requirements or plans"
                className={field + ' min-w-0 flex-1 basis-60'} value={search}
                onChange={e => { setSearch(e.target.value); page.onPageChange(1); }} />
              <select className={field} aria-label="Filter test cases" value={filter}
                onChange={e => { setFilter(e.target.value); page.onPageChange(1); }}>
                {['All', 'Draft', 'Ready', 'Disabled', 'No plan'].map(value =>
                  <option key={value} value={value}>{value === 'All' ? 'All cases' : value}</option>)}
              </select>
              <span role="status" className="text-sm text-text-secondary">{matches.length} of {cases.length} shown</span>
            </div>
            {!matches.length ? <EmptyState title="No matching cases"
              action={{ label: 'Clear filters', onClick: () => { setSearch(''); setFilter('All'); } }} /> :
              <div className="divide-y divide-border rounded-lg border border-border bg-surface">
                {page.items.map(item => (
                  <details key={item.id} className="p-4 text-sm text-text [overflow-wrap:anywhere]">
                    <summary className="cursor-pointer font-medium">
                      {item.title} <Badge variant="outline">{item.status}</Badge>
                      <span className="mt-1 block text-xs font-normal text-text-secondary">
                        {[item.requirement, item.type, item.priority + ' priority', item.expected && 'HTTP ' + item.expected,
                          item.plans.length + (item.plans.length === 1 ? ' plan' : ' plans')].filter(Boolean).join(' · ')}
                      </span>
                    </summary>
                    <div className="mt-3 space-y-2 border-t border-border pt-3">
                      <p>Requirement · {item.approval} · API mapping · {item.mapping || 'Unknown'}</p>
                      {!item.plans.length && <p className="text-text-secondary">No execution plan yet.</p>}
                      {item.plans.map(plan => (
                        <div className="flex flex-wrap items-center justify-between gap-2" key={plan.id}>
                          <span>{plan.status} {plan.version && '· v' + plan.version} · <code>{plan.id}</code></span>
                          <Link className="font-medium text-primary hover:underline" to={suites + '?plan=' + encodeURIComponent(plan.id)}>
                            Choose suite
                          </Link>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>}
            <ClientPageControls {...page} />
          </>
        )}
    </div>
  );
}
