import { Router } from 'express';
import { container } from '../../application/ApplicationContainer.js';
import { asyncHandler } from '../middleware/AsyncHandler.js';
import { createSuccessResponse } from '../../shared/ApiResponse.js';

export const projectTeamRoutes = Router();
const teams = container.projectTeams;
projectTeamRoutes.get('/:projectId/teams', asyncHandler(async (req, res) => {
  res.json(createSuccessResponse(await teams.list(req.params.projectId)));
}));
projectTeamRoutes.post('/:projectId/teams', asyncHandler(async (req, res) => {
  const { name, role, members } = req.body ?? {};
  res.status(201).json(createSuccessResponse(await teams.create(req.params.projectId, name, role, members)));
}));
projectTeamRoutes.patch('/:projectId/teams/:teamId', asyncHandler(async (req, res) => {
  res.json(createSuccessResponse(await teams.update(req.params.projectId, req.params.teamId, req.body ?? {})));
}));
projectTeamRoutes.delete('/:projectId/teams/:teamId', asyncHandler(async (req, res) => {
  await teams.remove(req.params.projectId, req.params.teamId);
  res.status(204).send();
}));
