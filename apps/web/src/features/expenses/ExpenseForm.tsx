import { computeShares, formatRupees, paise, type SplitInput } from '@flatmate/financial-engine';
import type { CategoryDto, CategoryIcon, ExpenseDto, MemberDto } from '@flatmate/shared';
import { Check } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ExpenseCategoryIcon } from '../../components/ExpenseCategoryIcon';
import { FormField } from '../../components/Inputs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MoneyInput, toPaise } from '../../components/MoneyInput';
import { todayIso } from '../../utils/date';

type Method = SplitInput['method'];
const METHODS: { value: Method; label: string; hint: string }[] = [
  { value: 'EQUAL', label: 'Equal', hint: 'Split evenly among selected members' },
  { value: 'CUSTOM', label: 'Amounts', hint: 'Enter each member’s amount' },
  { value: 'PERCENT', label: 'Percent', hint: 'Percentages must total 100%' },
  { value: 'WEIGHTED', label: 'Shares', hint: 'e.g. 2 : 1 : 1' },
];

const fromPaise = (p: number) => (p / 100).toFixed(2);

export interface ExpenseFormValue {
  categoryId: string; title: string; description?: string; total: number; expenseDate: string; dueDate?: string;
  split: SplitInput; payers: { memberId: string; amount: number }[];
}

/** Build the split payload and a live preview. All money math goes through the shared financial engine. */
function buildSplit(method: Method, selected: string[], inputs: Record<string, string>, total: number | null) {
  if (selected.length === 0) return { error: 'Select at least one member' } as const;
  let split: SplitInput;
  if (method === 'EQUAL') split = { method, participants: selected };
  else if (method === 'CUSTOM') {
    const amounts = selected.map((id) => ({ memberId: id, amount: toPaise(inputs[id] ?? '') }));
    if (amounts.some((a) => a.amount === null)) return { error: 'Enter an amount for every selected member' } as const;
    split = { method, amounts: amounts as { memberId: string; amount: number }[] };
  } else if (method === 'PERCENT') {
    const bps = selected.map((id) => ({ memberId: id, basisPoints: toPaise(inputs[id] ?? '') }));
    if (bps.some((b) => b.basisPoints === null)) return { error: 'Enter a percentage for every selected member' } as const;
    split = { method, basisPoints: bps as { memberId: string; basisPoints: number }[] };
  } else {
    const w = selected.map((id) => ({ memberId: id, weight: Number(inputs[id] ?? '') }));
    if (w.some((x) => !Number.isInteger(x.weight) || x.weight < 0)) return { error: 'Shares must be whole numbers' } as const;
    split = { method, weights: w };
  }
  if (total === null || total <= 0) return { split, error: 'Enter the total amount' } as const;
  try { return { split, shares: computeShares(paise(total), split) } as const; }
  catch (e) { return { split, error: (e as Error).message } as const; }
}

function initialInputs(e: ExpenseDto | undefined): Record<string, string> {
  if (!e) return {};
  return Object.fromEntries(e.shares.map((s) => [s.memberId, fromPaise(s.amount)]));
}

/** Starting values for a new expense, e.g. from a scanned bill. Ignored when editing (`initial`). */
export type ExpensePrefill = Partial<Pick<ExpenseDto, 'categoryId' | 'title' | 'description' | 'total' | 'expenseDate' | 'dueDate'>>;

export function ExpenseForm({ members, categories, kind, meId, initial, prefill, generated = false, onSubmit, busy, submitLabel }: {
  members: MemberDto[]; categories: CategoryDto[]; kind: 'SHARED' | 'EXTRA'; meId: string; initial?: ExpenseDto; prefill?: ExpensePrefill;
  /** Rent and Rentomojo: category and month are fixed, and the payer may be left empty. */
  generated?: boolean;
  onSubmit: (v: ExpenseFormValue) => void; busy: boolean; submitLabel: string;
}) {
  const active = members.filter((m) => m.active || initial?.shares.some((s) => s.memberId === m.id));
  const cats = categories.filter((c) => !c.archived && (kind === 'EXTRA' ? c.kind === 'EXTRA' : c.kind === 'BILL' || c.kind === 'EXTRA'));
  const start = initial ?? prefill;
  const startCat = start?.categoryId && cats.some((c) => c.id === start.categoryId) ? start.categoryId : undefined;
  const [categoryId, setCategoryId] = useState(generated && initial ? initial.categoryId : startCat ?? cats[0]?.id ?? '');
  const [title, setTitle] = useState(start?.title ?? '');
  const [description, setDescription] = useState(start?.description ?? '');
  const [totalText, setTotalText] = useState(start?.total ? fromPaise(start.total) : '');
  const [date, setDate] = useState(start?.expenseDate ?? todayIso());
  const [due, setDue] = useState(start?.dueDate ?? '');
  // Edits re-open as custom amounts so the previously confirmed split is shown exactly.
  const [method, setMethod] = useState<Method>(initial ? 'CUSTOM' : 'EQUAL');
  const [selected, setSelected] = useState<string[]>(initial ? initial.shares.map((s) => s.memberId) : active.map((m) => m.id));
  const [inputs, setInputs] = useState<Record<string, string>>(initialInputs(initial));
  const [payerIds, setPayerIds] = useState<string[]>(initial ? initial.payers.map((p) => p.memberId) : [meId]);
  const [payerInputs, setPayerInputs] = useState<Record<string, string>>(initial ? Object.fromEntries(initial.payers.map((p) => [p.memberId, fromPaise(p.amount)])) : {});

  // A generated bill stays in its own month.
  const monthStart = generated && initial ? `${initial.periodYm}-01` : undefined;
  const monthEnd = generated && initial ? `${initial.periodYm}-${String(new Date(Number(initial.periodYm.slice(0, 4)), Number(initial.periodYm.slice(5)), 0).getDate()).padStart(2, '0')}` : undefined;

  const total = toPaise(totalText);
  const ordered = active.map((m) => m.id).filter((id) => selected.includes(id));
  const result = useMemo(() => buildSplit(method, ordered, inputs, total), [method, ordered.join(), inputs, total]);
  const shareOf = (id: string) => ('shares' in result && result.shares ? result.shares.find((s) => s.memberId === id)?.amount : undefined);

  const payers = payerIds.length === 1 && total !== null
    ? [{ memberId: payerIds[0]!, amount: total }]
    : payerIds.map((id) => ({ memberId: id, amount: toPaise(payerInputs[id] ?? '') ?? -1 }));
  const payerSum = payers.reduce((a, p) => a + Math.max(p.amount, 0), 0);
  const payerError = payerIds.length === 0 ? (generated ? null : 'Select who paid')
    : payers.some((p) => p.amount <= 0) ? 'Enter each payer’s amount'
    : total !== null && payerSum !== total ? `Payers add up to ${formatRupees(payerSum)}, expense is ${formatRupees(total)}` : null;

  const canSubmit = !busy && categoryId && title.trim() && 'shares' in result && result.shares && !payerError;
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const submit = () => {
    if (!canSubmit || !('split' in result) || !result.split || total === null) return;
    onSubmit({ categoryId, title: title.trim(), description: description.trim() || undefined, total, expenseDate: date, dueDate: due || undefined, split: result.split, payers });
  };
  const inputLabel = method === 'CUSTOM' ? '₹' : method === 'PERCENT' ? '%' : '×';

  return (
    <div className="form mt-4">
      {!generated && <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field" style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>Category</legend>
        <div className="cat-grid" role="radiogroup" aria-label="Category">
          {cats.map((c) => (
            <button type="button" key={c.id} className="cat-option" role="radio" aria-checked={categoryId === c.id} onClick={() => setCategoryId(c.id)}>
              <ExpenseCategoryIcon icon={c.icon as CategoryIcon} size={30} />{c.name}
            </button>
          ))}
        </div>
      </fieldset>}

      <FormField label="Title">{(p) => <input {...p} className="input" placeholder={kind === 'EXTRA' ? 'e.g. Riya’s birthday dinner' : 'e.g. Electricity — November'} value={title} onChange={(e) => setTitle(e.target.value)} />}</FormField>
      <div className="form-row">
        <FormField label="Total amount (₹)" error={totalText && total === null ? 'Enter a valid amount' : undefined}>{(p) => <MoneyInput {...p} value={totalText} onChange={setTotalText} />}</FormField>
        <FormField label="Date">{(p) => <input {...p} className="input" type="date" value={date} min={monthStart} max={monthEnd} onChange={(e) => setDate(e.target.value)} />}</FormField>
      </div>
      {kind === 'SHARED' && <FormField label="Due date (optional)">{(p) => <input {...p} className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} />}</FormField>}

      <div className="field">
        <span className="text-sm fw-500">Who shares this?</span>
        <div className="chips">
          {active.map((m) => (
            <button type="button" key={m.id} className="chip" aria-pressed={selected.includes(m.id)} onClick={() => setSelected(toggle(selected, m.id))}>
              <MemberAvatar name={m.displayName} size={26} />{m.displayName}{selected.includes(m.id) && <Check size={14} />}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="text-sm fw-500">How to split</span>
        <div className="segmented" role="radiogroup" aria-label="Split method" style={{ alignSelf: 'flex-start' }}>
          {METHODS.map((m) => (
            <button type="button" key={m.value} role="radio" aria-checked={method === m.value} title={m.hint} style={{ width: 'auto', padding: '0 12px', fontSize: 13 }} onClick={() => setMethod(m.value)}>{m.label}</button>
          ))}
        </div>
        <span className="field-hint">{METHODS.find((m) => m.value === method)?.hint}</span>
      </div>

      <div className="preview" aria-live="polite" aria-label="Split preview">
        {active.map((m) => {
          const inc = selected.includes(m.id);
          const amt = shareOf(m.id);
          return (
            <div key={m.id} className={`preview-row${inc ? '' : ' excluded'}`}>
              <MemberAvatar name={m.displayName} size={24} />
              <span className="flex-1">{m.displayName}</span>
              {inc && method !== 'EQUAL' && (
                <label className="row gap-1">
                  <span className="muted">{inputLabel}</span>
                  <input className="input num" inputMode="decimal" aria-label={`${m.displayName} ${method.toLowerCase()}`} value={inputs[m.id] ?? ''} onChange={(e) => setInputs({ ...inputs, [m.id]: e.target.value })} />
                </label>
              )}
              <span className="num" style={{ minWidth: 92, textAlign: 'right', fontWeight: 500 }}>
                {!inc ? 'Not included' : amt !== undefined ? formatRupees(amt) : '—'}
              </span>
            </div>
          );
        })}
        <div className="preview-foot">
          <span>{'error' in result && result.error ? <span style={{ color: 'var(--c-error)' }}>{result.error}</span> : `${ordered.length} of ${active.length} members`}</span>
          <span className="num">{total !== null ? formatRupees(total) : '—'}</span>
        </div>
      </div>

      <div className="field">
        <span className="text-sm fw-500">Paid by</span>
        <div className="chips">
          {active.map((m) => (
            <button type="button" key={m.id} className="chip" aria-pressed={payerIds.includes(m.id)} onClick={() => setPayerIds(toggle(payerIds, m.id))}>
              <MemberAvatar name={m.displayName} size={26} />{m.displayName}
            </button>
          ))}
        </div>
        {payerIds.length > 1 && (
          <div className="preview mt-2">
            {payerIds.map((id) => {
              const m = active.find((x) => x.id === id);
              return (
                <div className="preview-row" key={id}>
                  <span className="flex-1">{m?.displayName}</span>
                  <label className="row gap-1"><span className="muted">₹</span>
                    <input className="input num" inputMode="decimal" aria-label={`${m?.displayName} paid`} value={payerInputs[id] ?? ''} onChange={(e) => setPayerInputs({ ...payerInputs, [id]: e.target.value })} />
                  </label>
                </div>
              );
            })}
          </div>
        )}
        {generated && payerIds.length === 0 && <span className="field-hint">Not paid yet. Pick who paid once the money has gone out.</span>}
        {payerError && <span className="field-error">{payerError}</span>}
      </div>

      <FormField label="Notes (optional)">{(p) => <textarea {...p} className="input" value={description} onChange={(e) => setDescription(e.target.value)} />}</FormField>
      <button className="btn btn-primary" disabled={!canSubmit} onClick={submit}>{submitLabel}</button>
    </div>
  );
}
