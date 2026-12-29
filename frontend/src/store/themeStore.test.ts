import { describe, expect, it } from 'vitest';
import { useThemeStore } from './themeStore';

describe('theme preferences', () => {
  it('applies explicit preferences and persists them', () => {
    const { setPreference } = useThemeStore.getState();
    setPreference('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');
    setPreference('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    setPreference('system');
    expect(localStorage.getItem('theme')).toBe('system');
  });
});
