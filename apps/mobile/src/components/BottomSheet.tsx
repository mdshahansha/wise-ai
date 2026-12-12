import React, { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { EASE, useReducedMotion } from '../theme/motion';
import { motion, radius, spacing } from '../theme/tokens';

/** Glass bottom sheet: slides up over a dimmed backdrop; tap outside or the OS back gesture closes it. */
export function BottomSheet({ open, onClose, children, testID }: { open: boolean; onClose: () => void; children: ReactNode; testID?: string }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!open) return;
    y.setValue(0);
    Animated.timing(y, { toValue: 1, duration: reduce ? motion.reducedFade : motion.reveal.duration, easing: EASE, useNativeDriver: true }).start();
  }, [open, reduce, y]);
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
      <Animated.View testID={testID} accessibilityViewIsModal
        style={[styles.sheet, { backgroundColor: colors.bgSecondary, borderColor: colors.divider, opacity: y,
          transform: reduce ? [] : [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }]}>
        <View style={[styles.handle, { backgroundColor: colors.divider }]} />
        {children}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2,3,2,0.6)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing.xl, paddingTop: spacing.md, gap: spacing.md, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: 1 },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: spacing.sm },
});
