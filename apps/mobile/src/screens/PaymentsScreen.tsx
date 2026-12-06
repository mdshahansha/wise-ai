import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { AppText } from '../components/AppText';
import { SyncBanner } from '../components/SyncBanner';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Chips } from '../components/Chips';
import { MonthSelector } from '../components/MonthSelector';
import { Row } from '../components/Row';
import { Screen } from '../components/Screen';
import { Empty, ErrorState, Loading } from '../components/States';
import { TextField } from '../components/TextField';
import { errorKey, useApi, useClient } from '../hooks/useApi';
import { useMembers } from '../hooks/useReference';
import { submitOrQueue } from '../offline/syncEngine';
import { useTranslation } from '../localization';
import { useAppSelector } from '../store';
import { PAYMENT_METHODS, type BalancesDto, type CreatePaymentRequest, type PaymentDto, type PaymentMethod } from '../types/api';
import { currentYearMonth, isIsoDate, todayIso } from '../utils/date';
import { uuidv4 } from '../utils/id';
import { formatRupees, parseRupees } from '../utils/money';

export function PaymentsScreen() {
  const { t } = useTranslation();
  const api = useClient();
  const me = useAppSelector((s) => s.auth.me!.member);
  const isAdmin = me.role === 'ADMIN';
  const thisMonth = currentYearMonth();
  const [month, setMonth] = useState(thisMonth);
  const balances = useApi<BalancesDto>(`/balances?month=${month}`);
  const payments = useApi<PaymentDto[]>(`/payments?month=${month}`);
  const members = useMembers();
  const { reload: reloadB } = balances;
  const { reload: reloadP } = payments;
  const reloadAll = useCallback(() => { reloadB().catch(() => undefined); reloadP().catch(() => undefined); }, [reloadB, reloadP]);
  useFocusEffect(reloadAll);

  // Record-payment form
  const [open, setOpen] = useState(false);
  const [fromId, setFromId] = useState(me.id);
  const [toId, setToId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [reference, setReference] = useState('');
  const [key, setKey] = useState(uuidv4);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  const total = parseRupees(amount);
  const valid = !!toId && toId !== fromId && !!total && total > 0 && isIsoDate(paidOn);

  const prefill = (from: string, to: string, paise: number) => {
    setFromId(from); setToId(to); setAmount((paise / 100).toFixed(2)); setOpen(true); setMsg(null); setKey(uuidv4());
  };

  const record = async () => {
    if (!valid || !toId || !total) return;
    setBusy(true); setMsg(null);
    const body: CreatePaymentRequest = { idempotencyKey: key, fromMemberId: fromId, toMemberId: toId, amount: total, paidOn, method, ...(reference.trim() ? { reference: reference.trim() } : {}) };
    try {
      const r = await submitOrQueue<PaymentDto>('/payments', body, `${t('tabs.payments')}: ${members.nameOf(fromId)} → ${members.nameOf(toId)} ${formatRupees(total)}`);
      setMsg({ tone: 'info', text: r.queued ? t('pay.queued') : r.data.status === 'VERIFIED' ? t('pay.recorded') : t('pay.recordedPending') });
      setOpen(false); setAmount(''); setReference(''); setToId(null); setKey(uuidv4());
      reloadAll();
    } catch (e) {
      setMsg({ tone: 'error', text: t(errorKey(e), { defaultValue: errorKey(e) }) });
    } finally { setBusy(false); }
  };

  const verify = async (id: string, decision: 'VERIFIED' | 'REJECTED') => {
    try { await api.post(`/payments/${id}/verify`, { decision }); reloadAll(); }
    catch (e) { setMsg({ tone: 'error', text: t(errorKey(e), { defaultValue: errorKey(e) }) }); }
  };

  const others = members.active.filter((m) => m.id !== fromId);
  const statusLabel = (p: PaymentDto) => (p.kind === 'REVERSAL' ? t('pay.reversal') : p.reversedBy ? t('pay.reversed') : t(`pay.status.${p.status}`));

  return (
    <Screen testID="screen-payments">
      <AppText variant="title">{t('tabs.payments')}</AppText>
      <SyncBanner />
      <MonthSelector value={month} onChange={setMonth} max={thisMonth} />
      {msg ? <Banner testID="pay-message" tone={msg.tone} text={msg.text} /> : null}

      <Card>
        <AppText variant="heading">{t('pay.settleUp')}</AppText>
        {balances.error && !balances.data ? <ErrorState message={balances.error} onRetry={balances.reload} />
          : !balances.data ? <Loading />
          : balances.data.settlements.length === 0 ? <AppText tone="secondary">{t('pay.allSettled')}</AppText>
          : balances.data.settlements.map((s, i, arr) => {
            const canRecord = isAdmin || s.fromMemberId === me.id;
            return (
              <Row key={`${s.fromMemberId}-${s.toMemberId}`} testID={`settle-${i}`}
                title={t('pay.owes', { from: members.nameOf(s.fromMemberId), to: members.nameOf(s.toMemberId) })}
                value={formatRupees(s.amount)} divider={i < arr.length - 1}
                end={canRecord ? <Button kind="ghost" title={t('pay.record')} onPress={() => prefill(s.fromMemberId, s.toMemberId, s.amount)} /> : undefined} />
            );
          })}
      </Card>

      {!open ? <Button testID="btn-open-payment" kind="secondary" title={t('pay.recordPayment')} onPress={() => { setOpen(true); setMsg(null); }} /> : (
        <Card>
          <AppText variant="heading">{t('pay.recordPayment')}</AppText>
          {isAdmin ? (
            <>
              <AppText variant="label" tone="secondary">{t('pay.from')}</AppText>
              <Chips testID="pay-from" label={t('pay.from')} options={members.active.map((m) => ({ value: m.id, label: m.displayName }))} selected={[fromId]} onToggle={setFromId} />
            </>
          ) : null}
          <AppText variant="label" tone="secondary">{t('pay.to')}</AppText>
          <Chips testID="pay-to" label={t('pay.to')} options={others.map((m) => ({ value: m.id, label: m.displayName }))} selected={toId ? [toId] : []} onToggle={setToId} />
          <TextField testID="input-pay-amount" label={t('add.amount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00"
            error={amount && total === null ? t('add.needAmount') : null} />
          <TextField testID="input-pay-date" label={t('pay.paidOn')} value={paidOn} onChangeText={setPaidOn} placeholder="YYYY-MM-DD" autoCapitalize="none"
            error={paidOn && !isIsoDate(paidOn) ? t('add.badDate') : null} />
          <AppText variant="label" tone="secondary">{t('pay.method')}</AppText>
          <Chips testID="pay-method" label={t('pay.method')} options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`pay.methods.${m}`) }))}
            selected={[method]} onToggle={(v) => setMethod(v as PaymentMethod)} />
          <TextField testID="input-pay-ref" label={t('pay.reference')} value={reference} onChangeText={setReference} maxLength={120} autoCapitalize="none" />
          <Button testID="btn-save-payment" title={t('pay.save')} onPress={() => { record().catch(() => undefined); }} loading={busy} disabled={!valid} />
          <Button kind="ghost" title={t('common.cancel')} onPress={() => setOpen(false)} />
        </Card>
      )}

      <Card>
        <AppText variant="heading">{t('pay.history')}</AppText>
        {payments.error && !payments.data ? <ErrorState message={payments.error} onRetry={payments.reload} />
          : !payments.data ? <Loading />
          : payments.data.length === 0 ? <Empty text={t('pay.none')} />
          : payments.data.map((p, i, arr) => {
            const canVerify = p.status === 'PENDING_VERIFICATION' && p.kind === 'PAYMENT' && (isAdmin || p.toMemberId === me.id);
            return (
              <Row key={p.id} testID={`payment-${p.id}`}
                title={`${members.nameOf(p.fromMemberId)} → ${members.nameOf(p.toMemberId)}`}
                subtitle={`${p.paidOn} · ${t(`pay.methods.${p.method}`)}${p.reference ? ` · ${p.reference}` : ''}`}
                value={formatRupees(p.amount)} note={statusLabel(p)} divider={i < arr.length - 1}
                end={canVerify ? (
                  <>
                    <Button kind="ghost" title={t('pay.verify')} onPress={() => { verify(p.id, 'VERIFIED').catch(() => undefined); }} />
                    <Button kind="ghost" title={t('pay.reject')} onPress={() => { verify(p.id, 'REJECTED').catch(() => undefined); }} />
                  </>
                ) : undefined} />
            );
          })}
      </Card>
    </Screen>
  );
}
