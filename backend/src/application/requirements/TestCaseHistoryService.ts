import type { TestCaseVersionContent } from '../../domain/test-case/TestCaseEntity.js';
import type { WorkspaceStore } from '../../infrastructure/persistence/WorkspaceStore.js';
import type { TestCaseHistoryRepository } from '../../infrastructure/test-case-history/TestCaseHistoryRepository.js';
import { NotFoundError } from '../../shared/errors.js';
import { TestCaseVersionService } from './TestCaseVersionService.js';
import type { CoverageScope } from './CoverageModel.js';

/** Scoped asynchronous boundary for shared history. File installations retain the legacy service. */
export class TestCaseHistoryService {
  private local?: TestCaseVersionService;
  constructor(private readonly workspace: Pick<WorkspaceStore, 'run' | 'isDatabaseBacked'>,
    private readonly repository: Pick<TestCaseHistoryRepository, 'load' | 'save'>,
    private readonly sharedEnabled?: boolean) {}
  private get legacy() { return this.local ??= new TestCaseVersionService(); }
  private async run<T>(projectId: string, write: boolean, action: (service: TestCaseVersionService) => T): Promise<T> {
    if (!(this.sharedEnabled ?? process.env.TESTFORGE_SHARED_TEST_HISTORY === 'true')) return action(this.legacy);
    if (!this.workspace.isDatabaseBacked()) throw new Error('Shared test history requires PostgreSQL workspaces.');
    return this.workspace.run(async () => {
      const service = new TestCaseVersionService(null);
      const snapshot = await this.repository.load(projectId);
      if (snapshot) service.importProject(projectId, snapshot);
      const result = action(service);
      if (write) await this.repository.save(projectId, service.exportProject(projectId));
      return result;
    }, write, projectId);
  }
  ingest(projectId: string, candidates: TestCaseVersionContent[]) {
    return this.run(projectId, true, s => s.ingest(projectId, candidates));
  }
  recordDesign(projectId: string, designId: string, content: TestCaseVersionContent) {
    return this.run(projectId, true, s => s.recordDesign(projectId, designId, content));
  }
  coverage(projectId: string, scope: CoverageScope = {}) { return this.run(projectId, false, s => s.coverage(projectId, scope)); }
  private assertOwned(service: TestCaseVersionService, projectId: string, versionId: string) {
    try { service.assertVersionProject(versionId, projectId); }
    catch { throw new NotFoundError('Test case version not found in this project.'); }
  }
  getVersion(projectId: string, versionId: string) {
    return this.run(projectId, false, s => { this.assertOwned(s, projectId, versionId); return s.getVersion(versionId); });
  }
  edit(projectId: string, versionId: string, patch: Partial<TestCaseVersionContent>) {
    return this.run(projectId, true, s => { this.assertOwned(s, projectId, versionId); return s.edit(versionId, patch); });
  }
}
