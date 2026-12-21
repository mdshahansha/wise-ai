import { formatRupees } from '@flatmate/financial-engine';
import type { PaymentDto } from '@flatmate/shared';
import { ReusableModal } from '../../components/Dialogs';
import { ErrorState, LoadingSkeleton } from '../../components/States';
import { ReceivedButtons } from '../../components/WaitingPayments';
import { useApi } from '../../hooks/useApi';
import { formatDate } from '../../utils/date';

const STATUS = { PENDING_VERIFICATION: 'Waiting for approval', VERIFIED: 'Confirmed', REJECTED: 'Not received' } as const;

/** One payment, opened from a device alert (`/payments?payment=…`). */
export function PaymentDialog({ id, meId, nameOf, onClose, onChanged, basePath = '/payments' }: { id: string; meId: string; nameOf: (id: string) => string; onClose: () => void; onChanged: () => void; basePath?: string }) {
  const p = useApi<PaymentDto>(`${basePath}/${encodeURIComponent(id)}`);
  const d = p.data;
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title={d ? formatRupees(d.amount) : 'Payment'}
      description={d ? `${nameOf(d.fromMemberId)} → ${nameOf(d.toMemberId)} on ${formatDate(d.paidOn)}` : undefined}
      footer={<button className="btn" onClick={onClose}>Close</button>}>
      {p.error ? <ErrorState description={p.error} onRetry={p.reload} /> : !d ? <LoadingSkeleton rows={2} /> : (
        <div className="stack mt-4">
          <div>{d.reversedBy ? 'Reversed' : d.cancelled ? 'Cancelled' : STATUS[d.status]}{d.notes ? ` · ${d.notes}` : ''}</div>
          {d.status === 'PENDING_VERIFICATION' && d.toMemberId === meId && <ReceivedButtons payment={d} from={nameOf(d.fromMemberId)} basePath={basePath} onDone={() => { p.reload(); onChanged(); }} />}
        </div>
      )}
    </ReusableModal>
  );
}
