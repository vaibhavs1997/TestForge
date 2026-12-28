import { PostgresAuditLogRepository } from '../audit/PostgresAuditLogRepository.js';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import type { PersistenceDriver } from '../../config.js';
import { InMemoryAuditLogRepository } from '../audit/AuditLogRepository.js';
import { FileAuditLogRepository } from '../audit/FileAuditLogRepository.js';
import type { AuditLogRepository } from '../../domain/audit/index.js';

export function createAuditLogRepository(driver: PersistenceDriver = 'json', db?: PostgresConnection): AuditLogRepository {
  if (process.env.TESTFORGE_POSTGRES_AUDIT === 'true') {
    if (!db) throw new Error('PostgreSQL audit requires PostgreSQL persistence.');
    return new PostgresAuditLogRepository(db);
  }
  if (driver === 'memory') {
    return new InMemoryAuditLogRepository();
  }
  return new FileAuditLogRepository();
}

export default createAuditLogRepository;
