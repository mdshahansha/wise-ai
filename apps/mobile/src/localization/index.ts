import { I18nManager } from 'react-native';
import i18n, { LANGUAGES, type Language } from './i18n';

export { LANGUAGES, type Language };
export { useTranslation } from 'react-i18next';

/**
 * Switch language. React Native fixes layout direction at start-up, so moving
 * between LTR and RTL needs an app restart; returns true when one is needed.
 * (Phase 2 persists the choice and restarts the JS bundle automatically.)
 */
export async function setLanguage(lang: Language): Promise<boolean> {
  await i18n.changeLanguage(lang);
  const rtl = LANGUAGES[lang].rtl;
  I18nManager.allowRTL(rtl);
  if (I18nManager.isRTL === rtl) return false;
  I18nManager.forceRTL(rtl);
  return true;
}

export default i18n;
