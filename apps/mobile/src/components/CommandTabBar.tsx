import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptics } from '../feedback/haptics';
import { useTheme } from '../theme/ThemeProvider';
import { EASE, useReducedMotion } from '../theme/motion';
import { motion, touchTarget } from '../theme/tokens';

/**
 * Tab bar with a lit indicator that slides to the active tab (native driver) and a light
 * haptic on each tab change. Keeps each tab's testID and accessibility state.
 */
export function CommandTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const tabW = width / state.routes.length;

  useEffect(() => {
    Animated.timing(x, { toValue: state.index * tabW, duration: reduce ? 0 : motion.shift.duration, easing: EASE, useNativeDriver: true }).start();
  }, [state.index, tabW, reduce, x]);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.bar, { backgroundColor: colors.bgSecondary, borderTopColor: colors.divider, paddingBottom: insets.bottom }]}>
      {width > 0 && (
        <Animated.View pointerEvents="none" style={[styles.indicator, { width: tabW, transform: [{ translateX: x }] }]}>
          <View style={[styles.indicatorLine, { backgroundColor: colors.primary, shadowColor: colors.primary }]} />
        </Animated.View>
      )}
      {state.routes.map((route, i) => {
        const { options } = descriptors[route.key]!;
        const focused = state.index === i;
        const label = typeof options.title === 'string' ? options.title : route.name;
        const color = focused ? colors.primary : colors.textSecondary;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            haptics.select();
            navigation.navigate(route.name, route.params);
          }
        };
        return (
          <Pressable key={route.key} testID={options.tabBarButtonTestID} accessibilityRole="tab" accessibilityState={{ selected: focused }}
            accessibilityLabel={label} onPress={onPress} style={styles.tab}>
            {options.tabBarIcon?.({ focused, color, size: 22 })}
            <Text style={[styles.label, { color }]} numberOfLines={1}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: touchTarget + 8, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 11, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  indicator: { position: 'absolute', top: 0, left: 0, alignItems: 'center' },
  indicatorLine: { width: 28, height: 2, borderRadius: 1, shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
});
