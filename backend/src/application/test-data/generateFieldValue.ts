import { randomUUID } from 'node:crypto';

/** Local test values. Generator names are data, never executable expressions. */
export function generateFieldValue(type: string, name: string): string | number | boolean {
  switch (type.trim().toLowerCase()) {
    case 'uuid': return randomUUID();
    case 'email': return 'test-' + randomUUID() + '@example.com';
    case 'number':
    case 'integer': return Math.floor(Math.random() * 1000);
    case 'boolean': return Math.random() >= 0.5;
    case 'date': return new Date().toISOString().slice(0, 10);
    case 'datetime':
    case 'date-time': return new Date().toISOString();
    default: return 'generated_' + name + '_' + randomUUID();
  }
}
