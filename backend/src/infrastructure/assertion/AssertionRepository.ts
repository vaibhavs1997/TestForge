import { workspaceDirectories, readJsonArray, writeJsonArray } from '../persistence/WorkspaceStore.js';
// AssertionRepository - File-based repository implementation

import { randomUUID } from 'node:crypto';
import * as path from 'path';
import { AssertionEntity } from '../../domain/assertion/AssertionEntity.js';
import { EventPublisher } from '../../application/EventPublisher.js';

function getDataRoot(): string {
  return path.join(process.cwd(), 'data', 'assertions');
}

export class AssertionRepository {
  constructor(private readonly eventPublisher?: EventPublisher) {}

  private getProjectDir(projectId: string): string {
    return path.join(getDataRoot(), projectId);
  }

  private getAssertionsFilePath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'assertions.json');
  }

  async create(assertion: Omit<AssertionEntity, 'id' | 'createdAt' | 'updatedAt'>): Promise<AssertionEntity> {
    const filePath = this.getAssertionsFilePath(assertion.projectId);
    const assertions = await this.readAssertions(assertion.projectId);
    
    const newAssertion: AssertionEntity = {
      ...assertion,
      id: randomUUID(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    
    assertions.push(newAssertion);
    await writeJsonArray(filePath, assertions);

    // Publish CREATED event through central EventPublisher
    if (this.eventPublisher) {
      await this.eventPublisher.created('assertion', newAssertion.id, newAssertion.projectId, 'Assertion', newAssertion as any);
    }

    return newAssertion;
  }

  async update(id: string, data: Partial<Omit<AssertionEntity, 'id' | 'projectId' | 'createdAt'>>): Promise<AssertionEntity> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const assertions = await this.readAssertions(projectId);
      const index = assertions.findIndex(a => a.id === id);
      if (index !== -1) {
        const oldValue = assertions[index];
        const updated = { 
          ...assertions[index], 
          ...data, 
          updatedAt: Date.now() 
        };
        assertions[index] = updated;
        const filePath = this.getAssertionsFilePath(projectId);
        await writeJsonArray(filePath, assertions);

        // Publish UPDATED event through central EventPublisher
        if (this.eventPublisher) {
          await this.eventPublisher.updated('assertion', updated.id, updated.projectId, 'Assertion', oldValue as any, updated as any);
        }

        return updated;
      }
    }
    throw new Error(`Assertion with id ${id} not found`);
  }

  async delete(id: string): Promise<void> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const assertions = await this.readAssertions(projectId);
      const assertion = assertions.find(a => a.id === id);
      if (assertion) {
        const filtered = assertions.filter(a => a.id !== id);
        const filePath = this.getAssertionsFilePath(projectId);
        await writeJsonArray(filePath, filtered);

        // Publish DELETED event through central EventPublisher
        if (this.eventPublisher) {
          await this.eventPublisher.deleted('assertion', assertion.id, assertion.projectId, 'Assertion', assertion as any);
        }

        return;
      }
    }
  }

  async findById(id: string): Promise<AssertionEntity | null> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const assertions = await this.readAssertions(projectId);
      const assertion = assertions.find(a => a.id === id);
      if (assertion) return assertion;
    }
    return null;
  }

  async findByProject(projectId: string): Promise<AssertionEntity[]> {
    return this.readAssertions(projectId);
  }

  async findByCategory(projectId: string, category: string): Promise<AssertionEntity[]> {
    const assertions = await this.readAssertions(projectId);
    return assertions.filter(a => a.category === category);
  }

  async findByTag(projectId: string, tag: string): Promise<AssertionEntity[]> {
    const assertions = await this.readAssertions(projectId);
    return assertions.filter(a => a.tags.includes(tag));
  }

  async existsByName(name: string, projectId: string): Promise<boolean> {
    const assertions = await this.readAssertions(projectId);
    return assertions.some(a => a.name === name);
  }

  async list(): Promise<AssertionEntity[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const allAssertions: AssertionEntity[] = [];
    for (const projectId of projectIds) {
      const assertions = await this.readAssertions(projectId);
      allAssertions.push(...assertions);
    }
    return allAssertions;
  }

  private async readAssertions(projectId: string): Promise<AssertionEntity[]> {
    const filePath = this.getAssertionsFilePath(projectId);
    return readJsonArray(filePath);
  }
}

export default AssertionRepository;