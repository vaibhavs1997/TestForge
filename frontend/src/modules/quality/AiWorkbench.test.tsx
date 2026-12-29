import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AiWorkbench } from './AiWorkbench';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock('../../services/apiAxios', () => ({ apiAxios: api }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe('AI workbench', () => {
  it('creates a draft from selected project resources and exposes review actions', async () => {
    api.get.mockImplementation(async (url: string) => ({ data: { data: url.endsWith('workbench-context') ? {
      requirements: [{ id: 'r', label: 'Requirement' }], operations: [{ id: 'o', label: 'GET /widgets' }],
      environments: [{ id: 'e', label: 'Test' }], datasets: [{ id: 'd', label: 'Widgets' }], designs: [],
    } : url.endsWith('test-proposals') ? [{ id: 'p1', title: 'Widgets', kind: 'create', status: 'pending', assertions: [], events: [] }] :
      url.endsWith('ai-usage') ? { tokens: 0, usd: 0, records: [] } : null } }));
    api.post.mockResolvedValue({ data: { data: {} } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><AiWorkbench projectId='p' base='/api/projects/p/quality' providers={[]} /></QueryClientProvider>);
    await screen.findByRole('option', { name: 'Requirement' });
    for (const [label, value] of [['requirementId','r'],['operationId','o'],['environmentId','e'],['datasetId','d']]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.change(screen.getByLabelText('Conversation'), { target: { value: 'Returns HTTP 200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Draft from conversation' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/projects/p/quality/conversation-draft',
      expect.objectContaining({ requirementId: 'r', messages: [{ role: 'user', content: 'Returns HTTP 200' }] })));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/projects/p/quality/test-proposals/p1/decision', { decision: 'approved' }));
  });
});
