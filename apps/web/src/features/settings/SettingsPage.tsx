import { KeyRound, LogOut, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../../components/Dialogs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { ErrorState, LoadingSkeleton } from '../../components/States';
import { SkinPicker, ThemeSwitcher } from '../../components/ThemeSwitcher';
import { useApi } from '../../hooks/useApi';
import { api, errorMessage } from '../../services/api';
import { useAuth } from '../../store/authStore';
import { toast } from '../../store/toastStore';
import { formatDate } from '../../utils/date';
import { ResetPasswordDialog } from '../members/MembersPage';
import { PendingChanges } from '../sync/PendingChanges';
import { DeviceAlerts } from './DeviceAlerts';
import { Backups } from './Backups';
import { useSyncStore } from '../../store/syncStore';

interface Device { id: string; memberId: string; name: string; lastSeenAt: string; revokedAt: string | null }

export default function SettingsPage() {
  const { me, logout } = useAuth();
  const devices = useApi<Device[]>('/devices');
  const [pw, setPw] = useState(false);
  const [revoke, setRevoke] = useState<Device | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const unsent = useSyncStore((s) => s.pendingCount + s.failedCount);
  if (!me) return null;
  const mine = (devices.data ?? []).filter((d) => d.memberId === me.member.id);

  const doRevoke = async () => {
    if (!revoke) return;
    try { await api.post(`/devices/${revoke.id}/revoke`); toast.success(`${revoke.name} signed out`); devices.reload(); }
    catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <div className="page-head"><div><h2 className="page-title">Settings</h2><p className="page-sub">Your account, appearance and devices.</p></div></div>

      <section className="card">
        <div className="card-head"><h3 className="card-title">Account</h3></div>
        <div className="list-row">
          <MemberAvatar name={me.member.displayName} size={40} />
          <div className="row-main"><div className="row-title">{me.member.displayName}</div><div className="row-sub">@{me.member.username} · {me.member.role === 'ADMIN' ? 'Admin' : 'Member'} · {me.flat.name}</div></div>
        </div>
        <div className="row card-pad pad-list wrap">
          <button className="btn" onClick={() => setPw(true)}><KeyRound size={15} />Change password</button>
          <button className="btn" onClick={() => setConfirmLogout(true)}><LogOut size={15} />Sign out</button>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h3 className="card-title">Appearance</h3><ThemeSwitcher /></div>
        <div className="card-pad stack">
          <SkinPicker />
          <p className="muted">Pick a look, then light, dark, or follow your device. Saved on this device.</p>
        </div>
      </section>

      <DeviceAlerts />

      <section className="card">
        <div className="card-head"><h3 className="card-title">Your devices</h3><ShieldCheck size={16} className="muted" /></div>
        {devices.loading && !devices.data ? <div className="card-pad"><LoadingSkeleton rows={2} /></div>
          : devices.error ? <ErrorState description={devices.error} onRetry={devices.reload} />
          : (
            <ul className="list">
              {mine.map((d) => (
                <li className="list-row" key={d.id}>
                  <span className="summary-icon"><MonitorSmartphone size={16} /></span>
                  <div className="row-main">
                    <div className="row-title">{d.name}{d.id === me.deviceId && <span className="muted"> (this device)</span>}</div>
                    <div className="row-sub">Last active {formatDate(d.lastSeenAt.slice(0, 10))}</div>
                  </div>
                  {d.revokedAt ? <span className="badge badge-neutral">Signed out</span>
                    : d.id !== me.deviceId && <button className="btn btn-sm" onClick={() => setRevoke(d)}>Sign out</button>}
                </li>
              ))}
            </ul>
          )}
      </section>

      <PendingChanges />

      {me.member.role === 'ADMIN' && <Backups />}

      {me.member.role === 'ADMIN' && <ActivityLog />}

      <ResetPasswordDialog member={pw ? me.member : null} onClose={() => setPw(false)} />
      <ConfirmDialog open={revoke !== null} onOpenChange={(o) => !o && setRevoke(null)} title={`Sign out ${revoke?.name ?? ''}?`}
        description="That device will need to sign in again." confirmLabel="Sign out device" destructive onConfirm={() => void doRevoke()} />
      <ConfirmDialog open={confirmLogout} onOpenChange={setConfirmLogout} title="Sign out of FlatMate?" description={unsent > 0
          ? `${unsent} change${unsent === 1 ? '' : 's'} on this device ${unsent === 1 ? 'has' : 'have'} not reached the host and will be lost. Signing out also removes saved data from this device.`
          : 'You will need your password to sign in again. Saved data is removed from this device.'}
        confirmLabel="Sign out" destructive={unsent > 0} onConfirm={() => void logout()} />
    </div>
  );
}

function ActivityLog() {
  const log = useApi<{ id: string; actorMemberId: string | null; action: string; entity: string; at: string }[]>('/audit?limit=30');
  const members = useApi<{ id: string; displayName: string }[]>('/members');
  const nameOf = (id: string | null) => (id ? members.data?.find((m) => m.id === id)?.displayName ?? 'Unknown' : 'System');
  return (
    <section className="card">
      <div className="card-head"><h3 className="card-title">Activity log</h3><span className="row-sub">Admin only · append-only</span></div>
      {log.loading && !log.data ? <div className="card-pad"><LoadingSkeleton rows={3} /></div>
        : log.error ? <ErrorState description={log.error} onRetry={log.reload} />
        : (
          <ul className="list">
            {(log.data ?? []).map((a) => (
              <li className="list-row" key={a.id} style={{ padding: '8px 20px' }}>
                <div className="row-main"><span className="row-title fw-400"><b>{nameOf(a.actorMemberId)}</b> · {a.action.replace(/_/g, ' ')} {a.entity.replace(/_/g, ' ')}</span></div>
                <span className="row-sub">{new Date(a.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
