import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../components/AppText';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';
import { Empty, ErrorState, Loading } from '../components/States';
import { ReceivedButtons } from '../components/WaitingPayments';
import { errorKey, useApi, useClient } from '../hooks/useApi';
import { useMembers } from '../hooks/useReference';
import { useTranslation } from '../localization';
import { useAppDispatch, useAppSelector } from '../store';
import { dataChanged } from '../offline/syncSlice';
import { useTheme } from '../theme/ThemeProvider';
import { spacing } from '../theme/tokens';
import type { NotificationDto, NotificationsDto } from '../types/api';
import { formatRupees } from '../utils/money';

export function NotificationsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const api = useClient();
  const dispatch = useAppDispatch();
  const meId = useAppSelector((s) => s.auth.me!.member.id);
  const members = useMembers();
  const list = useApi<NotificationsDto>('/notifications');
  const [error, setError] = useState<string | null>(null);
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.displayName.split(' ')[0] ?? t('inbox.former');
  const markRead = async (ids?: string[]) => {
    try { await api.post('/notifications/read', ids ? { ids } : {}); setError(null); } catch (e) { setError(t(errorKey(e), { defaultValue: errorKey(e) })); }
    dispatch(dataChanged());
  };
  const text = (n: NotificationDto) => {
    const p = n.payment;
    const params = { amount: formatRupees(p.amount), from: nameOf(p.fromMemberId), to: nameOf(p.toMemberId), by: nameOf(p.createdBy) };
    const where = n.group ? ` · ${n.group.name}` : '';
    if (n.kind === 'PAYMENT_REQUEST') return t(p.createdBy === p.fromMemberId ? 'inbox.request' : 'inbox.requestBy', params) + where;
    const mine = p.fromMemberId === meId;
    return (n.kind === 'PAYMENT_APPROVED' ? t(mine ? 'inbox.approvedMine' : 'inbox.approvedOther', params) : t(mine ? 'inbox.rejectedMine' : 'inbox.rejectedOther', params)) + where;
  };
  const outcome = (n: NotificationDto) => t(n.payment.cancelled ? 'pay.cancelled' : n.payment.status === 'VERIFIED' ? 'inbox.youConfirmed' : 'inbox.youRejected');
  return (
    <Screen testID="screen-notifications">
      {error ? <Banner tone="error" text={error} /> : null}
      {list.data?.unread ? <Button testID="btn-read-all" kind="secondary" title={t('inbox.markAll')} onPress={() => { markRead().catch(() => undefined); }} /> : null}
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} />
        : !list.data ? <Loading />
        : list.data.items.length === 0 ? <Empty text={t('inbox.empty')} />
        : list.data.items.map((n) => {
          const open = n.kind === 'PAYMENT_REQUEST' && n.payment.status === 'PENDING_VERIFICATION';
          return (
            <Card key={n.id}>
              <View testID={`notif-${n.kind}`} style={[styles.item, !n.readAt && { borderStartColor: colors.primary }]}>
                <AppText variant={n.readAt ? 'body' : 'heading'}>{text(n)}</AppText>
                <AppText variant="caption" tone="secondary">{n.createdAt.slice(0, 10)}{n.kind === 'PAYMENT_REQUEST' && !open ? ` · ${outcome(n)}` : ''}</AppText>
                {open ? <ReceivedButtons paymentId={n.payment.id} basePath={n.group ? `/groups/${n.group.id}/payments` : '/payments'} onDone={() => dispatch(dataChanged())} onError={setError} />
                  : !n.readAt ? <Button kind="ghost" title={t('inbox.markRead')} onPress={() => { markRead([n.id]).catch(() => undefined); }} /> : null}
              </View>
            </Card>
          );
        })}
    </Screen>
  );
}

const styles = StyleSheet.create({ item: { gap: spacing.sm, borderStartWidth: 3, borderStartColor: 'transparent', paddingStart: spacing.md } });
