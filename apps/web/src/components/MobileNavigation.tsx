import { CreditCard, House, LayoutGrid, Plus, Receipt, UserRound } from 'lucide-react';
import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { ALL_NAV } from '../app/navigation';
import { ReusableModal } from './Dialogs';

/** Bottom tab bar on phones: Home, Expenses, Add, Payments, Profile. */
export function MobileNavigation() {
  return (
    <nav className="mobile-nav hide-desktop" aria-label="Main navigation">
      <NavLink to="/" end><House size={20} strokeWidth={1.75} />Home</NavLink>
      <NavLink to="/expenses"><Receipt size={20} strokeWidth={1.75} />Expenses</NavLink>
      <NavLink to="/extra" className="fab" aria-label="Add expense"><span><Plus size={22} strokeWidth={2} /></span></NavLink>
      <NavLink to="/payments"><CreditCard size={20} strokeWidth={1.75} />Payments</NavLink>
      <NavLink to="/settings"><UserRound size={20} strokeWidth={1.75} />Profile</NavLink>
    </nav>
  );
}

/** Phone-only header button listing every section (Rooms, Rentomojo, Reports, AI…). */
export function AllSectionsButton() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const go = (path: string) => { setOpen(false); navigate(path); };
  return (
    <>
      <button className="btn btn-ghost btn-icon hide-desktop" aria-label="All sections" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <LayoutGrid size={18} strokeWidth={1.75} />
      </button>
      <ReusableModal open={open} onOpenChange={setOpen} title="All sections">
        <ul className="section-grid">
          {ALL_NAV.map(({ path, label, icon: Icon }) => (
            <li key={path}>
              <button className="section-tile" onClick={() => go(path)}>
                <span className="cat-icon"><Icon size={18} strokeWidth={1.75} aria-hidden /></span>{label}
              </button>
            </li>
          ))}
        </ul>
      </ReusableModal>
    </>
  );
}
