import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ReportExportMenu } from './ReportExportMenu';

it('dispatches each export format once and dismisses the shared menu', async () => {
  const user = userEvent.setup();
  const handlers = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
  render(<ReportExportMenu onExportHtml={handlers[0]} onExportJson={handlers[1]}
    onExportCsv={handlers[2]} onExportPdf={handlers[3]} />);
  for (const name of ['Interactive HTML', 'JSON', 'CSV summary', 'Preview / download PDF']) {
    await user.click(screen.getByRole('button', { name: 'Export' }));
    await user.click(screen.getByRole('menuitem', { name }));
    expect(screen.queryByRole('menu')).toBeNull();
  }
  handlers.forEach(handler => expect(handler).toHaveBeenCalledTimes(1));
});
