import { createMMKV } from 'react-native-mmkv';

/**
 * Non-secret preferences (MMKV, synchronous). Nothing here is sensitive:
 * the session lives in the OS cookie store and the device id in the Keychain.
 */
const store = createMMKV({ id: 'flatmate.prefs' });

export type ThemePreference = 'light' | 'dark' | 'system';
export type SkinPreference = 'supernova' | 'doomsday';
export type LanguageCode = 'en' | 'ar' | 'ur';

export const prefs = {
  hostUrl: () => store.getString('hostUrl') ?? null,
  setHostUrl: (v: string | null) => (v ? store.set('hostUrl', v) : store.remove('hostUrl')),
  username: () => store.getString('username') ?? '',
  setUsername: (v: string) => store.set('username', v),
  theme: (): ThemePreference => {
    const v = store.getString('theme');
    return v === 'light' || v === 'dark' ? v : 'system';
  },
  setTheme: (v: ThemePreference) => store.set('theme', v),
  skin: (): SkinPreference => (store.getString('skin') === 'doomsday' ? 'doomsday' : 'supernova'),
  setSkin: (v: SkinPreference) => store.set('skin', v),
  language: (): LanguageCode => {
    const v = store.getString('language');
    return v === 'ar' || v === 'ur' ? v : 'en';
  },
  setLanguage: (v: LanguageCode) => store.set('language', v),
  /** Device alerts are on for this phone (the host holds the real switch). */
  push: () => store.getString('push') === 'on',
  setPush: (on: boolean) => store.set('push', on ? 'on' : 'off'),
  /** Names and amounts may show on the lock screen. Off unless asked for. */
  alertDetails: () => store.getString('alertDetails') === 'on',
  setAlertDetails: (on: boolean) => store.set('alertDetails', on ? 'on' : 'off'),
  reminders: () => store.getString('reminders') !== 'off',
  setReminders: (on: boolean) => store.set('reminders', on ? 'on' : 'off'),
};
