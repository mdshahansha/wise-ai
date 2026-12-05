import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'flatmate.theme';
const query = () => window.matchMedia('(prefers-color-scheme: dark)');

export function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'system') return query().matches ? 'dark' : 'light';
  return pref;
}

function apply(resolved: ResolvedTheme) {
  document.documentElement.dataset.theme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', resolved === 'dark' ? '#07131F' : '#FBF6EA');
}

interface ThemeState {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (p: ThemePreference) => void;
}

export const useThemeStore = create<ThemeState>((set) => {
  const preference = readPreference();
  return {
    preference,
    resolved: resolveTheme(preference),
    setPreference: (p) => {
      try {
        localStorage.setItem(STORAGE_KEY, p);
      } catch {
        /* storage unavailable (private mode): preference still applies for this session */
      }
      const resolved = resolveTheme(p);
      apply(resolved);
      set({ preference: p, resolved });
    },
  };
});

/** Follow OS changes while preference is "system". Returns unsubscribe. */
export function watchSystemTheme(): () => void {
  const mq = query();
  const onChange = () => {
    const { preference } = useThemeStore.getState();
    if (preference !== 'system') return;
    const resolved = resolveTheme('system');
    apply(resolved);
    useThemeStore.setState({ resolved });
  };
  mq.addEventListener('change', onChange);
  return () => mq.removeEventListener('change', onChange);
}
