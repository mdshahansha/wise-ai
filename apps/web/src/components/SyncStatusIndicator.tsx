import { AlertTriangle, CloudOff, RefreshCw, CheckCircle2, GitMerge, Clock } from 'lucide-react';
import { useSyncStore, type SyncState } from '../store/syncStore';

const MAP: Record<SyncState, { label: string; tone: string; Icon: typeof RefreshCw }> = {
  synced: { label: 'Synced', tone: 'success', Icon: CheckCircle2 },
  offline: { label: 'Offline', tone: 'neutral', Icon: CloudOff },
  pending: { label: 'Pending sync', tone: 'warning', Icon: Clock },
  syncing: { label: 'Syncing', tone: 'info', Icon: RefreshCw },
  failed: { label: 'Sync failed', tone: 'error', Icon: AlertTriangle },
  conflict: { label: 'Needs review', tone: 'error', Icon: GitMerge },
  unknown: { label: 'Host not connected', tone: 'neutral', Icon: CloudOff },
};

export function SyncStatusIndicator() {
  const { state, pendingCount, failedCount } = useSyncStore();
  const { label, tone, Icon } = MAP[state];
  return (
    <span className={`badge badge-${tone}`} role="status" aria-live="polite">
      <Icon size={12} className={state === 'syncing' ? 'spin' : undefined} />
      {label}{state === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : state === 'failed' && failedCount > 0 ? ` (${failedCount})` : ''}
    </span>
  );
}
