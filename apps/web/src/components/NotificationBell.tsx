import { formatRupees } from '@flatmate/financial-engine';
import type { NotificationDto, NotificationsDto } from '@flatmate/shared';
import { Bell, BellOff, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { useApi } from '../hooks/useApi';
import { useMembers } from '../hooks/useReference';
import { api, errorMessage } from '../services/api';
import { useAuth } from '../store/authStore';
import { toast } from '../store/toastStore';
import { formatDate } from '../utils/date';
import { ReusableModal } from './Dialogs';
import { EmptyState, ErrorState, LoadingSkeleton } from './States';
import { ReceivedButtons } from './WaitingPayments';

function textOf(n: NotificationDto, nameOf: (id: string) => string, meId: string): string {
  const { payment: p } = n;
  const amount = formatRupees(p.amount);
  const from = nameOf(p.fromMemberId); const to = nameOf(p.toMemberId);
  const where = n.group ? ` · ${n.group.name}` : '';
  if (n.kind === 'PAYMENT_REQUEST') {
    return (p.createdBy === p.fromMemberId ? `${from} says they paid you ${amount}` : `${nameOf(p.createdBy)} recorded that ${from} paid you ${amount}`) + where;
  }
  const whose = p.fromMemberId === meId ? `your ${amount}` : `${amount} from ${from}`;
  return (n.kind === 'PAYMENT_APPROVED' ? `${to} received ${whose}` : `${to} says ${whose} has not arrived`) + where;
}

/** What happened to a request that no longer needs an answer. */
const outcome = (n: NotificationDto) => (n.payment.cancelled ? 'Cancelled' : n.payment.status === 'VERIFIED' ? 'You confirmed this' : 'You said it has not arrived');

export function NotificationBell() {
  const meId = useAuth((s) => s.me)!.member.id;
  const [open, setOpen] = useState(false);
  const list = useApi<NotificationsDto>('/notifications');
  const members = useMembers();
  const nameOf = (id: string) => (members.data?.find((m) => m.id === id)?.displayName ?? 'A former flatmate').split(' ')[0]!;
  const unread = list.data?.unread ?? 0;
  const markRead = async (ids?: string[]) => {
    try { await api.post('/notifications/read', ids ? { ids } : {}); list.reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const answered = () => { list.reload(); window.dispatchEvent(new CustomEvent('flatmate:synced')); };
  return (
    <>
      <button className="btn btn-ghost btn-icon bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} title="Notifications" onClick={() => { setOpen(true); list.reload(); }}>
        <Bell size={18} strokeWidth={1.75} />
        {unread > 0 && <span className="bell-count" aria-hidden>{unread > 99 ? '99+' : unread}</span>}
      </button>
      <ReusableModal open={open} onOpenChange={setOpen} title="Notifications" wide
        footer={<>
          {unread > 0 && <button className="btn" onClick={() => void markRead()}><CheckCheck size={15} />Mark all as read</button>}
          <button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button>
        </>}>
        {!list.data ? (list.error ? <ErrorState description={list.error} onRetry={list.reload} /> : <LoadingSkeleton rows={3} />)
          : list.data.items.length === 0 ? <EmptyState icon={BellOff} title="Nothing yet" description="You’ll hear here when someone pays you, or answers a payment of yours." />
          : (
            <ul className="list notif-list">
              {list.data.items.map((n) => (
                <li className={`notif${n.readAt ? '' : ' is-unread'}`} key={n.id}>
                  <div className="notif-text">{!n.readAt && <span className="sr-only">Unread. </span>}{textOf(n, nameOf, meId)}</div>
                  <div className="row-sub">{formatDate(n.createdAt.slice(0, 10))}{n.kind === 'PAYMENT_REQUEST' && n.payment.status !== 'PENDING_VERIFICATION' ? ` · ${outcome(n)}` : ''}</div>
                  <div className="row notif-actions">
                    {n.kind === 'PAYMENT_REQUEST' && n.payment.status === 'PENDING_VERIFICATION'
                      ? <ReceivedButtons payment={n.payment} from={nameOf(n.payment.fromMemberId)} onDone={answered} basePath={n.group ? `/groups/${n.group.id}/payments` : '/payments'} />
                      : !n.readAt && <button className="btn btn-sm btn-ghost" onClick={() => void markRead([n.id])}>Mark as read</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
      </ReusableModal>
    </>
  );
}
