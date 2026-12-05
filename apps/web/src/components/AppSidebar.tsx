import { NavLink } from 'react-router-dom';
import { House } from 'lucide-react';
import { NAV } from '../app/navigation';
import { ThemeSwitcher } from './ThemeSwitcher';
import { SyncStatusIndicator } from './SyncStatusIndicator';

export function AppSidebar() {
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
        <SyncStatusIndicator />
        <ThemeSwitcher />
      </div>
    </aside>
  );
}
