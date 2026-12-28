import type { PostgresConnection } from '../database/PostgresConnection.js';
import { PostgresProjectRepository } from '../project/PostgresProjectRepository.js';
import type { PersistenceDriver } from '../../config.js';
import type { ProjectRepository } from '../../domain/project/ProjectRepository.js';
import { JsonProjectRepository } from '../project/JsonProjectRepository.js';
import { SqliteProjectRepository } from '../project/SqliteProjectRepository.js';

export function createProjectRepository(
  driver: PersistenceDriver,
  dbPath: string,
  database?: PostgresConnection,
): ProjectRepository {
  if (driver === 'postgres') {
    if (!database) throw new Error('Project database connection required.');
    return new PostgresProjectRepository(database);
  }
  if (driver === 'sqlite') {
    return new SqliteProjectRepository(dbPath);
  }
  return new JsonProjectRepository();
}

export default createProjectRepository;
