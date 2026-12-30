import React from 'react';
import { Edit3, Trash2, Archive, RotateCcw } from 'lucide-react';
import { ActionMenu } from '../../../components/ui/ActionMenu';

export interface ProjectCardMenuProps {
  onRename: () => void;
  onToggleArchive: () => void;
  onDelete: () => void;
  isArchived?: boolean;
}

export const ProjectCardMenu = ({ onRename, onToggleArchive, onDelete, isArchived = false }: ProjectCardMenuProps) => (
  <ActionMenu actions={[
    { label: 'Rename', icon: Edit3, onSelect: onRename },
    { label: isArchived ? 'Unarchive' : 'Archive', icon: isArchived ? RotateCcw : Archive, onSelect: onToggleArchive },
    { label: 'Delete', icon: Trash2, onSelect: onDelete, destructive: true },
  ]} />
);

export default ProjectCardMenu;
