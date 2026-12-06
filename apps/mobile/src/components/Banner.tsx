import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/tokens';
import { AppText } from './AppText';

export function Banner({ text, tone = 'error', testID }: { text: string; tone?: 'error' | 'warning' | 'info'; testID?: string }) {
  const { colors } = useTheme();
  const c = { error: colors.error, warning: colors.warning, info: colors.accent }[tone];
  return (
    <View testID={testID} accessibilityRole="alert" style={[styles.box, { borderColor: c }]}>
      <AppText variant="label" style={{ color: c }}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({ box: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md } });
