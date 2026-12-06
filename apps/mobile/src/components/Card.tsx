import React, { type ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/tokens';

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.bgSecondary, borderColor: colors.divider }, style]}>{children}</View>;
}

const styles = StyleSheet.create({ card: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md } });
