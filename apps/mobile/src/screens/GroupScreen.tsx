import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useLayoutEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../components/AppText';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Chips } from '../components/Chips';
import { Row } from '../components/Row';
import { Screen } from '../components/Screen';
import { Empty, ErrorState, Loading } from '../components/States';
import { TextField } from '../components/TextField';
import { WaitingPayments } from '../components/WaitingPayments';
import { haptics } from '../feedback/haptics';
import { errorKey, useApi, useClient } from '../hooks/useApi';
import { useMembers } from '../hooks/useReference';
import { useTranslation } from '../localization';
import type { StackParamList } from '../navigation/RootNavigator';
import { useAppSelector } from '../store';
import { spacing } from '../theme/tokens';
import { GROUP_CATEGORIES, type GroupCategory, type GroupDto, type GroupExpenseDto, type GroupReportDto } from '../types/api';
import { isIsoDate, todayIso } from '../utils/date';
import { uuidv4 } from '../utils/id';
import { equalSplit, formatRupees, parseRupees } from '../utils/money';

type Panel = 'none' | 'expense' | 'payment';

/** One group: its own summary, balances, expenses and payments. Nothing here touches the flat's money. */
export function GroupScreen({ route, navigation }: NativeStackScreenProps<StackParamList, 'Group'>) {
  const { t } = useTranslation();
  const api = useClient();
  const meId = useAppSelector((s) => s.auth.me!.member.id);
  const members = useMembers();
  const base = `/groups/${route.params.id}`;
  const group = useApi<GroupDto>(base);
  const expenses = useApi<GroupExpenseDto[]>(`${base}/expenses`);
  const report = useApi<GroupReportDto>(`${base}/report`);
  const [panel, setPanel] = useState<Panel>('none');
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const g = group.data;
  useLayoutEffect(() => { if (g) navigation.setOptions({ title: g.name }); }, [g, navigation]);

  // Form fields
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [category, setCategory] = useState<GroupCategory>('FOOD');
  const [payer, setPayer] = useState(meId);
  const [who, setWho] = useState<string[] | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const [adding, setAdding] = useState<string[]>([]);

  const ids = useMemo(() => g?.members.map((m) => m.memberId) ?? [], [g]);
  const sharing = who ?? ids;
  const total = parseRupees(amount);
  const reload = () => { group.reload(); expenses.reload(); report.reload(); };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); haptics.success(); setMsg({ tone: 'info', text: ok }); setPanel('none'); setTitle(''); setAmount(''); setWho(null); setToId(null); setAdding([]); }
    catch (e) { haptics.error(); setMsg({ tone: 'error', text: t(errorKey(e), { defaultValue: errorKey(e) }) }); }
    finally { setBusy(false); reload(); }
  };

  if (group.error && !g) return <Screen><ErrorState message={group.error} onRetry={group.reload} /></Screen>;
  if (!g) return <Screen><Loading /></Screen>;
  const open = g.status === 'OPEN';
  const owner = g.ownerId === meId;
  const mine = g.members.find((m) => m.memberId === meId)?.net ?? 0;
  const settled = g.members.every((m) => m.net === 0) && g.waiting.length === 0;
  const others = members.active.filter((m) => !ids.includes(m.id));
  const net = (n: number) => (n === 0 ? t('core.even') : n < 0 ? t('core.owes', { amount: formatRupees(-n) }) : t('core.isOwed', { amount: formatRupees(n) }));

  return (
    <Screen testID="screen-group">
      <AppText tone="secondary">{t(`groups.kinds.${g.kind}`)} · {t('groups.count', { count: g.members.length })} · {owner ? t('groups.youManage') : t('groups.managedBy', { name: members.nameOf(g.ownerId) })}</AppText>
      {!open ? <Banner tone="info" text={t('groups.closedNote')} /> : null}
      {msg ? <Banner testID="group-message" tone={msg.tone} text={msg.text} /> : null}

      <Card>
        <AppText variant="label" tone="secondary">{t('groups.spent')}</AppText>
        <AppText variant="display" amount>{formatRupees(g.total)}</AppText>
        <AppText variant="caption" tone="secondary">{net(mine)}</AppText>
      </Card>

      <WaitingPayments waiting={g.waiting} meId={meId} nameOf={members.nameOf} onChanged={reload} basePath={`${base}/payments`} />

      <Card>
        <AppText variant="heading">{t('core.balances')}</AppText>
        {g.members.map((m, i) => <Row key={m.memberId} title={members.nameOf(m.memberId)} value={net(m.net)} divider={i < g.members.length - 1} />)}
      </Card>

      {open && panel === 'none' ? (
        <View style={styles.actions}>
          <Button testID="btn-group-expense" title={t('add.title')} onPress={() => { setPanel('expense'); setMsg(null); }} />
          <Button testID="btn-group-payment" kind="secondary" title={t('pay.recordPayment')} onPress={() => { setPanel('payment'); setMsg(null); setToId(ids.find((x) => x !== meId) ?? null); }} />
        </View>
      ) : null}

      {panel === 'expense' ? (
        <Card>
          <AppText variant="heading">{t('add.title')}</AppText>
          <Chips testID="group-category" label={t('add.category')} options={GROUP_CATEGORIES.map((c) => ({ value: c, label: t(`groups.cat.${c}`) }))} selected={[category]} onToggle={(v) => setCategory(v as GroupCategory)} />
          <TextField testID="input-group-title" label={t('add.titleLabel')} value={title} onChangeText={setTitle} maxLength={80} />
          <TextField testID="input-group-amount" label={t('add.amount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" error={amount && total === null ? t('add.needAmount') : null} />
          <TextField label={t('pay.paidOn')} value={date} onChangeText={setDate} autoCapitalize="none" error={date && !isIsoDate(date) ? t('add.badDate') : null} />
          <AppText variant="label" tone="secondary">{t('add.paidBy')}</AppText>
          <Chips testID="group-payer" label={t('add.paidBy')} options={ids.map((id) => ({ value: id, label: members.nameOf(id) }))} selected={[payer]} onToggle={setPayer} />
          <AppText variant="label" tone="secondary">{t('add.splitBetween')}</AppText>
          <Chips multi label={t('add.splitBetween')} options={ids.map((id) => ({ value: id, label: members.nameOf(id) }))} selected={sharing}
            onToggle={(v) => setWho(sharing.includes(v) ? sharing.filter((x) => x !== v) : [...sharing, v])} />
          {total && sharing.length ? <AppText variant="caption" tone="secondary">{t('add.preview', { amounts: equalSplit(total, sharing.length).map(formatRupees).join(' · ') })}</AppText> : null}
          <Button testID="btn-save-group-expense" title={t('add.save')} loading={busy} disabled={!title.trim() || !total || !sharing.length || !isIsoDate(date)}
            onPress={() => { run(() => api.post(`${base}/expenses`, { idempotencyKey: uuidv4(), categoryId: category, title: title.trim(), total, expenseDate: date, split: { method: 'EQUAL', participants: ids.filter((x) => sharing.includes(x)) }, payers: [{ memberId: payer, amount: total }] }), t('add.saved', { title: title.trim(), amount: formatRupees(total ?? 0) })).catch(() => undefined); }} />
          <Button kind="ghost" title={t('common.cancel')} onPress={() => setPanel('none')} />
        </Card>
      ) : null}

      {panel === 'payment' ? (
        <Card>
          <AppText variant="heading">{t('pay.recordPayment')}</AppText>
          <AppText variant="label" tone="secondary">{t('pay.to')}</AppText>
          <Chips testID="group-pay-to" label={t('pay.to')} options={ids.filter((x) => x !== meId).map((id) => ({ value: id, label: members.nameOf(id) }))} selected={toId ? [toId] : []} onToggle={setToId} />
          <TextField testID="input-group-pay-amount" label={t('add.amount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" error={amount && total === null ? t('add.needAmount') : null} />
          <Button testID="btn-save-group-payment" title={t('pay.save')} loading={busy} disabled={!toId || !total}
            onPress={() => { run(() => api.post(`${base}/payments`, { idempotencyKey: uuidv4(), fromMemberId: meId, toMemberId: toId, amount: total, paidOn: todayIso(), method: 'UPI' }), t('pay.recordedPending')).catch(() => undefined); }} />
          <Button kind="ghost" title={t('common.cancel')} onPress={() => setPanel('none')} />
        </Card>
      ) : null}

      <Card>
        <AppText variant="heading">{t('groups.expenses')}</AppText>
        {!expenses.data ? <Loading /> : expenses.data.length === 0 ? <Empty text={t('groups.noExpenses')} />
          : expenses.data.map((e, i, arr) => (
            <Row key={e.id} title={e.title} subtitle={`${t(`groups.cat.${e.categoryId}`)} · ${e.expenseDate} · ${t('expenses.paidBy', { names: e.payers.map((p) => members.nameOf(p.memberId).split(' ')[0]).join(', ') })}`}
              value={formatRupees(e.total)} divider={i < arr.length - 1} />
          ))}
      </Card>

      {report.data && report.data.byCategory.length ? (
        <Card>
          <AppText variant="heading">{t('groups.report')}</AppText>
          {report.data.byCategory.map((c, i, arr) => <Row key={c.categoryId} title={t(`groups.cat.${c.categoryId}`)} value={formatRupees(c.total)} divider={i < arr.length - 1} />)}
        </Card>
      ) : null}

      {owner && open ? (
        <Card>
          <AppText variant="heading">{t('groups.manage')}</AppText>
          {others.length ? (
            <>
              <Chips multi label={t('groups.addPeople')} options={others.map((m) => ({ value: m.id, label: m.displayName }))} selected={adding}
                onToggle={(v) => setAdding(adding.includes(v) ? adding.filter((x) => x !== v) : [...adding, v])} />
              <Button kind="secondary" title={t('groups.addPeople')} disabled={!adding.length || busy}
                onPress={() => { run(async () => { for (const id of adding) await api.post(`${base}/members`, { memberId: id }); }, t('groups.added')).catch(() => undefined); }} />
            </>
          ) : null}
          <AppText variant="caption" tone="secondary">{settled ? t('groups.canClose') : t('groups.cannotClose')}</AppText>
          <Button testID="btn-close-group" kind="danger" title={t('groups.close')} disabled={!settled || busy} onPress={() => { run(() => api.post(`${base}/close`, {}), t('groups.closedNote')).catch(() => undefined); }} />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ actions: { gap: spacing.sm } });
