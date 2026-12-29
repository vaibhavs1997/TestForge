import { suggestMaintenance } from '../../application/ai/PlanMaintenanceSuggestions.js';
import { answerQualityQuestion } from '../../application/ai/ProjectQualityAssistant.js';
import { extractBusinessRules, selectRegressionPlans } from '../../application/ai/QualityRecommendations.js';
import { Router } from 'express';
import { container } from '../../application/ApplicationContainer.js';
import { AnalyzeExecutionFailures } from '../../application/ai/AnalyzeExecutionFailures.js';
import { asyncHandler } from '../middleware/AsyncHandler.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import { createSuccessResponse } from '../../shared/ApiResponse.js';

export const qualityRoutes = Router();
const analyst = new AnalyzeExecutionFailures(container.manageAIProviders);
qualityRoutes.post('/projects/:projectId/executions/:runId/failure-analysis', asyncHandler(async (req, res) => {
  const { projectId, runId } = req.params;
  const run = await container.executionRunRepository.findById(runId);
  if (!run || run.projectId !== projectId) throw new NotFoundError('Execution not found.');
  const providerId = req.body?.providerId;
  if (providerId !== undefined && (typeof providerId !== 'string' || !providerId.trim())) throw new ValidationError('Invalid provider ID.');
  res.json(createSuccessResponse(await analyst.execute(projectId, run, providerId)));
}));
qualityRoutes.get('/projects/:projectId/quality-summary', asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  const [requirements, plans, runs] = await Promise.all([
    container.requirementRepository.findByProject(projectId),
    container.executionPlanRepository.findByProject(projectId),
    container.executionRunRepository.findByProject(projectId),
  ]);
  const ready = new Set(plans.filter(p => p.status === 'Ready').map(p => p.requirementId));
  const gaps = requirements.filter(r => r.approvalStatus === 'Approved' && !ready.has(r.id))
    .map(r => ({ id: r.id, title: r.title }));
  const counts = { completed: 0, failed: 0, cancelled: 0 };
  for (const run of runs) {
    if (run.status === 'Completed') counts.completed++;
    else if (run.status === 'Failed' || (run.summary?.failed ?? 0) > 0) counts.failed++;
    else if (run.status === 'Cancelled') counts.cancelled++;
  }
  res.json(createSuccessResponse({ counts, uncoveredApprovedRequirements: gaps, approvedRequirements: requirements.filter(r => r.approvalStatus === 'Approved').length }));
}));

qualityRoutes.get('/projects/:projectId/business-rule-suggestions', asyncHandler(async (req, res) => {
  const requirements = await container.requirementRepository.findByProject(req.params.projectId);
  res.json(createSuccessResponse(extractBusinessRules(requirements)));
}));
qualityRoutes.post('/projects/:projectId/regression-selection', asyncHandler(async (req, res) => {
  const { changedOperationIds = [], failedPlanIds = [] } = req.body ?? {};
  if (![changedOperationIds, failedPlanIds].every(ids => Array.isArray(ids) && ids.length <= 1000 && ids.every(id => typeof id === 'string'))) {
    throw new ValidationError('Expected lists of identifiers.');
  }
  const plans = await container.executionPlanRepository.findByProject(req.params.projectId);
  res.json(createSuccessResponse(selectRegressionPlans(plans, changedOperationIds, failedPlanIds)));
}));

qualityRoutes.post('/projects/:projectId/quality-assistant', asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  const [requirements, plans, runs] = await Promise.all([
    container.requirementRepository.findByProject(projectId),
    container.executionPlanRepository.findByProject(projectId),
    container.executionRunRepository.findByProject(projectId),
  ]);
  res.json(createSuccessResponse(answerQualityQuestion(projectId, req.body?.question, requirements, plans, runs)));
}));

qualityRoutes.get('/projects/:projectId/quality/maintenance-suggestions', asyncHandler(async (req, res) => {
  const projectId = req.params.projectId;
  const [plans, runs] = await Promise.all([
    container.executionPlanRepository.findByProject(projectId),
    container.executionRunRepository.findByProject(projectId),
  ]);
  res.json(createSuccessResponse(suggestMaintenance(projectId, plans, runs)));
}));
