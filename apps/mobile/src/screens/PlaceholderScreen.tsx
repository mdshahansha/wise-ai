import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { spacing, typography } from '../theme/tokens';

/** Honest placeholder: says the screen is not built yet instead of showing mock data. */
export function PlaceholderScreen({ titleKey, testID }: { titleKey: string; testID: string }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <View testID={testID} accessibilityLabel={testID} style={[styles.root, { backgroundColor: colors.bg }]}>
      <Text style={[typography.title, styles.text, { color: colors.text }]}>{t('placeholder.title', { screen: t(titleKey) })}</Text>
      <Text style={[typography.body, styles.text, { color: colors.textSecondary }]}>{t('placeholder.body')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: spacing.xl, gap: spacing.sm, justifyContent: 'center' },
  // writingDirection follows the app's layout direction, so Arabic/Urdu align right.
  text: { textAlign: 'auto' },
});
