import React, { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { prefs, type SkinPreference, type ThemePreference } from '../storage/prefs';
import { useAppDispatch, useAppSelector } from '../store';
import { skinChanged, themeChanged } from '../store/settingsSlice';
import { palettes, type Colors, type ThemeMode } from './tokens';

export type { SkinPreference, ThemePreference };

interface ThemeValue { mode: ThemeMode; preference: ThemePreference; colors: Colors; setPreference: (p: ThemePreference) => void; skin: SkinPreference; setSkin: (s: SkinPreference) => void }

const ThemeContext = createContext<ThemeValue | null>(null);

/** Look (skin) plus light / dark / system mode. Both are kept in Redux and saved to MMKV. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const preference = useAppSelector((s) => s.settings.theme);
  const dispatch = useAppDispatch();
  const skin = useAppSelector((s) => s.settings.skin);
  const setSkin = useCallback((v: SkinPreference) => { prefs.setSkin(v); dispatch(skinChanged(v)); }, [dispatch]);
  const setPreference = useCallback((p: ThemePreference) => { prefs.setTheme(p); dispatch(themeChanged(p)); }, [dispatch]);
  const mode: ThemeMode = preference === 'system' ? (system === 'light' ? 'light' : 'dark') : preference;
  const value = useMemo(() => ({ mode, preference, colors: palettes[skin][mode], setPreference, skin, setSkin }), [mode, preference, setPreference, skin, setSkin]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const v = useContext(ThemeContext);
  if (!v) throw new Error('useTheme must be used inside ThemeProvider');
  return v;
}
