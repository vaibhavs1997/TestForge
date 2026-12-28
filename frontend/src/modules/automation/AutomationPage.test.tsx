import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AutomationPage } from './AutomationPage';

const mocks = vi.hoisted(() => ({ get: vi.fn(), request: vi.fn() }));
vi.mock('../../services/apiAxios', () => ({ apiAxios: mocks }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><AutomationPage projectId='p1' /></QueryClientProvider>);
}
describe('automation workspace', () => {
  it('builds and saves a workflow with a ready plan', async () => {
    mocks.get.mockImplementation(async (url: string) => ({ data: { data: url.endsWith('/plans') ? [{ id: 'plan-a', operationId: 'get-user' }] : [] } }));
    mocks.request.mockResolvedValue({ data: { data: { id: 'w1', name: 'Flow', nodes: [{ planId: 'plan-a', bindings: [] }] } } });
    renderPage();
    await screen.findByRole('option', { name: /get-user/ });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Flow' } });
    fireEvent.change(screen.getByLabelText('Add execution plan'), { target: { value: 'plan-a' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save workflow' }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({
      method: 'post', data: { name: 'Flow', nodes: [{ planId: 'plan-a', bindings: [] }] },
    })));
    await screen.findByText('Workflow saved.');
  });
  it('previews synthetic data without persisting it', async () => {
    mocks.get.mockImplementation(async (url: string) => ({ data: { data: url.endsWith('/datasets') ? [{ id: 'd1', name: 'Users' }] : [] } }));
    mocks.request.mockResolvedValue({ data: { data: { rows: [{ id: 1 }], persisted: false } } });
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Synthetic data' }));
    await screen.findByRole('option', { name: 'Users' });
    fireEvent.change(screen.getByLabelText('Dataset'), { target: { value: 'd1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ persist: false, seed: 'example' }),
    })));
  });
});
