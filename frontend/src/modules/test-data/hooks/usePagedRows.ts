import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../../constants';
import { rowService } from '../services/rowService';
import { useRows } from './useRows';

export function usePagedRows(projectId: string, datasetId: string, options: {
  offset: number; limit: number; search: string; sortBy: string; direction: 'asc' | 'desc';
}) {
  const mutations = useRows(projectId, datasetId, false);
  const page = useQuery({
    queryKey: [...queryKeys.rows(projectId, datasetId), 'page', options],
    queryFn: () => rowService.listPage(projectId, datasetId, options),
    enabled: Boolean(projectId && datasetId),
  });
  return { ...mutations, rows: page.data?.items ?? [], total: page.data?.total ?? 0,
    isLoading: page.isLoading, isError: page.isError, refetch: page.refetch };
}
