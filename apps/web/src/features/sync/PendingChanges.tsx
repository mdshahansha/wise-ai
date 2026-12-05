import { AlertTriangle, Clock, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../../components/Dialogs';
import type { OutboxEntry } from '../../services/localDb';
import { discardEntry, listOutbox, retryEntry } from '../../services/outbox';
import { syncNow } from '../../services/syncEngine';
import { useSyncStore } from '../../store/syncStore';
import { toast } from '../../store/toastStore';

/** Writes saved on this device that have not reached the host yet, with retry and discard. */
export function PendingChanges() {
  const { pendingCount, failedCount, state, lastSyncedAt } = useSyncStore();
  const [items, setItems] = useState<OutboxEntry[]>([]);
  const [discard, setDiscard] = useState<OutboxEntry | null>(null);
  const load = useCallback(() => { void listOutbox().then(setItems); }, []);
  useEffect(load, [load, pendingCount, failedCount, state]);

  const sync = async () => { await syncNow(); load(); };
  const retry = async (e: OutboxEntry) => {
    const r = await retryEntry(e.id!);
    if (r.failed) toast.error('The host still rejected it. Check the details or discard it.');
    load();
  };

  return (
    <section className="card">
      <div className="card-head">
        <h3 className="card-title">Changes on this device</h3>
        <button className="btn btn-sm" disabled={state === 'syncing'} onClick={() => void sync()}>
          <RefreshCw size={14} className={state === 'syncing' ? 'spin' : undefined} />Sync now
        </button>
      </div>
      {items.length === 0 ? (
        <p className="card-pad muted" style={{ paddingTop: 12, paddingBottom: 16 }}>
          Everything is sent to the host.{lastSyncedAt ? ` Last checked ${new Date(lastSyncedAt).toLocaleTimeString()}.` : ''}
        </p>
      ) : (
        <ul className="list">
          {items.map((e) => (
            <li className="list-row" key={e.id}>
              <span className="summary-icon">{e.status === 'failed' ? <AlertTriangle size={16} /> : <Clock size={16} />}</span>
              <div className="row-main">
                <div className="row-title">{e.label}</div>
                <div className="row-sub">
                  {e.status === 'failed' ? `Rejected by host: ${e.lastError ?? 'unknown reason'}` : `Waiting for the host · saved ${new Date(e.createdAt).toLocaleString()}`}
                </div>
              </div>
              {e.status === 'failed' && <button className="btn btn-sm" onClick={() => void retry(e)}>Retry</button>}
              <button className="btn btn-sm btn-ghost" aria-label={`Discard ${e.label}`} onClick={() => setDiscard(e)}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={discard !== null} onOpenChange={(o) => !o && setDiscard(null)} title={`Discard ${discard?.label ?? ''}?`}
        description="It was never saved on the host, so it will be gone for good." confirmLabel="Discard" destructive
        onConfirm={() => { if (discard) void discardEntry(discard.id!).then(load); }} />
    </section>
  );
}
