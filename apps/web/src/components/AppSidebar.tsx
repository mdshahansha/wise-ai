import { NavLink } from 'react-router-dom';
import { House } from 'lucide-react';
import { NAV } from '../app/navigation';
import { ThemeSwitcher } from './ThemeSwitcher';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import { MemberAvatar } from './MemberAvatar';
import { useAuth } from '../store/authStore';

export function AppSidebar() {
  const me = useAuth((s) => s.me);
  return (
    <aside className="sidebar" aria-label="Main navigation">
      <div className="brand">
        <span className="brand-mark" aria-hidden><House size={16} /></span>
        <div><div className="brand-name">FlatMate</div><div className="brand-tag">Shared Living, Simplified.</div></div>
      </div>
      <nav>
        {NAV.map((section) => (
          <div key={section.section}>
            <div className="nav-section">{section.section}</div>
            {section.items.map(({ path, label, icon: Icon }) => (
              <NavLink key={path} to={path} end={path === '/'} className="nav-link">
                <Icon size={17} strokeWidth={1.75} aria-hidden />{label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        {me && (
          <NavLink to="/settings" className="nav-link" style={{ padding: '8px' }}>
            <MemberAvatar name={me.member.displayName} size={28} />
            <span style={{ minWidth: 0 }}><span className="row-title" style={{ display: 'block', color: 'var(--c-text)' }}>{me.member.displayName}</span><span className="row-sub">{me.flat.name}</span></span>
          </NavLink>
        )}
        <SyncStatusIndicator />
        <ThemeSwitcher />
      </div>
    </aside>
  );
}
