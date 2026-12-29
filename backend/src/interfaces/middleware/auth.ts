// Authentication and project-scoped authorization middleware
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { timingSafeEqual } from 'node:crypto';
import { AppError, UnauthorizedError, ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { getAuthConfig } from '../../config.js';
import { isProjectIdInAuthScope, projectPermission, teamCapabilities, isProjectOwnedBySubject } from './projectAccess.js';
import { isMongoConnected } from '../../infrastructure/auth/mongoClient.js';
import { sessionExists } from '../../application/auth/AccountSecurity.js';
import { accountSessionValid } from '../../application/auth/PasswordRecovery.js';
import type { UserRole } from '../../domain/auth/types.js';

export interface AuthContext {
  subject: string;
  sessionId?: string;
  email?: string;
  tenantId?: string;
  role?: UserRole;
  /** Project ids the caller may access, or '*' for all projects (API key). */
  projectIds: string[] | '*';
}

export type ProjectAccessRecord = { ownerId?: string; tenantId?: string } | null;

type ProjectAccessLookup = (projectId: string) => Promise<ProjectAccessRecord>;

let projectAccessLookup: ProjectAccessLookup | null = null;

/** Register project owner/tenant lookup (wired from ApplicationContainer at startup). */
export function setProjectAccessLookup(lookup: ProjectAccessLookup): void {
  projectAccessLookup = lookup;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  const apiKey = req.headers['x-api-key'];
  if (typeof apiKey === 'string' && apiKey.length > 0) {
    return apiKey;
  }
  return undefined;
}

function buildAuthFromJwtPayload(payload: jwt.JwtPayload): AuthContext | null {
  const sub = typeof payload.sub === 'string' ? payload.sub : undefined;
  if (!sub) return null;

  const email = typeof payload.email === 'string' ? payload.email : undefined;
  const tenantId = typeof payload.tenantId === 'string' ? payload.tenantId : undefined;
  const role = typeof payload.role === 'string' ? (payload.role as UserRole) : undefined;
  const projects = payload.projects;

  if (projects === '*') {
    return { subject: sub, email, tenantId, role, projectIds: '*' };
  }
  if (Array.isArray(projects) && projects.every((p) => typeof p === 'string')) {
    return { subject: sub, email, tenantId, role, projectIds: projects };
  }
  if (tenantId) {
    return { subject: sub, email, tenantId, role, projectIds: [] };
  }
  return null;
}

/**
 * When TESTFORGE_API_KEY, TESTFORGE_JWT_SECRET, and/or MONGODB_URI (enterprise) is set, require valid credentials on /api.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const authConfig = getAuthConfig();
  if (!authConfig.enabled) {
    return next();
  }

  const token = extractBearerToken(req);
  if (!token) {
    return next(new UnauthorizedError('Authentication required'));
  }

  if (authConfig.apiKey && safeEqualString(token, authConfig.apiKey)) {
    req.auth = { subject: 'api-key', projectIds: '*' };
    return next();
  }

  if (authConfig.jwtSecret) {
    try {
      const payload = jwt.verify(token, authConfig.jwtSecret) as jwt.JwtPayload;
      if (payload.accountSession === true || (isMongoConnected() && typeof payload.tenantId === 'string' && !payload.projects)) {
        try {
          if (!payload.sub || !(await accountSessionValid(payload.sub, payload.iat))) {
            return next(new UnauthorizedError('Session expired'));
          }
        } catch { return next(new UnauthorizedError('Session unavailable')); }
      }
      if (payload.accountSession === true && typeof payload.sessionId === 'string' &&
          !(await sessionExists(String(payload.sub), payload.sessionId))) {
        return next(new UnauthorizedError('Session revoked'));
      }
      const ctx = buildAuthFromJwtPayload(payload);
      if (!ctx) {
        return next(
          new ForbiddenError('JWT must include tenantId (login token) or projects claim (array or "*")'),
        );
      }
      if (payload.accountSession === true && typeof payload.sessionId === 'string') ctx.sessionId = payload.sessionId;
      req.auth = ctx;
      return next();
    } catch {
      return next(new UnauthorizedError('Invalid or expired token'));
    }
  }

  return next(new UnauthorizedError('Invalid credentials'));
}

/** Enforce project scope for routes under /api/projects/:projectId */
export async function authorizeProject(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const projectId = req.params.projectId;
  if (!projectId) {
    return next();
  }

  try {
    await assertProjectAccess(projectId, req.auth, requiredPermission(req.method, (req.originalUrl ?? '').split('?')[0], projectId), (req.originalUrl ?? '').split('?')[0]);
    return next();
  } catch (error) {
    return next(error);
  }
}

/** Enforce access for resources whose route is not itself project-scoped. */
export type ProjectPermission = 'read' | 'write' | 'admin';
export function requiredPermission(method: string, path: string, projectId?: string): ProjectPermission {
  const clean = path.replace(/\/$/, '');
  if (clean.includes('/teams') || (method === 'DELETE' && clean.endsWith('/projects/' + projectId))) return 'admin';
  return ['GET', 'HEAD', 'OPTIONS'].includes(method) ? 'read' : 'write';
}
export async function assertProjectAccess(projectId: string, auth: AuthContext | undefined,
  permission: ProjectPermission = 'read', path = ''): Promise<void> {
  if (!getAuthConfig().enabled) return;
  if (!auth) throw new UnauthorizedError('Authentication required');
  // Explicit signed scopes retain their existing access contract.
  if (isProjectIdInAuthScope(auth, projectId)) return;
  if (!projectAccessLookup) throw new ForbiddenError('Project access unavailable');
  const record = await projectAccessLookup(projectId);
  if (!record) throw new ForbiddenError('Forbidden for this project');
  const project = { ...record, id: projectId } as import('../../domain/project/ProjectRecord.js').ProjectRecord;
  const role = await projectPermission(project, auth);
  const owner = isProjectOwnedBySubject(project, auth.subject) && (!project.tenantId || project.tenantId === auth.tenantId);
  if (role && !owner) {
    const capability = permission === 'admin' ? (path.includes('/teams') ? 'team:manage' : 'project:delete')
      : permission === 'read' ? 'project:read'
      : /\/(execute|run|run-now)(\/|$)/i.test(path) ? 'execution:run' : 'project:write';
    if (!(await teamCapabilities(project, auth)).includes(capability)) throw new ForbiddenError('Forbidden for this project');
  }
  if (!role || (permission === 'write' && role === 'viewer') || (permission === 'admin' && role !== 'admin')) {
    throw new ForbiddenError('Forbidden for this project');
  }
}

/** Restricted administrative operations (backups and metrics) require a global scope and an admin/owner role. */
export function assertGlobalAccess(auth: AuthContext | undefined): void {
  if (!getAuthConfig().enabled) return;
  if (!auth) throw new UnauthorizedError('Authentication required');
  if (auth.projectIds !== '*') throw new ForbiddenError('Global access is required');
  if (auth.role && auth.role !== 'owner' && auth.role !== 'admin') {
    throw new ForbiddenError('Administrator role is required');
  }
}

export type ProjectOwnedResource = { projectId: string } | null;

/**
 * Reusable guard for global ID-based routes. It loads the resource once and
 * verifies its project scope before the controller can read, change, restore,
 * or test it. Missing resources are 404; authenticated cross-project access
 * is 403; absent credentials remain 401 through assertProjectAccess.
 */
export function authorizeResource(
  idParam: string,
  load: (id: string) => Promise<ProjectOwnedResource>,
): (req: Request, res: Response, next: NextFunction) => Promise<void> {
  return async (req, _res, next) => {
    try {
      const resource = await load(req.params[idParam]);
      if (!resource) throw new NotFoundError('Resource not found');
      await assertProjectAccess(resource.projectId, req.auth, requiredPermission(req.method, (req.originalUrl ?? '').split('?')[0]), (req.originalUrl ?? '').split('?')[0]);
      (req as Request & { resource?: ProjectOwnedResource }).resource = resource;
      next();
    } catch (error) {
      next(error);
    }
  };
}
