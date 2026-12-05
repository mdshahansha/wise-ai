import { AlertTriangle, Inbox, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState({ icon: Icon = Inbox, title, description, action }: {
  icon?: LucideIcon; title: string; description?: string; action?: ReactNode;
}) {
  return (
    <div className="state" role="status">
      <span className="state-icon" aria-hidden><Icon size={22} strokeWidth={1.75} /></span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', description, onRetry }: {
  title?: string; description?: string; onRetry?: () => void;
}) {
  return (
    <div className="state state-error" role="alert">
      <span className="state-icon" aria-hidden><AlertTriangle size={22} strokeWidth={1.75} /></span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {onRetry && <button className="btn" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function LoadingSkeleton({ rows = 3, height = 16 }: { rows?: number; height?: number }) {
  return (
    <div className="stack" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ height, width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}
