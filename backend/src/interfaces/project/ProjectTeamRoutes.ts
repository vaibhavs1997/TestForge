import { Router } from 'express';
import { container } from '../../application/ApplicationContainer.js';
import { asyncHandler } from '../middleware/AsyncHandler.js';
import { createSuccessResponse } from '../../shared/ApiResponse.js';

export const projectTeamRoutes = Router();
const teams = container.projectTeams;
async function audit(projectId: string, id: string, action: 'CREATE' | 'UPDATE' | 'DELETE', actor?: string) {
  await container.auditLogService.logAction({ projectId, module: 'Project', entityType: 'ProjectTeam',
    entityId: id, action, performedBy: actor ?? 'System' });
}
projectTeamRoutes.get('/:projectId/teams', asyncHandler(async (req, res) => {
  res.json(createSuccessResponse(await teams.list(req.params.projectId)));
}));
projectTeamRoutes.post('/:projectId/teams', asyncHandler(async (req, res) => {
  const { name, role, members, permissions } = req.body ?? {};
  const team = await teams.create(req.params.projectId, name, role, members, permissions);
  await audit(req.params.projectId, team.id, 'CREATE', req.auth?.subject);
  res.status(201).json(createSuccessResponse(team));
}));
projectTeamRoutes.patch('/:projectId/teams/:teamId', asyncHandler(async (req, res) => {
  const team = await teams.update(req.params.projectId, req.params.teamId, req.body ?? {});
  await audit(req.params.projectId, team.id, 'UPDATE', req.auth?.subject);
  res.json(createSuccessResponse(team));
}));
projectTeamRoutes.delete('/:projectId/teams/:teamId', asyncHandler(async (req, res) => {
  await teams.remove(req.params.projectId, req.params.teamId);
  await audit(req.params.projectId, req.params.teamId, 'DELETE', req.auth?.subject);
  res.status(204).send();
}));
