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

/** Visual look ("skin"). Each look has its own light and dark palette. */
export type Skin = 'grandline' | 'supernova' | 'doomsday';
const SKIN_KEY = 'flatmate.skin';

export function readSkin(): Skin {
  try {
    const v = localStorage.getItem(SKIN_KEY);
    return v === 'supernova' || v === 'doomsday' ? v : 'grandline';
  } catch {
    return 'grandline';
  }
}

const BAR_COLOURS: Record<Skin, Record<ResolvedTheme, string>> = {
  grandline: { light: '#FBF6EA', dark: '#07131F' },
  supernova: { light: '#F7F8FC', dark: '#090B14' },
  doomsday: { light: '#EEEFEA', dark: '#050806' },
};

function apply(resolved: ResolvedTheme, skin: Skin = readSkin()) {
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.skin = skin;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', BAR_COLOURS[skin][resolved]);
}

interface ThemeState {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  skin: Skin;
  setPreference: (p: ThemePreference) => void;
  setSkin: (s: Skin) => void;
}

export const useThemeStore = create<ThemeState>((set, getState) => {
  const preference = readPreference();
  return {
    preference,
    resolved: resolveTheme(preference),
    skin: readSkin(),
    setSkin: (skin) => {
      try {
        localStorage.setItem(SKIN_KEY, skin);
      } catch {
        /* storage unavailable: look still applies for this session */
      }
      apply(getState().resolved, skin);
      set({ skin });
    },
    setPreference: (p) => {
      try {
        localStorage.setItem(STORAGE_KEY, p);
      } catch {
        /* storage unavailable (private mode): preference still applies for this session */
      }
      const resolved = resolveTheme(p);
      apply(resolved, getState().skin);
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
