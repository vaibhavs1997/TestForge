import { collectFailureEvidence } from '../../application/ai/AnalyzeExecutionFailures.js';
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { container } from '../../application/ApplicationContainer.js';
import type { RetrieveProjectKnowledge } from '../../application/rag/RetrieveProjectKnowledge.js';
import { GroundedQualityAnswers } from '../../application/ai/GroundedQualityAnswers.js';
import { QualityEvaluationService, validateEvaluation, type EvaluationDataset } from '../../application/ai/QualityEvaluationService.js';
import { ReleaseNarrativeService, proposeReviews, decideReview, type QualityReview } from '../../application/ai/QualityReviewService.js';
import { QualityRecordRepository } from '../../infrastructure/quality/QualityRecordRepository.js';
import { asyncHandler } from '../middleware/AsyncHandler.js';
import { createSuccessResponse } from '../../shared/ApiResponse.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';

export function createQualityIntelligenceRoutes(retrieval: RetrieveProjectKnowledge) {
  const router = Router();
  const records = new QualityRecordRepository();
  const { workspaceStore, manageAIProviders } = container;
  const answers = new GroundedQualityAnswers(retrieval, manageAIProviders);
  const evaluations = new QualityEvaluationService(manageAIProviders);
  const narratives = new ReleaseNarrativeService(manageAIProviders);
  const base = '/projects/:projectId/quality';
  const provider = (id: unknown) => {
    if (id !== undefined && (typeof id !== 'string' || !id.trim())) throw new ValidationError('Invalid provider ID.');
    return id as string | undefined;
  };
  const list = <T extends { projectId: string }>(projectId: string, collection: 'evaluation-datasets' | 'evaluation-runs' | 'reviews') =>
    workspaceStore.run(() => records.list<T>(projectId, collection), false);
  const facts = async (projectId: string) => Promise.all([
    container.requirementRepository.findByProject(projectId),
    container.executionPlanRepository.findByProject(projectId),
    container.executionRunRepository.findByProject(projectId),
  ]);
  router.post(base + '/knowledge-answer', asyncHandler(async (req, res) => {
    res.json(createSuccessResponse(await answers.answer(req.params.projectId, req.body?.question, provider(req.body?.providerId))));
  }));
  router.post(base + '/evaluation-fixture', asyncHandler(async (req, res) => {
    const { name, runIds } = req.body ?? {};
    if (!Array.isArray(runIds) || !runIds.length || runIds.length > 10 ||
        runIds.some(id => typeof id !== 'string' || !id.trim()) || new Set(runIds).size !== runIds.length) throw new ValidationError('Provide 1–10 distinct run IDs.');
    const runs = await Promise.all((runIds as string[]).map(id => container.executionRunRepository.findById(id)));
    if (runs.some(run => !run || run.projectId !== req.params.projectId)) throw new NotFoundError('Execution not found.');
    const cases = runs.flatMap(run => {
      const evidence = collectFailureEvidence(run!);
      return evidence.length ? [{ id: run!.id, evidence, expectedEvidenceIds: evidence.map(e => e.id) }] : [];
    });
    res.json(createSuccessResponse(validateEvaluation({ name, cases })));
  }));
  router.get(base + '/evaluation-datasets', asyncHandler(async (req, res) => {
    res.json(createSuccessResponse(await list<EvaluationDataset>(req.params.projectId, 'evaluation-datasets')));
  }));
  router.post(base + '/evaluation-datasets', asyncHandler(async (req, res) => {
    const data = validateEvaluation(req.body);
    const record = { ...data, id: randomUUID(), projectId: req.params.projectId, createdAt: Date.now() };
    res.status(201).json(createSuccessResponse(await workspaceStore.run(() => records.append(req.params.projectId, 'evaluation-datasets', record))));
  }));
  router.get(base + '/evaluation-runs', asyncHandler(async (req, res) => {
    res.json(createSuccessResponse(await list<{ projectId: string }>(req.params.projectId, 'evaluation-runs')));
  }));
  router.post(base + '/evaluation-datasets/:id/compare', asyncHandler(async (req, res) => {
    const projectId = req.params.projectId;
    const dataset = (await list<EvaluationDataset>(projectId, 'evaluation-datasets')).find(d => d.id === req.params.id);
    if (!dataset) throw new NotFoundError('Evaluation dataset not found.');
    const result = await evaluations.compare(projectId, dataset, req.body?.providerIds);
    res.status(201).json(createSuccessResponse(await workspaceStore.run(() => records.append(projectId, 'evaluation-runs', result))));
  }));
  router.get(base + '/reviews', asyncHandler(async (req, res) => {
    res.json(createSuccessResponse(await list<QualityReview>(req.params.projectId, 'reviews')));
  }));
  router.post(base + '/reviews/generate', asyncHandler(async (req, res) => {
    const projectId = req.params.projectId;
    const [requirements, plans, runs] = await facts(projectId);
    const candidates = proposeReviews(projectId, requirements, plans, runs);
    res.json(createSuccessResponse(await workspaceStore.run(() => records.mergeReviews(projectId, candidates))));
  }));
  router.post(base + '/reviews/:id/decision', asyncHandler(async (req, res) => {
    const result = await workspaceStore.run(() => records.updateReview<QualityReview>(req.params.projectId, req.params.id,
      row => decideReview(row, req.body?.decision, req.auth?.subject || 'local', req.body?.comment)));
    if (!result) throw new NotFoundError('Review not found.');
    res.json(createSuccessResponse(result));
  }));
  router.post(base + '/release-narrative', asyncHandler(async (req, res) => {
    const [requirements, plans, runs] = await facts(req.params.projectId);
    res.json(createSuccessResponse(await narratives.create(req.params.projectId, requirements, plans, runs, provider(req.body?.providerId))));
  }));
  return router;
}
