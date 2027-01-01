import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../../constants';
import { EmptyState } from '../../../components/ui/EmptyState';
import { requirementService } from '../services/requirementService';
import type { Requirement, TestDesign } from '../types';
import { resolveOperationLabel, type ApiOperationOption } from '../utils/operationDisplay';

interface StrategyProps {
  requirement: Requirement;
  designs: TestDesign[];
  operations: ApiOperationOption[];
}

export function StrategyReview({ requirement, designs, operations }: StrategyProps) {
  const { projectId, id } = requirement;
  const [gapsOnly, setGapsOnly] = useState(false);
  const query = useQuery({
    queryKey: queryKeys.testStrategy(projectId, id),
    queryFn: () => requirementService.getTestStrategy(projectId, id),
  });
  if (query.isLoading) return <p role="status">Loading test strategy…</p>;
  if (query.isError) return <EmptyState title="Unable to load strategy"
    action={{ label: 'Retry', onClick: () => void query.refetch() }} />;
  const sections = query.data?.sections ?? [];
  const items = sections.flatMap(section => section.items);
  if (!items.length) return <EmptyState title="No saved strategy" description="You can still review existing test designs." />;

  const byScenario = new Map<string, TestDesign[]>();
  for (const design of designs) {
    const linked = byScenario.get(design.strategyItemId) ?? [];
    linked.push(design);
    byScenario.set(design.strategyItemId, linked);
  }
  const included = (id: string) => (byScenario.get(id) ?? []).filter(d => d.status !== 'Disabled');
  const gaps = new Set(items.filter(item => item.status !== 'Disabled' && !included(item.id).length));
  return (
    <section aria-label="Test strategy" className="space-y-3 text-sm text-text">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>{items.length} scenarios · {gaps.size} enabled without an included design</p>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={gapsOnly} onChange={e => setGapsOnly(e.target.checked)} />
          Only show gaps
        </label>
      </div>
      {gapsOnly && gaps.size === 0 && <p role="status">All enabled scenarios have an included design.</p>}
      {sections.map(section => {
        const visible = gapsOnly ? section.items.filter(item => gaps.has(item)) : section.items;
        if (!visible.length) return null;
        return (
          <div key={section.category} className="rounded-lg border border-border">
            <h4 className="rounded-t-lg bg-background px-4 py-3 font-semibold">{section.category} · {visible.length}</h4>
            {visible.map(item => {
              const selected = included(item.id);
              const apis = new Set([...(item.relatedApis ?? []), ...selected.map(d => d.operationId).filter(Boolean)]);
              return (
                <details key={item.id} className="border-t border-border px-4 py-3 [overflow-wrap:anywhere]">
                  <summary className="cursor-pointer font-medium">
                    {item.title}
                    <span className="ml-2 text-xs font-normal text-text-secondary">{item.priority} priority · </span>
                    <span className={gaps.has(item) ? 'text-xs text-warning' : 'text-xs text-text-secondary'}>
                      {item.status === 'Disabled' ? 'Disabled' : selected.length ? selected.length + ' included' :
                        byScenario.has(item.id) ? 'All designs excluded' : 'No linked design'}
                    </span>
                  </summary>
                  <div className="mt-2 space-y-1 text-text-secondary">
                    <p>{item.reason}</p>
                    {Array.from(apis, api => <p className="font-mono text-xs" key={api}>{resolveOperationLabel(operations, api)}</p>)}
                    {item.relatedData?.length > 0 && <p>Related data · {item.relatedData.join(', ')}</p>}
                  </div>
                </details>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
