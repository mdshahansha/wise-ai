import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { AppText } from '../components/AppText';
import { Banner } from '../components/Banner';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';
import { ErrorState, Loading } from '../components/States';
import { ReceivedButtons } from '../components/WaitingPayments';
import { useApi } from '../hooks/useApi';
import { useMembers } from '../hooks/useReference';
import { useTranslation } from '../localization';
import type { StackParamList } from '../navigation/RootNavigator';
import { dataChanged } from '../offline/syncSlice';
import { useAppDispatch, useAppSelector } from '../store';
import type { PaymentDto } from '../types/api';
import { formatRupees } from '../utils/money';

/** One payment, opened from a device alert. */
export function PaymentScreen({ route }: NativeStackScreenProps<StackParamList, 'Payment'>) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const meId = useAppSelector((s) => s.auth.me!.member.id);
  const members = useMembers();
  // A payment inside a group is read from that group; the host refuses it to anyone outside the group.
  const base = route.params.groupId ? `/groups/${route.params.groupId}/payments` : '/payments';
  const p = useApi<PaymentDto>(`${base}/${route.params.id}`);
  const [error, setError] = useState<string | null>(null);
  const d = p.data;
  return (
    <Screen testID="screen-payment">
      {error ? <Banner tone="error" text={error} /> : null}
      {p.error && !d ? <ErrorState message={p.error} onRetry={p.reload} /> : !d ? <Loading /> : (
        <Card>
          <AppText variant="title" amount>{formatRupees(d.amount)}</AppText>
          <AppText>{members.nameOf(d.fromMemberId)} → {members.nameOf(d.toMemberId)}</AppText>
          <AppText tone="secondary">{d.paidOn} · {t(d.reversedBy ? 'pay.reversed' : d.cancelled ? 'pay.cancelled' : `pay.status.${d.status}`)}</AppText>
          {d.status === 'PENDING_VERIFICATION' && d.toMemberId === meId ? <ReceivedButtons paymentId={d.id} basePath={base} onDone={() => dispatch(dataChanged())} onError={setError} /> : null}
        </Card>
      )}
    </Screen>
  );
}
