import { workspaceDirectories, readJsonArray, writeJsonArray } from '../persistence/WorkspaceStore.js';
// ScheduleRepository - File-based repository implementation for the Scheduler Module
// Persists schedules to data/schedules/{projectId}/schedules.json
import * as path from 'path';
import { ScheduleEntity } from '../../domain/scheduler/ScheduleEntity.js';
import type { ScheduleRepository as ScheduleRepositoryInterface } from '../../domain/scheduler/ScheduleRepository.js';

function getDataRoot(): string {
  return path.join(process.cwd(), 'data', 'schedules');
}

export class ScheduleRepository implements ScheduleRepositoryInterface {
  private getProjectDir(projectId: string): string {
    return path.join(getDataRoot(), projectId);
  }

  private getSchedulesFilePath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'schedules.json');
  }

  async create(schedule: ScheduleEntity): Promise<ScheduleEntity> {
    const filePath = this.getSchedulesFilePath(schedule.projectId);
    const items = await this.readSchedules(schedule.projectId);
    items.push(schedule);
    await writeJsonArray(filePath, items);
    return schedule;
  }

  async update(id: string, data: Partial<ScheduleEntity>): Promise<ScheduleEntity> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const items = await this.readSchedules(projectId);
      const index = items.findIndex(s => s.id === id);
      if (index !== -1) {
        const updated = { ...items[index], ...data, updatedAt: Date.now() };
        items[index] = updated;
        const filePath = this.getSchedulesFilePath(projectId);
        await writeJsonArray(filePath, items);
        return updated;
      }
    }
    throw new Error(`Schedule with id ${id} not found`);
  }

  async delete(id: string): Promise<void> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const items = await this.readSchedules(projectId);
      const filtered = items.filter(s => s.id !== id);
      if (filtered.length !== items.length) {
        const filePath = this.getSchedulesFilePath(projectId);
        await writeJsonArray(filePath, filtered);
        return;
      }
    }
  }

  async findById(id: string): Promise<ScheduleEntity | null> {
    const projectIds = await workspaceDirectories(getDataRoot());
    for (const projectId of projectIds) {
      const items = await this.readSchedules(projectId);
      const schedule = items.find(s => s.id === id);
      if (schedule) return schedule;
    }
    return null;
  }

  async findByProject(projectId: string): Promise<ScheduleEntity[]> {
    return this.readSchedules(projectId);
  }

  async list(): Promise<ScheduleEntity[]> {
    const projectIds = await workspaceDirectories(getDataRoot());
    const allItems: ScheduleEntity[] = [];
    for (const projectId of projectIds) {
      const items = await this.readSchedules(projectId);
      allItems.push(...items);
    }
    return allItems;
  }

  async existsByName(name: string, projectId: string): Promise<boolean> {
    const items = await this.readSchedules(projectId);
    return items.some(s => s.name.toLowerCase() === name.toLowerCase());
  }

  private async readSchedules(projectId: string): Promise<ScheduleEntity[]> {
    const filePath = this.getSchedulesFilePath(projectId);
    return readJsonArray(filePath);
  }
}

export default ScheduleRepository;