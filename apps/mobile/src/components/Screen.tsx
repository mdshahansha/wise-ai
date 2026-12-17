import React, { type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { layout, spacing } from '../theme/tokens';

/** Safe-area, keyboard-aware, scrollable page frame. */
export function Screen({ children, testID, center }: { children: ReactNode; testID?: string; center?: boolean }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  return (
    <SafeAreaView testID={testID} style={[styles.root, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.content, width < layout.compactWidth && styles.compact, center && styles.center]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: spacing.xl, gap: spacing.lg, flexGrow: 1, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  compact: { padding: spacing.lg },
  center: { justifyContent: 'center' },
});
