import React, { useState } from 'react';
import { AppText } from '../components/AppText';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Chips } from '../components/Chips';
import { MonthSelector } from '../components/MonthSelector';
import { Row } from '../components/Row';
import { Screen } from '../components/Screen';
import { Segmented } from '../components/Segmented';
import { Empty, ErrorState, Loading } from '../components/States';
import { TextField } from '../components/TextField';
import { errorKey, useApi, useClient } from '../hooks/useApi';
import { useMembers } from '../hooks/useReference';
import { useTranslation } from '../localization';
import { useAppSelector } from '../store';
import { RENTOMOJO_CATEGORIES, type RentomojoCategory, type RentomojoItemDto, type RentomojoMonthDto } from '../types/api';
import { currentYearMonth, formatMonth, isIsoDate, shiftMonth, todayIso } from '../utils/date';
import { formatRupees, parseRupees } from '../utils/money';

/** Icon stored with each item; the host requires one from its fixed list. */
const ICON_FOR: Record<RentomojoCategory, string> = { FURNITURE: 'sofa', APPLIANCE: 'zap', ELECTRONICS: 'wifi', OTHER: 'receipt' };

type Panel = { kind: 'add' } | { kind: 'price' | 'return'; item: RentomojoItemDto } | null;

/**
 * Rentomojo rentals: items, price changes, returns and the monthly bill. Same rules as the web app:
 * only admins change anything, and a confirmed month never changes.
 */
export function RentomojoScreen() {
  const { t } = useTranslation();
  const api = useClient();
  const me = useAppSelector((s) => s.auth.me!.member);
  const isAdmin = me.role === 'ADMIN';
  const members = useMembers();
  const items = useApi<RentomojoItemDto[]>('/rentomojo/items');
  const thisMonth = currentYearMonth();
  const [ym, setYm] = useState(thisMonth);
  const month = useApi<RentomojoMonthDto>(`/rentomojo/months/${ym}`);
  const [tab, setTab] = useState<'ACTIVE' | 'RETURNED'>('ACTIVE');
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  // Panel form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState<RentomojoCategory>('FURNITURE');
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('');
  const [date, setDate] = useState(todayIso());
  const [orderRef, setOrderRef] = useState('');
  // Month confirm fields
  const [payer, setPayer] = useState('');
  const [due, setDue] = useState('');

  const fail = (e: unknown) => setMsg({ tone: 'error', text: t(errorKey(e), { defaultValue: errorKey(e) }) });
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ tone: 'info', text: ok }); setPanel(null); items.reload(); month.reload(); }
    catch (err) { fail(err); } finally { setBusy(false); }
  };
  const open = (p: Panel) => {
    setPanel(p); setMsg(null); setRent(''); setDeposit(''); setDate(todayIso()); setName(''); setOrderRef('');
  };

  const rentPaise = parseRupees(rent);
  const depositPaise = deposit ? parseRupees(deposit) : 0;
  const list = (items.data ?? []).filter((i) => i.status === tab);
  const e = month.data?.expense ?? null;
  const adjustment = e ? e.total - month.data!.lines.reduce((a, l) => a + l.amount, 0) : 0;

  return (
    <Screen testID="screen-rentomojo">
      <AppText variant="title">{t('rm.title')}</AppText>
      {msg ? <Banner testID="rm-message" tone={msg.tone} text={msg.text} /> : null}

      <Card>
        <AppText variant="heading">{t('rm.monthBill')}</AppText>
        <MonthSelector value={ym} onChange={setYm} max={thisMonth} />
        <AppText tone="secondary">{t('rm.covers', { month: formatMonth(shiftMonth(ym, 1)) })}</AppText>
        {month.error && !month.data ? <ErrorState message={month.error} onRetry={month.reload} />
          : !month.data ? <Loading />
          : (
            <>
              {month.data.lines.map((l) => (
                <Row key={l.itemId} title={l.itemName} subtitle={t('rm.days', { days: l.days })} value={formatRupees(l.amount)} />
              ))}
              {e && adjustment !== 0 ? <Row title={t('rm.adjustment')} value={formatRupees(adjustment)} /> : null}
              {!e ? (
                <>
                  <AppText tone="secondary">{t('rm.noBill')}</AppText>
                  {isAdmin ? <Button testID="btn-rm-generate" title={t('rm.generate')} loading={busy}
                    onPress={() => { run(() => api.post(`/rentomojo/months/${ym}/generate`), t('rm.generated')).catch(() => undefined); }} /> : null}
                </>
              ) : (
                <>
                  <Row testID="rm-bill" title={t('rm.total')} value={formatRupees(e.total)} note={t(e.status === 'CONFIRMED' ? 'rm.confirmed' : 'rm.draft')} divider={false} />
                  {e.status === 'DRAFT' && isAdmin ? (
                    <>
                      <AppText variant="label" tone="secondary">{t('add.paidBy')}</AppText>
                      <Chips testID="rm-payer" label={t('add.paidBy')} options={[{ value: '', label: t('expenses.notPaid') }, ...members.active.map((m) => ({ value: m.id, label: m.displayName }))]} selected={[payer]} onToggle={setPayer} />
                      <TextField testID="input-rm-due" label={t('add.dueDate')} value={due} onChangeText={setDue} placeholder="YYYY-MM-DD" autoCapitalize="none"
                        error={due && !isIsoDate(due) ? t('add.badDate') : null} />
                      <Button testID="btn-rm-confirm" title={t('rm.confirm')} loading={busy} disabled={!!due && !isIsoDate(due)}
                        onPress={() => { run(() => api.post(`/rentomojo/months/${ym}/confirm`, { version: e.version, ...(payer ? { payerMemberId: payer } : {}), ...(due ? { dueDate: due } : {}) }), t('rm.confirmedMsg')).catch(() => undefined); }} />
                    </>
                  ) : null}
                </>
              )}
            </>
          )}
      </Card>

      <Segmented testID="rm-tab" label={t('rm.items')} value={tab} onChange={setTab}
        options={[{ value: 'ACTIVE', label: t('rm.active') }, { value: 'RETURNED', label: t('rm.returned') }]} />

      <Card>
        {items.error && !items.data ? <ErrorState message={items.error} onRetry={items.reload} />
          : !items.data ? <Loading />
          : list.length === 0 ? <Empty text={t(tab === 'ACTIVE' ? 'rm.noActive' : 'rm.noReturned')} />
          : list.map((i, idx) => (
            <Row key={i.id} testID={`rm-item-${i.id}`} title={i.name}
              subtitle={`${t(`rm.cat.${i.category}`)} · ${t('rm.since', { date: i.startDate })}${i.endDate ? ` · ${t('rm.returnedOn', { date: i.endDate })}` : ''}${i.deposit ? ` · ${t('rm.deposit')} ${formatRupees(i.deposit)}` : ''}`}
              value={formatRupees(i.currentRent)} note={t('rm.perMonth')} divider={idx < list.length - 1}
              end={isAdmin && i.status === 'ACTIVE' ? (
                <>
                  <Button kind="ghost" title={t('rm.changePrice')} onPress={() => open({ kind: 'price', item: i })} />
                  <Button kind="ghost" title={t('rm.markReturned')} onPress={() => open({ kind: 'return', item: i })} />
                </>
              ) : undefined} />
          ))}
      </Card>

      {isAdmin && !panel ? <Button testID="btn-rm-add" kind="secondary" title={t('rm.addItem')} onPress={() => open({ kind: 'add' })} /> : null}

      {panel?.kind === 'add' ? (
        <Card>
          <AppText variant="heading">{t('rm.addItem')}</AppText>
          <TextField testID="input-rm-name" label={t('rm.name')} value={name} onChangeText={setName} maxLength={80} />
          <Chips testID="rm-cat" label={t('rm.category')} options={RENTOMOJO_CATEGORIES.map((c) => ({ value: c, label: t(`rm.cat.${c}`) }))}
            selected={[category]} onToggle={(v) => setCategory(v as RentomojoCategory)} />
          <TextField testID="input-rm-rent" label={t('rm.monthlyRent')} value={rent} onChangeText={setRent} keyboardType="decimal-pad" placeholder="0.00"
            error={rent && rentPaise === null ? t('add.needAmount') : null} />
          <TextField testID="input-rm-deposit" label={t('rm.depositOptional')} value={deposit} onChangeText={setDeposit} keyboardType="decimal-pad" placeholder="0.00"
            error={deposit && depositPaise === null ? t('add.needAmount') : null} />
          <TextField testID="input-rm-start" label={t('rm.startDate')} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none"
            error={date && !isIsoDate(date) ? t('add.badDate') : null} />
          <TextField label={t('rm.orderRef')} value={orderRef} onChangeText={setOrderRef} maxLength={80} autoCapitalize="none" />
          <Button testID="btn-rm-save-item" title={t('rm.save')} loading={busy}
            disabled={!name.trim() || rentPaise === null || depositPaise === null || !isIsoDate(date)}
            onPress={() => { run(() => api.post('/rentomojo/items', {
              name: name.trim(), category, icon: ICON_FOR[category], monthlyRent: rentPaise, deposit: depositPaise ?? 0,
              startDate: date, roomId: null, memberIds: [], ...(orderRef.trim() ? { orderRef: orderRef.trim() } : {}),
            }), t('rm.added')).catch(() => undefined); }} />
          <Button kind="ghost" title={t('common.cancel')} onPress={() => setPanel(null)} />
        </Card>
      ) : null}

      {panel?.kind === 'price' ? (
        <Card>
          <AppText variant="heading">{t('rm.changePriceFor', { name: panel.item.name })}</AppText>
          <AppText tone="secondary">{t('rm.priceNote')}</AppText>
          <TextField testID="input-rm-new-rent" label={t('rm.monthlyRent')} value={rent} onChangeText={setRent} keyboardType="decimal-pad" placeholder="0.00"
            error={rent && rentPaise === null ? t('add.needAmount') : null} />
          <TextField testID="input-rm-from" label={t('rm.effectiveFrom')} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none"
            error={date && !isIsoDate(date) ? t('add.badDate') : null} />
          <Button title={t('rm.save')} loading={busy} disabled={rentPaise === null || !isIsoDate(date)}
            onPress={() => { run(() => api.post(`/rentomojo/items/${panel.item.id}/price`, { monthlyRent: rentPaise, effectiveFrom: date }), t('rm.priceSaved')).catch(() => undefined); }} />
          <Button kind="ghost" title={t('common.cancel')} onPress={() => setPanel(null)} />
        </Card>
      ) : null}

      {panel?.kind === 'return' ? (
        <Card>
          <AppText variant="heading">{t('rm.returnItem', { name: panel.item.name })}</AppText>
          <TextField testID="input-rm-end" label={t('rm.returnDate')} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none"
            error={date && !isIsoDate(date) ? t('add.badDate') : null} />
          <Button kind="danger" title={t('rm.markReturned')} loading={busy} disabled={!isIsoDate(date)}
            onPress={() => { run(() => api.post(`/rentomojo/items/${panel.item.id}/return`, { version: panel.item.version, endDate: date }), t('rm.returnedMsg')).catch(() => undefined); }} />
          <Button kind="ghost" title={t('common.cancel')} onPress={() => setPanel(null)} />
        </Card>
      ) : null}
    </Screen>
  );
}
