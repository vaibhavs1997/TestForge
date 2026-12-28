import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Pagination } from './Pagination';

it('labels navigation and resets the page when size changes', () => {
  const onPageChange = vi.fn(), onPageSizeChange = vi.fn();
  render(<Pagination page={2} totalPages={3} pageSize={25} totalItems={60}
    onPageChange={onPageChange} onPageSizeChange={onPageSizeChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
  expect(onPageChange).toHaveBeenCalledWith(3);
  fireEvent.change(screen.getByLabelText('Items per page'), { target: { value: '50' } });
  expect(onPageSizeChange).toHaveBeenCalledWith(50);
  expect(onPageChange).toHaveBeenLastCalledWith(1);
});
