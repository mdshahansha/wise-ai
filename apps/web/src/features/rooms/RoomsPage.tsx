import { formatRupees } from '@flatmate/financial-engine';
import type { AssignmentDto, MemberDto, RentGenerationDto, RoomDto } from '@flatmate/shared';
import { BedDouble, CalendarClock, History, Plus, Sparkles, UserMinus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { ReusableModal } from '../../components/Dialogs';
import { FormField } from '../../components/Inputs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MoneyInput, toPaise } from '../../components/MoneyInput';
import { MonthlySelector } from '../../components/MonthlySelector';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { useApi } from '../../hooks/useApi';
import { useMembers } from '../../hooks/useReference';
import { api, errorMessage } from '../../services/api';
import { useIsAdmin } from '../../store/authStore';
import { toast } from '../../store/toastStore';
import { formatDate, todayIso } from '../../utils/date';
import { currentYearMonth } from '../../utils/month';

const isCurrent = (a: AssignmentDto, today: string) => a.startDate <= today && (a.endDate === null || a.endDate >= today);

export default function RoomsPage() {
  const rooms = useApi<RoomDto[]>('/rooms');
  const members = useMembers();
  const isAdmin = useIsAdmin();
  const [dialog, setDialog] = useState<{ kind: 'room' } | { kind: 'rent'; room: RoomDto } | { kind: 'assign'; room: RoomDto } | null>(null);
  const [ending, setEnding] = useState<AssignmentDto | null>(null);
  const [endDate, setEndDate] = useState(todayIso());
  const today = todayIso();
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.displayName ?? 'Unknown';
  const reloadAll = () => { rooms.reload(); };

  const endAssignment = async () => {
    if (!ending) return;
    try {
      await api.post(`/assignments/${ending.id}/end`, { version: ending.version, endDate });
      toast.success(`${nameOf(ending.memberId)} moved out on ${formatDate(endDate)}`);
      reloadAll();
    } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Rooms & Rent</h2><p className="page-sub">Each room has its own rent. Changes apply from their effective date and never rewrite past months.</p></div>
        {isAdmin && <button className="btn btn-primary" onClick={() => setDialog({ kind: 'room' })}><Plus size={16} />Add room</button>}
      </div>

      {rooms.loading && !rooms.data ? <div className="card card-pad"><LoadingSkeleton rows={4} height={28} /></div>
        : rooms.error ? <div className="card"><ErrorState description={rooms.error} onRetry={rooms.reload} /></div>
        : !rooms.data?.length ? <div className="card"><EmptyState icon={BedDouble} title="No rooms yet" description={isAdmin ? 'Add each room with its monthly rent, then assign flatmates.' : 'Your admin has not added rooms yet.'} /></div>
        : (
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
            {rooms.data.map((room) => {
              const current = room.assignments.filter((a) => isCurrent(a, today));
              const past = room.assignments.filter((a) => !isCurrent(a, today));
              return (
                <section className="card room-card" key={room.id}>
                  <div className="card-head">
                    <div className="row" style={{ gap: 12 }}>
                      <span className="cat-icon"><BedDouble size={17} strokeWidth={1.75} /></span>
                      <div>
                        <h3 className="card-title">{room.name}</h3>
                        <div className="row-sub">{current.length === 0 ? 'Vacant' : `${current.length} occupant${current.length > 1 ? 's' : ''}`}</div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div className="num" style={{ fontWeight: 600, fontSize: 18 }}>{room.currentRent === null ? '—' : formatRupees(room.currentRent)}</div>
                      <div className="row-sub">per month</div>
                    </div>
                  </div>
                  <ul className="list">
                    {current.map((a) => (
                      <li className="list-row" key={a.id} style={{ padding: '10px 20px' }}>
                        <MemberAvatar name={nameOf(a.memberId)} size={28} />
                        <div className="row-main">
                          <div className="row-title">{nameOf(a.memberId)}</div>
                          <div className="row-sub">Since {formatDate(a.startDate)}{a.endDate ? ` · until ${formatDate(a.endDate)}` : ''}</div>
                        </div>
                        <span className="badge badge-neutral num">{a.shareType === 'FIXED' ? formatRupees(a.fixedShare ?? 0) : 'Equal share'}</span>
                        {isAdmin && <button className="btn btn-ghost btn-icon btn-sm" title="Move out" aria-label={`Move ${nameOf(a.memberId)} out`} onClick={() => { setEndDate(today); setEnding(a); }}><UserMinus size={15} /></button>}
                      </li>
                    ))}
                  </ul>
                  {(room.schedules.length > 1 || past.length > 0) && (
                    <details className="card-pad" style={{ paddingTop: 12, paddingBottom: 12, borderTop: '1px solid var(--c-border)' }}>
                      <summary className="row muted" style={{ cursor: 'pointer', fontSize: 13 }}><History size={14} />History</summary>
                      <div style={{ marginTop: 8 }}>
                        {room.schedules.map((s) => <div className="kv" key={s.id}><span className="muted">Rent from {formatDate(s.effectiveFrom)}</span><span className="num">{formatRupees(s.monthlyRent)}</span></div>)}
                        {past.map((a) => <div className="kv" key={a.id}><span className="muted">{nameOf(a.memberId)}</span><span>{formatDate(a.startDate)} – {a.endDate ? formatDate(a.endDate) : 'now'}</span></div>)}
                      </div>
                    </details>
                  )}
                  {isAdmin && (
                    <div className="row card-pad" style={{ paddingTop: 12, paddingBottom: 12, borderTop: '1px solid var(--c-border)' }}>
                      <button className="btn btn-sm" onClick={() => setDialog({ kind: 'assign', room })}><UserPlus size={14} />Assign</button>
                      <button className="btn btn-sm" onClick={() => setDialog({ kind: 'rent', room })}><CalendarClock size={14} />Change rent</button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}

      <MonthlyRentPanel members={members.data ?? []} isAdmin={isAdmin} />

      {dialog?.kind === 'room' && <RoomDialog onClose={() => setDialog(null)} onDone={reloadAll} />}
      {dialog?.kind === 'rent' && <RentDialog room={dialog.room} onClose={() => setDialog(null)} onDone={reloadAll} />}
      {dialog?.kind === 'assign' && <AssignDialog room={dialog.room} members={(members.data ?? []).filter((m) => m.active)} onClose={() => setDialog(null)} onDone={reloadAll} />}
      <ReusableModal open={ending !== null} onOpenChange={(o) => !o && setEnding(null)} title={`Move ${ending ? nameOf(ending.memberId) : ''} out`}
        description="Pick their last day in this room. Months already billed are not affected."
        footer={<><button className="btn" onClick={() => setEnding(null)}>Cancel</button>
          <button className="btn btn-primary" disabled={!endDate} onClick={() => { void endAssignment(); setEnding(null); }}>Confirm move-out</button></>}>
        <div className="form" style={{ marginTop: 16 }}>
          <FormField label="Last day in room">{(p) => <input {...p} className="input" type="date" min={ending?.startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} />}</FormField>
        </div>
      </ReusableModal>
    </div>
  );
}

function RoomDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [rent, setRent] = useState('');
  const [from, setFrom] = useState(`${currentYearMonth()}-01`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paise = toPaise(rent);
  const submit = async () => {
    setBusy(true); setError(null);
    try { await api.post('/rooms', { name, monthlyRent: paise, effectiveFrom: from }); toast.success(`${name} added`); onDone(); onClose(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title="Add room"
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !name || paise === null} onClick={() => void submit()}>Add room</button></>}>
      <div className="form" style={{ marginTop: 16 }}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <FormField label="Room name">{(p) => <input {...p} className="input" placeholder="e.g. Master Bedroom" value={name} onChange={(e) => setName(e.target.value)} />}</FormField>
        <div className="form-row">
          <FormField label="Monthly rent (₹)" error={rent && paise === null ? 'Enter a valid amount' : undefined}>{(p) => <MoneyInput {...p} value={rent} onChange={setRent} />}</FormField>
          <FormField label="Effective from">{(p) => <input {...p} className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</FormField>
        </div>
      </div>
    </ReusableModal>
  );
}

function RentDialog({ room, onClose, onDone }: { room: RoomDto; onClose: () => void; onDone: () => void }) {
  const [rent, setRent] = useState('');
  const [from, setFrom] = useState(`${currentYearMonth()}-01`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paise = toPaise(rent);
  const submit = async () => {
    setBusy(true); setError(null);
    try { await api.post(`/rooms/${room.id}/rent-schedules`, { monthlyRent: paise, effectiveFrom: from }); toast.success(`Rent for ${room.name} updated from ${formatDate(from)}`); onDone(); onClose(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title={`Change rent — ${room.name}`} description={`Current: ${room.currentRent === null ? 'not set' : formatRupees(room.currentRent)}. Earlier months keep their original rent.`}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || paise === null} onClick={() => void submit()}>Save rent change</button></>}>
      <div className="form" style={{ marginTop: 16 }}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="form-row">
          <FormField label="New monthly rent (₹)">{(p) => <MoneyInput {...p} value={rent} onChange={setRent} />}</FormField>
          <FormField label="Effective from">{(p) => <input {...p} className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</FormField>
        </div>
      </div>
    </ReusableModal>
  );
}

function AssignDialog({ room, members, onClose, onDone }: { room: RoomDto; members: MemberDto[]; onClose: () => void; onDone: () => void }) {
  const [memberId, setMemberId] = useState(members[0]?.id ?? '');
  const [start, setStart] = useState(`${currentYearMonth()}-01`);
  const [shareType, setShareType] = useState<'EQUAL' | 'FIXED'>('EQUAL');
  const [fixed, setFixed] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fixedPaise = toPaise(fixed);
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await api.post(`/rooms/${room.id}/assignments`, { memberId, startDate: start, shareType, fixedShare: shareType === 'FIXED' ? fixedPaise : null });
      toast.success(`Assigned to ${room.name}`); onDone(); onClose();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title={`Assign to ${room.name}`} description="A member can hold one room at a time. Move them out of their current room first."
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !memberId || (shareType === 'FIXED' && fixedPaise === null)} onClick={() => void submit()}>Assign</button></>}>
      <div className="form" style={{ marginTop: 16 }}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="form-row">
          <FormField label="Member">{(p) => <select {...p} className="input" value={memberId} onChange={(e) => setMemberId(e.target.value)}>{members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}</select>}</FormField>
          <FormField label="Move-in date">{(p) => <input {...p} className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</FormField>
        </div>
        <FormField label="Rent share">{(p) => (
          <select {...p} className="input" value={shareType} onChange={(e) => setShareType(e.target.value as 'EQUAL' | 'FIXED')}>
            <option value="EQUAL">Equal share with roommates</option><option value="FIXED">Fixed monthly amount</option>
          </select>)}</FormField>
        {shareType === 'FIXED' && <FormField label="Fixed monthly share (₹)" hint="Roommates on equal share split the rest">{(p) => <MoneyInput {...p} value={fixed} onChange={setFixed} />}</FormField>}
      </div>
    </ReusableModal>
  );
}

function MonthlyRentPanel({ members, isAdmin }: { members: MemberDto[]; isAdmin: boolean }) {
  const [ym, setYm] = useState(currentYearMonth());
  const rent = useApi<{ memberId: string; roomName: string; amount: number; days: number }[]>(`/periods/${ym}/rent`);
  const [busy, setBusy] = useState(false);
  const generate = async () => {
    setBusy(true);
    try {
      const r = await api.post<RentGenerationDto>(`/periods/${ym}/generate-rent`);
      if (r.created) toast.success(`Rent for ${ym} generated: ${formatRupees(r.expense?.total ?? 0)}`);
      else toast.success('Rent for this month was already generated');
      for (const w of r.warnings) toast.error(w);
      rent.reload();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? 'Unknown';
  const total = (rent.data ?? []).reduce((a, r) => a + r.amount, 0);
  return (
    <section className="card">
      <div className="card-head" style={{ flexWrap: 'wrap' }}>
        <h3 className="card-title">Monthly rent</h3>
        <div className="row"><MonthlySelector value={ym} onChange={setYm} /></div>
      </div>
      {rent.loading && !rent.data ? <div className="card-pad"><LoadingSkeleton rows={3} /></div>
        : rent.error ? <ErrorState description={rent.error} onRetry={rent.reload} />
        : !rent.data?.length ? (
          <EmptyState icon={CalendarClock} title="Rent not generated for this month"
            description="Generating locks each member’s rent for the month, so later room or price changes never alter it."
            action={isAdmin ? <button className="btn btn-primary" disabled={busy} onClick={() => void generate()}><Sparkles size={16} />Generate rent</button> : undefined} />
        ) : (
          <table className="table">
            <thead><tr><th>Member</th><th>Room</th><th className="right">Days</th><th className="right">Rent</th></tr></thead>
            <tbody>
              {rent.data.map((r) => (
                <tr key={`${r.memberId}-${r.roomName}`}>
                  <td data-label="Member"><span className="row"><MemberAvatar name={nameOf(r.memberId)} size={24} />{nameOf(r.memberId)}</span></td>
                  <td data-label="Room">{r.roomName}</td>
                  <td data-label="Days" className="right num">{r.days}</td>
                  <td data-label="Rent" className="right num">{formatRupees(r.amount)}</td>
                </tr>
              ))}
              <tr><td data-label="" style={{ fontWeight: 600 }}>Total</td><td /><td /><td data-label="Total" className="right num" style={{ fontWeight: 600 }}>{formatRupees(total)}</td></tr>
            </tbody>
          </table>
        )}
    </section>
  );
}
