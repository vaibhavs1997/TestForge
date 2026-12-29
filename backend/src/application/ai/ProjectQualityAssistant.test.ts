import { describe, expect, it } from 'vitest';
import { answerQualityQuestion } from './ProjectQualityAssistant.js';
describe('project quality assistant', () => {
  it('links coverage answers to observed requirements', () => {
    const answer = answerQualityQuestion('p','Which requirements lack coverage?',
      [{ id:'r', title:'Payment', approvalStatus:'Approved' }], [], []);
    expect(answer.evidence[0]).toMatchObject({ id:'r', link:'/api/projects/p/requirements/r' });
  });
  it('declines unsupported questions', () => {
    expect(answerQualityQuestion('p','Hello',[],[],[]).intent).toBe('unsupported');
    expect(() => answerQualityQuestion('p','',[],[],[])).toThrow();
  });
});
