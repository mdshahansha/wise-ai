import { Platform } from 'react-native';
import HapticFeedback from 'react-native-haptic-feedback';

const OPTIONS = { enableVibrateFallback: false, ignoreAndroidSystemSettings: false };

/**
 * Haptic feedback, following the OS setting (no vibration fallback, so phones without
 * a haptic engine stay silent). Never throws: feedback is a nicety, not a dependency.
 */
function fire(type: 'selection' | 'impactLight' | 'notificationSuccess' | 'notificationError') {
  if (Platform.OS === 'web') return;
  try {
    HapticFeedback.trigger(type, OPTIONS);
  } catch {
    /* no haptic engine or module not linked: stay silent */
  }
}

export const haptics = {
  /** Tab change, chip pick. */
  select: () => fire('selection'),
  /** Button press that starts something. */
  tap: () => fire('impactLight'),
  /** Money saved: the "commit" moment. */
  success: () => fire('notificationSuccess'),
  error: () => fire('notificationError'),
};
