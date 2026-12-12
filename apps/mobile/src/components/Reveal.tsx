import React, { type ReactNode } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';
import { useReveal } from '../theme/motion';

/** Wraps a block so it fades and rises into place, staggered by `index`. */
export function Reveal({ index = 0, children, style }: { index?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const anim = useReveal(index);
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}
