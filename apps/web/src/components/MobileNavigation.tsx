import { CreditCard, House, Menu, Plus, Receipt } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { ALL_NAV } from '../app/navigation';
import { ReusableModal } from './Dialogs';

export function MobileNavigation() {
  const [moreOpen, setMoreOpen] = useState(false);
  const navigate = useNavigate();
  const go = (path: string) => { setMoreOpen(false); navigate(path); };
  return (
    <>
      <nav className="mobile-nav hide-desktop" aria-label="Main navigation">
        <NavLink to="/" end><House size={20} strokeWidth={1.75} />Home</NavLink>
        <NavLink to="/expenses"><Receipt size={20} strokeWidth={1.75} />Expenses</NavLink>
        <NavLink to="/extra" className="fab" aria-label="Add expense"><span><Plus size={20} /></span></NavLink>
        <NavLink to="/payments"><CreditCard size={20} strokeWidth={1.75} />Payments</NavLink>
        <button onClick={() => setMoreOpen(true)} aria-haspopup="dialog"><Menu size={20} strokeWidth={1.75} />More</button>
      </nav>
      <ReusableModal open={moreOpen} onOpenChange={setMoreOpen} title="All sections">
        <ul className="list" style={{ marginTop: 12 }}>
          {ALL_NAV.map(({ path, label, icon: Icon }) => (
            <li key={path}>
              <button className="nav-link" style={{ width: '100%', border: 0, background: 'none', padding: '12px' }} onClick={() => go(path)}>
                <Icon size={18} strokeWidth={1.75} aria-hidden />{label}
              </button>
            </li>
          ))}
        </ul>
      </ReusableModal>
    </>
  );
}
