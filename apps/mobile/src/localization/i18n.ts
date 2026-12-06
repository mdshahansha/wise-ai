import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ar from './locales/ar.json';
import en from './locales/en.json';
import ur from './locales/ur.json';

export const LANGUAGES = { en: { label: 'English', rtl: false }, ar: { label: 'العربية', rtl: true }, ur: { label: 'اردو', rtl: true } } as const;
export type Language = keyof typeof LANGUAGES;

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar }, ur: { translation: ur } },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
}).catch(() => undefined); // resources are bundled, so init cannot fail on I/O

export default i18n;
