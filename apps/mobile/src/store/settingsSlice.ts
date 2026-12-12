import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { prefs, type LanguageCode, type SkinPreference, type ThemePreference } from '../storage/prefs';

export interface SettingsState { theme: ThemePreference; skin: SkinPreference; language: LanguageCode; restartPending: boolean }

export const initialSettings = (): SettingsState => ({ theme: prefs.theme(), skin: prefs.skin(), language: prefs.language(), restartPending: false });

const settingsSlice = createSlice({
  name: 'settings',
  initialState: initialSettings,
  reducers: {
    themeChanged(s, a: PayloadAction<ThemePreference>) { s.theme = a.payload; },
    skinChanged(s, a: PayloadAction<SkinPreference>) { s.skin = a.payload; },
    languageChanged(s, a: PayloadAction<{ language: LanguageCode; restart: boolean }>) {
      s.language = a.payload.language;
      s.restartPending = s.restartPending || a.payload.restart;
    },
  },
});

export const { themeChanged, skinChanged, languageChanged } = settingsSlice.actions;
export default settingsSlice.reducer;
