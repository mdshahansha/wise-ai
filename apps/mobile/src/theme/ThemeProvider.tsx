import React, { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { prefs, type ThemePreference } from '../storage/prefs';
import { useAppDispatch, useAppSelector } from '../store';
import { themeChanged } from '../store/settingsSlice';
import { palette, type Colors, type ThemeMode } from './tokens';

export type { ThemePreference };

interface ThemeValue { mode: ThemeMode; preference: ThemePreference; colors: Colors; setPreference: (p: ThemePreference) => void }

const ThemeContext = createContext<ThemeValue | null>(null);

/** Light / dark / system theme. The preference is kept in Redux and saved to MMKV. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const preference = useAppSelector((s) => s.settings.theme);
  const dispatch = useAppDispatch();
  const setPreference = useCallback((p: ThemePreference) => { prefs.setTheme(p); dispatch(themeChanged(p)); }, [dispatch]);
  const mode: ThemeMode = preference === 'system' ? (system === 'light' ? 'light' : 'dark') : preference;
  const value = useMemo(() => ({ mode, preference, colors: palette[mode], setPreference }), [mode, preference, setPreference]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const v = useContext(ThemeContext);
  if (!v) throw new Error('useTheme must be used inside ThemeProvider');
  return v;
}
