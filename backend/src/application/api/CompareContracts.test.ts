import { describe, expect, it } from 'vitest';
import { compareContracts } from './CompareContracts.js';

const contract = (required: string[], paths = true) => ({ paths: paths ? {
  '/payments': { post: { requestBody: { content: { 'application/json': { schema: {
    type: 'object', required, properties: { amount: { type: 'number' }, currency: { type: 'string' } },
  } } } }, responses: { '200': { description: 'OK' } } } },
} : {} });

describe('contract comparison', () => {
  it('detects required request fields and removed operations', () => {
    expect(compareContracts(contract(['amount']), contract(['amount','currency']))).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind:'required-field-added', severity:'breaking', path:'/payments' })]));
    expect(compareContracts(contract([]), contract([],false))).toEqual(
      [expect.objectContaining({ kind:'operation-removed', severity:'breaking' })]);
  });
  it('treats new operations as compatible and rejects malformed candidates', () => {
    expect(compareContracts(contract([],false), contract([]))[0].severity).toBe('compatible');
    expect(() => compareContracts(contract([]), {})).toThrow();
  });
});
