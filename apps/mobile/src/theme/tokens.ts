/** Supernova design tokens. Every colour, size and radius in the app comes from here. */
export type ThemeMode = 'light' | 'dark';

export type Skin = 'supernova' | 'doomsday';

const supernova = {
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

/**
 * Doomsday look: "Throne and Lightning". Obsidian stone lit by torch gold, emerald metal, electric blue.
 * Same values as the web tokens (apps/web/src/theme/tokens.css). See docs/design/CINEMATIC_DIRECTION.md.
 */
const doomsday = {
  dark: {
    bg: '#050806', bgSecondary: '#0C110F', surface: '#121A16',
    primary: '#2FB672', accent: '#E0A93F', highlight: '#4DA8FF', onPrimary: '#03130A',
    text: '#E9EEEA', textSecondary: '#93A199', textMuted: '#76847C',
    success: '#4ADE80', warning: '#F97316', error: '#EF4444', divider: '#1E2A24',
  },
  light: {
    bg: '#EEEFEA', bgSecondary: '#FFFFFF', surface: '#FFFFFF',
    primary: '#146C43', accent: '#765610', highlight: '#1D5FD1', onPrimary: '#FFFFFF',
    text: '#0D1410', textSecondary: '#4F5C55', textMuted: '#5A665F',
    success: '#136B34', warning: '#A8380B', error: '#B91C1C', divider: '#CDD3CB',
  },
} as const;

export const palettes = { supernova, doomsday } as const;
/** Default look, kept for code that does not care about skins. */
export const palette = supernova;

export type Colors = { [K in keyof (typeof supernova)['dark']]: string };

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

/** Motion vocabulary, shared with web (docs/design/CINEMATIC_DIRECTION.md). Durations in ms. */
export const motion = {
  reveal: { duration: 420, easing: [0.16, 1, 0.3, 1] as const },
  shift: { duration: 220, easing: [0.16, 1, 0.3, 1] as const },
  stagger: 40,
  commit: { stiffness: 180, damping: 22 },
  /** Used instead of every transition when the OS asks for reduced motion. */
  reducedFade: 120,
} as const;

/** Readable column on tablets and large phones: content stays centred and never wider than this. */
export const layout = { maxContentWidth: 720, compactWidth: 360 } as const;
