import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { haptics } from '../feedback/haptics';
import { errorKey, useClient } from '../hooks/useApi';
import { useTranslation } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { spacing } from '../theme/tokens';
import type { WaitingPaymentDto } from '../types/api';
import { formatRupees } from '../utils/money';
import { AppText } from './AppText';
import { Banner } from './Banner';
import { Button } from './Button';
import { Card } from './Card';

/** Received / Not received. Only ever shown to the person the money was sent to. */
export function ReceivedButtons({ paymentId, onDone, onError, basePath = '/payments' }: { paymentId: string; onDone: () => void; onError: (m: string) => void; basePath?: string }) {
  const { t } = useTranslation();
  const api = useClient();
  const [busy, setBusy] = useState(false);
  const answer = async (decision: 'VERIFIED' | 'REJECTED') => {
    setBusy(true);
    try { await api.post(`${basePath}/${paymentId}/verify`, { decision }); haptics.success(); }
    catch (e) { haptics.error(); onError(t(errorKey(e), { defaultValue: errorKey(e) })); }
    finally { setBusy(false); onDone(); }
  };
  return (
    <View style={styles.actions}>
      <Button testID={`received-${paymentId}`} title={t('pay.verify')} disabled={busy} onPress={() => { answer('VERIFIED').catch(() => undefined); }} />
      <Button testID={`not-received-${paymentId}`} kind="ghost" title={t('pay.reject')} disabled={busy} onPress={() => { answer('REJECTED').catch(() => undefined); }} />
    </View>
  );
}

/** Payments to approve, and this member's own that still wait for someone else. Renders nothing when there are none. */
export function WaitingPayments({ waiting, meId, nameOf, onChanged, basePath = '/payments' }: {
  waiting: WaitingPaymentDto[]; meId: string; nameOf: (id: string) => string; onChanged: () => void; basePath?: string;
}) {
  const { t } = useTranslation();
  const api = useClient();
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const mine = waiting.filter((p) => [p.toMemberId, p.fromMemberId, p.createdBy].includes(meId));
  if (!mine.length) return error ? <Banner tone="error" text={error} /> : null;
  const cancel = async (id: string) => {
    try { await api.post(`${basePath}/${id}/cancel`, {}); setError(null); } catch (e) { setError(t(errorKey(e), { defaultValue: errorKey(e) })); }
    onChanged();
  };
  return (
    <Card>
      <AppText variant="heading">{t('pay.waitingTitle')}</AppText>
      <AppText variant="caption" tone="secondary">{t('pay.waitingHint')}</AppText>
      {error ? <Banner tone="error" text={error} /> : null}
      {mine.map((p) => {
        const params = { amount: formatRupees(p.amount), from: nameOf(p.fromMemberId), to: nameOf(p.toMemberId) };
        const toMe = p.toMemberId === meId;
        return (
          <View key={p.id} testID={`waiting-${p.id}`} style={[styles.item, { borderTopColor: colors.divider }]}>
            <AppText>{t(toMe ? 'inbox.request' : p.fromMemberId === meId ? 'pay.waitingMine' : 'pay.waitingOther', params)}</AppText>
            {toMe ? <ReceivedButtons paymentId={p.id} basePath={basePath} onDone={onChanged} onError={setError} />
              : <Button kind="ghost" title={t('pay.cancel')} onPress={() => { cancel(p.id).catch(() => undefined); }} />}
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  item: { gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
});
