import { formatRupees } from '@flatmate/financial-engine';
import { GROUP_KINDS, type CategoryIcon, type GroupDto, type GroupKind } from '@flatmate/shared';
import { Check, Plus, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ReusableModal } from '../../components/Dialogs';
import { ExpenseCategoryIcon } from '../../components/ExpenseCategoryIcon';
import { FormField } from '../../components/Inputs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { useApi } from '../../hooks/useApi';
import { useMembers } from '../../hooks/useReference';
import { api, errorMessage } from '../../services/api';
import { useAuth } from '../../store/authStore';
import { toast } from '../../store/toastStore';
import { KIND_ICON, KIND_LABEL } from './groupText';

export default function GroupsPage() {
  const meId = useAuth((s) => s.me)!.member.id;
  const groups = useApi<GroupDto[]>('/groups');
  const members = useMembers();
  const [creating, setCreating] = useState(false);
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.displayName ?? 'Former member';
  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Groups</h2><p className="page-sub">Trips, movies and dinners with some of your flatmates. Their money stays separate from the flat’s.</p></div>
        <button className="btn btn-primary" disabled={!members.data} onClick={() => setCreating(true)}><Plus size={16} />New group</button>
      </div>
      {groups.error && !groups.data ? <div className="card"><ErrorState description={groups.error} onRetry={groups.reload} /></div>
        : !groups.data ? <div className="card card-pad"><LoadingSkeleton rows={3} /></div>
        : groups.data.length === 0 ? <div className="card"><EmptyState icon={UsersRound} title="No groups yet" description="Make one for a trip or a night out. Only the flatmates you add can see it." /></div>
        : (
          <div className="grid group-grid">
            {groups.data.map((g) => {
              const mine = g.members.find((m) => m.memberId === meId)?.net ?? 0;
              return (
                <Link key={g.id} to={`/groups/${g.id}`} className="card group-card">
                  <div className="row"><ExpenseCategoryIcon icon={KIND_ICON[g.kind] as CategoryIcon} label={KIND_LABEL[g.kind]} /><div className="row-main"><div className="row-title">{g.name}</div><div className="row-sub">{KIND_LABEL[g.kind]} · {g.members.length} people{g.status === 'CLOSED' ? ' · Closed' : ''}</div></div></div>
                  <div className="row group-card-foot">
                    <span className="row-sub">Spent <span className="num">{formatRupees(g.total)}</span></span>
                    <span className={`num fw-600 ${mine < 0 ? 'text-error' : mine > 0 ? 'text-success' : ''}`}>{mine === 0 ? 'Even' : mine < 0 ? `You owe ${formatRupees(-mine)}` : `You’re owed ${formatRupees(mine)}`}</span>
                  </div>
                  <div className="avatar-row">{g.members.map((m) => <MemberAvatar key={m.memberId} name={nameOf(m.memberId)} size={24} />)}</div>
                </Link>
              );
            })}
          </div>
        )}
      {creating && members.data && <CreateGroup meId={meId} flatmates={members.data.filter((m) => m.active && m.id !== meId)} onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateGroup({ meId, flatmates, onClose }: { meId: string; flatmates: { id: string; displayName: string }[]; onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GroupKind>('TRIP');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const g = await api.post<GroupDto>('/groups', { name: name.trim(), kind, memberIds: picked });
      toast.success(`${g.name} created`);
      navigate(`/groups/${g.id}`);
    } catch (e) { toast.error(errorMessage(e)); setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title="New group" description="You manage it. Only the flatmates you add will see it, its money and its notifications."
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !name.trim()} onClick={() => void submit()}>Create group</button></>}>
      <div className="form mt-4">
        <FormField label="Name">{(p) => <input {...p} className="input" placeholder="e.g. Goa Trip" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</FormField>
        <div className="field"><span className="text-sm fw-500">Type</span>
          <div className="segmented segmented-lg" role="radiogroup" aria-label="Type">{GROUP_KINDS.map((k) => <button type="button" key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>)}</div>
        </div>
        <div className="field"><span className="text-sm fw-500">Flatmates</span>
          <div className="chips">
            {flatmates.map((m) => (
              <button type="button" key={m.id} className="chip" aria-pressed={picked.includes(m.id)} onClick={() => setPicked(picked.includes(m.id) ? picked.filter((x) => x !== m.id) : [...picked, m.id])}>
                <MemberAvatar name={m.displayName} size={26} />{m.displayName}{picked.includes(m.id) && <Check size={14} />}
              </button>
            ))}
          </div>
          <span className="field-hint">You’re in it too{meId ? '' : ''}. You can add more people later.</span>
        </div>
      </div>
    </ReusableModal>
  );
}
