import { workspaceTransactionFor } from '../persistence/WorkspaceStore.js';
import type { PostgresConnection } from '../database/PostgresConnection.js';
import type { AuditLogRepository } from '../../domain/audit/AuditLogRepository.js';
import { AuditLogEntity } from '../../domain/audit/AuditLogEntity.js';

export class PostgresAuditLogRepository implements AuditLogRepository {
  constructor(private readonly db: PostgresConnection) {}
  private get connection() { return workspaceTransactionFor(this.db) ?? this.db; }
  async create(log: AuditLogEntity) {
    await this.connection.query('INSERT INTO testforge.audit_events(id,project_id,occurred_at,payload) VALUES ($1,$2,$3,$4)',
      [log.id, log.projectId, log.timestamp, JSON.stringify(log)]);
    return log;
  }
  private async query(sql: string, args: unknown[] = []): Promise<AuditLogEntity[]> {
    const rows = (await this.connection.query<{ payload: AuditLogEntity }>(sql, args)).rows;
    return rows.map(({ payload: p }) => new AuditLogEntity(p.id,p.projectId,p.module,p.entityType,p.entityId,
      p.action,p.performedBy,p.timestamp,p.oldValue,p.newValue,p.metadata));
  }
  async findById(id: string) { return (await this.query('SELECT payload FROM testforge.audit_events WHERE id=$1',[id]))[0] ?? null; }
  async findByProject(id: string) { return this.query('SELECT payload FROM testforge.audit_events WHERE project_id=$1 ORDER BY occurred_at DESC,id',[id]); }
  async findByProjectAndFilters(id: string, filters?: Parameters<AuditLogRepository['findByProjectAndFilters']>[1]) {
    return this.query(`SELECT payload FROM testforge.audit_events WHERE project_id=$1
      AND ($2::text IS NULL OR payload->>'module'=$2)
      AND ($3::text IS NULL OR payload->>'entityType'=$3)
      AND ($4::text IS NULL OR payload->>'entityId'=$4)
      AND ($5::text IS NULL OR payload->>'action'=$5)
      AND ($6::bigint IS NULL OR occurred_at >= $6)
      AND ($7::bigint IS NULL OR occurred_at <= $7)
      ORDER BY occurred_at DESC,id`,
      [id, filters?.module || null, filters?.entityType || null, filters?.entityId || null,
        filters?.action || null, filters?.startDate ?? null, filters?.endDate ?? null]);
  }
  async list() { return this.query('SELECT payload FROM testforge.audit_events ORDER BY occurred_at DESC,id'); }
  async delete(_id: string): Promise<boolean> { throw new Error('Audit events are append-only.'); }
}
