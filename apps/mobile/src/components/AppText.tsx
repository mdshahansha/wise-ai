import React from 'react';
import { StyleSheet, Text, type TextProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { typography } from '../theme/tokens';

type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';
type Tone = 'default' | 'secondary' | 'muted' | 'primary' | 'error' | 'success' | 'onPrimary';

/** Text with Supernova type scale and theme colours. Aligns to the layout direction (RTL safe). */
export function AppText({ variant = 'body', tone = 'default', amount, style, ...rest }: TextProps & { variant?: Variant; tone?: Tone; amount?: boolean }) {
  const { colors, skin } = useTheme();
  // Doomsday: film-title headings, condensed feel through weight, caps and tracking.
  const doom = skin === 'doomsday' && (variant === 'title' || variant === 'heading') ? (variant === 'title' ? styles.doomTitle : styles.doomHeading) : null;
  const color = { default: colors.text, secondary: colors.textSecondary, muted: colors.textMuted, primary: colors.primary, error: colors.error, success: colors.success, onPrimary: colors.onPrimary }[tone];
  return <Text {...rest} style={[typography[variant], amount && typography.amount, styles.base, doom, { color }, style]} />;
}

const styles = StyleSheet.create({
  base: { textAlign: 'auto', writingDirection: 'auto' },
  doomTitle: { textTransform: 'uppercase', letterSpacing: 1.2, fontWeight: '800' },
  doomHeading: { textTransform: 'uppercase', letterSpacing: 1, fontSize: 14 },
});
