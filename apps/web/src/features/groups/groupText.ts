import type { CategoryDto, GroupCategory, GroupKind } from '@flatmate/shared';
import type { CategoryIcon } from '@flatmate/shared';

export const KIND_LABEL: Record<GroupKind, string> = { TRIP: 'Trip', MOVIE: 'Movie', DINNER: 'Dinner', OTHER: 'Other' };
export const KIND_ICON: Record<GroupKind, CategoryIcon> = { TRIP: 'car', MOVIE: 'ticket', DINNER: 'utensils', OTHER: 'party-popper' };
export const CATEGORY: Record<GroupCategory, { name: string; icon: CategoryIcon }> = {
  FOOD: { name: 'Food & drinks', icon: 'utensils' }, TRAVEL: { name: 'Travel', icon: 'car' }, STAY: { name: 'Stay', icon: 'bed-double' },
  TICKETS: { name: 'Tickets', icon: 'ticket' }, SHOPPING: { name: 'Shopping', icon: 'shopping-bag' }, OTHER: { name: 'Other', icon: 'receipt' },
};
/** Group categories in the shape the shared expense form expects. */
export const GROUP_FORM_CATEGORIES: CategoryDto[] = (Object.keys(CATEGORY) as GroupCategory[]).map((id) => ({ id, name: CATEGORY[id].name, icon: CATEGORY[id].icon, kind: 'EXTRA', archived: false }));
