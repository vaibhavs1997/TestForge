import { useEffect, useState } from 'react';
import { DEFAULT_PAGE_SIZE } from '../constants/pagination';

/** Bound rendered rows while retaining the existing list and its actions. */
export function useClientPagination<T>(items: T[], initialSize = DEFAULT_PAGE_SIZE) {
  const [requestedPage, setPage] = useState(1);
  const [pageSize, setSize] = useState(initialSize);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Math.min(requestedPage, totalPages);
  useEffect(() => { setPage(1); }, [items.length, pageSize]);
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    page, pageSize, totalPages, totalItems: items.length,
    onPageChange: setPage, onPageSizeChange: setSize,
  };
}
