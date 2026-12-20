import { newKey } from '../../utils/status';
import { formatRupees } from '@flatmate/financial-engine';
import type { CategoryIcon, ExpenseDto } from '@flatmate/shared';
import { History, PartyPopper, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ReusableModal } from '../../components/Dialogs';
import { ExpenseCategoryIcon } from '../../components/ExpenseCategoryIcon';
import { FormField } from '../../components/Inputs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MonthlySelector } from '../../components/MonthlySelector';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { useApi } from '../../hooks/useApi';
import { useCategories, useMembers } from '../../hooks/useReference';
import { api, errorMessage } from '../../services/api';
import { useAuth } from '../../store/authStore';
import { toast } from '../../store/toastStore';
import { formatDate, todayIso } from '../../utils/date';
import { shareStatus } from '../../utils/status';
import { PaymentStatusBadge } from '../../components/PaymentStatusBadge';
import { currentYearMonth } from '../../utils/month';
import { ExpenseForm, type ExpenseFormValue } from './ExpenseForm';

const COPY = {
  SHARED: { title: 'Expenses', sub: 'Household bills and room rent, split by each bill’s own rule.', add: 'Add bill', empty: 'No household expenses this month', icon: Receipt },
  EXTRA: { title: 'Extra Expenses', sub: 'Parties, outings and anything shared by only some of you.', add: 'Create expense', empty: 'No extra expenses this month', icon: PartyPopper },
} as const;

export default function ExpensesPage({ source }: { source: 'SHARED' | 'EXTRA' }) {
  const [ym, setYm] = useState(currentYearMonth());
  const me = useAuth((s) => s.me)!;
  const isAdmin = me.member.role === 'ADMIN';
  const path = source === 'EXTRA' ? `/expenses?month=${ym}&source=EXTRA` : `/expenses?month=${ym}`;
  const list = useApi<ExpenseDto[]>(path);
  const members = useMembers();
  const categories = useCategories();
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<ExpenseDto | null>(null);
  const [busy, setBusy] = useState(false);
  const copy = COPY[source];
  const canCreate = source === 'EXTRA' || isAdmin;
  const rows = (list.data ?? []).filter((e) => (source === 'SHARED' ? e.source !== 'EXTRA' : true));
  const catOf = (id: string) => categories.data?.find((c) => c.id === id);
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.displayName ?? 'Unknown';
  const ready = members.data && categories.data;

  const create = async (v: ExpenseFormValue) => {
    setBusy(true);
    try {
      const r = await api.submit('/expenses', { idempotencyKey: newKey(), source, ...v }, `Expense: ${v.title}`);
      toast.success(r.queued ? `${v.title} saved on this device. It will be sent when the host is reachable.` : `${v.title} saved`);
      setCreating(false);
      setYm(v.expenseDate.slice(0, 7));
      list.reload();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">{copy.title}</h2><p className="page-sub">{copy.sub}</p></div>
        <div className="row">
          <MonthlySelector value={ym} onChange={setYm} />
          {canCreate && <button className="btn btn-primary" disabled={!ready} onClick={() => setCreating(true)}><Plus size={16} />{copy.add}</button>}
        </div>
      </div>

      <section className="card">
        {list.loading && !list.data ? <div className="card-pad"><LoadingSkeleton rows={4} height={36} /></div>
          : list.error ? <ErrorState description={list.error} onRetry={list.reload} />
          : rows.length === 0 ? <EmptyState icon={copy.icon} title={copy.empty} description={canCreate ? 'Add one to start splitting.' : 'Your admin adds household bills.'} />
          : (
            <ul className="list">
              {rows.map((e) => {
                const cat = catOf(e.categoryId);
                const mine = e.shares.find((s) => s.memberId === me.member.id);
                return (
                  <li key={e.id}>
                    <button className="list-row" style={{ width: '100%', border: 0, background: 'none', textAlign: 'left', cursor: 'pointer' }} onClick={() => setOpen(e)}>
                      <ExpenseCategoryIcon icon={(cat?.icon ?? 'receipt') as CategoryIcon} label={cat?.name} />
                      <div className="row-main">
                        <div className="row-title">{e.title}</div>
                        <div className="paid-by">
                          {e.payers.length === 0 ? 'Not paid yet' : 'Paid by '}
                          {e.payers.map((p, i) => (
                            <span key={p.memberId}>
                              {i > 0 && ', '}
                              <strong>{nameOf(p.memberId)}</strong>
                              {e.payers.length > 1 && <span className="num"> {formatRupees(p.amount)}</span>}
                            </span>
                          ))}
                        </div>
                        <div className="row-sub">{formatDate(e.expenseDate)} · split between {e.shares.length} of {members.data?.length ?? '?'} members</div>
                      </div>
                      <div className="row-end">
                        <span className="num fw-500">{formatRupees(e.total)}</span>
                        {mine !== undefined
                          ? <span className="row" style={{ gap: 6 }}><span className="row-sub num">You {formatRupees(mine.amount)}</span>{e.status === 'CONFIRMED' ? <PaymentStatusBadge status={shareStatus(mine.amount, mine.paid, e.dueDate, todayIso())} /> : <span className="badge badge-warning">Draft</span>}</span>
                          : <span className="badge badge-neutral">Not included</span>}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
      </section>

      {creating && ready && (
        <ReusableModal open onOpenChange={(o) => !o && setCreating(false)} title={copy.add} wide>
          <ExpenseForm members={members.data!} categories={categories.data!} kind={source} meId={me.member.id} busy={busy} submitLabel="Save expense" onSubmit={(v) => void create(v)} />
        </ReusableModal>
      )}
      {open && ready && <ExpenseDetail expense={open} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); list.reload(); }} nameOf={nameOf} />}
    </div>
  );
}

function ExpenseDetail({ expense, onClose, onChanged, nameOf }: { expense: ExpenseDto; onClose: () => void; onChanged: () => void; nameOf: (id: string) => string }) {
  const me = useAuth((s) => s.me)!;
  const members = useMembers();
  const categories = useCategories();
  const history = useApi<{ version: number; snapshot: ExpenseDto; changedBy: string; reason: string | null; at: string }[]>(`/expenses/${expense.id}/history`);
  const [mode, setMode] = useState<'view' | 'edit' | 'void'>('view');
  const [reason, setReason] = useState('');
  const [payer, setPayer] = useState('');
  const [busy, setBusy] = useState(false);
  const generated = expense.source === 'RENT' || expense.source === 'RENTOMOJO';
  const canChange = expense.status !== 'VOID' && (me.member.role === 'ADMIN' || (expense.source === 'EXTRA' && expense.createdBy === me.member.id));
  const included = new Set(expense.shares.map((s) => s.memberId));

  const save = async (v: ExpenseFormValue) => {
    setBusy(true);
    try { await api.put(`/expenses/${expense.id}`, { ...v, version: expense.version, reason: reason || undefined }); toast.success('Expense updated'); onChanged(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const markPaid = () => save({
    categoryId: expense.categoryId, title: expense.title, description: expense.description ?? undefined, total: expense.total, expenseDate: expense.expenseDate,
    dueDate: expense.dueDate ?? undefined, split: { method: 'CUSTOM', amounts: expense.shares.map(({ memberId, amount }) => ({ memberId, amount })) },
    payers: [{ memberId: payer, amount: expense.total }],
  });
  const doVoid = async () => {
    setBusy(true);
    try { await api.post(`/expenses/${expense.id}/void`, { version: expense.version, reason }); toast.success('Expense voided. It stays in history.'); onChanged(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title={mode === 'edit' ? `Edit — ${expense.title}` : expense.title}
      wide description={`${formatDate(expense.expenseDate)} · ${formatRupees(expense.total)}${expense.dueDate ? ` · due ${formatDate(expense.dueDate)}` : ''}`}>
      {mode === 'edit' && members.data && categories.data ? (
        <>
          <div className="mt-4"><FormField label="Reason for change (optional)">{(p) => <input {...p} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}</FormField></div>
          <ExpenseForm members={members.data} categories={categories.data} kind={expense.source === 'EXTRA' ? 'EXTRA' : 'SHARED'} meId={me.member.id} initial={expense} generated={generated} busy={busy} submitLabel="Save changes" onSubmit={(v) => void save(v)} />
        </>
      ) : (
        <div className="stack mt-4">
          <div className="preview">
            {(members.data ?? []).map((m) => {
              const share = expense.shares.find((s) => s.memberId === m.id);
              const paid = expense.payers.find((p) => p.memberId === m.id);
              return (
                <div key={m.id} className={`preview-row${included.has(m.id) ? '' : ' excluded'}`}>
                  <MemberAvatar name={m.displayName} size={24} />
                  <span className="flex-1">{m.displayName}{paid && <span className="badge badge-success ml-2">Paid {formatRupees(paid.amount)}</span>}</span>
                  <span className="num">{share ? formatRupees(share.amount) : 'Not included'}</span>
                  {share && expense.status === 'CONFIRMED' && <PaymentStatusBadge status={shareStatus(share.amount, share.paid, expense.dueDate, todayIso())} />}
                </div>
              );
            })}
            <div className="preview-foot"><span>Split: {expense.allocationMethod.toLowerCase()}</span><span className="num">{formatRupees(expense.total)}</span></div>
          </div>
          {expense.description && <p className="muted">{expense.description}</p>}
          <div className="row-sub">Created by {nameOf(expense.createdBy)} · {formatDate(expense.createdAt.slice(0, 10))}{expense.version > 1 ? ` · edited ${expense.version - 1}×` : ''}</div>
          {history.data && history.data.length > 0 && (
            <details>
              <summary className="row muted pointer text-sm"><History size={14} />Edit history</summary>
              {history.data.map((h) => (
                <div className="kv" key={h.version}><span className="muted">v{h.version} · {formatRupees(h.snapshot.total)} · {nameOf(h.changedBy)}{h.reason ? ` — ${h.reason}` : ''}</span><span>{formatDate(h.at.slice(0, 10))}</span></div>
              ))}
            </details>
          )}
          {mode === 'view' && expense.payers.length === 0 && expense.status === 'CONFIRMED' && (
            <div className="notice"><span>Not paid yet. It joins balances once the payer is recorded.</span></div>
          )}
          {mode === 'view' && generated && canChange && expense.payers.length === 0 && expense.status === 'CONFIRMED' && (
            <div className="form-row" style={{ alignItems: 'end' }}>
              <FormField label="Who paid it?">{(p) => (
                <select {...p} className="input" value={payer} onChange={(e) => setPayer(e.target.value)}>
                  <option value="">Choose a flatmate</option>
                  {(members.data ?? []).filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
                </select>)}</FormField>
              <button className="btn btn-primary" disabled={busy || !payer} onClick={() => void markPaid()}>Mark as paid</button>
            </div>
          )}
          {mode === 'void' && (
            <div className="form">
              <FormField label="Why are you voiding this?">{(p) => <input {...p} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}</FormField>
              <div className="dialog-actions mt-0">
                <button className="btn" onClick={() => setMode('view')}>Back</button>
                <button className="btn btn-danger" disabled={busy || !reason.trim()} onClick={() => void doVoid()}>Void expense</button>
              </div>
            </div>
          )}
          {mode === 'view' && (
            <div className="dialog-actions mt-0">
              {generated && !canChange && <span className="row-sub mr-auto">Only an admin can change this bill.</span>}
              {canChange && <button className="btn" onClick={() => setMode('void')}><Trash2 size={15} />Void</button>}
              {canChange && <button className="btn" onClick={() => setMode('edit')}><Pencil size={15} />Edit</button>}
              <button className="btn btn-primary" onClick={onClose}>Done</button>
            </div>
          )}
        </div>
      )}
    </ReusableModal>
  );
}
