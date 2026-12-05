export const ROLES = ['ADMIN', 'MEMBER'] as const;
export type Role = (typeof ROLES)[number];

export const EXPENSE_SOURCES = ['RENT', 'SHARED', 'RENTOMOJO', 'EXTRA'] as const;
export type ExpenseSource = (typeof EXPENSE_SOURCES)[number];

export const PAYMENT_STATUSES = ['PAID', 'PARTIALLY_PAID', 'PENDING', 'OVERDUE'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Icon values are lucide-react icon names (kebab-case). */
export const CATEGORY_ICONS = [
  'sofa', 'zap', 'wifi', 'shopping-basket', 'spray-can', 'wrench', 'house', 'receipt',
  'party-popper', 'utensils', 'car', 'ticket', 'shopping-bag', 'heart-pulse', 'bed-double',
  'armchair', 'wallet',
] as const;
export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

export interface DefaultCategory {
  name: string;
  icon: CategoryIcon;
  kind: 'BILL' | 'RENTOMOJO' | 'EXTRA' | 'RENT';
}

export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  { name: 'Room Rent', icon: 'bed-double', kind: 'RENT' },
  { name: 'Rentomojo', icon: 'sofa', kind: 'RENTOMOJO' },
  { name: 'Electricity', icon: 'zap', kind: 'BILL' },
  { name: 'Wi-Fi', icon: 'wifi', kind: 'BILL' },
  { name: 'Groceries', icon: 'shopping-basket', kind: 'BILL' },
  { name: 'Cleaning', icon: 'spray-can', kind: 'BILL' },
  { name: 'Maintenance', icon: 'wrench', kind: 'BILL' },
  { name: 'Household', icon: 'house', kind: 'BILL' },
  { name: 'Party & Celebration', icon: 'party-popper', kind: 'EXTRA' },
  { name: 'Food & Dining', icon: 'utensils', kind: 'EXTRA' },
  { name: 'Travel', icon: 'car', kind: 'EXTRA' },
  { name: 'Entertainment', icon: 'ticket', kind: 'EXTRA' },
  { name: 'Shopping', icon: 'shopping-bag', kind: 'EXTRA' },
  { name: 'Medical', icon: 'heart-pulse', kind: 'EXTRA' },
  { name: 'Other', icon: 'receipt', kind: 'EXTRA' },
];
