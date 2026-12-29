import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'system';
interface ThemeState {
  theme: 'light' | 'dark';
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  toggleTheme: () => void;
}

const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-color-scheme: dark)') : undefined;
function resolveTheme(preference: ThemePreference): 'light' | 'dark' {
  return preference === 'system' ? (media?.matches ? 'dark' : 'light') : preference;
}
function applyTheme(theme: 'light' | 'dark') {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('dark', theme === 'dark');
}
function initialPreference(): ThemePreference {
  try {
    const value = typeof window !== 'undefined' ? window.localStorage.getItem('theme') : null;
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch { return 'system'; }
}
export const useThemeStore = create<ThemeState>((set, get) => {
  const preference = initialPreference();
  const theme = resolveTheme(preference);
  applyTheme(theme);
  const setPreference = (next: ThemePreference) => {
    const resolved = resolveTheme(next);
    applyTheme(resolved);
    try { window.localStorage.setItem('theme', next); } catch { /* Storage may be unavailable. */ }
    set({ preference: next, theme: resolved });
  };
  return { theme, preference, setPreference, toggleTheme: () => setPreference(get().theme === 'dark' ? 'light' : 'dark') };
});
media?.addEventListener('change', () => {
  if (useThemeStore.getState().preference !== 'system') return;
  const theme = resolveTheme('system');
  applyTheme(theme);
  useThemeStore.setState({ theme });
});
