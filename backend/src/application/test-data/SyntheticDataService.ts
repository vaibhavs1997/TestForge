import { createHash } from 'node:crypto';
import { ValidationError, NotFoundError } from '../../shared/errors.js';
import type { DatasetRepository } from '../../domain/test-data/DatasetRepository.js';
import type { ColumnRepository } from '../../domain/test-data/ColumnRepository.js';
import type { IDatasetRowRepository } from '../../domain/test-data/DatasetRowRepository.js';

export interface SyntheticRule {
  choices?: Array<string | number | boolean>;
  min?: number;
  max?: number;
  reference?: { datasetId: string; column: string };
}
export function syntheticValue(type: string, seed: string, field: string, index: number, rule: SyntheticRule = {}) {
  const hash = createHash('sha256').update(JSON.stringify([seed, field, index])).digest();
  const fraction = hash.readUInt32BE(0) / 4294967296;
  if (rule.choices) {
    if (!Array.isArray(rule.choices) || !rule.choices.length || rule.choices.length > 1000 ||
        rule.choices.some(v => !['string','number','boolean'].includes(typeof v))) throw new ValidationError('Invalid choices');
    return rule.choices[Math.floor(fraction * rule.choices.length)];
  }
  const hex = hash.toString('hex');
  switch (type.toLowerCase()) {
    case 'uuid': return hex.slice(0,8) + '-' + hex.slice(8,12) + '-4' + hex.slice(13,16) + '-a' + hex.slice(17,20) + '-' + hex.slice(20,32);
    case 'phone': return '+1-202-555-01' + String(hash.readUInt16BE(4) % 100).padStart(2, '0');
    case 'json': return { id: hex.slice(0, 16) };
    case 'email': return 'test-' + hex.slice(0,16) + '@example.com';
    case 'number': case 'integer': case 'int': case 'float': case 'decimal': {
      const min = rule.min ?? 0, max = rule.max ?? 1000;
      if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max || max - min > 1e9) throw new ValidationError('Invalid numeric bounds');
      return min + Math.floor(fraction * (max - min + 1));
    }
    case 'boolean': case 'bool': return fraction >= 0.5;
    case 'date': return new Date(Date.UTC(2020, 0, 1) + Math.floor(fraction * 3650) * 86400000).toISOString().slice(0,10);
    case 'datetime': case 'date-time': case 'timestamp':
      return new Date(Date.UTC(2020, 0, 1) + Math.floor(fraction * 315360000000)).toISOString();
    case 'text': case 'string': case 'varchar': return 'test-' + hex.slice(0,16);
    default: throw new ValidationError('Unsupported column type: ' + type);
  }
}
export class SyntheticDataService {
  constructor(private readonly datasets: DatasetRepository, private readonly columns: ColumnRepository,
    private readonly rows: IDatasetRowRepository) {}
  async generate(projectId: string, datasetId: string, count: number, seed: string, rules: Record<string, SyntheticRule> = {}) {
    if (!Number.isInteger(count) || count < 1 || count > 500 || typeof seed !== 'string' || !seed.length || seed.length > 128 ||
        !rules || typeof rules !== 'object' || Array.isArray(rules)) throw new ValidationError('Provide a seed and 1–500 rows');
    const dataset = await this.datasets.findById(datasetId);
    if (!dataset || dataset.projectId !== projectId) throw new NotFoundError('Dataset not found');
    const columns = await this.columns.findByDataset(datasetId);
    if (!columns.length) throw new ValidationError('Dataset has no columns');
    if (Object.keys(rules).some(key => !columns.some(c => c.name === key))) throw new ValidationError('Unknown column in rules');
    const references = new Map<string, unknown[]>();
    for (const column of columns) {
      const ref = rules[column.name]?.reference;
      if (!ref) continue;
      const parent = await this.datasets.findById(ref.datasetId);
      if (!parent || parent.projectId !== projectId) throw new NotFoundError('Referenced dataset not found');
      const parentColumns = await this.columns.findByDataset(ref.datasetId);
      if (!parentColumns.some(c => c.name === ref.column)) throw new ValidationError('Referenced column not found');
      const values = (await this.rows.list(ref.datasetId)).filter(r => r.projectId === projectId)
        .map(r => r.values[ref.column]).filter(v => v !== null && v !== undefined);
      if (!values.length) throw new ValidationError('Referenced dataset has no values');
      references.set(column.name, values);
    }
    const existing = (await this.rows.list(datasetId)).filter(r => r.projectId === projectId);
    const unique = new Map<string, Set<string>>();
    for (const col of columns.filter(c => c.unique)) unique.set(col.name, new Set(existing.map(r => JSON.stringify(r.values[col.name]))));
    const result: Record<string, unknown>[] = [];
    for (let i = 0; i < count; i++) {
      const row: Record<string, unknown> = Object.create(null);
      for (const column of columns) {
        if (['__proto__','constructor','prototype'].includes(column.name)) throw new ValidationError('Invalid column name');
        const ref = references.get(column.name);
        const value = ref ? ref[i % ref.length] : syntheticValue(column.dataType, seed, column.name, i, rules[column.name]);
        const seen = unique.get(column.name);
        if (seen) {
          const key = JSON.stringify(value);
          if (seen.has(key)) throw new ValidationError('Unique constraint would be violated for ' + column.name);
          seen.add(key);
        }
        row[column.name] = value;
      }
      result.push(row);
    }
    return { dataset, rows: result };
  }
}
