import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { RequirementCaptureCard } from './RequirementCaptureCard';

it('keeps manual criteria through Jira selection and blocks generation during draft review', async () => {
  const generate = vi.fn().mockResolvedValue(undefined);
  const importIssue = vi.fn();
  const props = { onGenerateTestCases: generate, onImportFromJira: importIssue, jiraConfigured: true };
  const { rerender } = render(<RequirementCaptureCard {...props} generateBlocked />);
  fireEvent.change(screen.getByLabelText(/Requirement title/), { target: { value: '  Checkout  ' } });
  fireEvent.change(screen.getByLabelText(/Acceptance criteria/), { target: { value: '- Verify stock\n- Confirm order' } });
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Import from Jira');
  click('Fetch from Jira');
  expect(importIssue).toHaveBeenCalledOnce();
  click('Paste acceptance criteria');
  click('Generate Test Cases');
  expect(generate).not.toHaveBeenCalled();
  rerender(<RequirementCaptureCard {...props} />);
  click('Generate Test Cases');
  expect(generate).toHaveBeenCalledWith({
    title: 'Checkout', description: '',
    acceptanceCriteria: [expect.objectContaining({ text: 'Verify stock' }), expect.objectContaining({ text: 'Confirm order' })],
  });
  await waitFor(() => expect((screen.getByLabelText(/Requirement title/) as HTMLInputElement).value).toBe(''));
});
