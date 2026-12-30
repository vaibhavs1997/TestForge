import { PageHeader } from '../../../components/layout/PageHeader';
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { projectStore } from '../../../store/projectStore';
import { useToast } from '../../../hooks/useToast';
import { useWorkspaceProjects } from '../hooks/useWorkspaceProjects';
import type { ProjectDto, ProjectWorkspaceModel } from '../../../types/apiModels';
import { toProjectWorkspaceModel } from '../../../types/apiModels';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/shared/ConfirmDialog';
import { ErrorAlert } from '../../../components/shared/ErrorAlert';
import { CreateProjectModal, type CreateProjectModalData } from '../components/CreateProjectModal';
import { RenameProjectModal } from '../components/RenameProjectModal';
import { ProjectDirectory } from '../components/ProjectDirectory';
import { Plus } from 'lucide-react';
import { consumeAuthFlash } from '../../../utils/authFlash';
import { projectModulePath } from '../../../routes/paths';

export interface ProjectsHomePageProps {}

type UiProject = ProjectWorkspaceModel;

function toUiProject(p: ProjectDto): UiProject {
  return toProjectWorkspaceModel(p, p.lastOpenedAt ?? 0);
}

export const ProjectsHomePage: React.FC<ProjectsHomePageProps> = () => {
  const [createModalOpen, setCreateModalOpen] = React.useState(false);
  const [renameProject, setRenameProject] = React.useState<UiProject | undefined>(undefined);
  const [renameOpen, setRenameOpen] = React.useState(false);
  const [deleteProject, setDeleteProject] = React.useState<UiProject | undefined>(undefined);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [archiveProject, setArchiveProject] = React.useState<UiProject | undefined>(undefined);
  const [archiveOpen, setArchiveOpen] = React.useState(false);

  const {
    projects: apiProjects,
    isLoading,
    isError,
    error,
    refetch,
    createProjectAsync,
    updateProjectAsync,
    deleteProjectAsync,
    recordProjectOpenAsync,
    isCreating,
    isUpdating,
    isDeleting,
    recentActivity = [],
  } = useWorkspaceProjects();

  const projects = React.useMemo(() => apiProjects.map(toUiProject), [apiProjects]);

  const navigate = useNavigate();
  const { toast, showSuccess, showError } = useToast();
  const setSelectedProjectId = projectStore((state) => state.setSelectedProjectId);
  const initialSelectedProjectIdRef = React.useRef(projectStore.getState().selectedProjectId);

  React.useEffect(() => {
    const flash = consumeAuthFlash();
    if (flash?.type === 'success') {
      showSuccess(flash.message);
    } else if (flash?.type === 'error') {
      showError(flash.message);
    }
  }, [showSuccess, showError]);

  React.useEffect(() => {
    if (initialSelectedProjectIdRef.current) {
      setSelectedProjectId(null);
    }
  }, [setSelectedProjectId]);

  const formatRelativeTime = (timestamp: number): string => {
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    if (seconds < 60) return 'Just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.floor(hours / 24);
    return `${days} day${days === 1 ? '' : 's'} ago`;
  };

  const handleCreateProject = async (data: CreateProjectModalData) => {
    try {
      const created = await createProjectAsync({
        name: data.projectName,
        description: data.description || undefined,
      });
      setCreateModalOpen(false);
      showSuccess(`Project "${data.projectName}" created successfully`);
      setSelectedProjectId(created.id);
      navigate(projectModulePath(created.id, 'overview'));
    } catch (e) {
      console.error(e);
      showError(e instanceof Error ? e.message : 'Failed to create project');
    }
  };

  const handleOpenProject = (project: UiProject) => {
    setSelectedProjectId(project.id);
    void recordProjectOpenAsync(project.id).catch(() => undefined);
    navigate(projectModulePath(project.id, 'overview'));
  };

  const handleRenameProject = async (newName: string) => {
    if (!renameProject) return;
    try {
      await updateProjectAsync({ id: renameProject.id, name: newName });
      setRenameOpen(false);
      setRenameProject(undefined);
      showSuccess(`Project renamed to "${newName}" successfully`);
    } catch (e) {
      console.error(e);
      showError(e instanceof Error ? e.message : 'Failed to rename project');
    }
  };

  const handleDeleteProject = async () => {
    if (!deleteProject) return;
    const deletedName = deleteProject.name;
    try {
      await deleteProjectAsync(deleteProject.id);
      setDeleteOpen(false);
      setDeleteProject(undefined);
      showSuccess(`Project "${deletedName}" deleted successfully`);
    } catch (e) {
      console.error(e);
      showError(e instanceof Error ? e.message : 'Failed to delete project');
    }
  };

  const handleToggleArchiveProject = async () => {
    if (!archiveProject) return;
    const nextStatus = archiveProject.status === 'archived' ? 'active' : 'archived';
    const actionLabel = nextStatus === 'archived' ? 'Archived' : 'Unarchived';
    const successLabel = nextStatus === 'archived' ? 'archived successfully' : 'restored successfully';
    try {
      await updateProjectAsync({ id: archiveProject.id, status: nextStatus });
      setArchiveOpen(false);
      setArchiveProject(undefined);
      showSuccess(`Project "${archiveProject.name}" ${successLabel}`);
    } catch (e) {
      console.error(e);
      showError(e instanceof Error ? e.message : `Failed to ${actionLabel.toLowerCase()} project`);
    }
  };

  if (isLoading) {
    return (
      <div className="w-full px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-bold text-text">Projects</h1>
        <p className="mt-2 text-sm text-text-secondary">Loading projects…</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="w-full px-4 py-8 sm:px-6 lg:px-8">
        <ErrorAlert
          title="Failed to load projects"
          message={error?.message ?? 'Could not reach the API.'}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Projects">
        <Button onClick={() => setCreateModalOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />Create New Project
        </Button>
      </PageHeader>
      <ProjectDirectory projects={projects} onOpen={handleOpenProject}
        onRename={p => { setRenameProject(p); setRenameOpen(true); }}
        onArchive={p => { setArchiveProject(p); setArchiveOpen(true); }}
        onDelete={p => { setDeleteProject(p); setDeleteOpen(true); }} />
      <details className="mt-6 rounded-lg border bg-surface p-5">
        <summary className="cursor-pointer font-medium text-heading">Recent activity</summary>
        {!recentActivity.length && <p className="mt-3 text-text-secondary">Project opens and changes will appear here.</p>}
        <ul className="mt-2 divide-y">
          {recentActivity.slice(0, 5).map(activity => (
            <li key={activity.id} className="flex items-center gap-3 py-3">
              <span className="capitalize text-text-secondary">{activity.action.toLowerCase()}</span>
              <span className="flex-1 truncate">{activity.newValue?.name ?? 'Project activity'}</span>
              <time className="text-text-secondary">{formatRelativeTime(activity.timestamp)}</time>
            </li>
          ))}
        </ul>
      </details>

      <CreateProjectModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSave={(data) => void handleCreateProject(data)}
        existingProjects={projects.map((p) => ({ id: p.id, name: p.name }))}
        isSaving={isCreating}
      />

      <RenameProjectModal
        open={renameOpen}
        currentName={renameProject?.name ?? ''}
        onClose={() => {
          setRenameOpen(false);
          setRenameProject(undefined);
        }}
        onSave={(name) => void handleRenameProject(name)}
        existingNames={projects.map((p) => p.name)}
        isSaving={isUpdating}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Delete Project"
        message={`Deleting "${deleteProject?.name}" removes the project and its workspace data from this machine.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="destructive"
        isLoading={isDeleting}
        onConfirm={() => void handleDeleteProject()}
        onCancel={() => {
          setDeleteOpen(false);
          setDeleteProject(undefined);
        }}
      />

      <ConfirmDialog
        open={archiveOpen}
        title={archiveProject?.status === 'archived' ? 'Unarchive Project' : 'Archive Project'}
        message={
          archiveProject?.status === 'archived'
            ? `Restoring "${archiveProject?.name}" will make it active again.`
            : `Archiving "${archiveProject?.name}" will mark it as paused.`
        }
        confirmLabel={archiveProject?.status === 'archived' ? 'Unarchive' : 'Archive'}
        cancelLabel="Cancel"
        variant="default"
        isLoading={isUpdating}
        onConfirm={() => void handleToggleArchiveProject()}
        onCancel={() => {
          setArchiveOpen(false);
          setArchiveProject(undefined);
        }}
      />

      {toast}
    </div>
  );
};

export default ProjectsHomePage;
