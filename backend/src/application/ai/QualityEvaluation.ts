import { compareContracts } from '../api/CompareContracts.js';

export function suggestContractMaintenance(previous: Record<string, unknown>, candidate: Record<string, unknown>) {
  return compareContracts(previous, candidate).filter(change => change.severity !== 'compatible').map(change => ({
    ...change, suggestion: 'Review affected tests and assertions for ' + change.method + ' ' + change.path,
    status: 'requires-review' as const,
  }));
}

// Evaluate grounded findings against a labeled fixture without invoking a model.
export function evaluateEvidenceCoverage(actualIds: string[], expectedIds: string[]) {
  const actual = new Set(actualIds), expected = new Set(expectedIds);
  const matched = [...actual].filter(id => expected.has(id)).length;
  return { precision: actual.size ? matched / actual.size : 0,
    recall: expected.size ? matched / expected.size : 0, matched };
}
