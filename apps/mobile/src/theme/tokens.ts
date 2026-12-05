/** Supernova design tokens. Every colour, size and radius in the app comes from here. */
export type ThemeMode = 'light' | 'dark';

export const palette = {
  dark: {
    bg: '#090B14', bgSecondary: '#111525', surface: '#191F32',
    primary: '#A78BFA', accent: '#67E8F9', highlight: '#C4B5FD', onPrimary: '#120D2A',
    text: '#F8FAFC', textSecondary: '#94A3B8', textMuted: '#7B8AA3',
    success: '#34D399', warning: '#FBBF24', error: '#FB7185', divider: '#252D42',
  },
  light: {
    bg: '#F7F8FC', bgSecondary: '#FFFFFF', surface: '#FFFFFF',
    // Primary darkened from #7657E8 and secondary from #0891B2 for 4.5:1 text contrast on white.
    primary: '#6D4FE0', accent: '#0E7490', highlight: '#8B6CF0', onPrimary: '#FFFFFF',
    text: '#15172B', textSecondary: '#5F6880', textMuted: '#8A93A8',
    success: '#047857', warning: '#A15C07', error: '#BE123C', divider: '#E8EAF2',
  },
} as const;

export type Colors = { [K in keyof (typeof palette)['dark']]: string };

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, full: 999 } as const;
export const iconSize = { sm: 16, md: 20, lg: 24 } as const;
/** Minimum touch target (Apple HIG 44pt, Material 48dp: use 48 to satisfy both). */
export const touchTarget = 48;

export const typography = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '700' as const, letterSpacing: -0.8 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.4 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' as const },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
  /** Money: fixed-width digits so columns line up. */
  amount: { fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
} as const;
