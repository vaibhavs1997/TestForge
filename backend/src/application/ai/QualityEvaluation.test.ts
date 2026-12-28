import { describe, expect, it } from 'vitest';
import { evaluateEvidenceCoverage, suggestContractMaintenance } from './QualityEvaluation.js';
describe('quality evaluation', () => {
  it('scores unique evidence references', () => {
    expect(evaluateEvidenceCoverage(['a','a','b'], ['a','c'])).toEqual({ precision:0.5, recall:0.5, matched:1 });
  });
  it('suggests review for removed operations', () => {
    expect(suggestContractMaintenance({paths:{'/a':{get:{}}}}, {paths:{}})[0])
      .toMatchObject({ status:'requires-review', kind:'operation-removed' });
  });
});
