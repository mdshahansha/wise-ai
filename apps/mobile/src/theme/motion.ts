import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { motion } from './tokens';

const EASE = Easing.bezier(...motion.reveal.easing);

/** Follows the OS "reduce motion" setting. */
export function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduce(v)).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { alive = false; sub.remove(); };
  }, []);
  return reduce;
}

/**
 * Reveal on mount: fade and rise, on the native driver. `index` staggers siblings by 40 ms (max 8).
 * With reduced motion: a 120 ms fade only.
 */
export function useReveal(index = 0) {
  const reduce = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: reduce ? motion.reducedFade : motion.reveal.duration,
      delay: reduce ? 0 : Math.min(index, 8) * motion.stagger,
      easing: EASE,
      useNativeDriver: true,
    }).start();
  }, [v, index, reduce]);
  return {
    opacity: v,
    transform: reduce ? [] : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
  };
}

export { EASE };
