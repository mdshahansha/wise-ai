import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, touchTarget } from '../theme/tokens';
import { AppText } from './AppText';

type Kind = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ title, onPress, kind = 'primary', loading, disabled, testID, style }: {
  title: string; onPress: () => void; kind?: Kind; loading?: boolean; disabled?: boolean; testID?: string; style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const off = disabled || loading;
  const bg = { primary: colors.primary, secondary: colors.surface, ghost: 'transparent', danger: colors.error }[kind];
  const fg = kind === 'primary' || kind === 'danger' ? colors.onPrimary : colors.primary;
  return (
    <Pressable
      testID={testID} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off} onPress={onPress}
      style={({ pressed }) => [styles.base, { backgroundColor: bg, borderColor: kind === 'secondary' ? colors.divider : 'transparent', opacity: off ? 0.55 : pressed ? 0.85 : 1 }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : <AppText variant="heading" style={{ color: fg }}>{title}</AppText>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: touchTarget, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: spacing.lg, alignItems: 'center', justifyContent: 'center' },
});
