import React, { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { palette, type Colors, type ThemeMode } from './tokens';

export type ThemePreference = ThemeMode | 'system';

interface ThemeValue { mode: ThemeMode; preference: ThemePreference; colors: Colors; setPreference: (p: ThemePreference) => void }

const ThemeContext = createContext<ThemeValue | null>(null);

/**
 * Light / dark / system theme. Phase 1 keeps the preference in memory;
 * Phase 2 persists it (MMKV) so it survives restarts.
 */
export function ThemeProvider({ children, initial = 'system' }: { children: ReactNode; initial?: ThemePreference }) {
  const system = useColorScheme();
  const [preference, setPreference] = useState<ThemePreference>(initial);
  const mode: ThemeMode = preference === 'system' ? (system === 'light' ? 'light' : 'dark') : preference;
  const value = useMemo(() => ({ mode, preference, colors: palette[mode], setPreference }), [mode, preference]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const v = useContext(ThemeContext);
  if (!v) throw new Error('useTheme must be used inside ThemeProvider');
  return v;
}
