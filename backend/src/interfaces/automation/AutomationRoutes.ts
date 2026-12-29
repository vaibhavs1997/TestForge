import { MockRepository, validateMock, mockMatches } from '../../infrastructure/workflow/MockRepository.js';
import { SyntheticDataService } from '../../application/test-data/SyntheticDataService.js';
import { ExecutionHistoryRepository } from '../../infrastructure/execution/ExecutionHistoryRepository.js';
import { Router } from 'express';
import { container } from '../../application/ApplicationContainer.js';
import { WorkflowRepository } from '../../infrastructure/workflow/WorkflowRepository.js';
import { validateWorkflow, type WorkflowNode } from '../../domain/workflow/Workflow.js';
import { asyncHandler } from '../middleware/AsyncHandler.js';
import { createSuccessResponse } from '../../shared/ApiResponse.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';

const router = Router();
const repository = new WorkflowRepository();
const mocks = new MockRepository();
const { workspaceStore, executionPlanRepository, executePlan } = container;
const base = '/projects/:projectId/automation';
const synthetic = new SyntheticDataService(container.datasetRepository, container.columnRepository, container.datasetRowRepository);
router.post(base + '/datasets/:datasetId/generate', asyncHandler(async (req, res) => {
  const { count, seed, rules, persist } = req.body || {};
  const result = await workspaceStore.run(async () => {
    const generated = await synthetic.generate(req.params.projectId, req.params.datasetId, count, seed, rules);
    if (persist === true) {
      await container.datasetRowRepository.createMany(req.params.projectId, req.params.datasetId, generated.rows);
      await container.datasetRepository.update(generated.dataset.id, { rowCount: generated.dataset.rowCount + generated.rows.length });
    }
    return { rows: generated.rows, persisted: persist === true };
  }, persist === true);
  res.json(createSuccessResponse(result));
}));

function parse(input: unknown) {
  try { return validateWorkflow(input); }
  catch (error) { throw new ValidationError(error instanceof Error ? error.message : 'Invalid workflow'); }
}
async function verifyPlans(projectId: string, nodes: WorkflowNode[]) {
  const plans = await executionPlanRepository.findByProject(projectId);
  const earlier = new Set<string>();
  for (const node of nodes) {
    const plan = plans.find(p => p.id === node.planId);
    if (!plan || plan.status !== 'Ready') throw new ValidationError('Every step must reference a ready plan in this project');
    for (const id of plan.prerequisiteDesignIds || []) {
      const prerequisite = plans.find(p => p.id === id || p.testDesignId === id);
      if (!prerequisite || !earlier.has(prerequisite.id)) throw new ValidationError('Place every plan prerequisite before its dependent step');
    }
    earlier.add(plan.id);
  }
}
router.get(base + '/mocks', asyncHandler(async (req, res) => {
  res.json(createSuccessResponse(await workspaceStore.run(() => mocks.list(req.params.projectId), false)));
}));
router.post(base + '/mocks', asyncHandler(async (req, res) => {
  const data = validateMock(req.body);
  res.status(201).json(createSuccessResponse(await workspaceStore.run(() => mocks.create(req.params.projectId, data))));
}));
router.delete(base + '/mocks/:id', asyncHandler(async (req, res) => {
  if (!await workspaceStore.run(() => mocks.remove(req.params.projectId, req.params.id))) throw new NotFoundError('Mock not found');
  res.json(createSuccessResponse({ deleted: true }));
}));
router.all(base + '/mock/*', asyncHandler(async (req, res) => {
  const path = '/' + req.params[0];
  const definitions = await workspaceStore.run(() => mocks.list(req.params.projectId), false);
  const mock = definitions.filter(item => mockMatches(item, req.method, path))
    .sort((a, b) => a.path.split(':').length - b.path.split(':').length)[0];
  if (!mock) throw new NotFoundError('Mock route not found');
  res.status(mock.status).json(mock.body);
}));
router.get(base + '/history', asyncHandler(async (req, res) => {
  const history = new ExecutionHistoryRepository();
  if (req.query.limit !== undefined || req.query.cursor !== undefined) {
    const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
    if ((req.query.limit !== undefined && typeof req.query.limit !== 'string') ||
        (req.query.cursor !== undefined && typeof req.query.cursor !== 'string')) throw new ValidationError('Invalid history pagination.');
    const page = await workspaceStore.run(() => history.page(req.params.projectId, limit, req.query.cursor as string | undefined), false);
    res.json(createSuccessResponse(page));
    return;
  }
  const entries = await workspaceStore.run(() => history.list(req.params.projectId), false);
  res.json(createSuccessResponse(entries));
}));
router.get(base + '/plans', asyncHandler(async (req, res) => {
  const plans = await executionPlanRepository.findByProject(req.params.projectId);
  res.json(createSuccessResponse(plans.filter(p => p.status === 'Ready').map(p => ({ id: p.id, name: p.id, operationId: p.operationId }))));
}));
router.get(base + '/workflows', asyncHandler(async (req, res) => {
  res.json(createSuccessResponse(await workspaceStore.run(() => repository.list(req.params.projectId), false)));
}));
router.post(base + '/workflows', asyncHandler(async (req, res) => {
  const data = parse(req.body);
  await verifyPlans(req.params.projectId, data.nodes);
  res.status(201).json(createSuccessResponse(await workspaceStore.run(() => repository.save(req.params.projectId, data))));
}));
router.put(base + '/workflows/:id', asyncHandler(async (req, res) => {
  const data = parse(req.body);
  await verifyPlans(req.params.projectId, data.nodes);
  const result = await workspaceStore.run(() => repository.save(req.params.projectId, data, req.params.id));
  res.json(createSuccessResponse(result));
}));
router.delete(base + '/workflows/:id', asyncHandler(async (req, res) => {
  const found = await workspaceStore.run(() => repository.remove(req.params.projectId, req.params.id));
  if (!found) throw new NotFoundError('Workflow not found');
  res.json(createSuccessResponse({ deleted: true }));
}));
router.post(base + '/workflows/:id/execute', asyncHandler(async (req, res) => {
  const workflows = await workspaceStore.run(() => repository.list(req.params.projectId), false);
  const workflow = workflows.find(w => w.id === req.params.id);
  if (!workflow) throw new NotFoundError('Workflow not found');
  parse(workflow);
  await verifyPlans(req.params.projectId, workflow.nodes);
  const snapshot = structuredClone(workflow);
  const run = await executePlan.executeCombined(workflow.nodes.map(n => n.planId), 'ContinueOnFailure', undefined, undefined,
    { workflow: snapshot }, undefined, undefined, undefined, snapshot);
  res.status(201).json(createSuccessResponse(run));
}));
export { router as automationRoutes };
