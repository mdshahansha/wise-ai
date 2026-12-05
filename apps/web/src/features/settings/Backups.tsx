import type { BackupDto } from '@flatmate/shared';
import { DatabaseBackup } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, LoadingSkeleton } from '../../components/States';
import { useApi } from '../../hooks/useApi';
import { api, errorMessage } from '../../services/api';
import { toast } from '../../store/toastStore';

const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

/** Admin-only: copies of the host database, kept in the host's data folder. */
export function Backups() {
  const list = useApi<BackupDto[]>('/admin/backups');
  const [busy, setBusy] = useState(false);
  const backup = async () => {
    setBusy(true);
    try { const b = await api.post<BackupDto>('/admin/backups'); toast.success(`Backup saved: ${b.name}`); list.reload(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const latest = list.data?.[0];
  return (
    <section className="card">
      <div className="card-head">
        <h3 className="card-title">Backups</h3>
        <button className="btn btn-sm" disabled={busy || list.stale} onClick={() => void backup()}><DatabaseBackup size={14} />Back up now</button>
      </div>
      {list.loading && !list.data ? <div className="card-pad"><LoadingSkeleton rows={1} /></div>
        : list.error ? <ErrorState description={list.error} onRetry={list.reload} />
        : (
          <p className="card-pad muted" style={{ paddingTop: 12, paddingBottom: 16 }}>
            {latest ? `Latest: ${new Date(latest.createdAt).toLocaleString()} (${size(latest.sizeBytes)}). ${list.data!.length} kept on the host, newest 30.`
              : 'No backups yet. Back up before big changes, and copy the backups folder off the host now and then.'}
          </p>
        )}
    </section>
  );
}
