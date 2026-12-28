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
});
