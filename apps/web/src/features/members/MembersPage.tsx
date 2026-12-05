import type { MemberDto } from '@flatmate/shared';
import { KeyRound, Plus, UserCheck, UserX, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ConfirmDialog, ReusableModal } from '../../components/Dialogs';
import { FormField } from '../../components/Inputs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { useMembers } from '../../hooks/useReference';
import { api, errorMessage } from '../../services/api';
import { useAuth, useIsAdmin } from '../../store/authStore';
import { toast } from '../../store/toastStore';

export default function MembersPage() {
  const { data, error, loading, reload } = useMembers();
  const isAdmin = useIsAdmin();
  const meId = useAuth((s) => s.me?.member.id);
  const [adding, setAdding] = useState(false);
  const [toggle, setToggle] = useState<MemberDto | null>(null);
  const [resetFor, setResetFor] = useState<MemberDto | null>(null);

  const doToggle = async () => {
    if (!toggle) return;
    try {
      await api.patch(`/members/${toggle.id}`, { version: toggle.version, active: !toggle.active });
      toast.success(`${toggle.displayName} ${toggle.active ? 'deactivated' : 'reactivated'}`);
      reload();
    } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Members</h2><p className="page-sub">Everyone sharing the flat and their accounts.</p></div>
        {isAdmin && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={16} />Add member</button>}
      </div>
      <section className="card">
        {loading && !data ? <div className="card-pad"><LoadingSkeleton rows={4} height={36} /></div>
          : error ? <ErrorState description={error} onRetry={reload} />
          : !data?.length ? <EmptyState icon={Users} title="No members yet" />
          : (
            <ul className="list">
              {data.map((m) => (
                <li className="list-row" key={m.id}>
                  <MemberAvatar name={m.displayName} size={36} />
                  <div className="row-main">
                    <Link to={`/members/${m.id}`} className="row-title" style={{ display: 'block' }}>{m.displayName}{m.id === meId && <span className="muted"> (you)</span>}</Link>
                    <div className="row-sub">@{m.username}</div>
                  </div>
                  <span className={`badge ${m.role === 'ADMIN' ? 'badge-info' : 'badge-neutral'}`}>{m.role === 'ADMIN' ? 'Admin' : 'Member'}</span>
                  {!m.active && <span className="badge badge-warning">Inactive</span>}
                  {isAdmin && (
                    <div className="row">
                      <button className="btn btn-ghost btn-icon" title="Reset password" aria-label={`Reset password for ${m.displayName}`} onClick={() => setResetFor(m)}><KeyRound size={16} /></button>
                      {m.id !== meId && (
                        <button className="btn btn-ghost btn-icon" title={m.active ? 'Deactivate' : 'Reactivate'} aria-label={`${m.active ? 'Deactivate' : 'Reactivate'} ${m.displayName}`} onClick={() => setToggle(m)}>
                          {m.active ? <UserX size={16} /> : <UserCheck size={16} />}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
      </section>
      <AddMemberDialog open={adding} onOpenChange={setAdding} onDone={reload} />
      <ResetPasswordDialog member={resetFor} onClose={() => setResetFor(null)} />
      <ConfirmDialog open={toggle !== null} onOpenChange={(o) => !o && setToggle(null)}
        title={toggle?.active ? `Deactivate ${toggle.displayName}?` : `Reactivate ${toggle?.displayName}?`}
        description={toggle?.active ? 'They will be signed out on all devices and cannot sign in. Their financial history is kept.' : 'They will be able to sign in again.'}
        confirmLabel={toggle?.active ? 'Deactivate' : 'Reactivate'} destructive={toggle?.active} onConfirm={() => void doToggle()} />
    </div>
  );
}

function AddMemberDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const empty = { displayName: '', username: '', password: '', role: 'MEMBER' as 'MEMBER' | 'ADMIN' };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      await api.post('/members', f);
      toast.success(`${f.displayName} added`);
      setF(empty); onOpenChange(false); onDone();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open={open} onOpenChange={onOpenChange} title="Add member" description="Share the username and password with your flatmate privately."
      footer={<><button className="btn" onClick={() => onOpenChange(false)}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !f.displayName || f.username.length < 3 || f.password.length < 10} onClick={() => void submit()}>Add member</button></>}>
      <div className="form" style={{ marginTop: 16 }}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <FormField label="Name">{(p) => <input {...p} className="input" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />}</FormField>
        <div className="form-row">
          <FormField label="Username">{(p) => <input {...p} className="input" autoCapitalize="none" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />}</FormField>
          <FormField label="Role">{(p) => (
            <select {...p} className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as 'MEMBER' | 'ADMIN' })}>
              <option value="MEMBER">Member</option><option value="ADMIN">Admin</option>
            </select>)}</FormField>
        </div>
        <FormField label="Temporary password" hint="At least 10 characters">{(p) => <input {...p} className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />}</FormField>
      </div>
    </ReusableModal>
  );
}

export function ResetPasswordDialog({ member, onClose }: { member: MemberDto | null; onClose: () => void }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!member) return;
    setBusy(true);
    try {
      await api.post(`/members/${member.id}/password`, { password: pw });
      toast.success('Password updated. Other sessions were signed out.');
      setPw(''); onClose();
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open={member !== null} onOpenChange={(o) => !o && onClose()} title={`New password for ${member?.displayName ?? ''}`}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || pw.length < 10} onClick={() => void submit()}>Save password</button></>}>
      <div className="form" style={{ marginTop: 16 }}>
        <FormField label="New password" hint="At least 10 characters">{(p) => <input {...p} className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />}</FormField>
      </div>
    </ReusableModal>
  );
}
