import {
  Armchair, BedDouble, Car, HeartPulse, House, PartyPopper, Receipt, ShoppingBag, ShoppingBasket,
  Sofa, SprayCan, Ticket, Utensils, Wallet, Wifi, Wrench, Zap, type LucideIcon,
} from 'lucide-react';
import type { CategoryIcon } from '@flatmate/shared';

// Static map keeps the bundle tree-shaken (no dynamic icon import).
const ICONS: Record<CategoryIcon, LucideIcon> = {
  sofa: Sofa, zap: Zap, wifi: Wifi, 'shopping-basket': ShoppingBasket, 'spray-can': SprayCan,
  wrench: Wrench, house: House, receipt: Receipt, 'party-popper': PartyPopper, utensils: Utensils,
  car: Car, ticket: Ticket, 'shopping-bag': ShoppingBag, 'heart-pulse': HeartPulse,
  'bed-double': BedDouble, armchair: Armchair, wallet: Wallet,
};

export function ExpenseCategoryIcon({ icon, label, size = 34 }: { icon: CategoryIcon; label?: string; size?: number }) {
  const Icon = ICONS[icon] ?? Receipt;
  return (
    <span className="cat-icon" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <Icon size={Math.round(size * 0.5)} strokeWidth={1.75} />
    </span>
  );
}
