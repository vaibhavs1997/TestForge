import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { TestCasesListBlock } from './TestCasesListBlock';
import { requirementService } from '../services/requirementService';
import type { Requirement, TestDesign, TestStrategy } from '../types';

const requirement = { id: 'r', projectId: 'p', title: 'Orders' } as Requirement;
const design = {
  id: 'd', title: 'Submit order', strategyItemId: 'one', operationId: 'orders', mappingState: 'confirmed',
  priority: 'High', status: 'Ready', requestOverrides: { body: {} },
  dependencies: [{ sourceOperationId: 'login', targetOperationId: 'orders' }],
} as TestDesign;
const props = { requirement, designs: [design], getPriorityBadgeClassName: () => '' };
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

it('shows dependencies and completes an autosave after closing details and filtering', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(<TestCasesListBlock {...props} allowRequestBodyEdit onChangeRequestBody={save} />);
  click('Details for Submit order');
  expect(screen.getByText(/Prerequisite chain/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Request body payload'), { target: { value: '{"quantity":2}' } });
  click('Hide details for Submit order');
  fireEvent.change(screen.getByLabelText('Filter designs'), { target: { value: 'Excluded' } });
  await waitFor(() => expect(save).toHaveBeenCalledWith(design, { quantity: 2 }), { timeout: 3000 });
  expect(save).toHaveBeenCalledOnce();
});

it('shows only enabled scenarios without included designs in the gap filter', async () => {
  const get = vi.spyOn(requirementService, 'getTestStrategy').mockResolvedValue({
    sections: [{ category: 'Positive', items: [
      { id: 'one', title: 'Covered', status: 'Enabled' },
      { id: 'two', title: 'Omitted', status: 'Enabled' },
      { id: 'three', title: 'Inactive', status: 'Disabled' },
    ] }],
  } as TestStrategy);
  try {
    render(<QueryClientProvider client={new QueryClient()}>
      <TestCasesListBlock {...props} designs={[design, { ...design, id: 'b', strategyItemId: 'two', status: 'Disabled' }]} />
    </QueryClientProvider>);
    expect(get).not.toHaveBeenCalled();
    click('Test strategy');
    fireEvent.click(await screen.findByLabelText('Only show gaps'));
    expect(get).toHaveBeenCalledWith('p', 'r');
    expect(screen.getByText('All designs excluded')).toBeTruthy();
    expect(screen.queryByText('Covered')).toBeNull();
    expect(screen.queryByText('Inactive')).toBeNull();
  } finally {
    get.mockRestore();
  }
});
