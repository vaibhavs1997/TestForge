import type { DatasetRowEntity } from '../../domain/test-data/DatasetRowEntity.js';
import { ValidationError } from '../../shared/errors.js';

export interface RowPageOptions {
  offset: number;
  limit: number;
  search: string;
  sortBy: string;
  direction: 'asc' | 'desc';
}

export function parseRowPage(query: Record<string, unknown>): RowPageOptions {
  const integer = (value: unknown, fallback: number, max: number) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new ValidationError('Invalid pagination.');
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n > max) throw new ValidationError('Invalid pagination.');
    return n;
  };
  const limit = integer(query.limit, 25, 100);
  if (limit < 1) throw new ValidationError('Limit must be between 1 and 100.');
  const offset = integer(query.offset, 0, 10_000_000);
  const search = query.search ?? '';
  const sortBy = query.sortBy ?? 'createdAt';
  const direction = query.direction ?? 'asc';
  if (typeof search !== 'string' || search.length > 200 ||
      typeof sortBy !== 'string' || (sortBy !== 'createdAt' && !/^value:[\w .-]{1,100}$/.test(sortBy)) ||
      (direction !== 'asc' && direction !== 'desc')) throw new ValidationError('Invalid row search or sorting.');
  return { offset, limit, search: search.trim().toLowerCase(), sortBy, direction };
}

export function pageRows(rows: DatasetRowEntity[], options: RowPageOptions) {
  const { offset, limit, search, sortBy, direction } = options;
  const filtered = rows.filter(row => !search || Object.values(row.values).some(value =>
    String(value ?? '').toLowerCase().includes(search)));
  const value = (row: DatasetRowEntity) => sortBy === 'createdAt' ? row.createdAt : String(row.values[sortBy.slice(6)] ?? '');
  filtered.sort((a, b) => {
    const av = value(a), bv = value(b);
    const comparison = typeof av === 'number' && typeof bv === 'number' ? av - bv : Buffer.compare(Buffer.from(String(av)), Buffer.from(String(bv)));
    return (direction === 'asc' ? comparison : -comparison) || Buffer.compare(Buffer.from(a.id), Buffer.from(b.id));
  });
  return { items: filtered.slice(offset, offset + limit), total: filtered.length };
}
