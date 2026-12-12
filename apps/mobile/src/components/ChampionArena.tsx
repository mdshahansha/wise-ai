import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { buildChampions, CHAMPION_INFO, DEMO_TEAM, type Champion, type ChampionInput } from '../champions/rules';
import { haptics } from '../feedback/haptics';
import { useTranslation } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { useReducedMotion } from '../theme/motion';
import { radius, spacing } from '../theme/tokens';
import { formatRupees } from '../utils/money';
import { AppText } from './AppText';

/**
 * Phase 8 on mobile: the Champions arena as 2.5D armoured figures (react-native-svg with
 * metal gradients), breathing, shields, cracks, defeat and restoration. Same rules as web.
 * Display only: nothing here changes any money.
 */

function Figure({ c }: { c: Champion }) {
  const info = CHAMPION_INFO[c.kind];
  const reduce = useReducedMotion();
  const breathe = useRef(new Animated.Value(0)).current;
  const fall = useRef(new Animated.Value(c.state === 'defeated' ? 1 : 0)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const was = useRef(c.state);

  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breathe, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breathe, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breathe, reduce]);

  useEffect(() => {
    const down = c.state === 'defeated';
    if (was.current === 'defeated' && !down) {
      flash.setValue(1);
      Animated.timing(flash, { toValue: 0, duration: reduce ? 0 : 1600, useNativeDriver: true }).start();
    }
    was.current = c.state;
    Animated.timing(fall, { toValue: down ? 1 : 0, duration: reduce ? 0 : down ? 500 : 1400, useNativeDriver: true }).start();
  }, [c.state, fall, flash, reduce]);

  const w = c.kind === 'TITAN' ? 1.2 : c.kind === 'PHANTOM' ? 0.88 : 1;
  const sx = (x: number) => 50 + (x - 50) * w;
  const cracks = useMemo(() => Array.from({ length: c.cracks }, (_, i) => {
    const y = 40 + ((i * 37) % 60); const x = 38 + ((i * 53) % 24);
    return { x1: x, y1: y, x2: x + ((i % 2) ? 6 : -6), y2: y + 4 };
  }), [c.cracks]);
  const glow = c.state === 'defeated' ? '#5a2020' : info.glow;
  const id = `m-${c.id}`;

  return (
    <View style={styles.figure}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.beam, { backgroundColor: info.glow, opacity: flash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }) }]} />
      <Animated.View style={{ transform: [
        { translateY: Animated.add(breathe.interpolate({ inputRange: [0, 1], outputRange: [0, -1.5] }), fall.interpolate({ inputRange: [0, 1], outputRange: [0, 22] })) },
        { rotate: fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '12deg'] }) },
      ] }}>
        <Svg width={100} height={150} viewBox="0 0 100 150">
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#ffffff" stopOpacity={0.55} />
              <Stop offset="0.35" stopColor={info.color} />
              <Stop offset="1" stopColor="#050806" />
            </LinearGradient>
          </Defs>
          {/* Shield */}
          <Ellipse cx="50" cy="72" rx="46" ry="70" fill={info.glow} fillOpacity={c.shield * 0.08}
            stroke={c.weakest ? '#ff8a3d' : info.glow} strokeOpacity={c.shield * 0.7} strokeDasharray="4 3" />
          {c.kind === 'SOLARIS' && <Ellipse cx="50" cy="24" rx="17" ry="17" fill="none" stroke={glow} strokeWidth={1.5} />}
          {c.kind === 'PHANTOM' && <Path d="M34 38 L66 38 L74 128 L26 128 Z" fill="#111418" />}
          <G>
            {/* Legs and boots */}
            <Path d={`M${sx(40)} 92 L${sx(38)} 132 L${sx(46)} 132 L${sx(48)} 92 Z`} fill={`url(#${id})`} />
            <Path d={`M${sx(52)} 92 L${sx(54)} 132 L${sx(62)} 132 L${sx(60)} 92 Z`} fill={`url(#${id})`} />
            <Rect x={sx(35)} y="130" width={12 * w} height="6" rx="2" fill={info.color} />
            <Rect x={sx(53)} y="130" width={12 * w} height="6" rx="2" fill={info.color} />
            {/* Arms */}
            <Path d={`M${sx(30)} 44 L${sx(24)} 86 L${sx(31)} 88 L${sx(36)} 50 Z`} fill={`url(#${id})`} />
            <Path d={`M${sx(70)} 44 L${sx(76)} 86 L${sx(69)} 88 L${sx(64)} 50 Z`} fill={`url(#${id})`} />
            <Rect x={sx(22)} y="84" width={10 * w} height="9" rx="3" fill={info.color} />
            <Rect x={sx(68)} y="84" width={10 * w} height="9" rx="3" fill={info.color} />
            {/* Torso, chest plate and reactor */}
            <Path d={`M${sx(32)} 40 L${sx(68)} 40 L${sx(63)} 94 L${sx(37)} 94 Z`} fill={`url(#${id})`} stroke={info.glow} strokeOpacity={0.35} />
            <Ellipse cx={sx(30)} cy="42" rx={9 * w} ry="6" fill={info.color} />
            <Ellipse cx={sx(70)} cy="42" rx={9 * w} ry="6" fill={info.color} />
            <Ellipse cx="50" cy="54" rx="5" ry="5" fill={glow} opacity={0.3 + c.energy * 0.7} />
            {[0, 1, 2].map((i) => <Rect key={i} x="43" y={66 + i * 7} width="14" height="4" rx="1" fill="#000" fillOpacity={0.35} />)}
            {/* Helmet and visor */}
            <Ellipse cx="50" cy="26" rx="10" ry="12" fill={`url(#${id})`} />
            <Rect x="43" y="24" width="14" height={c.kind === 'PHANTOM' ? 1.5 : 3} fill={glow} />
            {c.kind === 'VORTEX' && <Path d="M38 18 L42 26 M62 18 L58 26" stroke={glow} strokeWidth={2} />}
            {c.kind === 'INFERNO' && <Path d="M44 14 L47 6 L50 13 L53 6 L56 14" fill="none" stroke={glow} strokeWidth={1.5} />}
            {c.kind === 'TITAN' && <Rect x="48" y="12" width="4" height="8" fill={info.color} />}
            {cracks.map((l, i) => <Line key={i} {...l} stroke="#ff6a2a" strokeWidth={1} />)}
          </G>
          {/* Energy bar at the feet */}
          <Rect x="20" y="144" width="60" height="3" rx="1.5" fill="#ffffff" fillOpacity={0.12} />
          <Rect x="20" y="144" width={60 * c.energy} height="3" rx="1.5" fill={c.state === 'defeated' ? '#ef4444' : info.glow} />
        </Svg>
      </Animated.View>
    </View>
  );
}

export interface ArenaMember { id: string; name: string; owes: number }

export function ChampionArena({ live }: { live: ArenaMember[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [paid, setPaid] = useState<string[]>([]);

  const inputs: ChampionInput[] = mode === 'demo'
    ? DEMO_TEAM.map((d) => (paid.includes(d.id) ? { ...d, debt: 0, overdueDays: 0 } : d))
    : live.map((m) => ({ id: m.id, name: m.name, debt: Math.max(0, m.owes), overdueDays: 0 }));
  const key = JSON.stringify(inputs);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const champions = useMemo(() => buildChampions(inputs), [key]);

  return (
    <View testID="champion-arena" style={[styles.panel, { backgroundColor: colors.bgSecondary, borderColor: colors.divider }]}>
      <View style={styles.head}>
        <AppText variant="label" tone="secondary">{t('champions.title')}</AppText>
        <View style={styles.modes}>
          {(['demo', 'live'] as const).map((m) => (
            <Pressable key={m} testID={`arena-${m}`} accessibilityRole="radio" accessibilityState={{ checked: mode === m }}
              onPress={() => { haptics.select(); setMode(m); }}
              style={[styles.mode, { borderColor: mode === m ? colors.primary : colors.divider }]}>
              <AppText variant="caption">{t(`champions.${m}`)}</AppText>
            </Pressable>
          ))}
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {champions.map((c) => {
          const info = CHAMPION_INFO[c.kind];
          return (
            <View key={c.id} style={styles.cell} accessible accessibilityLabel={`${info.title}, ${c.name}, ${t(`champions.${c.state}`)}`}>
              <Figure c={c} />
              <AppText variant="label" style={{ color: info.glow }}>{info.title.toUpperCase()}</AppText>
              <AppText variant="caption">{c.name}</AppText>
              <AppText variant="caption" tone="secondary" style={c.state === 'defeated' ? { color: colors.error } : undefined}>
                {t(`champions.${c.state}`)}{c.debt > 0 ? ` · ${formatRupees(c.debt)}` : ''}
              </AppText>
              {mode === 'demo' && c.debt > 0 && (
                <Pressable testID={`pay-${c.id}`} accessibilityRole="button" onPress={() => { haptics.success(); setPaid([...paid, c.id]); }}
                  style={[styles.pay, { borderColor: colors.divider }]}>
                  <AppText variant="caption">{t('champions.pay')}</AppText>
                </Pressable>
              )}
            </View>
          );
        })}
      </ScrollView>
      {mode === 'demo' && paid.length > 0 && (
        <Pressable accessibilityRole="button" onPress={() => setPaid([])} style={styles.reset}>
          <AppText variant="caption" tone="secondary">{t('champions.reset')}</AppText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderRadius: radius.md, paddingVertical: spacing.md, gap: spacing.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.md },
  modes: { flexDirection: 'row', gap: spacing.xs },
  mode: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: spacing.sm, minHeight: 32, justifyContent: 'center' },
  row: { paddingHorizontal: spacing.md, gap: spacing.md },
  cell: { width: 110, alignItems: 'center', gap: 2 },
  figure: { width: 100, height: 150 },
  beam: { borderRadius: 50 },
  pay: { marginTop: 4, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: spacing.sm, minHeight: 32, justifyContent: 'center' },
  reset: { alignSelf: 'flex-start', paddingHorizontal: spacing.md, minHeight: 32, justifyContent: 'center' },
});
