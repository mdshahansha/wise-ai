import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { ErrorState, LoadingSkeleton } from '../components/States';
import { LoginPage, SetupPage } from '../features/auth/AuthPages';
import { useAuth } from '../store/authStore';
import { Toaster } from '../components/Toaster';

export function AuthGate() {
  const { status, init } = useAuth();
  useEffect(() => { void init(); }, [init]);
  let body;
  if (status === 'loading') body = <div className="auth-wrap"><div style={{ width: 320 }}><LoadingSkeleton rows={3} /></div></div>;
  else if (status === 'unreachable') body = <div className="auth-wrap"><ErrorState title="Can’t reach the FlatMate host" description="The host computer may be switched off, or you are not connected to the flat’s private network. Sign in once while connected, and this device keeps your data for offline use." onRetry={() => void init()} /></div>;
  else if (status === 'needsSetup') body = <SetupPage />;
  else if (status === 'anonymous') body = <LoginPage />;
  else body = <Outlet />;
  return <>{body}<Toaster /></>;
}
