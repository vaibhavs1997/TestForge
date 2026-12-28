import type { DurableJobRepository } from '../../domain/jobs/DurableJob.js';
import type { DistributedLeaseRepository } from '../../domain/jobs/DistributedLease.js';
import { JsonDurableJobRepository } from './JsonDurableJobRepository.js';
import { JsonDistributedLeaseRepository } from './JsonDistributedLeaseRepository.js';
import { PostgresDurableJobRepository } from './PostgresDurableJobRepository.js';
import { PostgresDistributedLeaseRepository } from './PostgresDistributedLeaseRepository.js';
import type { PostgresConnection } from '../database/PostgresConnection.js';

// Select once during bootstrap. Never fall back to files after a database failure.
export class JobStorage {
  private postgres = false;
  readonly jobs: DurableJobRepository;
  readonly leases: DistributedLeaseRepository;
  constructor(private readonly db?: PostgresConnection) {
    this.jobs = this.select<DurableJobRepository>(new JsonDurableJobRepository(), db && new PostgresDurableJobRepository(db));
    this.leases = this.select<DistributedLeaseRepository>(new JsonDistributedLeaseRepository(), db && new PostgresDistributedLeaseRepository(db));
  }
  private select<T extends object>(files: T, database?: T): T {
    return new Proxy(files, { get: (target, key) => {
      const selected = this.postgres && database ? database : target;
      const value = Reflect.get(selected, key);
      return typeof value === 'function' ? value.bind(selected) : value;
    }});
  }
  async initialize() {
    if (this.db) {
      const version = (await this.db.query('SELECT version FROM testforge.project_registry')).rows[0]?.version;
      if (![1,2,3].includes(version)) throw new Error('Unsupported job storage version.');
      this.postgres = version === 3;
    }
  }
}
