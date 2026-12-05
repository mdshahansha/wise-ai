import { Bell } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { ALL_NAV } from '../app/navigation';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import { ThemeSwitcher } from './ThemeSwitcher';

export function AppHeader() {
  const { pathname } = useLocation();
  const item = ALL_NAV.find((n) => (n.path === '/' ? pathname === '/' : pathname.startsWith(n.path)));
  return (
    <header className="header">
      <h1 className="header-title">{item?.label ?? 'FlatMate'}</h1>
      <div className="header-actions">
        <span className="hide-desktop"><SyncStatusIndicator /></span>
        <span className="hide-desktop"><ThemeSwitcher /></span>
        <button className="btn btn-ghost btn-icon" aria-label="Notifications (none yet)" title="Notifications">
          <Bell size={18} strokeWidth={1.75} />
        </button>
      </div>
    </header>
  );
}
