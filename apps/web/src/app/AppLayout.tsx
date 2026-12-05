import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { AppSidebar } from '../components/AppSidebar';
import { OfflineBanner } from '../components/OfflineBanner';
import { MobileNavigation } from '../components/MobileNavigation';
import { LoadingSkeleton } from '../components/States';

export function AppLayout() {
  return (
    <div className="shell">
      <AppSidebar />
      <div className="main">
        <AppHeader />
        <main className="content" id="main">
          <OfflineBanner />
          <Suspense fallback={<LoadingSkeleton rows={4} height={20} />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <MobileNavigation />
    </div>
  );
}
