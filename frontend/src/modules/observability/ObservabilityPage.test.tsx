import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ObservabilityPage from './ObservabilityPage';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../services/apiRequest', () => ({ apiRequest: mocks }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ObservabilityPage /></QueryClientProvider>);
}
describe('operational administrator view', () => {
  it('renders health and changes the request window', async () => {
    mocks.get.mockResolvedValue({
      dependencies: { current: { projects: 'healthy', mongodb: 'disabled', rag: 'healthy' }, checkedAtMs: 1, transitions: [] },
      jobs: { state: 'disabled' }, scheduler: null,
      objectives: { errorRate: .05, slowRate: .05, minimumRequests: 20, queueAgeMs: 300000 },
      delivery: { enabled: false, pending: 0, lastDelivery: null }, alerts: [],
      http: { requests: 2, completed: 2, serverErrors: 0, aborted: 0, slowRequests: 0, latencyMsUpperBounds: { p50: 50, p95: 100 } },
    });
    renderPage();
    await screen.findByText('Project storage');
    expect(screen.getByText('MongoDB')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('HTTP window'), { target: { value: '15' } });
    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith(expect.stringContaining('/admin/observability'), { params: { windowMinutes: 15 } }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Refresh' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(mocks.get.mock.calls.length).toBeGreaterThanOrEqual(3));
  });
  it('shows an access or service error without exposing response details', async () => {
    mocks.get.mockRejectedValue(new Error('sensitive detail'));
    renderPage();
    await screen.findByRole('alert');
    expect(screen.queryByText('sensitive detail')).toBeNull();
  });
});
