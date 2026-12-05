import { CloudOff } from 'lucide-react';
import { useSyncStore } from '../store/syncStore';

/** Tells the user they are looking at saved data and where their new entries go. */
export function OfflineBanner() {
  const { state, pendingCount } = useSyncStore();
  if (state !== 'offline' && state !== 'unknown') return null;
  return (
    <div className="offline-banner" role="status">
      <CloudOff size={15} />
      <span>
        {state === 'offline' ? 'You are offline.' : 'The FlatMate host is not reachable.'} Showing data saved on this device.
        {' '}New expenses and payments are kept here{pendingCount ? ` (${pendingCount} waiting)` : ''} and sent when the host is back.
      </span>
    </div>
  );
}
