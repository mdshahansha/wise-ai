import type { PaymentStatus } from '@flatmate/shared';

const MAP: Record<PaymentStatus, { label: string; tone: string }> = {
  PAID: { label: 'Paid', tone: 'success' },
  PARTIALLY_PAID: { label: 'Partially paid', tone: 'info' },
  PENDING: { label: 'Pending', tone: 'warning' },
  OVERDUE: { label: 'Overdue', tone: 'error' },
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { label, tone } = MAP[status];
  return <span className={`badge badge-${tone}`}><span className="dot" />{label}</span>;
}
