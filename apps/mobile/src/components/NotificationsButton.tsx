import { useNavigation, type NavigationProp } from '@react-navigation/native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useApi } from '../hooks/useApi';
import { useTranslation } from '../localization';
import type { StackParamList } from '../navigation/RootNavigator';
import { useTheme } from '../theme/ThemeProvider';
import { touchTarget } from '../theme/tokens';
import type { NotificationsDto } from '../types/api';
import { AppText } from './AppText';

/** Bell with the unread count. Opens the notification list. */
export function NotificationsButton() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const nav = useNavigation<NavigationProp<StackParamList>>();
  const list = useApi<NotificationsDto>('/notifications');
  const unread = list.data?.unread ?? 0;
  return (
    <Pressable testID="btn-bell" accessibilityRole="button" onPress={() => nav.navigate('Notifications')} style={styles.bell}
      accessibilityLabel={unread ? `${t('inbox.title')}, ${t('inbox.unread', { count: unread })}` : t('inbox.title')}>
      <Svg width={24} height={24} viewBox="0 0 24 24">
        <Path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a2 2 0 0 0 3.4 0" fill="none" stroke={colors.text} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      {unread > 0 ? <View style={[styles.badge, { backgroundColor: colors.error }]}><AppText variant="caption" style={[styles.count, { color: colors.bg }]}>{unread > 99 ? '99+' : String(unread)}</AppText></View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bell: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 2, end: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 10, lineHeight: 14, fontWeight: '700' },
});
