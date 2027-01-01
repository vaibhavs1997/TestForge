import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SuiteDetails } from './SuiteDetails';
import type { TestSuite } from '../types';

const suite: TestSuite = {
  id: 's', projectId: 'p', name: 'Smoke', description: '', status: 'Draft', executionPolicy: 'Sequential',
  executionPlans: [{ executionPlanId: 'first', order: 1 }], tags: [], estimatedDuration: 0,
  defaultEnvironmentId: '', createdAt: 1, updatedAt: 1,
};

it('keeps failed additions available for retry, excludes existing plans and locks active suites', async () => {
  const add = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const props = {
    suite, add, cases: [{ id: 'case', title: 'Checkout', requirement: 'Orders', status: 'Ready',
      approval: 'Approved', priority: 'High', plans: [{ id: 'first', status: 'Ready' }, { id: 'next', status: 'Ready' }] }],
    unavailable: false, busy: false, running: false, run: vi.fn(), move: vi.fn(), remove: vi.fn(),
    duplicate: vi.fn(), activate: vi.fn(), archive: vi.fn(), deleteSuite: vi.fn(),
  };
  const { rerender } = render(<SuiteDetails {...props} />);
  const picker = screen.getByLabelText('Execution plan') as HTMLSelectElement;
  expect(Array.from(picker.options, opt => opt.value)).toEqual(['', 'next']);
  fireEvent.change(picker, { target: { value: 'next' } });
  expect(add).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Add plan'));
  await waitFor(() => expect(add).toHaveBeenCalledWith('next'));
  expect(picker.value).toBe('next');
  fireEvent.click(screen.getByText('Add plan'));
  await waitFor(() => expect(picker.value).toBe(''));
  rerender(<SuiteDetails {...props} suite={{ ...suite, status: 'Active' }} />);
  expect(screen.queryByText('Add plan')).toBeNull();
  expect(screen.queryByLabelText('Plan 1 options')).toBeNull();
  fireEvent.click(screen.getByText('Run entire suite'));
  expect(props.run).toHaveBeenCalledOnce();
});
