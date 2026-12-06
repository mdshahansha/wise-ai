import { I18nManager } from 'react-native';
import RNRestart from 'react-native-restart';
import { prefs } from '../storage/prefs';
import i18n, { LANGUAGES, type Language } from './i18n';

export { LANGUAGES, type Language };
export { useTranslation } from 'react-i18next';

/** Apply the saved language and its layout direction. Call once before the first render. */
export function applySavedLanguage(): void {
  const lang = prefs.language();
  i18n.changeLanguage(lang).catch(() => undefined);
  const rtl = LANGUAGES[lang].rtl;
  I18nManager.allowRTL(rtl);
  if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl);
}

/**
 * Switch language and save it. React Native fixes layout direction at start-up, so moving
 * between LTR and RTL needs a restart; returns true when one is needed.
 */
export async function setLanguage(lang: Language): Promise<boolean> {
  prefs.setLanguage(lang);
  await i18n.changeLanguage(lang);
  const rtl = LANGUAGES[lang].rtl;
  I18nManager.allowRTL(rtl);
  if (I18nManager.isRTL === rtl) return false;
  I18nManager.forceRTL(rtl);
  return true;
}

/** Reload the app so a new layout direction takes effect. */
export function restartApp(): void {
  RNRestart.restart();
}

export default i18n;
