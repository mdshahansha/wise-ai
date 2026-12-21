import type { PushStatusDto } from '@flatmate/shared';
import { BellRing } from 'lucide-react';
import { useState } from 'react';
import { LoadingSkeleton } from '../../components/States';
import { useApi } from '../../hooks/useApi';
import { api, errorMessage } from '../../services/api';
import { dropPushSubscription, pushSupport, turnOnPush } from '../../services/push';
import { toast } from '../../store/toastStore';

const WHY = {
  'needs-https': 'Alerts need the https:// address of your FlatMate host. Open the app from that address first.',
  'needs-install': 'On iPhone and iPad, first tap Share, then Add to Home Screen. Open FlatMate from there and come back here.',
  unsupported: 'This browser cannot show alerts while FlatMate is closed.',
} as const;

/** Alerts for this device only. Permission is asked for when the switch is turned on, never before. */
export function DeviceAlerts() {
  const status = useApi<PushStatusDto>('/push');
  const [busy, setBusy] = useState(false);
  const support = pushSupport();
  const s = status.data;
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); status.reload(); }
  };
  const blocked = support !== 'ok' ? WHY[support] : s && !s.webKey ? 'Not set up on the host yet. Whoever runs it can follow docs/DEVICE_ALERTS.md.' : null;
  return (
    <section className="card">
      <div className="card-head"><h3 className="card-title">Alerts on this device</h3><BellRing size={16} className="muted" aria-hidden /></div>
      <div className="card-pad stack gap-3">
        <p className="muted m-0">Hear about payments even when FlatMate is closed. The bell in the app works either way.</p>
        {blocked ? <div className="notice">{blocked}</div> : !s ? <LoadingSkeleton rows={1} /> : (
          <>
            <label className="row check-row">
              <input type="checkbox" checked={s.on} disabled={busy} onChange={(e) => void (e.target.checked
                ? run(() => turnOnPush(s.webKey!, false), 'Alerts are on for this device')
                : run(async () => { await api.del('/push'); await dropPushSubscription(); }, 'Alerts are off for this device'))} />
              <span>Send alerts to this device</span>
            </label>
            {s.on && (
              <>
                <label className="row check-row">
                  <input type="checkbox" checked={s.showDetails} disabled={busy} onChange={(e) => { const on = e.target.checked; void run(() => turnOnPush(s.webKey!, on), on ? 'Names and amounts will show' : 'Names and amounts are hidden'); }} />
                  <span>Show names and amounts<br /><span className="row-sub">Anyone who can see your lock screen could read them.</span></span>
                </label>
                <button className="btn btn-sm" style={{ justifySelf: 'start', alignSelf: 'flex-start' }} disabled={busy} onClick={() => void run(() => api.post('/push/test'), 'Test alert sent')}>Send a test alert</button>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
