import { formatRupees } from '@flatmate/financial-engine';
import {
  PAYMENT_METHODS, type CategoryIcon, type GroupActivityDto, type GroupCategory, type GroupDto, type GroupExpenseDto, type GroupReportDto,
  type MemberDto, type PaymentDto, type PaymentMethod,
} from '@flatmate/shared';
import { ArrowLeft, Download, Lock, Pencil, Plus, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ConfirmDialog, ReusableModal } from '../../components/Dialogs';
import { ExpenseCategoryIcon } from '../../components/ExpenseCategoryIcon';
import { FormField } from '../../components/Inputs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MoneyInput, toPaise } from '../../components/MoneyInput';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { ReceivedButtons, WaitingPayments } from '../../components/WaitingPayments';
import { useApi } from '../../hooks/useApi';
import { useMembers } from '../../hooks/useReference';
import { api, errorMessage } from '../../services/api';
import { useAuth } from '../../store/authStore';
import { toast } from '../../store/toastStore';
import { formatDate, todayIso } from '../../utils/date';
import { newKey } from '../../utils/status';
import { ExpenseForm, type ExpenseFormValue } from '../expenses/ExpenseForm';
import { PaymentDialog } from '../payments/PaymentDialog';
import { CATEGORY, GROUP_FORM_CATEGORIES, KIND_LABEL } from './groupText';

type Tab = 'overview' | 'expenses' | 'payments' | 'report' | 'activity';
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' }, { id: 'expenses', label: 'Expenses' }, { id: 'payments', label: 'Payments' }, { id: 'report', label: 'Report' }, { id: 'activity', label: 'Activity' },
];
const METHOD_LABEL: Record<PaymentMethod, string> = { UPI: 'UPI', CASH: 'Cash', BANK_TRANSFER: 'Bank transfer', CARD: 'Card', OTHER: 'Other' };
const STATUS_LABEL = { PENDING_VERIFICATION: 'Waiting for approval', VERIFIED: 'Confirmed', REJECTED: 'Not received' } as const;
const ACTION_LABEL: Record<string, string> = {
  create: 'created the group', rename: 'renamed the group', add_member: 'added a member', remove_member: 'removed a member', close: 'closed the group',
  add_expense: 'added an expense', edit_expense: 'edited an expense', void_expense: 'voided an expense', record_payment: 'recorded a payment',
  approve_payment: 'confirmed a payment', reject_payment: 'said a payment has not arrived', cancel_payment: 'cancelled a payment', owner_changed: 'now manages the group',
};

/** One group: its own dashboard, expenses, payments, report and activity. Nothing here touches the flat's money. */
export default function GroupPage() {
  const { id = '' } = useParams();
  const me = useAuth((s) => s.me)!.member;
  const group = useApi<GroupDto>(`/groups/${id}`);
  const flatmates = useMembers();
  const [tab, setTab] = useState<Tab>('overview');
  const [search, setSearch] = useSearchParams();
  const opened = search.get('payment');
  const [tick, setTick] = useState(0);
  const g = group.data;
  const nameOf = (mid: string) => flatmates.data?.find((m) => m.id === mid)?.displayName ?? 'Former member';
  const people: MemberDto[] = useMemo(() => (g && flatmates.data ? g.members.map((m) => flatmates.data!.find((f) => f.id === m.memberId)).filter((m): m is MemberDto => !!m) : []), [g, flatmates.data]);
  const refresh = () => { group.reload(); setTick((t) => t + 1); };

  if (group.error && !g) return <div className="stack"><Back /><div className="card"><ErrorState description={group.error} onRetry={group.reload} /></div></div>;
  if (!g) return <div className="stack"><Back /><div className="card card-pad"><LoadingSkeleton rows={4} /></div></div>;
  const open = g.status === 'OPEN';
  const owner = g.ownerId === me.id;
  const mine = g.members.find((m) => m.memberId === me.id)?.net ?? 0;
  const base = `/groups/${g.id}`;

  return (
    <div className="stack">
      <Back />
      <div className="page-head">
        <div>
          <h2 className="page-title">{g.name}</h2>
          <p className="page-sub">{KIND_LABEL[g.kind]} · {g.members.length} people · managed by {owner ? 'you' : nameOf(g.ownerId)}{open ? '' : ` · closed ${formatDate((g.closedAt ?? '').slice(0, 10))}`}</p>
        </div>
      </div>
      {!open && <div className="notice"><Lock size={15} />This group is closed. Everything stays visible to its members, but nothing can change.</div>}

      <div className="tabs" role="tablist" aria-label="Group sections">
        {TABS.map((t) => <button key={t.id} role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </div>

      {tab === 'overview' && (
        <>
          <section className="hero" aria-label="Group at a glance">
            <div className="hero-label">Spent together</div>
            <div className="hero-value">{formatRupees(g.total)}</div>
            <div className="hero-sub">{g.expenseCount} expense{g.expenseCount === 1 ? '' : 's'} · {mine === 0 ? 'you’re even' : mine < 0 ? `you owe ${formatRupees(-mine)}` : `you’re owed ${formatRupees(mine)}`}</div>
          </section>
          <WaitingPayments waiting={g.waiting} meId={me.id} nameOf={nameOf} onChanged={refresh} basePath={`${base}/payments`} />
          <Balances g={g} nameOf={nameOf} meId={me.id} />
          {owner && <Manage g={g} flatmates={(flatmates.data ?? []).filter((m) => m.active)} nameOf={nameOf} onChanged={refresh} />}
        </>
      )}
      {tab === 'expenses' && <Expenses key={tick} g={g} people={people} meId={me.id} nameOf={nameOf} onChanged={refresh} />}
      {tab === 'payments' && <Payments key={tick} g={g} meId={me.id} nameOf={nameOf} onChanged={refresh} />}
      {tab === 'report' && <Report key={tick} g={g} nameOf={nameOf} />}
      {tab === 'activity' && <Activity key={tick} g={g} nameOf={nameOf} />}

      {opened && <PaymentDialog key={opened} id={opened} meId={me.id} nameOf={nameOf} basePath={`${base}/payments`} onClose={() => setSearch({}, { replace: true })} onChanged={refresh} />}
    </div>
  );
}

const Back = () => <Link to="/groups" className="btn btn-ghost btn-sm back-link"><ArrowLeft size={15} />All groups</Link>;

function Balances({ g, nameOf, meId }: { g: GroupDto; nameOf: (id: string) => string; meId: string }) {
  return (
    <section className="card">
      <div className="card-head"><h3 className="card-title">Balances</h3><span className="row-sub">This group only</span></div>
      <ul className="list">
        {g.members.map((m) => (
          <li className="list-row" key={m.memberId}>
            <MemberAvatar name={nameOf(m.memberId)} />
            <div className="row-main"><div className="row-title">{nameOf(m.memberId)}{m.memberId === meId && <span className="muted"> (you)</span>}{m.memberId === g.ownerId && <span className="badge badge-neutral ml-2">Manages</span>}</div></div>
            <div className="row-end">
              <span className="num fw-600" style={{ color: m.net < 0 ? 'var(--c-error)' : m.net > 0 ? 'var(--c-success)' : undefined }}>{m.net === 0 ? 'Even' : formatRupees(Math.abs(m.net))}</span>
              <span className="row-sub">{m.net < 0 ? 'owes' : m.net > 0 ? 'is owed' : ''}{m.pendingVerification > 0 ? ` · ${formatRupees(m.pendingVerification)} awaiting` : ''}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Manage({ g, flatmates, nameOf, onChanged }: { g: GroupDto; flatmates: MemberDto[]; nameOf: (id: string) => string; onChanged: () => void }) {
  const [adding, setAdding] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const outside = flatmates.filter((m) => !g.members.some((x) => x.memberId === m.id));
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(errorMessage(e)); } onChanged(); };
  const settled = g.members.every((m) => m.net === 0) && g.waiting.length === 0;
  if (g.status === 'CLOSED') return null;
  return (
    <section className="card">
      <div className="card-head"><h3 className="card-title">Manage group</h3><span className="row-sub">Only you can change these</span></div>
      <ul className="list">
        {g.members.filter((m) => m.memberId !== g.ownerId).map((m) => (
          <li className="list-row" key={m.memberId}>
            <MemberAvatar name={nameOf(m.memberId)} size={28} /><div className="row-main"><div className="row-title">{nameOf(m.memberId)}</div></div>
            <button className="btn btn-sm btn-ghost" title="Remove" aria-label={`Remove ${nameOf(m.memberId)}`} onClick={() => void run(() => api.del(`/groups/${g.id}/members/${m.memberId}`), `${nameOf(m.memberId)} removed`)}><UserMinus size={15} /></button>
          </li>
        ))}
      </ul>
      <div className="card-pad stack gap-3">
        <span className="row-sub">People with expenses or payments in the group can’t be removed.</span>
        {outside.length > 0 && (
          <div className="row wrap">
            <select className="input" aria-label="Flatmate to add" value={adding} onChange={(e) => setAdding(e.target.value)} style={{ maxWidth: 260 }}>
              <option value="">Add a flatmate…</option>{outside.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>
            <button className="btn btn-sm" disabled={!adding} onClick={() => void run(() => api.post(`/groups/${g.id}/members`, { memberId: adding }), `${nameOf(adding)} added`).then(() => setAdding(''))}><UserPlus size={15} />Add</button>
          </div>
        )}
        <div className="row wrap">
          <button className="btn btn-sm" onClick={() => setRenaming(g.name)}><Pencil size={14} />Rename</button>
          <button className="btn btn-sm" disabled={!settled} title={settled ? undefined : 'Everyone must be even and no payment may be waiting'} onClick={() => setClosing(true)}><Lock size={14} />Close group</button>
          {!settled && <span className="row-sub">You can close it once everyone is even and nothing is waiting.</span>}
        </div>
      </div>
      {renaming !== null && (
        <ReusableModal open onOpenChange={(o) => !o && setRenaming(null)} title="Rename group"
          footer={<><button className="btn" onClick={() => setRenaming(null)}>Cancel</button><button className="btn btn-primary" disabled={!renaming.trim()} onClick={() => void run(() => api.patch(`/groups/${g.id}`, { version: g.version, name: renaming.trim() }), 'Renamed').then(() => setRenaming(null))}>Save</button></>}>
          <div className="form mt-4"><FormField label="Name">{(p) => <input {...p} className="input" maxLength={80} value={renaming} onChange={(e) => setRenaming(e.target.value)} />}</FormField></div>
        </ReusableModal>
      )}
      <ConfirmDialog open={closing} onOpenChange={setClosing} title={`Close ${g.name}?`} description="Members can still see everything, but nobody can add or change anything. This cannot be undone."
        confirmLabel="Close group" onConfirm={() => void run(() => api.post(`/groups/${g.id}/close`), 'Group closed')} />
    </section>
  );
}

function Expenses({ g, people, meId, nameOf, onChanged }: { g: GroupDto; people: MemberDto[]; meId: string; nameOf: (id: string) => string; onChanged: () => void }) {
  const list = useApi<GroupExpenseDto[]>(`/groups/${g.id}/expenses`);
  const [form, setForm] = useState<GroupExpenseDto | 'new' | null>(null);
  const [voiding, setVoiding] = useState<GroupExpenseDto | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const open = g.status === 'OPEN';
  const canChange = (e: GroupExpenseDto) => open && (e.createdBy === meId || g.ownerId === meId);
  const save = async (v: ExpenseFormValue) => {
    setBusy(true);
    try {
      if (form === 'new') await api.post(`/groups/${g.id}/expenses`, { idempotencyKey: newKey(), ...v });
      else if (form) await api.put(`/groups/${g.id}/expenses/${form.id}`, { ...v, version: form.version });
      toast.success(`${v.title} saved`); setForm(null); list.reload(); onChanged();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const doVoid = async () => {
    if (!voiding) return;
    try { await api.post(`/groups/${g.id}/expenses/${voiding.id}/void`, { version: voiding.version, reason }); toast.success('Expense voided'); setVoiding(null); setReason(''); list.reload(); onChanged(); }
    catch (e) { toast.error(errorMessage(e)); }
  };
  return (
    <section className="card">
      <div className="card-head"><h3 className="card-title">Expenses</h3>{open && <button className="btn btn-sm btn-primary" disabled={!people.length} onClick={() => setForm('new')}><Plus size={14} />Add expense</button>}</div>
      {list.error && !list.data ? <ErrorState description={list.error} onRetry={list.reload} />
        : !list.data ? <div className="card-pad"><LoadingSkeleton rows={3} /></div>
        : list.data.length === 0 ? <EmptyState icon={undefined} title="No expenses yet" description="Add tickets, food, stay or travel. Split it however you like." />
        : (
          <ul className="list">
            {list.data.map((e) => {
              const share = e.shares.find((s) => s.memberId === meId);
              return (
                <li className="list-row" key={e.id}>
                  <ExpenseCategoryIcon icon={CATEGORY[e.categoryId].icon} label={CATEGORY[e.categoryId].name} />
                  <div className="row-main">
                    <div className="row-title">{e.title}</div>
                    <div className="row-sub">Paid by {e.payers.map((p) => nameOf(p.memberId).split(' ')[0]).join(', ')} · {formatDate(e.expenseDate)} · {e.shares.length} people</div>
                  </div>
                  <div className="row-end"><span className="num fw-500">{formatRupees(e.total)}</span><span className="row-sub num">{share ? `You ${formatRupees(share.amount)}` : 'Not included'}</span></div>
                  {canChange(e) && <span className="row"><button className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit ${e.title}`} onClick={() => setForm(e)}><Pencil size={15} /></button><button className="btn btn-ghost btn-icon btn-sm" aria-label={`Void ${e.title}`} onClick={() => setVoiding(e)}><Trash2 size={15} /></button></span>}
                </li>
              );
            })}
          </ul>
        )}
      {form && (
        <ReusableModal open wide onOpenChange={(o) => !o && setForm(null)} title={form === 'new' ? 'Add expense' : `Edit — ${form.title}`}>
          <ExpenseForm members={people} categories={GROUP_FORM_CATEGORIES} kind="EXTRA" meId={meId} busy={busy} submitLabel="Save expense"
            initial={form === 'new' ? undefined : { ...form, periodYm: '', notes: null, billingFrom: null, billingTo: null, dueDate: null, source: 'EXTRA', updatedAt: form.createdAt, shares: form.shares.map((s) => ({ ...s, paid: 0 })) }}
            onSubmit={(v) => void save({ ...v, categoryId: v.categoryId as GroupCategory })} />
        </ReusableModal>
      )}
      {voiding && (
        <ReusableModal open onOpenChange={(o) => !o && setVoiding(null)} title={`Void ${voiding.title}?`} description="It stays in the activity log but no longer counts."
          footer={<><button className="btn" onClick={() => setVoiding(null)}>Cancel</button><button className="btn btn-danger" disabled={!reason.trim()} onClick={() => void doVoid()}>Void expense</button></>}>
          <div className="form mt-4"><FormField label="Why?">{(p) => <input {...p} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}</FormField></div>
        </ReusableModal>
      )}
    </section>
  );
}

function Payments({ g, meId, nameOf, onChanged }: { g: GroupDto; meId: string; nameOf: (id: string) => string; onChanged: () => void }) {
  const list = useApi<PaymentDto[]>(`/groups/${g.id}/payments`);
  const [recording, setRecording] = useState(false);
  const reload = () => { list.reload(); onChanged(); };
  return (
    <section className="card">
      <div className="card-head"><h3 className="card-title">Payments</h3>{g.status === 'OPEN' && <button className="btn btn-sm btn-primary" onClick={() => setRecording(true)}><Plus size={14} />Record payment</button>}</div>
      {list.error && !list.data ? <ErrorState description={list.error} onRetry={list.reload} />
        : !list.data ? <div className="card-pad"><LoadingSkeleton rows={3} /></div>
        : list.data.length === 0 ? <EmptyState title="No payments yet" description="When someone pays another member back, record it here. The receiver confirms it." />
        : (
          <ul className="list">
            {list.data.map((p) => (
              <li className="list-row wrap" key={p.id}>
                <div className="row-main"><div className="row-title">{nameOf(p.fromMemberId)} → {nameOf(p.toMemberId)}</div><div className="row-sub">{formatDate(p.paidOn)} · {METHOD_LABEL[p.method]}</div></div>
                <div className="row-end"><span className="num fw-600">{formatRupees(p.amount)}</span><span className="row-sub">{p.cancelled ? 'Cancelled' : STATUS_LABEL[p.status]}</span></div>
                {p.status === 'PENDING_VERIFICATION' && p.toMemberId === meId && <ReceivedButtons payment={p} from={nameOf(p.fromMemberId)} basePath={`/groups/${g.id}/payments`} onDone={reload} />}
              </li>
            ))}
          </ul>
        )}
      {recording && <RecordGroupPayment g={g} meId={meId} nameOf={nameOf} onClose={() => setRecording(false)} onDone={reload} />}
    </section>
  );
}

function RecordGroupPayment({ g, meId, nameOf, onClose, onDone }: { g: GroupDto; meId: string; nameOf: (id: string) => string; onClose: () => void; onDone: () => void }) {
  const key = useMemo(newKey, []);
  const ids = g.members.map((m) => m.memberId);
  const owner = g.ownerId === meId;
  const [from, setFrom] = useState(meId);
  const [to, setTo] = useState(ids.find((x) => x !== meId) ?? '');
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [busy, setBusy] = useState(false);
  const paise = toPaise(amount);
  // Members record money they paid or received; whoever manages the group can also record it for two others.
  const toChoices = ids.filter((x) => x !== from && (owner || from === meId || x === meId));
  const changeFrom = (v: string) => { setFrom(v); if (v === to || (!owner && v !== meId)) setTo(v === meId ? ids.find((x) => x !== v) ?? '' : meId); };
  const submit = async () => {
    setBusy(true);
    try {
      const p = await api.post<PaymentDto>(`/groups/${g.id}/payments`, { idempotencyKey: key, fromMemberId: from, toMemberId: to, amount: paise, paidOn, method });
      toast.success(p.status === 'VERIFIED' ? 'Payment recorded and confirmed' : `Payment recorded. Waiting for ${nameOf(to)} to approve it.`);
      onDone(); onClose();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title="Record payment" description={to === meId ? 'You received this money, so it is confirmed at once.' : 'Balances change once the receiver taps Received.'}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !paise || !to || from === to} onClick={() => void submit()}>Record {paise ? formatRupees(paise) : ''}</button></>}>
      <div className="form mt-4">
        <div className="form-row">
          <FormField label="From">{(p) => <select {...p} className="input" value={from} onChange={(e) => changeFrom(e.target.value)}>{ids.map((m) => <option key={m} value={m}>{nameOf(m)}</option>)}</select>}</FormField>
          <FormField label="To">{(p) => <select {...p} className="input" value={to} onChange={(e) => setTo(e.target.value)}>{toChoices.map((m) => <option key={m} value={m}>{nameOf(m)}</option>)}</select>}</FormField>
        </div>
        <div className="form-row">
          <FormField label="Amount (₹)" error={amount && !paise ? 'Enter a valid amount' : undefined}>{(p) => <MoneyInput {...p} value={amount} onChange={setAmount} />}</FormField>
          <FormField label="Paid on">{(p) => <input {...p} className="input" type="date" value={paidOn} max={todayIso()} onChange={(e) => setPaidOn(e.target.value)} />}</FormField>
        </div>
        <FormField label="Method">{(p) => <select {...p} className="input" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select>}</FormField>
      </div>
    </ReusableModal>
  );
}

function Report({ g, nameOf }: { g: GroupDto; nameOf: (id: string) => string }) {
  const r = useApi<GroupReportDto>(`/groups/${g.id}/report`);
  if (r.error && !r.data) return <div className="card"><ErrorState description={r.error} onRetry={r.reload} /></div>;
  if (!r.data) return <div className="card card-pad"><LoadingSkeleton rows={3} /></div>;
  const top = Math.max(1, ...r.data.byCategory.map((c) => c.total));
  return (
    <div className="grid grid-2-1">
      <section className="card">
        <div className="card-head"><h3 className="card-title">Who spent what</h3><a className="btn btn-sm" href={`/api/v1/groups/${g.id}/export.csv`} download><Download size={14} />CSV</a></div>
        <table className="table">
          <thead><tr><th>Member</th><th className="right">Share</th><th className="right">Paid for group</th><th className="right">Balance</th></tr></thead>
          <tbody>{r.data.members.map((m) => (
            <tr key={m.memberId}><td data-label="Member">{nameOf(m.memberId)}</td><td data-label="Share" className="right num">{formatRupees(m.share)}</td><td data-label="Paid for group" className="right num">{formatRupees(m.paidForGroup)}</td><td data-label="Balance" className="right num">{m.net === 0 ? 'Even' : `${m.net > 0 ? '+' : '−'}${formatRupees(Math.abs(m.net))}`}</td></tr>
          ))}</tbody>
        </table>
      </section>
      <section className="card">
        <div className="card-head"><h3 className="card-title">By category</h3><span className="num">{formatRupees(r.data.total)}</span></div>
        <div className="card-pad stack gap-3">
          {r.data.byCategory.length === 0 ? <span className="muted">Nothing spent yet.</span> : r.data.byCategory.map((c) => (
            <div key={c.categoryId} className="stack gap-1">
              <div className="row"><ExpenseCategoryIcon icon={CATEGORY[c.categoryId].icon as CategoryIcon} size={26} /><span className="flex-1">{CATEGORY[c.categoryId].name}</span><span className="num">{formatRupees(c.total)}</span></div>
              <span className="group-bar" aria-hidden><i style={{ width: `${(c.total / top) * 100}%` }} /></span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Activity({ g, nameOf }: { g: GroupDto; nameOf: (id: string) => string }) {
  const a = useApi<GroupActivityDto[]>(`/groups/${g.id}/activity`);
  return (
    <section className="card">
      <div className="card-head"><h3 className="card-title">Activity</h3><span className="row-sub">Only this group’s members see this</span></div>
      {!a.data ? (a.error ? <ErrorState description={a.error} onRetry={a.reload} /> : <div className="card-pad"><LoadingSkeleton rows={3} /></div>) : (
        <ul className="list">
          {a.data.map((x) => (
            <li className="list-row" key={x.id}>
              <div className="row-main"><span className="row-title fw-400 row-title-wrap"><b>{x.actorMemberId ? nameOf(x.actorMemberId) : x.action === 'owner_changed' && x.entityId ? nameOf(x.entityId) : 'FlatMate'}</b> {ACTION_LABEL[x.action] ?? x.action.replace(/_/g, ' ')}</span></div>
              <span className="row-sub">{new Date(x.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
