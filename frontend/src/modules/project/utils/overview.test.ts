import { describe, expect, it } from 'vitest';
import { nextAction, runOutcome, type RunSnapshot } from './overview';

const run: RunSnapshot = { status: 'Completed', summary: {
  totalSteps: 3, passed: 3, failed: 0, skipped: 0, duration: 42,
  validationPassed: 3, validationFailed: 0, validationWarnings: 0,
} };

describe('project overview priorities', () => {
  it('never treats incomplete or blocked results as passing', () => {
    expect(runOutcome(run)).toBe('Passed');
    expect(runOutcome({ ...run, summary: { ...run.summary, passed: 2, skipped: 1 } })).toBe('Completed');
    expect(runOutcome({ ...run, summary: { ...run.summary, blocked: 1 } })).toBe('Blocked');
    expect(runOutcome({ ...run, summary: { ...run.summary, totalSteps: 0, passed: 0 } })).toBe('Completed');
    expect(runOutcome({ ...run, summary: { ...run.summary, validationFailed: 1 } })).toBe('Failed');
  });

  it('prioritizes live runs and failures over reviews and keeps reports scoped', () => {
    const failed = { ...run, summary: { ...run.summary, failed: 1 } };
    expect(nextAction({ ...run, status: 'Running' }, 1).label).toBe('Monitor run');
    expect(nextAction(failed, 3).module).toBe('execution');
    expect(nextAction(failed, 3, 'report-2')).toMatchObject({ module: 'reports', reportId: 'report-2' });
    expect(nextAction(run, 1, 'report-1').module).toBe('requirements');
    expect(nextAction(run, 0).label).toBe('Go to reports');
    expect(nextAction({ ...run, status: 'Cancelled' }, 0).module).toBe('execution');
  });
});
