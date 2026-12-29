import type { RowPageOptions } from '../../application/test-data/RowPage.js';
import type { DatasetRowEntity } from '../../domain/test-data/DatasetRowEntity.js';
import type { PostgresClient } from '../database/PostgresConnection.js';

// Match JavaScript string coercion for ASCII strings, booleans and null. Other values use
// the legacy implementation because array/object coercion differs from SQL.
export async function queryDatasetRowPage(client: PostgresClient, projectId: string, datasetId: string, options: RowPageOptions) {
  const direction = options.direction === 'desc' ? 'DESC' : 'ASC';
  const field = options.sortBy === 'createdAt' ? null : options.sortBy.slice(6);
  if (options.search || field) {
    const complex = await client.query<{ complex: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM testforge.workspace_records r
        CROSS JOIN LATERAL jsonb_each(COALESCE(r.payload->'values', '{}'::jsonb)) v
        WHERE r.collection='test-data/rows' AND r.project_id=$1 AND r.scope=$1
          AND r.payload->>'datasetId'=$2
          AND ($3::boolean OR v.key=$4) AND (
            jsonb_typeof(v.value) IN ('array','object','number') OR
            (jsonb_typeof(v.value)='string' AND (v.value #>> '{}') COLLATE "C" ~ '[^ -~]')
          )
      ) AS complex
    `, [projectId, datasetId, Boolean(options.search), field]);
    if (complex.rows[0].complex) return null;
  }
  // C collation gives stable byte ordering across database locales.
  const order = field ? `COALESCE(payload->'values'->>($6::text), '') COLLATE "C"` : `(payload->>'createdAt')::double precision`;
  const result = await client.query<{ total: string; items: DatasetRowEntity[] }>(`
    WITH filtered AS NOT MATERIALIZED (
      SELECT payload FROM testforge.workspace_records r
      WHERE collection='test-data/rows' AND project_id=$1 AND scope=$1
        AND payload->>'datasetId'=$2
        AND ($5 = '' OR EXISTS (
          SELECT 1 FROM jsonb_each_text(COALESCE(r.payload->'values','{}'::jsonb)) v
          WHERE strpos(lower(COALESCE(v.value,'') COLLATE "C"), $5) > 0
        ))
    ), page AS (
      SELECT payload FROM filtered
      ORDER BY ${order} ${direction}, payload->>'id' COLLATE "C" ASC
      LIMIT $3 OFFSET $4
    )
    SELECT (SELECT count(*) FROM filtered)::text AS total,
      COALESCE((SELECT jsonb_agg(payload ORDER BY ${order} ${direction},
        payload->>'id' COLLATE "C" ASC) FROM page), '[]'::jsonb) AS items
  `, [projectId, datasetId, options.limit, options.offset, options.search, ...(field ? [field] : [])]);
  return { items: result.rows[0].items, total: Number(result.rows[0].total) };
}

export async function queryDatasetRowDuplicate(client: PostgresClient, projectId: string, datasetId: string,
  rowId: string, field: string, value: string | number | boolean): Promise<boolean> {
  const result = await client.query<{ duplicate: boolean }>(`
    SELECT EXISTS (
      SELECT 1 FROM testforge.workspace_records
      WHERE collection='test-data/rows' AND project_id=$1 AND scope=$1
        AND payload->>'datasetId'=$2 AND payload->>'id'<>$3
        AND payload->'values'->($4::text) = $5::jsonb
    ) AS duplicate
  `, [projectId, datasetId, rowId, field, JSON.stringify(value)]);
  return result.rows[0].duplicate;
}
