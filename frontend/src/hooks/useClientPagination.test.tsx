import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useClientPagination } from './useClientPagination';

describe('client pagination', () => {
  it('pages items and resets when size or result count changes', () => {
    const { result, rerender } = renderHook(({ items }) => useClientPagination(items, 2),
      { initialProps: { items: [1, 2, 3, 4, 5] } });
    expect(result.current.items).toEqual([1, 2]);
    act(() => result.current.onPageChange(3));
    expect(result.current.items).toEqual([5]);
    act(() => result.current.onPageSizeChange(3));
    expect(result.current.page).toBe(1);
    expect(result.current.items).toEqual([1, 2, 3]);
    act(() => result.current.onPageChange(2));
    rerender({ items: [9] });
    expect(result.current.page).toBe(1);
    expect(result.current.items).toEqual([9]);
  });
});
