import { Router } from 'express';
import { container } from '../../application/ApplicationContainer.js';
import { compareContracts } from '../../application/api/CompareContracts.js';
import { asyncHandler } from '../middleware/AsyncHandler.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import { createSuccessResponse } from '../../shared/ApiResponse.js';

export const contractImpactRoutes = Router();
contractImpactRoutes.post('/projects/:projectId/services/:serviceId/contract-impact', asyncHandler(async (req, res) => {
  const { projectId, serviceId } = req.params;
  const service = await container.apiServiceRepository.findById(serviceId);
  if (!service || service.projectId !== projectId) throw new NotFoundError('Service not found.');
  if (!service.sourceContract) throw new ValidationError('The original contract is unavailable.');
  const candidate = req.body?.contract;
  const changes = compareContracts(service.sourceContract, candidate);
  const operations = await container.apiOperationRepository.findByProjectAndService(projectId, serviceId);
  const affected = operations.filter(op => changes.some(change =>
    change.severity !== 'compatible' && change.method === String(op.method).toUpperCase() && change.path === op.path));
  const operationIds = new Set(affected.map(op => op.id as string));
  const plans = await container.executionPlanRepository.findByProject(projectId);
  const direct = plans.filter(plan => operationIds.has(plan.operationId));
  const designIds = new Set(direct.map(plan => plan.testDesignId));
  const impacted = new Map(direct.map(plan => [plan.id, plan]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const plan of plans) {
      if (impacted.has(plan.id)) continue;
      if ((plan.prerequisiteDesignIds || []).some((id: string) => designIds.has(id)) ||
          ((plan as typeof plan & { dependencies?: Array<{ sourceOperationId: string }> }).dependencies || []).some((d: { sourceOperationId: string }) => operationIds.has(d.sourceOperationId))) {
        impacted.set(plan.id, plan);
        designIds.add(plan.testDesignId); operationIds.add(plan.operationId); changed = true;
      }
    }
  }
  res.json(createSuccessResponse({
    changes,
    affectedOperations: affected.map(op => ({ id: op.id, method: op.method, path: op.path })),
    affectedPlans: [...impacted.values()].map((p: any) => ({ id: p.id, testDesignId: p.testDesignId, operationId: p.operationId })),
    requiresReview: changes.some(c => c.severity !== 'compatible'),
  }));
}));
