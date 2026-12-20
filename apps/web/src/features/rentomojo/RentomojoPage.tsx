import { formatRupees } from '@flatmate/financial-engine';
import { RENTOMOJO_CATEGORIES, type CategoryIcon, type MemberDto, type RentomojoItemDto, type RentomojoMonthDto, type RoomDto } from '@flatmate/shared';
import { CalendarClock, Check, PackageCheck, Plus, RefreshCw, Sofa, Sparkles, Tag } from 'lucide-react';
import { useState } from 'react';
import { ReusableModal } from '../../components/Dialogs';
import { ExpenseCategoryIcon } from '../../components/ExpenseCategoryIcon';
import { FormField } from '../../components/Inputs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MoneyInput, toPaise } from '../../components/MoneyInput';
import { MonthlySelector } from '../../components/MonthlySelector';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { SummaryCard } from '../../components/SummaryCard';
import { useApi } from '../../hooks/useApi';
import { useMembers } from '../../hooks/useReference';
import { api, errorMessage } from '../../services/api';
import { useAuth, useIsAdmin } from '../../store/authStore';
import { toast } from '../../store/toastStore';
import { formatDate, todayIso } from '../../utils/date';
import { currentYearMonth, formatMonth, shiftMonth } from '../../utils/month';

const ITEM_ICONS: CategoryIcon[] = ['sofa', 'armchair', 'bed-double', 'utensils', 'zap', 'wifi', 'house', 'receipt'];
const CAT_LABEL: Record<(typeof RENTOMOJO_CATEGORIES)[number], string> = { FURNITURE: 'Furniture', APPLIANCE: 'Appliance', ELECTRONICS: 'Electronics', OTHER: 'Other' };

export default function RentomojoPage() {
  const items = useApi<RentomojoItemDto[]>('/rentomojo/items');
  const rooms = useApi<RoomDto[]>('/rooms');
  const members = useMembers();
  const isAdmin = useIsAdmin();
  const [tab, setTab] = useState<'ACTIVE' | 'RETURNED'>('ACTIVE');
  const [dialog, setDialog] = useState<{ kind: 'add' } | { kind: 'price' | 'return'; item: RentomojoItemDto } | null>(null);
  const list = (items.data ?? []).filter((i) => i.status === tab);
  const active = (items.data ?? []).filter((i) => i.status === 'ACTIVE');
  const monthly = active.reduce((a, i) => a + i.currentRent, 0);
  const deposits = active.reduce((a, i) => a + i.deposit, 0);
  const roomName = (id: string | null) => (id ? rooms.data?.find((r) => r.id === id)?.name ?? 'Room' : 'Common area');
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.displayName ?? 'Unknown';

  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Rentomojo Inventory</h2><p className="page-sub">Rented furniture and appliances. The monthly bill is built from the items below.</p></div>
        {isAdmin && <button className="btn btn-primary" onClick={() => setDialog({ kind: 'add' })}><Plus size={16} />Add item</button>}
      </div>

      <div className="grid grid-4">
        <SummaryCard label="Monthly rental" value={formatRupees(monthly)} hint="Active items, current prices" icon={Sofa} />
        <SummaryCard label="Active items" value={String(active.length)} icon={PackageCheck} />
        <SummaryCard label="Deposits held" value={formatRupees(deposits)} hint="Refundable on return" icon={Tag} />
        <SummaryCard label="Returned" value={String((items.data ?? []).length - active.length)} hint="Kept for history" icon={CalendarClock} />
      </div>

      <section className="card">
        <div className="card-head" style={{ paddingBottom: 0, borderBottom: 0 }}>
          <div className="tabs" role="tablist" style={{ marginBottom: 0, borderBottom: 0 }}>
            {(['ACTIVE', 'RETURNED'] as const).map((t) => <button key={t} role="tab" className="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t === 'ACTIVE' ? 'Active' : 'Returned'}</button>)}
          </div>
        </div>
        {items.loading && !items.data ? <div className="card-pad"><LoadingSkeleton rows={3} height={40} /></div>
          : items.error ? <ErrorState description={items.error} onRetry={items.reload} />
          : list.length === 0 ? <EmptyState icon={Sofa} title={tab === 'ACTIVE' ? 'No rented items' : 'Nothing returned yet'} description={tab === 'ACTIVE' && isAdmin ? 'Add each item you rent with its monthly price.' : undefined} />
          : (
            <div className="grid card-pad" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', borderTop: '1px solid var(--c-border)' }}>
              {list.map((i) => (
                <article className="card" key={i.id} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="row gap-3">
                    <ExpenseCategoryIcon icon={i.icon as CategoryIcon} size={40} />
                    <div className="row-main">
                      <div className="row-title">{i.name}</div>
                      <div className="row-sub">{CAT_LABEL[i.category]} · {roomName(i.roomId)}</div>
                    </div>
                  </div>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="num text-lg-num">{formatRupees(i.currentRent)}<span className="row-sub"> /mo</span></span>
                    <span className={`badge ${i.status === 'ACTIVE' ? 'badge-success' : 'badge-neutral'}`}>{i.status === 'ACTIVE' ? 'Active' : 'Returned'}</span>
                  </div>
                  <div className="row-sub">Since {formatDate(i.startDate)}{i.endDate ? ` · ${i.status === 'ACTIVE' ? 'returning' : 'returned'} ${formatDate(i.endDate)}` : ''}{i.deposit ? ` · deposit ${formatRupees(i.deposit)}` : ''}</div>
                  <div className="row-sub">Shared by: {i.memberIds.length === 0 ? 'everyone' : i.memberIds.map((m) => nameOf(m).split(' ')[0]).join(', ')}</div>
                  {i.priceHistory.length > 1 && <div className="row-sub">Price history: {i.priceHistory.map((p) => `${formatRupees(p.monthlyRent)} from ${formatDate(p.effectiveFrom)}`).join(' · ')}</div>}
                  {isAdmin && i.status === 'ACTIVE' && (
                    <div className="row mt-auto">
                      <button className="btn btn-sm" onClick={() => setDialog({ kind: 'price', item: i })}>Change price</button>
                      {!i.endDate && <button className="btn btn-sm" onClick={() => setDialog({ kind: 'return', item: i })}>Mark returned</button>}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
      </section>

      <MonthlyBill members={members.data ?? []} onChanged={items.reload} />

      {dialog?.kind === 'add' && members.data && <AddItemDialog members={members.data} rooms={rooms.data ?? []} onClose={() => setDialog(null)} onDone={items.reload} />}
      {dialog?.kind === 'price' && <PriceDialog item={dialog.item} onClose={() => setDialog(null)} onDone={items.reload} />}
      {dialog?.kind === 'return' && <ReturnDialog item={dialog.item} onClose={() => setDialog(null)} onDone={items.reload} />}
    </div>
  );
}

function MonthlyBill({ members, onChanged }: { members: MemberDto[]; onChanged: () => void }) {
  const me = useAuth((s) => s.me)!;
  const isAdmin = me.member.role === 'ADMIN';
  const [ym, setYm] = useState(currentYearMonth());
  // Paid in advance: this month's bill covers the next month.
  const coversName = formatMonth(shiftMonth(ym, 1));
  const month = useApi<RentomojoMonthDto>(`/rentomojo/months/${ym}`);
  const [payer, setPayer] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? 'Unknown';
  const e = month.data?.expense;
  const adjustment = e ? e.total - month.data!.lines.reduce((a, l) => a + l.amount, 0) : 0;
  const generate = async () => {
    setBusy(true);
    try { const r = await api.post<RentomojoMonthDto>(`/rentomojo/months/${ym}/generate`); toast.success(`Draft bill: ${formatRupees(r.expense?.total ?? 0)}`); month.reload(); onChanged(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  const confirm = async () => {
    if (!e) return;
    setBusy(true);
    try { await api.post(`/rentomojo/months/${ym}/confirm`, { version: e.version, payerMemberId: payer || undefined, dueDate: due || undefined }); toast.success('Rentomojo bill confirmed and split'); month.reload(); }
    catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <section className="card">
      <div className="card-head wrap">
        <div><div className="row"><h3 className="card-title">Monthly bill</h3>{e && <span className={`badge ${e.status === 'CONFIRMED' ? 'badge-success' : 'badge-warning'}`}>{e.status === 'CONFIRMED' ? 'Confirmed' : 'Draft — review'}</span>}</div><p className="row-sub">Paid in advance: {formatMonth(ym)} includes the bill for {coversName}.</p></div>
        <MonthlySelector value={ym} onChange={setYm} />
      </div>
      {month.loading && !month.data ? <div className="card-pad"><LoadingSkeleton rows={3} /></div>
        : month.error ? <ErrorState description={month.error} onRetry={month.reload} />
        : !e ? (
          <EmptyState icon={Sparkles} title={`No bill for ${coversName} yet`} description="Build a draft from the items active that month, check it against your Rentomojo invoice, then confirm."
            action={isAdmin ? <button className="btn btn-primary" disabled={busy} onClick={() => void generate()}><Sparkles size={16} />Build {coversName} bill</button> : undefined} />
        ) : (
          <>
            <table className="table">
              <thead><tr><th>Item</th><th className="right">Days</th><th className="right">Charge</th></tr></thead>
              <tbody>
                {month.data!.lines.map((l) => <tr key={l.itemId}><td data-label="Item">{l.itemName}</td><td data-label="Days" className="right num">{l.days}</td><td data-label="Charge" className="right num">{formatRupees(l.amount)}</td></tr>)}
                {adjustment !== 0 && <tr><td data-label="Item">Adjusted by an admin</td><td /><td data-label="Charge" className="right num">{adjustment < 0 ? '−' : ''}{formatRupees(Math.abs(adjustment))}</td></tr>}
                <tr><td className="fw-600">Total</td><td /><td data-label="Total" className="right num fw-600">{formatRupees(e.total)}</td></tr>
              </tbody>
            </table>
            <div className="card-pad" style={{ borderTop: '1px solid var(--c-border)' }}>
              <div className="chips" style={{ marginBottom: 12 }}>
                {e.shares.map((s) => <span key={s.memberId} className="chip chip-plain" aria-pressed="false"><MemberAvatar name={nameOf(s.memberId)} size={22} />{nameOf(s.memberId).split(' ')[0]} {formatRupees(s.amount)}</span>)}
              </div>
              {e.status === 'CONFIRMED'
                ? <p className="row-sub">{e.payers.length ? `Paid by ${e.payers.map((p) => nameOf(p.memberId)).join(', ')}.` : 'Not paid yet.'} Later price changes don’t alter this bill. An admin can edit it or record the payer in Expenses.</p>
                : isAdmin && (
                  <div className="form-row" style={{ alignItems: 'end' }}>
                    <FormField label="Who paid Rentomojo?">{(p) => <select {...p} className="input" value={payer} onChange={(ev) => setPayer(ev.target.value)}><option value="">Not paid yet</option>{members.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}</select>}</FormField>
                    <FormField label="Due date (optional)" hint={e.dueDate ? `Leave empty for ${formatDate(e.dueDate)}` : undefined}>{(p) => <input {...p} className="input" type="date" value={due} onChange={(ev) => setDue(ev.target.value)} />}</FormField>
                    <button className="btn" disabled={busy} onClick={() => void generate()}><RefreshCw size={15} />Rebuild</button>
                    <button className="btn btn-primary" disabled={busy} onClick={() => void confirm()}><Check size={15} />Confirm bill</button>
                  </div>
                )}
            </div>
          </>
        )}
    </section>
  );
}

function AddItemDialog({ members, rooms, onClose, onDone }: { members: MemberDto[]; rooms: RoomDto[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', category: 'FURNITURE' as (typeof RENTOMOJO_CATEGORIES)[number], icon: 'sofa' as CategoryIcon, rent: '', deposit: '', startDate: todayIso(), orderRef: '', roomId: '', notes: '' });
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rent = toPaise(f.rent);
  const deposit = f.deposit ? toPaise(f.deposit) : 0;
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await api.post('/rentomojo/items', { name: f.name, category: f.category, icon: f.icon, monthlyRent: rent, deposit, startDate: f.startDate, orderRef: f.orderRef || undefined, roomId: f.roomId || null, memberIds, notes: f.notes || undefined });
      toast.success(`${f.name} added`); onDone(); onClose();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <ReusableModal open wide onOpenChange={(o) => !o && onClose()} title="Add rented item"
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !f.name || rent === null || deposit === null} onClick={() => void submit()}>Add item</button></>}>
      <div className="form mt-4">
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="cat-grid" role="radiogroup" aria-label="Icon" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(56px, 1fr))' }}>
          {ITEM_ICONS.map((ic) => <button type="button" key={ic} className="cat-option" role="radio" aria-checked={f.icon === ic} aria-label={ic} onClick={() => setF({ ...f, icon: ic })}><ExpenseCategoryIcon icon={ic} size={28} /></button>)}
        </div>
        <div className="form-row">
          <FormField label="Item name">{(p) => <input {...p} className="input" placeholder="e.g. 3-seater sofa" value={f.name} onChange={set('name')} />}</FormField>
          <FormField label="Category">{(p) => <select {...p} className="input" value={f.category} onChange={set('category')}>{RENTOMOJO_CATEGORIES.map((c) => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}</select>}</FormField>
        </div>
        <div className="form-row">
          <FormField label="Monthly rent (₹)" error={f.rent && rent === null ? 'Enter a valid amount' : undefined}>{(p) => <MoneyInput {...p} value={f.rent} onChange={(v) => setF({ ...f, rent: v })} />}</FormField>
          <FormField label="Security deposit (₹, optional)">{(p) => <MoneyInput {...p} value={f.deposit} onChange={(v) => setF({ ...f, deposit: v })} />}</FormField>
        </div>
        <div className="form-row">
          <FormField label="Rental start date">{(p) => <input {...p} className="input" type="date" value={f.startDate} onChange={set('startDate')} />}</FormField>
          <FormField label="Order / contract ref (optional)">{(p) => <input {...p} className="input" value={f.orderRef} onChange={set('orderRef')} />}</FormField>
        </div>
        <FormField label="Where is it?">{(p) => <select {...p} className="input" value={f.roomId} onChange={set('roomId')}><option value="">Common area</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}</FormField>
        <div className="field">
          <span className="text-sm fw-500">Who pays for it?</span>
          <div className="chips">
            {members.filter((m) => m.active).map((m) => (
              <button type="button" key={m.id} className="chip" aria-pressed={memberIds.includes(m.id)} onClick={() => setMemberIds(memberIds.includes(m.id) ? memberIds.filter((x) => x !== m.id) : [...memberIds, m.id])}>
                <MemberAvatar name={m.displayName} size={24} />{m.displayName}
              </button>
            ))}
          </div>
          <span className="field-hint">{memberIds.length === 0 ? 'Nobody selected: shared equally by everyone.' : `Split equally among ${memberIds.length}.`}</span>
        </div>
      </div>
    </ReusableModal>
  );
}

function PriceDialog({ item, onClose, onDone }: { item: RentomojoItemDto; onClose: () => void; onDone: () => void }) {
  const [rent, setRent] = useState('');
  const [from, setFrom] = useState(`${currentYearMonth()}-01`);
  const [busy, setBusy] = useState(false);
  const paise = toPaise(rent);
  const submit = async () => {
    setBusy(true);
    try { await api.post(`/rentomojo/items/${item.id}/price`, { monthlyRent: paise, effectiveFrom: from }); toast.success(`${item.name}: new price from ${formatDate(from)}`); onDone(); onClose(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title={`Change price — ${item.name}`} description={`Now ${formatRupees(item.currentRent)}/month. Confirmed months keep their old price.`}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || paise === null} onClick={() => void submit()}>Save price</button></>}>
      <div className="form-row mt-4">
        <FormField label="New monthly rent (₹)">{(p) => <MoneyInput {...p} value={rent} onChange={setRent} />}</FormField>
        <FormField label="Effective from">{(p) => <input {...p} className="input" type="date" min={item.startDate} value={from} onChange={(e) => setFrom(e.target.value)} />}</FormField>
      </div>
    </ReusableModal>
  );
}

function ReturnDialog({ item, onClose, onDone }: { item: RentomojoItemDto; onClose: () => void; onDone: () => void }) {
  const [date, setDate] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { await api.post(`/rentomojo/items/${item.id}/return`, { version: item.version, endDate: date }); toast.success(`${item.name} marked returned`); onDone(); onClose(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title={`Return ${item.name}?`} description="It stays in history and on past bills. It won’t be charged after this date."
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={() => void submit()}>Mark returned</button></>}>
      <div className="form mt-4">
        <FormField label="Last rental day">{(p) => <input {...p} className="input" type="date" min={item.startDate} value={date} onChange={(e) => setDate(e.target.value)} />}</FormField>
      </div>
    </ReusableModal>
  );
}
