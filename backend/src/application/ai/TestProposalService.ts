import { createHash, randomUUID } from 'node:crypto';
import { TestDesignEntity, type Assertion } from '../../domain/requirements/TestDesignEntity.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { sensitiveDataRedactor } from '../../infrastructure/security/SensitiveDataRedactionService.js';

type Design = TestDesignEntity;
type Operation = { id: string; projectId: string; sourceOperation?: Record<string, unknown> | null; requiredRequestBodyFields?: string[] | null; sampleRequestBody?: Record<string, unknown> | null };
type Requirement = { id: string; projectId: string; approvalStatus: string; acceptanceCriteria?: Array<{ id: string }> };
type Event = { action: 'proposed' | 'approved' | 'rejected' | 'applied'; actor: string; at: number };
export interface TestProposal {
  id: string; projectId: string; kind: 'create' | 'repair'; status: 'pending' | 'approved' | 'rejected' | 'applying' | 'applied';
  requirementId: string; operationId: string; environmentId: string; datasetId: string;
  title: string; assertions: Assertion[]; designId?: string; baseFingerprint?: string;
  edge?: { field: string; strategy: string; fingerprint: string }; claimedAt?: number; events: Event[];
}
const safeText = (value: unknown, max: number): value is string => typeof value === 'string' && !!value.trim() &&
  value.length <= max && sensitiveDataRedactor.redact(value) === value;
export function validateAssertions(input: unknown): Assertion[] {
  if (!Array.isArray(input) || !input.length || input.length > 20) throw new ValidationError('Provide 1-20 assertions.');
  return input.map(a => {
    if (!a || !['status','body','header','jsonPath'].includes(a.type) || !['equals','contains','matches','exists'].includes(a.operator) ||
      typeof a.path !== 'string' || a.path.length > 200 || /password|token|secret|authorization|api.?key|cookie/i.test(a.path) ||
      !(a.path === '' || safeText(a.path, 200)) || !['string','number','boolean'].includes(typeof a.expected) ||
      (typeof a.expected === 'string' && !safeText(a.expected, 500)) ||
      (a.type === 'status' && (a.operator !== 'equals' || !Number.isInteger(a.expected) || a.expected < 100 || a.expected > 599)) ||
      a.operator === 'matches') throw new ValidationError('Invalid assertion. Use safe scalar values and non-regex operators.');
    return { type: a.type, operator: a.operator, path: a.path, expected: a.expected } as Assertion;
  });
}
export function designFingerprint(design: Design) {
  return createHash('sha256').update(JSON.stringify(design)).digest('hex');
}
export function makeProposal(projectId: string, body: any, actor: string, requirements: Requirement[], operations: Operation[],
  environments: Array<{ id: string; projectId: string }>, datasets: Array<{ id: string; projectId: string }>, designs: Design[]): TestProposal {
  if (!body || !['create','repair'].includes(body.kind)) throw new ValidationError('Choose create or repair.');
  const design = body.kind === 'repair' ? designs.find(d => d.id === body.designId && d.projectId === projectId) : undefined;
  if (body.kind === 'repair' && !design) throw new NotFoundError('Test design not found.');
  const requirementId = design?.requirementId ?? body.requirementId;
  const operationId = design?.operationId ?? body.operationId;
  const environmentId = design?.environmentId ?? body.environmentId;
  const datasetId = design?.datasetId ?? body.datasetId;
  if (!requirements.some(r => r.id === requirementId && r.projectId === projectId && r.approvalStatus.toLowerCase() === 'approved') ||
      !operations.some(o => o.id === operationId && o.projectId === projectId) ||
      !(design && !environmentId) && !environments.some(e => e.id === environmentId && e.projectId === projectId) ||
      !(design && !datasetId) && !datasets.some(d => d.id === datasetId && d.projectId === projectId)) throw new ValidationError('Select approved, project-owned requirement, operation, environment and dataset.');
  const title = design?.title ?? body.title;
  if (!safeText(title, 200)) throw new ValidationError('Provide a safe test title.');
  let edge: TestProposal['edge'];
  if (body.edge !== undefined) {
    if (body.kind !== 'create') throw new ValidationError('Edges require a new draft.');
    const operation = operations.find(o => o.id === operationId && o.projectId === projectId)!;
    const candidate = suggestEdges(operation).find(e => e.field === body.edge?.field && e.strategy === body.edge?.strategy);
    const baseline = operation.sampleRequestBody;
    if (!candidate || !baseline || JSON.stringify(baseline).length > 20000 ||
      JSON.stringify(sensitiveDataRedactor.redact(baseline)) !== JSON.stringify(baseline)) {
      throw new ValidationError('Edge requires a supported schema rule and a safe example body.');
    }
    edge = { field: candidate.field, strategy: candidate.strategy,
      fingerprint: createHash('sha256').update(JSON.stringify([baseline, candidate])).digest('hex') };
  }
  return { id: randomUUID(), projectId, kind: body.kind, status: 'pending', requirementId, operationId, environmentId, datasetId,
    title, assertions: validateAssertions(body.assertions), ...(edge ? { edge } : {}), ...(design ? { designId: design.id, baseFingerprint: designFingerprint(design) } : {}),
    events: [{ action: 'proposed', actor, at: Date.now() }] };
}
export function decideProposal(proposal: TestProposal, decision: unknown, actor: string): TestProposal {
  if (proposal.status !== 'pending') throw new ConflictError('Proposal already reviewed.');
  if (decision !== 'approved' && decision !== 'rejected') throw new ValidationError('Choose approved or rejected.');
  return { ...proposal, status: decision, events: [...proposal.events, { action: decision, actor, at: Date.now() }] };
}
export function applyProposal(proposal: TestProposal, designs: Design[], actor: string, operations: Operation[] = []): { proposal: TestProposal; design: Design; update: boolean } {
  if (proposal.status !== 'approved') throw new ConflictError('Only approved proposals can be applied.');
  const current = designs.find(d => d.id === proposal.designId && d.projectId === proposal.projectId);
  if (proposal.kind === 'repair' && (!current || designFingerprint(current) !== proposal.baseFingerprint)) {
    throw new ConflictError('The design changed. Create a new proposal.');
  }
  if (proposal.kind === 'create' && designs.some(d => d.id === proposal.id)) throw new ConflictError('Design already exists.');
  let overrides: Record<string, unknown> = {};
  if (proposal.edge) {
    const operation = operations.find(o => o.id === proposal.operationId && o.projectId === proposal.projectId);
    const candidate = operation && suggestEdges(operation).find(e => e.field === proposal.edge!.field && e.strategy === proposal.edge!.strategy);
    if (!operation?.sampleRequestBody || !candidate ||
      createHash('sha256').update(JSON.stringify([operation.sampleRequestBody, candidate])).digest('hex') !== proposal.edge.fingerprint) {
      throw new ConflictError('The operation schema changed. Create a new proposal.');
    }
    const body = structuredClone(operation.sampleRequestBody);
    if (candidate.strategy === 'omit') delete body[candidate.field]; else body[candidate.field] = candidate.value;
    overrides = { body };
  }
  const now = Date.now();
  const design = current ? { ...current, assertions: proposal.assertions, status: 'Draft' as const, updatedAt: now } :
    new TestDesignEntity(proposal.id, proposal.projectId, proposal.requirementId, proposal.id, proposal.title, proposal.operationId,
      proposal.environmentId, proposal.datasetId, '', overrides, [], proposal.assertions, [], 'Medium', 'Draft', now, now,
      [], undefined, undefined, 'user', 'review', 0);
  return { design, update: !!current, proposal: { ...proposal, designId: design.id, status: 'applied',
    events: [...proposal.events, { action: 'applied', actor, at: now }] } };
}
/** Derive conservative edge-case suggestions from imported request schema constraints. */
export function suggestEdges(operation: Operation) {
  const source = operation.sourceOperation as any;
  const schema = source?.requestBody?.content?.['application/json']?.schema ?? source?.requestBody?.schema;
  const properties = schema?.properties;
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) return [];
  const required = new Set<string>(Array.isArray(schema.required) ? schema.required.filter((x: unknown) => typeof x === 'string') : []);
  const result: Array<{ field: string; strategy: string; value?: unknown; reason: string }> = [];
  for (const [field, raw] of Object.entries(properties).slice(0, 50)) {
    const rule = raw as any;
    if (!rule || !/^[\w.-]{1,100}$/.test(field) || /password|token|secret|authorization|api.?key|cookie/i.test(field)) continue;
    if (required.has(field)) result.push({ field, strategy: 'omit', reason: 'Required field omitted' });
    if (Array.isArray(rule.enum) && rule.enum.length && ['string','number','boolean'].includes(typeof rule.enum[0])) {
      let value = '__invalid__'; while (rule.enum.includes(value) && value.length < 100) value += '_';
      if (!rule.enum.includes(value)) result.push({ field, strategy: 'enum-violation', value, reason: 'Value outside the allowed set' });
    }
    if (rule.type === 'integer' || rule.type === 'number') {
      for (const [key, delta] of [['minimum', -1], ['maximum', 1]] as const) {
        if (typeof rule[key] === 'number' && Number.isFinite(rule[key] + delta)) result.push({
          field, strategy: 'boundary', value: rule[key] + delta, reason: 'Outside ' + key });
      }
    }
    if (result.length >= 50) break;
  }
  return result.slice(0, 50);
}
