import React, { type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/tokens';

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const { colors, skin } = useTheme();
  // Doomsday: machined panel, tighter corners and a faint torch-lit top edge.
  const doom = skin === 'doomsday' ? { borderRadius: radius.sm, borderTopColor: `${colors.accent}40` } : null;
  return <View style={[styles.card, { backgroundColor: colors.bgSecondary, borderColor: colors.divider }, doom, style]}>{children}</View>;
}

const styles = StyleSheet.create({ card: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md } });
