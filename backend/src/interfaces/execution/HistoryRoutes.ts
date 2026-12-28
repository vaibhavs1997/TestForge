import { Router } from 'express';
import { container } from '../../application/ApplicationContainer.js';
import { detectFlakiness } from '../../application/execution/DetectFlakiness.js';
import { asyncHandler } from '../middleware/AsyncHandler.js';
import { createSuccessResponse } from '../../shared/ApiResponse.js';
export const historyRoutes = Router();
historyRoutes.get('/projects/:projectId/execution-insights/flaky', asyncHandler(async (req, res) => {
  const runs = await container.executionRunRepository.findByProject(req.params.projectId);
  res.json(createSuccessResponse(detectFlakiness(runs)));
}));
