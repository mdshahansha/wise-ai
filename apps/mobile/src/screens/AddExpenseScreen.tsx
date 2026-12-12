import { useNavigation } from '@react-navigation/native';
import React, { useEffect, useMemo, useState } from 'react';
import { AppText } from '../components/AppText';
import { SyncBanner } from '../components/SyncBanner';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Chips } from '../components/Chips';
import { Screen } from '../components/Screen';
import { Segmented } from '../components/Segmented';
import { ErrorState, Loading } from '../components/States';
import { TextField } from '../components/TextField';
import { errorKey } from '../hooks/useApi';
import { submitOrQueue } from '../offline/syncEngine';
import { haptics } from '../feedback/haptics';
import { useCategories, useMembers } from '../hooks/useReference';
import { useTranslation } from '../localization';
import { useAppSelector } from '../store';
import type { CreateExpenseRequest, ExpenseDto } from '../types/api';
import { isIsoDate, todayIso } from '../utils/date';
import { uuidv4 } from '../utils/id';
import { equalSplit, formatRupees, parseRupees } from '../utils/money';

type Kind = 'SHARED' | 'EXTRA';

/**
 * Add a shared bill or extra expense with an equal split. Same request and rules as the web form;
 * the host recomputes the split, so the preview here is only a preview.
 */
export function AddExpenseScreen() {
  const { t } = useTranslation();
  const nav = useNavigation();
  const meId = useAppSelector((s) => s.auth.me!.member.id);
  const members = useMembers();
  const categories = useCategories();

  const [kind, setKind] = useState<Kind>('SHARED');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [due, setDue] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [payerId, setPayerId] = useState(meId);
  const [participants, setParticipants] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // One key per form fill: a retried submit after a timeout cannot create the expense twice.
  const [idempotencyKey, setKey] = useState(uuidv4);

  const active = members.active;
  useEffect(() => { if (participants.length === 0 && active.length) setParticipants(active.map((m) => m.id)); }, [active, participants.length]);

  const cats = useMemo(() => (categories.data ?? []).filter((c) => !c.archived && (kind === 'EXTRA' ? c.kind === 'EXTRA' : c.kind === 'BILL' || c.kind === 'EXTRA')), [categories.data, kind]);
  useEffect(() => { if (categoryId && !cats.some((c) => c.id === categoryId)) setCategoryId(null); }, [cats, categoryId]);

  const total = parseRupees(amount);
  const ordered = active.filter((m) => participants.includes(m.id));
  const preview = total && ordered.length ? equalSplit(total, ordered.length) : [];

  const problems = [
    !title.trim() && 'add.needTitle',
    (!total || total <= 0) && 'add.needAmount',
    !categoryId && 'add.needCategory',
    !isIsoDate(date) && 'add.badDate',
    due && !isIsoDate(due) && 'add.badDueDate',
    ordered.length === 0 && 'add.needParticipants',
  ].filter(Boolean) as string[];

  const reset = () => { setTitle(''); setAmount(''); setDue(''); setKey(uuidv4()); setError(null); };

  const submit = async () => {
    if (problems.length || !total || !categoryId) return;
    setBusy(true); setError(null); setSaved(null);
    const body: CreateExpenseRequest = {
      idempotencyKey, source: kind, categoryId, title: title.trim(), total, expenseDate: date,
      ...(kind === 'SHARED' && due ? { dueDate: due } : {}),
      split: { method: 'EQUAL', participants: ordered.map((m) => m.id) },
      payers: [{ memberId: payerId, amount: total }],
    };
    try {
      const r = await submitOrQueue<ExpenseDto>('/expenses', body, `${t('tabs.expenses')}: ${body.title}`);
      haptics.success();
      if (r.queued) {
        // Saved on this phone only; it is sent when the host is reachable again.
        setSaved(t('add.queued', { title: body.title, amount: formatRupees(body.total) }));
        reset();
      } else {
        setSaved(t('add.saved', { title: r.data.title, amount: formatRupees(r.data.total) }));
        reset();
        nav.navigate('Expenses' as never);
      }
    } catch (e) {
      haptics.error();
      setError(errorKey(e));
    } finally {
      setBusy(false);
    }
  };

  if ((members.error && !members.data) || (categories.error && !categories.data)) {
    return <Screen testID="screen-add"><ErrorState message={members.error ?? categories.error ?? 'errors.unknown'} onRetry={() => { members.reload(); categories.reload(); }} /></Screen>;
  }
  if (!members.data || !categories.data) return <Screen testID="screen-add"><Loading /></Screen>;

  return (
    <Screen testID="screen-add">
      <AppText variant="title">{t('add.title')}</AppText>
      <SyncBanner />
      {saved ? <Banner tone="info" text={saved} testID="add-saved" /> : null}
      <Segmented<Kind> testID="add-kind" label={t('add.kind')} value={kind} onChange={setKind}
        options={[{ value: 'SHARED', label: t('add.sharedBill') }, { value: 'EXTRA', label: t('add.extra') }]} />

      <Card>
        <TextField testID="input-title" label={t('add.titleLabel')} value={title} onChangeText={setTitle} maxLength={80}
          placeholder={kind === 'EXTRA' ? t('add.titleExtraHint') : t('add.titleBillHint')} />
        <TextField testID="input-amount" label={t('add.amount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00"
          error={amount && total === null ? t('add.needAmount') : null} />
        <TextField testID="input-date" label={t('add.date')} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none"
          error={date && !isIsoDate(date) ? t('add.badDate') : null} />
        {kind === 'SHARED' ? (
          <TextField testID="input-due" label={t('add.dueDate')} value={due} onChangeText={setDue} placeholder="YYYY-MM-DD" autoCapitalize="none"
            error={due && !isIsoDate(due) ? t('add.badDueDate') : null} />
        ) : null}
      </Card>

      <Card>
        <AppText variant="heading">{t('add.category')}</AppText>
        <Chips testID="cat" label={t('add.category')} options={cats.map((c) => ({ value: c.id, label: c.name }))}
          selected={categoryId ? [categoryId] : []} onToggle={setCategoryId} />
      </Card>

      <Card>
        <AppText variant="heading">{t('add.paidBy')}</AppText>
        <Chips testID="payer" label={t('add.paidBy')} options={active.map((m) => ({ value: m.id, label: m.displayName }))} selected={[payerId]} onToggle={setPayerId} />
        <AppText variant="heading">{t('add.splitBetween')}</AppText>
        <Chips testID="part" multi label={t('add.splitBetween')} options={active.map((m) => ({ value: m.id, label: m.displayName }))}
          selected={participants} onToggle={(id) => setParticipants((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} />
        {preview.length ? (
          <AppText variant="caption" tone="secondary">
            {t('add.preview', { amounts: ordered.map((m, i) => `${m.displayName.split(' ')[0]} ${formatRupees(preview[i]!)}`).join(' · ') })}
          </AppText>
        ) : null}
      </Card>

      {error ? <Banner testID="add-error" text={t(error, { defaultValue: error })} /> : null}
      <Button testID="btn-save-expense" title={t('add.save')} onPress={() => { submit().catch(() => undefined); }} loading={busy} disabled={problems.length > 0} />
    </Screen>
  );
}
