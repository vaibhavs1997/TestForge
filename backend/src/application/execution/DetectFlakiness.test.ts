import { describe, expect, it } from 'vitest';
import { detectFlakiness } from './DetectFlakiness.js';
describe('flaky execution history', () => {
  it('requires mixed terminal outcomes for the same suite', () => {
    const runs = ['Completed','Failed','Completed','Cancelled'].map((status,i) =>
      ({ id: String(i), suiteId: 's', status, createdAt: i }));
    expect(detectFlakiness(runs)).toEqual([{ key:'suite:s', passed:2, failed:1, sampleSize:3, runIds:['2','1','0'] }]);
    expect(detectFlakiness(runs.slice(0,2))).toEqual([]);
  });
});
