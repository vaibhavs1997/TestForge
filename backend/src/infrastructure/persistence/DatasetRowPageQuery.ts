import type { RowPageOptions } from '../../application/test-data/RowPage.js';
import type { DatasetRowEntity } from '../../domain/test-data/DatasetRowEntity.js';
import type { PostgresClient } from '../database/PostgresConnection.js';

/** Default ordering is pushed down to PostgreSQL; custom searches retain legacy semantics. */
export async function queryDatasetRowPage(client: PostgresClient, projectId: string, datasetId: string, options: RowPageOptions) {
  if (options.search || options.sortBy !== 'createdAt') return null;
  const direction = options.direction === 'desc' ? 'DESC' : 'ASC';
  const result = await client.query<{ total: string; items: DatasetRowEntity[] }>(`
    WITH filtered AS NOT MATERIALIZED (
      SELECT payload FROM testforge.workspace_records
      WHERE collection = 'test-data/rows' AND project_id = $1 AND scope = $1
        AND payload->>'datasetId' = $2
    ), page AS (
      SELECT payload FROM filtered
      ORDER BY (payload->>'createdAt')::double precision ${direction}, payload->>'id' COLLATE "C" ASC
      LIMIT $3 OFFSET $4
    )
    SELECT (SELECT count(*) FROM filtered)::text AS total,
      COALESCE((SELECT jsonb_agg(payload ORDER BY (payload->>'createdAt')::double precision ${direction},
        payload->>'id' COLLATE "C" ASC) FROM page), '[]'::jsonb) AS items
  `, [projectId, datasetId, options.limit, options.offset]);
  return { items: result.rows[0].items, total: Number(result.rows[0].total) };
}
