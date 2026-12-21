import {
  ChartNoAxesCombined, CreditCard, House, BedDouble, Receipt, PartyPopper, Sofa, Users, Sparkles, Settings, UsersRound,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem { path: string; label: string; icon: LucideIcon; phase: number; description: string }

export const NAV: { section: string; items: NavItem[] }[] = [
  { section: 'Overview', items: [
    { path: '/', label: 'Dashboard', icon: House, phase: 7, description: 'Household and personal summary.' },
  ] },
  { section: 'Money', items: [
    { path: '/rooms', label: 'Rooms & Rent', icon: BedDouble, phase: 3, description: 'Rooms, assignments and historical rent.' },
    { path: '/expenses', label: 'Expenses', icon: Receipt, phase: 3, description: 'Shared household bills and their splits.' },
    { path: '/extra', label: 'Extra Expenses', icon: PartyPopper, phase: 3, description: 'Parties, outings and anything with selected members.' },
    { path: '/rentomojo', label: 'Rentomojo Inventory', icon: Sofa, phase: 4, description: 'Rented furniture and appliances.' },
    { path: '/payments', label: 'Payments', icon: CreditCard, phase: 4, description: 'Balances, payments and verification.' },
  ] },
  { section: 'Household', items: [
    { path: '/groups', label: 'Groups', icon: UsersRound, phase: 9, description: 'Trips, movies and dinners with some flatmates. Separate money.' },
    { path: '/members', label: 'Members', icon: Users, phase: 3, description: 'Flatmate profiles and balances.' },
    { path: '/reports', label: 'Reports', icon: ChartNoAxesCombined, phase: 7, description: 'Trends, history and exports.' },
    { path: '/ai', label: 'AI Assistant', icon: Sparkles, phase: 8, description: 'Ask questions, scan bills, see insights.' },
    { path: '/settings', label: 'Settings', icon: Settings, phase: 3, description: 'Theme, devices, backups and more.' },
  ] },
];

export const ALL_NAV = NAV.flatMap((s) => s.items);
