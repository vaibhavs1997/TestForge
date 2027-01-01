import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { StrategyReview } from './StrategyReview';
import { Badge } from '../../../components/ui/Badge';
import type { Requirement, TestDesign } from '../types';
import { getTestCaseLabel } from '../utils/requirementReviewDisplay';
import {
  getExpectedHttpStatus,
  getTestCaseType,
  getTestCaseTypeBadgeClass,
} from '../utils/testDesignDisplay';
import type { ApiOperationOption } from '../utils/operationDisplay';
import { formatOperationLabel, resolveOperationLabel, findOperation } from '../utils/operationDisplay';
import { buildDependencyChain, formatDependencyEdge } from '../utils/dependencyDisplay';
import { getMappingDisplay } from '../utils/mappingDisplay';

export interface TestCasesListBlockProps {
  requirement: Requirement;
  designs: TestDesign[];
  isLoading?: boolean;
  onToggleIncluded?: (design: TestDesign) => void | Promise<void>;
  getPriorityBadgeClassName: (priority: string) => string;
  readOnlyInclude?: boolean;
  operations?: ApiOperationOption[];
  onChangeOperation?: (design: TestDesign, operationId: string) => void | Promise<void>;
  onChangeRequestBody?: (design: TestDesign, body: unknown) => Promise<void>;
  allowRequestBodyEdit?: boolean;
  allowMappingEdit?: boolean;
  isUpdatingMapping?: boolean;
}

function formatJsonPreview(body: unknown): string {
  if (body === undefined || body === null) return '—';
  try {
    return JSON.stringify(body, null, 2);
  } catch {
    return String(body);
  }
}
interface RequestBodyEditorProps {
  designId: string;
  body: unknown;
  canEdit: boolean;
  onSave: (body: unknown) => Promise<void>;
}
const RequestBodyEditor: React.FC<RequestBodyEditorProps> = ({ designId, body, canEdit, onSave }) => {
  const serializedBody = formatJsonPreview(body);
  const [draft, setDraft] = useState(serializedBody === '—' ? '' : serializedBody);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'invalid' | 'error'>('idle');
  const previousDesignId = useRef(designId);
  const previousIncomingBody = useRef(serializedBody);
  useEffect(() => {
    if (previousDesignId.current !== designId || previousIncomingBody.current !== serializedBody) {
      setDraft(serializedBody === '—' ? '' : serializedBody);
      setDirty(false);
      setStatus('idle');
    }
    previousDesignId.current = designId;
    previousIncomingBody.current = serializedBody;
  }, [designId, serializedBody]);
  useEffect(() => {
    if (!dirty || !canEdit) return;
    let value: unknown;
    try {
      value = draft.trim() === '' ? undefined : JSON.parse(draft);
    } catch {
      setStatus('invalid');
      return;
    }
    setStatus('saving');
    const timer = window.setTimeout(() => {
      void onSave(value)
        .then(() => { setDirty(false); setStatus('saved'); })
        .catch(() => setStatus('error'));
    }, 650);
    return () => window.clearTimeout(timer);
  }, [canEdit, dirty, draft, onSave]);
  if (!canEdit) return <pre className='max-h-48 overflow-auto rounded border border-border bg-background p-2 font-mono text-xs text-text'>{serializedBody}</pre>;
  return <div>
    <textarea aria-label='Request body payload' value={draft} onChange={(event) => { setDraft(event.target.value); setDirty(true); setStatus('idle'); }} spellCheck={false} className='min-h-40 w-full rounded border border-border bg-background p-2 font-mono text-xs text-text outline-none focus:border-primary' />
    <p className={`mt-1 text-xs ${status === 'invalid' || status === 'error' ? 'text-error' : 'text-text-secondary'}`}>{status === 'saving' ? 'Saving request body…' : status === 'saved' ? 'Request body saved' : status === 'invalid' ? 'Enter valid JSON to save' : status === 'error' ? 'Request body could not be saved. Changes remain in the editor.' : 'Changes save automatically.'}</p>
  </div>;
};

export const TestCasesListBlock: React.FC<TestCasesListBlockProps> = ({
  requirement,
  designs,
  isLoading,
  onToggleIncluded,
  getPriorityBadgeClassName,
  readOnlyInclude,
  operations = [],
  onChangeOperation,
  onChangeRequestBody,
  allowRequestBodyEdit = false,
  allowMappingEdit = true,
  isUpdatingMapping,
}) => {
  const [view, setView] = useState('Test design');
  const strategy = view === 'Test strategy';
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  // Keep visited editors mounted so hiding details cannot cancel a pending save.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  if (isLoading && !designs.length) return <p role="status">Loading test cases…</p>;

  const term = search.trim().toLowerCase();
  const rows = designs.map((design, index) => {
    const label = getTestCaseLabel(design, requirement.title, index);
    const type = getTestCaseType(design);
    const api = resolveOperationLabel(operations, design.operationId);
    const name = findOperation(operations, design.operationId)?.name;
    const included = design.status !== 'Disabled';
    const visible = (filter === 'All' || filter === type || (filter === 'Excluded' && !included) ||
      (filter === 'Included' && included)) && [label, api, name].some(value => value?.toLowerCase().includes(term));
    return { design, label, type, api, name, included, visible };
  });
  const count = rows.filter(row => row.visible).length;
  const canEditApi = allowMappingEdit && !readOnlyInclude && operations.length > 0 && onChangeOperation;

  return (
    <div className="min-w-0 space-y-4">
      <div role="group" aria-label="Suite review" className="flex flex-wrap gap-1 border-b border-border pb-2">
        {['Test design', 'Test strategy'].map(label => (
          <Button key={label} size="sm" variant={view === label ? 'secondary' : 'ghost'}
            aria-pressed={view === label} onClick={() => setView(label)}>{label}</Button>
        ))}
      </div>
      {strategy && <StrategyReview requirement={requirement} designs={designs} operations={operations} />}
      <section hidden={strategy} aria-label={'Test cases for ' + requirement.title}>
        {!rows.length ? <p className="py-4 text-sm text-text-secondary">No test cases for this suite.</p> : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
              <input type="search" aria-label="Search designs" placeholder="Search designs or APIs"
                className="h-10 min-w-0 flex-1 basis-56 rounded-lg border border-border bg-surface px-3 text-text"
                value={search} onChange={event => setSearch(event.target.value)} />
              <select aria-label="Filter designs" value={filter} onChange={event => setFilter(event.target.value)}
                className="h-10 rounded-lg border border-border bg-surface px-3 text-text">
                {['All', 'Positive', 'Negative', 'Security', 'Included', 'Excluded'].map(value =>
                  <option key={value} value={value}>{value === 'All' ? 'All designs' : value}</option>)}
              </select>
              <span role="status" className="text-text-secondary">{count} of {rows.length} shown</span>
            </div>
            {!count && <div className="flex flex-wrap items-center gap-2 text-sm">No matching designs
              <Button variant="ghost" onClick={() => { setSearch(''); setFilter('All'); }}>Clear filters</Button>
            </div>}
            <ul className="divide-y divide-border rounded-lg border border-border">
              {rows.map(({ design, label, type, api, name, included, visible }) => {
                const expected = getExpectedHttpStatus(design);
                const mapping = getMappingDisplay(design);
                const expanded = opened[design.id] ?? false;
                const visited = opened[design.id] !== undefined;
                if (!visible && !visited) return null;
                const dependencies = expanded ? buildDependencyChain(designs, design) : [];
                return (
                  <li key={design.id} hidden={!visible} className="p-4 text-sm text-text">
                    <div className="flex flex-wrap items-start gap-3">
                      {readOnlyInclude ? <span>{included ? 'Included' : 'Excluded'}</span> : (
                        <input type="checkbox" className="mt-1 h-4 w-4" checked={included}
                          onChange={() => void onToggleIncluded?.(design)} aria-label={'Include in suite: ' + label} />
                      )}
                      <div className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">
                        <p className="font-medium">{label}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-text-secondary">
                          <Badge className={getTestCaseTypeBadgeClass(type)} variant="outline">{type}</Badge>
                          <Badge className={getPriorityBadgeClassName(design.priority)} variant="outline">{design.priority} priority</Badge>
                          {expected !== undefined && <span>Expected HTTP {expected}</span>}
                          {!included && <span>Excluded</span>}
                        </div>
                      </div>
                      <div className="min-w-0 flex-1 basis-52 [overflow-wrap:anywhere]">
                        {canEditApi ? (
                          <select className="h-10 w-full rounded-lg border border-border bg-surface px-2 text-sm"
                            value={design.operationId || ''} disabled={isUpdatingMapping}
                            onChange={e => void onChangeOperation?.(design, e.target.value)} aria-label={'API for ' + label}>
                            <option value="">Select operation…</option>
                            {operations.map(op => <option key={op.id} value={op.id}>{formatOperationLabel(op)}</option>)}
                          </select>
                        ) : <p className="font-mono text-xs">{api}{name && ' — ' + name}</p>}
                        <p className="mt-1 text-xs text-text-secondary">
                          {[mapping.stateLabel, mapping.provenance, typeof design.mappingConfidence === 'number' ?
                            Math.round(design.mappingConfidence) + '%' : null].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" aria-expanded={expanded} aria-label={(expanded ? 'Hide details for ' : 'Details for ') + label}
                        onClick={() => setOpened(previous => ({ ...previous, [design.id]: !expanded }))}>{expanded ? 'Hide details' : 'Details'}</Button>
                    </div>
                    {visited && (
                      <div hidden={!expanded} className="mt-4 space-y-3 rounded-lg bg-background p-3">
                        <h5 className="font-medium">Request body</h5>
                        <RequestBodyEditor designId={design.id} body={design.requestOverrides?.body}
                          canEdit={allowRequestBodyEdit && Boolean(design.operationId) && design.mappingState === 'confirmed' && Boolean(onChangeRequestBody)}
                          onSave={next => onChangeRequestBody?.(design, next) ?? Promise.resolve()} />
                        {dependencies.length > 0 && <div>
                          <h5 className="font-medium">Prerequisite chain · {dependencies.length}</h5>
                          {dependencies.map(dependency => (
                            <p key={dependency.sourceOperationId + '-' + dependency.targetOperationId}
                              className="font-mono text-xs text-text-secondary [overflow-wrap:anywhere]">{formatDependencyEdge(dependency, operations)}</p>
                          ))}
                        </div>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
};

export default TestCasesListBlock;
