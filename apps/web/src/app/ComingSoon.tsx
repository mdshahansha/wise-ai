import { useLocation } from 'react-router-dom';
import { ALL_NAV } from './navigation';
import { EmptyState } from '../components/States';

/** Honest placeholder for modules not built yet. No fake data, no dead buttons. */
export default function ComingSoon() {
  const { pathname } = useLocation();
  const item = ALL_NAV.find((n) => n.path !== '/' && pathname.startsWith(n.path));
  if (!item) return <EmptyState title="Page not found" description="This page does not exist." />;
  return (
    <div className="card">
      <EmptyState icon={item.icon} title={item.label} description={`${item.description} This module is scheduled for Phase ${item.phase} and is not available yet.`} />
    </div>
  );
}
