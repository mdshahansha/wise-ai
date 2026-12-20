import { useLocation } from 'react-router-dom';
import { ALL_NAV } from '../app/navigation';
import { AllSectionsButton } from './MobileNavigation';
import { NotificationBell } from './NotificationBell';
import { SyncStatusIndicator } from './SyncStatusIndicator';

export function AppHeader() {
  const { pathname } = useLocation();
  const item = ALL_NAV.find((n) => (n.path === '/' ? pathname === '/' : pathname.startsWith(n.path)));
  return (
    <header className="header">
      <h1 className="header-title">{item?.label ?? 'FlatMate'}</h1>
      <div className="header-actions">
        <span className="hide-desktop"><SyncStatusIndicator /></span>
        <AllSectionsButton />
        <NotificationBell />
      </div>
    </header>
  );
}
