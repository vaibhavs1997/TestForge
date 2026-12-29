import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { QualityPage } from './QualityPage';

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/apiAxios', () => ({ apiAxios: mocks }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe('quality workspace', () => {
  it('generates and decides a review through project routes', async () => {
    mocks.get.mockImplementation(async (url: string) => ({ data: { data: url.endsWith('/reviews') ?
      [{ id: 'review1', kind: 'coverage', evidenceId: 'req1', status: 'pending' }] :
      url.endsWith('/quality-summary') ? { counts: {}, uncoveredApprovedRequirements: [] } : [] } }));
    mocks.post.mockResolvedValue({ data: { data: {} } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><QualityPage projectId='p' /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Reviews' }));
    await screen.findByText(/coverage · req1/);
    fireEvent.click(screen.getByRole('button', { name: 'Generate reviews' }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/api/projects/p/quality/reviews/generate', {}));
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/api/projects/p/quality/reviews/review1/decision', { decision: 'approved' }));
  });
  it('shows project-scoped maintenance evidence and refreshes it', async () => {
    mocks.get.mockImplementation(async (url: string) => ({ data: { data: url.endsWith('/maintenance-suggestions') ?
      { total: 1, historyWindow: 10, suggestions: [{ kind: 'assertion-review', priority: 'medium',
        planIds: ['plan1'], evidenceIds: ['run1:0'], reason: 'Assertions failed.', action: 'Review the contract.' }] } :
      url.endsWith('/quality-summary') ? { counts: {}, uncoveredApprovedRequirements: [] } : [] } }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><QualityPage projectId='p' /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Maintenance' }));
    await screen.findByText('Assertions failed.');
    expect(screen.getByText('Evidence: run1:0')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh suggestions' }));
    await waitFor(() => expect(mocks.get.mock.calls.filter(([url]) => url.endsWith('/maintenance-suggestions')).length).toBeGreaterThan(1));
    expect(mocks.get).toHaveBeenCalledWith('/api/projects/p/quality/maintenance-suggestions');
  });
});
