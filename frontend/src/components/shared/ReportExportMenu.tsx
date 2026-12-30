import React from 'react';
import { ActionMenu } from '../ui/ActionMenu';
import { Download, FileDown, ChevronDown } from 'lucide-react';

export interface ReportExportMenuProps {
  onExportHtml: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onExportPdf: () => void;
}

export const ReportExportMenu: React.FC<ReportExportMenuProps> = ({
  onExportHtml,
  onExportJson,
  onExportCsv,
  onExportPdf,
}) => {
  return (
    <ActionMenu label="Export" actions={[
      { label: 'Interactive HTML', icon: FileDown, onSelect: onExportHtml },
      { label: 'JSON', icon: Download, onSelect: onExportJson },
      { label: 'CSV summary', icon: FileDown, onSelect: onExportCsv },
      { label: 'Preview / download PDF', icon: FileDown, onSelect: onExportPdf },
    ]}>
      <Download size={16} /> Export <ChevronDown size={14} />
    </ActionMenu>
  );
};

export default ReportExportMenu;
