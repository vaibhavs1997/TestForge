import { Pagination } from './Pagination';

export function ClientPageControls({ page, pageSize, totalPages, totalItems, onPageChange, onPageSizeChange }: {
  page: number; pageSize: number; totalPages: number; totalItems: number;
  onPageChange: (page: number) => void; onPageSizeChange: (size: number) => void;
}) {
  return totalPages > 1 ? <Pagination {...{ page, pageSize, totalPages, totalItems, onPageChange, onPageSizeChange }} /> : null;
}
