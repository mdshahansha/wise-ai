import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { spacing } from '../theme/tokens';
import { AppText } from './AppText';
import { Button } from './Button';

export function Loading() {
  const { colors } = useTheme();
  return <View style={styles.box}><ActivityIndicator testID="loading" color={colors.primary} /></View>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.box} testID="error-state">
      <AppText tone="error">{t(message, { defaultValue: message })}</AppText>
      <Button kind="secondary" title={t('common.retry')} onPress={onRetry} />
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return <View style={styles.box}><AppText tone="secondary">{text}</AppText></View>;
}

const styles = StyleSheet.create({ box: { paddingVertical: spacing.xl, gap: spacing.md, alignItems: 'center' } });
