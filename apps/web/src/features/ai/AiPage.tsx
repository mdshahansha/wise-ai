import { formatRupees } from '@flatmate/financial-engine';
import type { AiStatusDto, AskResponse, BillDraftDto, InsightsDto } from '@flatmate/shared';
import { AlertTriangle, Camera, Cpu, Lightbulb, ScanText, Send, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { ReusableModal } from '../../components/Dialogs';
import { ErrorState, LoadingSkeleton } from '../../components/States';
import { useApi } from '../../hooks/useApi';
import { useCategories, useMembers } from '../../hooks/useReference';
import { api, errorMessage } from '../../services/api';
import { useAuth } from '../../store/authStore';
import { toast } from '../../store/toastStore';
import { formatMonth } from '../../utils/month';
import { newKey } from '../../utils/status';
import { ExpenseForm, type ExpenseFormValue } from '../expenses/ExpenseForm';
import { prepareImage } from './image';

const SUGGESTIONS = ['What do I owe?', 'How much did we spend on electricity last month?', 'Who hasn’t paid this month?', 'Compare this month with last month', 'Forecast next month'];
const TOOL_LABEL: Record<string, string> = {
  getMyBalance: 'your balance', getCategoryTotal: 'category totals', getUnpaidMembers: 'unpaid shares',
  comparePeriods: 'month comparison', getOutstandingByMember: 'amounts due', getForecast: 'forecast',
};

interface Turn { q: string; a?: AskResponse; error?: string }

export default function AiPage() {
  const status = useApi<AiStatusDto>('/ai/status');
  const insights = useApi<InsightsDto>('/ai/insights');
  const s = status.data;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h2 className="page-title">AI Assistant</h2>
          <p className="page-sub">Runs on the host computer. Your bills and balances never leave the flat.</p>
        </div>
        {s && (
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <span className={`badge ${s.llm ? 'badge-success' : 'badge-neutral'}`} title={s.llm ? `Model: ${s.model}` : 'No local model. Answers use built-in rules.'}><Cpu size={12} />{s.llm ? 'Local model on' : 'Rules mode'}</span>
            <span className={`badge ${s.ocr ? 'badge-success' : 'badge-neutral'}`}><ScanText size={12} />{s.ocr ? 'Bill scanner ready' : 'Scanner off'}</span>
          </div>
        )}
      </div>

      <div className="grid grid-2-1">
        <Ask />
        <BillScanner ocr={s?.ocr ?? false} />
      </div>

      {insights.data ? <Insights data={insights.data} /> : insights.error
        ? <div className="card"><ErrorState description={insights.error} onRetry={insights.reload} /></div>
        : <div className="card card-pad"><LoadingSkeleton rows={4} /></div>}
    </div>
  );
}

function Ask() {
  const [q, setQ] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const send = async (question: string) => {
    if (question.trim().length < 2 || busy) return;
    setBusy(true); setQ('');
    setTurns((t) => [...t, { q: question }]);
    try {
      const a = await api.post<AskResponse>('/ai/ask', { question });
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, a } : x)));
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, error: errorMessage(e) } : x)));
    } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void send(q); };
  return (
    <section className="card">
      <div className="card-head"><h3 className="card-title">Ask about your flat’s money</h3><Sparkles size={16} className="muted" aria-hidden /></div>
      <div className="card-pad stack" style={{ gap: 12, paddingTop: 12, paddingBottom: 16 }}>
        {turns.length === 0 ? (
          <div className="chips">
            {SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => void send(s)}>{s}</button>)}
          </div>
        ) : (
          <ol className="chat" aria-live="polite">
            {turns.map((t, i) => (
              <li key={i}>
                <div className="chat-q">{t.q}</div>
                <div className="chat-a">
                  {t.error ? <span className="form-error">{t.error}</span>
                    : !t.a ? <span className="muted">Working it out…</span>
                    : (
                      <>
                        <p style={{ margin: 0 }}>{t.a.answer}</p>
                        {t.a.tool && <p className="chat-src">From {TOOL_LABEL[t.a.tool] ?? t.a.tool}{t.a.via === 'llm' ? ' · question understood by the local model' : ''}</p>}
                      </>
                    )}
                </div>
              </li>
            ))}
          </ol>
        )}
        <form className="row" onSubmit={submit}>
          <input className="input" style={{ flex: 1 }} placeholder="e.g. How much was Wi-Fi in October?" aria-label="Your question" value={q} maxLength={500} onChange={(e) => setQ(e.target.value)} />
          <button className="btn btn-primary" disabled={busy || q.trim().length < 2} aria-label="Ask"><Send size={15} /></button>
        </form>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>Answers are read from your records and can’t change anything.</p>
      </div>
    </section>
  );
}

function BillScanner({ ocr }: { ocr: boolean }) {
  const me = useAuth((s) => s.me)!;
  const members = useMembers();
  const categories = useCategories();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<BillDraftDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const isAdmin = me.member.role === 'ADMIN';
  const kind = isAdmin ? 'SHARED' : 'EXTRA';

  const scan = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setError(null); setDraft(null);
    try {
      const img = await prepareImage(file);
      setDraft(await api.post<BillDraftDto>('/ai/scan-bill', { image: img.base64, mimeType: img.mimeType }));
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };

  const create = async (v: ExpenseFormValue) => {
    setSaving(true);
    try {
      const r = await api.submit('/expenses', { idempotencyKey: newKey(), source: kind, ...v }, `Expense: ${v.title}`);
      toast.success(r.queued ? `${v.title} saved on this device.` : `${v.title} saved`);
      setCreating(false); setDraft(null);
    } catch (e) { toast.error(errorMessage(e)); } finally { setSaving(false); }
  };

  const catName = draft?.categoryId ? categories.data?.find((c) => c.id === draft.categoryId)?.name : undefined;
  const period = draft?.billingFrom && draft.billingTo ? `Billing period ${draft.billingFrom} to ${draft.billingTo}` : undefined;

  return (
    <section className="card">
      <div className="card-head"><h3 className="card-title">Scan a bill</h3><Camera size={16} className="muted" aria-hidden /></div>
      <div className="card-pad stack" style={{ gap: 12, paddingTop: 12, paddingBottom: 16 }}>
        {!ocr ? <p className="muted" style={{ margin: 0 }}>The host needs Tesseract to read bills. See the host setup guide.</p> : (
          <>
            <p className="muted" style={{ margin: 0 }}>Take a photo of an electricity, Wi-Fi or other bill. You check every field before anything is saved.</p>
            <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" capture="environment" hidden onChange={(e) => void scan(e.target.files?.[0])} />
            <button className="btn" disabled={busy} onClick={() => input.current?.click()}><Camera size={15} />{busy ? 'Reading the bill…' : 'Choose photo'}</button>
          </>
        )}
        {error && <div className="form-error" role="alert">{error}</div>}
        {draft && (
          <div className="stack" style={{ gap: 8 }}>
            {draft.duplicateOf && <div className="notice notice-warning" role="alert"><AlertTriangle size={15} />Possible duplicate. {draft.duplicateOf.reason}</div>}
            <dl className="kv">
              <dt>Amount</dt><dd className="num">{draft.total !== null ? formatRupees(draft.total) : <span className="muted">Not found</span>}</dd>
              <dt>Category</dt><dd>{catName ?? <span className="muted">Not sure</span>}</dd>
              <dt>Bill date</dt><dd>{draft.expenseDate ?? <span className="muted">Not found</span>}</dd>
              <dt>Due</dt><dd>{draft.dueDate ?? <span className="muted">Not found</span>}</dd>
              {period && <><dt>Period</dt><dd>{draft.billingFrom} → {draft.billingTo}</dd></>}
            </dl>
            <p className="muted" style={{ fontSize: 12, margin: 0 }}>Confidence: {draft.confidence}{draft.via === 'llm' ? ' · read with the local model' : ''}. Check the amount against the bill.</p>
            <button className="btn btn-primary" disabled={!members.data || !categories.data} onClick={() => setCreating(true)}>Review and save</button>
            {!isAdmin && <p className="muted" style={{ fontSize: 12, margin: 0 }}>Household bills are added by an admin; you can save it as an extra expense.</p>}
          </div>
        )}
      </div>
      {creating && draft && members.data && categories.data && (
        <ReusableModal open onOpenChange={(o) => !o && setCreating(false)} title="Save scanned bill" description="Check each field against the bill before saving." wide>
          <ExpenseForm members={members.data} categories={categories.data} kind={kind} meId={me.member.id} busy={saving} submitLabel="Save expense" onSubmit={(v) => void create(v)}
            prefill={{ categoryId: draft.categoryId ?? undefined, title: draft.title ?? '', total: draft.total ?? undefined, expenseDate: draft.expenseDate ?? undefined, dueDate: draft.dueDate ?? undefined, description: period }} />
        </ReusableModal>
      )}
    </section>
  );
}

function Insights({ data }: { data: InsightsDto }) {
  const f = data.forecast;
  const icon = (k: string) => (k === 'SPIKE' ? <TrendingUp size={16} /> : k === 'DROP' ? <TrendingDown size={16} /> : <Lightbulb size={16} />);
  return (
    <div className="grid grid-2-1">
      <section className="card">
        <div className="card-head"><h3 className="card-title">What stands out in {formatMonth(data.month)}{data.partialMonth ? ' so far' : ''}</h3></div>
        {data.insights.length === 0 ? <p className="card-pad muted" style={{ paddingTop: 12, paddingBottom: 16 }}>Nothing unusual. Insights appear once a few months of bills are recorded.</p> : (
          <ul className="list">
            {data.insights.map((i, n) => (
              <li className="list-row" key={n}><span className="summary-icon">{icon(i.kind)}</span><div className="row-main"><div className="row-title" style={{ fontWeight: 400 }}>{i.message}</div></div></li>
            ))}
          </ul>
        )}
        <p className="card-pad muted" style={{ fontSize: 12, paddingTop: 8, paddingBottom: 16 }}>Compared with {formatMonth(data.window.from)} – {formatMonth(data.window.to)}. Plain statistics on confirmed expenses.</p>
      </section>
      <section className="card">
        <div className="card-head"><h3 className="card-title">Forecast: {formatMonth(f.month)}</h3></div>
        {f.categories.length === 0 ? <p className="card-pad muted" style={{ paddingTop: 12 }}>{f.limitations[0]}</p> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Category</th><th className="num">Likely</th><th className="num">Range</th></tr></thead>
              <tbody>
                {f.categories.map((c) => <tr key={c.categoryId}><td>{c.name}</td><td className="num">{formatRupees(c.expected)}</td><td className="num muted">{formatRupees(c.low)}–{formatRupees(c.high)}</td></tr>)}
              </tbody>
              <tfoot><tr><td>Recurring total</td><td className="num">{formatRupees(f.total.expected)}</td><td className="num">{formatRupees(f.total.low)}–{formatRupees(f.total.high)}</td></tr></tfoot>
            </table>
          </div>
        )}
        <ul className="card-pad muted" style={{ fontSize: 12, paddingTop: 8, paddingBottom: 16, margin: 0, paddingLeft: 32 }}>
          {f.limitations.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </section>
    </div>
  );
}
