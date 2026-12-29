import { checkSharedSecrets } from './infrastructure/security/PostgresSecretStore.js';
import { checkSharedExecutionHistory } from './infrastructure/execution/ExecutionHistoryMigration.js';
import { checkSharedTestHistory } from './infrastructure/test-case-history/TestCaseHistoryMigration.js';
import { createPhase9Routes } from './interfaces/ai-provider/Phase9Routes.js';
import { workerHeartbeatSummary } from './infrastructure/metrics/WorkerHeartbeats.js';
import { createQualityIntelligenceRoutes } from './interfaces/ai-provider/QualityIntelligenceRoutes.js';
import { automationRoutes } from './interfaces/automation/AutomationRoutes.js';
import { qualityRoutes } from './interfaces/ai-provider/QualityRoutes.js';
import { historyRoutes } from './interfaces/execution/HistoryRoutes.js';
import { contractImpactRoutes } from './interfaces/api/ContractImpactRoutes.js';
import { checkAuditStorage } from './infrastructure/audit/AuditHealth.js';
import './config/bootstrapEnv.js';
import { executionRole, workerConcurrency } from './application/jobs/ExecutionRole.js';
import { existsSync } from 'node:fs';
import { checkProjectDatabase } from './infrastructure/project/ProjectMigration.js';
import { acquireRuntimeStorageLock, acquireWorkerStorageLock } from './infrastructure/persistence/RuntimeStorageLock.js';
import { createProjectResourceAuthorizer } from './interfaces/middleware/projectResourceAccess.js';
// External libraries
import express from 'express';
import cors from 'cors';
import { apiRoutes } from './interfaces/api/ApiRoutes.js';
import { environmentRoutes } from './interfaces/environment/routes.js';
import { datasetRoutes } from './interfaces/test-data/routes.js';
import { mappingRoutes } from './interfaces/test-data/mappingRoutes.js';
import { columnRoutes } from './interfaces/test-data/columnRoutes.js';
import { profileRoutes } from './interfaces/test-data/profileRoutes.js';
import { rowRoutes } from './interfaces/test-data/rowRoutes.js';
import { knowledgeRoutes } from './interfaces/knowledge/KnowledgeRoutes.js';
import { analysisRoutes } from './interfaces/analysis/AnalysisRoutes.js';
import { requirementRoutes } from './interfaces/requirements/RequirementRoutes.js';
import { executionRoutes } from './interfaces/execution/ExecutionRoutes.js';
import { executionProfileRoutes } from './interfaces/execution/executionProfileRoutes.js';
import { recommendationRoutes } from './interfaces/recommendation/RecommendationRoutes.js';
import { pipelineRoutes } from './interfaces/pipeline/PipelineRoutes.js';
import { testSuiteRoutes } from './interfaces/suite/TestSuiteRoutes.js';
import { reportRoutes } from './interfaces/report/ReportRoutes.js';
import { integrationRoutes } from './interfaces/integrations/IntegrationRoutes.js';
import { assertionRoutes } from './interfaces/assertion/AssertionRoutes.js';
import { importRoutes } from './interfaces/test-data/importRoutes.js';
import { relationshipRoutes } from './interfaces/test-data/relationshipRoutes.js';
import { providerRoutes } from './interfaces/providers/ProviderRoutes.js';
import { scheduleRoutes } from './interfaces/scheduler/ScheduleRoutes.js';
import { createNotificationRoutes } from './interfaces/notification/NotificationRoutes.js';
import { createVersionRoutes } from './interfaces/versioning/VersionRoutes.js';
import { createAuditLogRoutes } from './interfaces/audit/AuditLogRoutes.js';
import { createPluginRoutes } from './interfaces/plugin/PluginRoutes.js';
import { projectContextRoutes } from './interfaces/context/ProjectContextRoutes.js';
import { promptRoutes } from './interfaces/prompt/PromptRoutes.js';
import { aiProviderRoutes } from './interfaces/ai-provider/AIProviderRoutes.js';
import { container } from './application/ApplicationContainer.js';
import { PluginController } from './interfaces/plugin/PluginController.js';
import { NotificationController } from './interfaces/notification/NotificationController.js';
import { VersionController } from './interfaces/versioning/VersionController.js';
import { AuditLogController } from './interfaces/audit/AuditLogController.js';
import { validateConfig } from './config.js';
import { BackupService } from './interfaces/backup/BackupService.js';
import { createBackupRoutes } from './interfaces/backup/BackupRoutes.js';
import { errorHandler, notFoundHandler } from './interfaces/middleware/ErrorHandler.js';
import { setTeamLookup, setCapabilityLookup } from './interfaces/middleware/projectAccess.js';
import { projectTeamRoutes } from './interfaces/project/ProjectTeamRoutes.js';
import { authenticate, authorizeProject, setProjectAccessLookup, assertGlobalAccess } from './interfaces/middleware/auth.js';
import { asyncHandler, setProjectResourceAuthorizer } from './interfaces/middleware/AsyncHandler.js';
import { createSuccessResponse } from './shared/ApiResponse.js';
import { ForbiddenError } from './shared/errors.js';
import { projectRoutes } from './interfaces/project/ProjectRoutes.js';
import { createActivityStreamRoutes } from './interfaces/realtime/ActivityStreamRoutes.js';
import { accountSecurityRoutes } from './interfaces/auth/AccountSecurityRoutes.js';
import { createAuthRoutes } from './interfaces/auth/AuthRoutes.js';
import { connectMongo, disconnectMongo, isMongoConnected } from './infrastructure/auth/mongoClient.js';
import { logger } from './infrastructure/logging/Logger.js';
import { PostgresRateLimitStore } from './infrastructure/security/PostgresRateLimitStore.js';
import { createRateLimiter } from './infrastructure/security/rateLimiter.js';
import { parseTrustedProxies } from './infrastructure/security/trustedProxies.js';
import { metrics } from './infrastructure/metrics/Metrics.js';
import { incidentDiagnostics, parseDiagnosticWindow } from './infrastructure/diagnostics/IncidentDiagnostics.js';
import { OperationalMonitor, observabilityObjectives, readJobSignals, webhookDelivery } from './infrastructure/diagnostics/OperationalObservability.js';
import { performance } from 'node:perf_hooks';
import { ValidationError } from './shared/errors.js';
import { registerWebhookModule } from './interfaces/webhook/WebhookModule.js';
import { fieldDataRuleRoutes } from './interfaces/test-data/FieldDataRuleRoutes.js';
import { PostgresConnection, RagDatabaseHealthService, runKnowledgeChunkMigration, runRagDatabaseMigrations } from './infrastructure/database/index.js';
import { OllamaEmbeddingProvider } from './infrastructure/embedding/index.js';
import { PgVectorStore } from './infrastructure/database/PgVectorStore.js';
import { RetrieveProjectKnowledge } from './application/rag/RetrieveProjectKnowledge.js';
import { createKnowledgeSearchRoutes } from './interfaces/knowledge/KnowledgeSearchRoutes.js';


async function bootstrap(): Promise<void> {
  await checkAuditStorage(container.projectDatabase);
  const role = executionRole(process.env);
  if (role === 'worker') throw new Error('Use the dedicated worker entry point.');
  workerConcurrency(process.env);
  const releaseStorage = await acquireRuntimeStorageLock();
  const releaseWorker = role === 'embedded' ? await acquireWorkerStorageLock() : undefined;
  let config;
  try {
    config = validateConfig();
  } catch (err) {
    logger.error('Configuration validation failed', { error: err instanceof Error ? err.message : err });
    process.exit(1);
  }

  await checkSharedTestHistory(container.projectDatabase);
  await checkSharedSecrets(container.projectDatabase);
  await checkSharedExecutionHistory(container.projectDatabase);
  if (container.projectDatabase) {
    await checkProjectDatabase(container.projectDatabase, true);
    await container.workspaceStore.initialize();
    await container.jobStorage.initialize();
    if (role === 'api' && (await container.projectDatabase.query('SELECT version FROM testforge.project_registry')).rows[0]?.version !== 3) throw new Error('Separate roles require registry version 3.');
  } else if (existsSync('data/projects/postgres-volume-id')) {
    throw new Error('This data volume is bound to PostgreSQL. Refusing to start with a file registry.');
  }
  const ragConnection = new PostgresConnection(config.rag);
  const ragHealth = new RagDatabaseHealthService(config.rag, ragConnection);
  let retrieval = new RetrieveProjectKnowledge(undefined, undefined);
  if (config.rag.enabled) {
    try {
      await ragConnection.verifyConnection();
      await runRagDatabaseMigrations(ragConnection);
      logger.info('Optional RAG database is connected and migrated.');
    } catch (error) {
      // Do not include driver errors here: they can contain a database URL.
      logger.error('Optional RAG database initialization failed.', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorCode: typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined,
      });
      await ragConnection.close();
      process.exit(1);
    }
  }
  if (config.embedding.enabled) {
    try {
      if (config.embedding.provider !== 'ollama' || !config.embedding.model || !config.embedding.ollamaBaseUrl) {
        throw new Error('Unsupported embedding provider configuration.');
      }
      const embeddings = new OllamaEmbeddingProvider({ baseUrl: config.embedding.ollamaBaseUrl, model: config.embedding.model, timeoutMs: config.embedding.timeoutMs });
      const metadata = await embeddings.metadata();
      await runKnowledgeChunkMigration(ragConnection, metadata.dimension);
      retrieval = new RetrieveProjectKnowledge(embeddings, new PgVectorStore(ragConnection, metadata.dimension));
      logger.info('Optional embedding provider is available.', { provider: metadata.provider, model: metadata.model, dimension: metadata.dimension });
    } catch (error) {
      logger.error('Optional embedding provider initialization failed.', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
      });
      await ragConnection.close();
      process.exit(1);
    }
  }

  const app = express();
  const port = config.port;
  app.disable('x-powered-by');
  app.set('trust proxy', parseTrustedProxies(process.env.TESTFORGE_TRUSTED_PROXIES));

  if (config.mongodbUri) {
    try {
      await connectMongo(config.mongodbUri);
      logger.info('Connected to MongoDB (enterprise user accounts enabled)');
    } catch (error) {
      // Do not log the driver error: it may contain the MongoDB connection URI.
      logger.error('MongoDB connection failed — backend will not start with enterprise login enabled', {
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorCode: typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined,
        hint: 'Check Atlas Network Access (your IP), database credentials, URI encoding, and cluster hostname.',
      });
      throw new Error('MongoDB connection failed. Verify Atlas access, database credentials, and MONGODB_URI, then restart the backend.');
    }
  }

  const corsOrigins = config.corsOrigin.split(',').map((origin) => origin.trim());
  app.use(cors({ origin: corsOrigins }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    if (config.nodeEnv === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  
  // Rate limiting (skip in development for easier testing)
  // Local Compose uses production-like artifacts but must not rate-limit its
  // own browser while a page loads several independent workspace resources.
  if (config.nodeEnv !== 'development' && process.env.RATE_LIMIT_ENABLED !== 'false') {
    const shared = process.env.TESTFORGE_SHARED_RATE_LIMIT === 'true';
    if (shared && !container.projectDatabase) throw new Error('Shared rate limiting requires PostgreSQL.');
    const limiterStore = shared ? new PostgresRateLimitStore(container.projectDatabase!) : undefined;
    await limiterStore?.initialize();
    app.use('/api', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 100 }, limiterStore));
    app.use('/api/auth/verify-email', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, keyPrefix: 'verify-email' }, limiterStore));
    app.use('/api/auth/resend-verification', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: 'resend-verification' }, limiterStore));
    app.use('/api/auth/mfa', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: 'mfa' }, limiterStore));
    app.use('/api/account/mfa', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, keyPrefix: 'mfa-setup' }, limiterStore));
    app.use('/api/auth/login', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, keyPrefix: 'login' }, limiterStore));
    app.use('/api/auth/forgot-password', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5, keyPrefix: 'recovery' }, limiterStore));
    app.use('/api/auth/reset-password', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: 'reset' }, limiterStore));
    app.use('/api/auth/register', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: 'register' }, limiterStore));
  }
  
  app.use(express.json());
  
  // Metrics tracking middleware
  app.use((req, res, next) => {
    const start = performance.now();
    let recorded = false;
    res.on('close', () => {
      if (!recorded) { recorded = true; incidentDiagnostics.record(null, performance.now() - start); }
    });
    res.on('finish', () => {
      recorded = true;
      const elapsedMs = performance.now() - start;
      incidentDiagnostics.record(res.statusCode, elapsedMs);
      const duration = elapsedMs / 1000;
      metrics.increment('requests_total', { method: req.method, route: typeof req.route?.path === 'string' ? req.route.path : 'unmatched', status: String(res.statusCode) });
      metrics.observe('request_duration_seconds', duration, {});
    });
    next();
  });

  app.use('/api', createAuthRoutes(container.authService));

  app.use('/api', authenticate);
  app.use('/api', accountSecurityRoutes());
  const checkOperationalDependencies = async () => {
    const rag = await ragHealth.check();
    const mongodb = { enabled: Boolean(config.mongodbUri), connected: !config.mongodbUri || isMongoConnected() };
    const projects = { driver: config.persistenceDriver, connected: true };
    if (container.projectDatabase) {
      try { await checkProjectDatabase(container.projectDatabase); await checkAuditStorage(container.projectDatabase); }
      catch { projects.connected = false; }
    }
    const ready = projects.connected && mongodb.connected && (!rag.enabled || (rag.connected && rag.pgvectorEnabled));
    return { ready, mongodb, projects, rag };
  };
  const operationalMonitor = new OperationalMonitor(observabilityObjectives(process.env), async () => {
    const { mongodb, projects, rag } = await checkOperationalDependencies();
    return {
      projects: projects.connected ? 'healthy' : 'unhealthy',
      mongodb: !mongodb.enabled ? 'disabled' : mongodb.connected ? 'healthy' : 'unhealthy',
      rag: !rag.enabled ? 'disabled' : rag.connected && rag.pgvectorEnabled ? 'healthy' : 'unhealthy',
    };
  }, async () => {
    const jobs = await readJobSignals(container.projectDatabase, process.env.TESTFORGE_WORKER_HEARTBEATS === 'true');
    if (role === 'embedded' && jobs.state === 'available') jobs.recentWorkers = (jobs.recentWorkers ?? 0) + 1;
    return jobs;
  }, webhookDelivery(process.env), () => container.schedulerService.snapshot());

  app.get('/api/admin/observability', asyncHandler(async (req, res) => {
    assertGlobalAccess(req.auth);
    if (!config.auth.enabled && !['127.0.0.1', '::1'].includes((req.ip || '').replace(/^::ffff:/, ''))) {
      throw new ForbiddenError('Observability is restricted to the internal network.');
    }
    let window;
    try { window = parseDiagnosticWindow(req.query.windowMinutes); }
    catch { throw new ValidationError('Window must be 1, 5 or 15 minutes.'); }
    res.setHeader('Cache-Control', 'no-store');
    res.json(createSuccessResponse({ ...operationalMonitor.snapshot(), http: incidentDiagnostics.snapshot(window) }));
  }));
  app.get('/api/admin/diagnostics', asyncHandler(async (req, res) => {
    assertGlobalAccess(req.auth);
    if (!config.auth.enabled && !['127.0.0.1', '::1'].includes((req.ip || '').replace(/^::ffff:/, ''))) {
      throw new ForbiddenError('Diagnostics are restricted to the internal network.');
    }
    let window;
    try { window = parseDiagnosticWindow(req.query.windowMinutes); }
    catch { throw new ValidationError('Window must be 1, 5 or 15 minutes.'); }
    res.setHeader('Cache-Control', 'no-store');
    res.json(createSuccessResponse(incidentDiagnostics.snapshot(window)));
  }));

  setCapabilityLookup((project, auth) => container.projectTeams.capabilities(project, auth));
  setTeamLookup((project, auth) => container.projectTeams.role(project, auth));
  setProjectAccessLookup(async (projectId) => {
    const p = await container.projectModule.repository.findById(projectId);
    return p ? { ownerId: p.ownerId, tenantId: p.tenantId } : null;
  });
  setProjectResourceAuthorizer(createProjectResourceAuthorizer(container));
  app.use('/api/projects/:projectId', asyncHandler(authorizeProject));

  app.get(
    '/api/me',
    asyncHandler(async (req, res) => {
      const authConfig = config.auth;
      if (!authConfig.enabled) {
        res.status(200).json(
          createSuccessResponse({
            authenticated: false,
            subject: 'local-dev',
            projectIds: '*',
            loginRequired: false,
          }),
        );
        return;
      }
      if (!req.auth) {
        res.status(401).json({ success: false, message: 'Authentication required' });
        return;
      }

      let displayName = req.auth.email ?? req.auth.subject;
      let email = req.auth.email;
      if (config.mongodbUri && req.auth.subject !== 'api-key') {
        const profile = await container.authService.getPublicProfile(req.auth.subject);
        if (profile) {
          displayName = profile.displayName;
          email = profile.email;
        }
      }

      res.status(200).json(
        createSuccessResponse({
          authenticated: true,
          subject: req.auth.subject,
          email,
          displayName,
          tenantId: req.auth.tenantId,
          role: req.auth.role,
          projectIds: req.auth.projectIds,
          loginRequired: authConfig.enterpriseLogin,
        }),
      );
    }),
  );

  container.activityStreamHub.start();

  app.use('/api', createActivityStreamRoutes(container.activityStreamHub));
  app.use('/api', projectRoutes);
  app.use('/api/projects', projectTeamRoutes);

  const serverStartTime = Date.now();

  // ── Health Endpoints ─────────────────────────────────────────────────────
  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      uptime: Math.round((Date.now() - serverStartTime) / 1000),
      version: config.version,
      build: config.buildTimestamp,
      gitCommit: config.gitCommit,
    });
  });

  const readinessHandler = async (_req: express.Request, res: express.Response) => {
    const { ready, mongodb, projects, rag } = await checkOperationalDependencies();
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
      uptime: Math.round((Date.now() - serverStartTime) / 1000),
      version: config.version,
      build: config.buildTimestamp,
      mongodb,
      projects,
      rag,
    });
  };
  app.get('/ready', readinessHandler);
  app.get('/readiness', readinessHandler);

  // ── Metrics Endpoint ───────────────────────────────────────────────────
  app.get('/metrics', authenticate, asyncHandler(async (req, res, next) => {
    const remote = (req.ip || '').replace(/^::ffff:/, '');
    const internalOnly = process.env.METRICS_INTERNAL_ONLY !== 'false';
    const isLoopback = remote === '127.0.0.1' || remote === '::1';
    try { assertGlobalAccess(req.auth); } catch (error) { return next(error); }
    if (!config.auth.enabled && internalOnly && !isLoopback) return next(new ForbiddenError('Metrics are restricted to the internal network'));
    if (container.projectDatabase) {
      const version = (await container.projectDatabase.query('SELECT version FROM testforge.project_registry')).rows[0]?.version;
      if (version === 3) {
        const counts = await container.projectDatabase.query('SELECT status,count(*)::int AS count FROM testforge.durable_jobs GROUP BY status');
        for (const status of ['QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELLED']) {
          metrics.setGauge('durable_jobs', counts.rows.find(r => r.status === status)?.count ?? 0, { status });
        }
      }
    }
    if (container.projectDatabase && process.env.TESTFORGE_WORKER_HEARTBEATS === 'true') {
      const summary = await workerHeartbeatSummary(container.projectDatabase);
      metrics.setGauge('shared_workers_live', summary.workers);
      metrics.setGauge('shared_worker_active_jobs', summary.active);
      metrics.setGauge('shared_worker_succeeded_jobs', Number(summary.succeeded));
      metrics.setGauge('shared_worker_failed_jobs', Number(summary.failed));
    }
    res.setHeader('Content-Type', 'text/plain; version=0.0.4');
    res.send(metrics.getMetrics());
  }));

  app.use('/api', createPhase9Routes());
  app.use('/api', qualityRoutes);
  app.use('/api', createQualityIntelligenceRoutes(retrieval));
  app.use('/api', historyRoutes);
  app.use('/api', contractImpactRoutes);
  app.use('/api', apiRoutes);
  app.use('/api', environmentRoutes);
  app.use('/api', fieldDataRuleRoutes);
  app.use('/api', datasetRoutes);
  app.use('/api', mappingRoutes);
  app.use('/api', columnRoutes);
  app.use('/api', profileRoutes);
  app.use('/api', rowRoutes);
  app.use('/api', knowledgeRoutes);
  app.use('/api', createKnowledgeSearchRoutes(retrieval));
  app.use('/api', analysisRoutes);
  app.use('/api', requirementRoutes);
  app.use('/api', executionRoutes);
  app.use('/api', executionProfileRoutes);
  app.use('/api', recommendationRoutes);
  app.use('/api', pipelineRoutes);
  app.use('/api', testSuiteRoutes);
  app.use('/api', automationRoutes);
  app.use('/api', reportRoutes);
  app.use('/api', integrationRoutes);
  app.use('/api', assertionRoutes);
  app.use('/api', importRoutes);
  app.use('/api', relationshipRoutes);
  app.use('/api', providerRoutes);
  app.use('/api', scheduleRoutes);
  app.use('/api', projectContextRoutes);
  app.use('/api', promptRoutes);
  app.use('/api', aiProviderRoutes);

  // Initialize Plugin module (must be before Notification to allow provider resolution)
  const pluginController = new PluginController(container.pluginService);
  app.use('/api', createPluginRoutes(pluginController));

  // Load built-in plugins on startup
  container.pluginLoader.loadBuiltInPlugins().catch((err) => 
    logger.error('Failed to load plugins', { error: err instanceof Error ? err.message : err })
  );

  // Initialize Notification module (uses Plugin Registry for provider resolution)
  const notificationController = new NotificationController(container.notificationService);
  app.use('/api', createNotificationRoutes(notificationController));

  // Initialize Versioning module
  const versionController = new VersionController(container.versionService);
  app.use('/api', createVersionRoutes(versionController));

  // Initialize Audit Log module
  const auditLogController = new AuditLogController(container.auditLogService);
  app.use('/api', createAuditLogRoutes(auditLogController));

  // Initialize Backup & Restore module
  const backupService = new BackupService();
  app.use('/api', createBackupRoutes(backupService));

  // Initialize Webhook module
  registerWebhookModule(app, container.workspaceStore);

  // ── 404 Not Found Handler ───────────────────────────────────────────────────
  // Must be before error handler middleware
  app.use(notFoundHandler);

  // ── Error Handler Middleware ────────────────────────────────────────────────
  // Must be registered LAST, after all routes and middleware
  app.use(errorHandler);

  await container.aiProviderRepository.migrateSecrets();
  operationalMonitor.start();
  container.schedulerService.start();
  if (role === 'embedded') container.durableJobWorker.start();
  const server = app.listen({ port, host: process.env.TESTFORGE_BIND_HOST || undefined }, () => {
    logger.info(`Server running on port ${port} (${config.nodeEnv})`, {
      version: config.version,
      buildTimestamp: config.buildTimestamp,
      gitCommit: config.gitCommit,
    });
    
    // Development mode warning
    if (config.nodeEnv === 'development' && !config.auth.enabled) {
      logger.warn('⚠️  Running in development mode WITHOUT authentication');
      logger.warn('   This is OK for local development, but remember to enable auth before deploying to production:');
      logger.warn('   - Set TESTFORGE_API_KEY for API key authentication');
      logger.warn('   - Set TESTFORGE_JWT_SECRET for JWT authentication');
      logger.warn('   See DEPLOYMENT.md for details');
    }
  });

  // ── Graceful Shutdown ────────────────────────────────────────────────────
  const shutdown = (signal: string) => {
    logger.warn(`Received ${signal}. Shutting down gracefully...`);

    container.activityStreamHub.stop();
    const monitorDrained = operationalMonitor.stop();
    const schedulerDrained = container.schedulerService.stop();
    const drained = container.durableJobWorker.stop();
    server.close(async () => {
      await monitorDrained;
      await schedulerDrained;
      await drained;
      await disconnectMongo();
      await ragConnection.close();
      await container.projectDatabase?.close();
      await releaseWorker?.();
      await releaseStorage();
      logger.info('HTTP server closed.');
      process.exit(0);
    });

    // Force exit after 10s if connections hang
    setTimeout(() => {
      logger.error('Forced shutdown after timeout.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start server', { error: err instanceof Error ? err.message : err });
  process.exit(1);
});
