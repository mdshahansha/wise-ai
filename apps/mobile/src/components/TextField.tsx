import React, { type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, touchTarget, typography } from '../theme/tokens';
import { AppText } from './AppText';

export type TextFieldRef = ComponentRef<typeof TextInput>;

export function TextField({
  label,
  error,
  style,
  ref,
  ...rest
}: TextInputProps & {
  label: string;
  error?: string | null;
  ref?: Ref<TextFieldRef>;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      <AppText variant="label" tone="secondary">
        {label}
      </AppText>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        {...rest}
        style={[
          typography.body,
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: error ? colors.error : colors.divider,
          },
          style,
        ]}
      />
      {error ? (
        <AppText
          variant="caption"
          tone="error"
          accessibilityLiveRegion="polite"
        >
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  input: {
    minHeight: touchTarget,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    textAlign: 'auto',
    writingDirection: 'auto',
  },
});
