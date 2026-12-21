/**
 * Mirrors of the host DTOs in packages/shared/src/api.ts. The mobile app is outside the pnpm
 * workspace, so these are copied; keep them in step with the shared package.
 */
export interface MemberDto {
  id: string; displayName: string; role: 'ADMIN' | 'MEMBER'; active: boolean; username: string; version: number;
}
export interface MeDto { member: MemberDto; flat: { id: string; name: string }; deviceId: string }

export type ExpenseSource = 'RENT' | 'SHARED' | 'RENTOMOJO' | 'EXTRA';
export interface CategoryDto { id: string; name: string; icon: string; kind: 'RENT' | 'BILL' | 'RENTOMOJO' | 'EXTRA'; archived: boolean }
export interface ExpenseDto {
  id: string; periodYm: string; categoryId: string; source: ExpenseSource; title: string;
  description: string | null; notes: string | null; total: number; expenseDate: string; billingFrom: string | null; billingTo: string | null;
  dueDate: string | null; allocationMethod: string; status: 'DRAFT' | 'CONFIRMED' | 'VOID'; createdBy: string; version: number;
  createdAt: string; updatedAt: string; shares: { memberId: string; amount: number; paid: number }[]; payers: { memberId: string; amount: number }[];
}
export interface CreateExpenseRequest {
  idempotencyKey: string; source: 'SHARED' | 'EXTRA'; categoryId: string; title: string; notes?: string;
  total: number; expenseDate: string; dueDate?: string;
  split: { method: 'EQUAL'; participants: string[] };
  payers: { memberId: string; amount: number }[];
}

export const PAYMENT_METHODS = ['UPI', 'CASH', 'BANK_TRANSFER', 'CARD', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export interface PaymentDto {
  id: string; fromMemberId: string; toMemberId: string; amount: number; paidOn: string; method: PaymentMethod;
  reference: string | null; notes: string | null; kind: 'PAYMENT' | 'REVERSAL'; reversesPaymentId: string | null;
  reversedBy: string | null; status: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED'; createdBy: string; createdAt: string;
  verifiedBy: string | null; verifiedAt: string | null; allocated: number; cancelled?: boolean; possibleDuplicateOf?: string | null;
}
export interface CreatePaymentRequest {
  idempotencyKey: string; fromMemberId: string; toMemberId: string; amount: number; paidOn: string; method: PaymentMethod; reference?: string; notes?: string;
}
export interface MemberBalanceDto { memberId: string; net: number; monthResponsibility: number; monthPaidForHousehold: number; pendingVerification: number }
export interface WaitingPaymentDto { id: string; fromMemberId: string; toMemberId: string; createdBy: string; amount: number; paidOn: string }
export interface BalancesDto { month: string; members: MemberBalanceDto[]; waiting?: WaitingPaymentDto[] }
export interface NotificationDto {
  id: string; kind: 'PAYMENT_REQUEST' | 'PAYMENT_APPROVED' | 'PAYMENT_REJECTED'; createdAt: string; readAt: string | null;
  group: { id: string; name: string } | null;
  payment: WaitingPaymentDto & { status: PaymentDto['status']; cancelled: boolean };
}
export interface PushStatusDto { webKey: string | null; mobile: boolean; on: boolean; showDetails: boolean }
export interface NotificationsDto { unread: number; items: NotificationDto[] }

export interface MonthlyReportDto {
  month: string; expenseCount: number; total: number; collected: number; outstanding: number; overdueShares: number;
  bySource: Record<ExpenseSource, number>;
  byCategory: { categoryId: string; name: string; icon: string; total: number }[];
  members: { memberId: string; share: number; paid: number; rent: number }[];
}

export const RENTOMOJO_CATEGORIES = ['FURNITURE', 'APPLIANCE', 'ELECTRONICS', 'OTHER'] as const;
export type RentomojoCategory = (typeof RENTOMOJO_CATEGORIES)[number];
export interface RentomojoItemDto {
  id: string; name: string; category: RentomojoCategory; icon: string; description: string | null;
  deposit: number; startDate: string; endDate: string | null; orderRef: string | null; roomId: string | null;
  memberIds: string[]; notes: string | null; version: number; status: 'ACTIVE' | 'RETURNED'; currentRent: number;
  priceHistory: { monthlyRent: number; effectiveFrom: string }[];
}
export interface RentomojoMonthDto {
  month: string;
  expense: ExpenseDto | null;
  lines: { itemId: string; itemName: string; days: number; amount: number }[];
}

export interface TrendReportDto {
  months: { month: string; total: number; bySource: Record<ExpenseSource, number>; byCategory: Record<string, number> }[];
  categories: { id: string; name: string; icon: string }[];
}

export const GROUP_KINDS = ['TRIP', 'MOVIE', 'DINNER', 'OTHER'] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];
export const GROUP_CATEGORIES = ['FOOD', 'TRAVEL', 'STAY', 'TICKETS', 'SHOPPING', 'OTHER'] as const;
export type GroupCategory = (typeof GROUP_CATEGORIES)[number];
export interface GroupDto {
  id: string; name: string; kind: GroupKind; status: 'OPEN' | 'CLOSED'; ownerId: string; createdAt: string; closedAt: string | null; version: number;
  members: { memberId: string; joinedAt: string; net: number; pendingVerification: number }[]; total: number; expenseCount: number; waiting: WaitingPaymentDto[];
}
export interface GroupExpenseDto {
  id: string; groupId: string; categoryId: GroupCategory; title: string; description: string | null; total: number; expenseDate: string;
  allocationMethod: string; status: 'CONFIRMED' | 'VOID'; createdBy: string; createdAt: string; version: number;
  shares: { memberId: string; amount: number }[]; payers: { memberId: string; amount: number }[];
}
export interface GroupReportDto { total: number; byCategory: { categoryId: GroupCategory; total: number }[]; members: { memberId: string; share: number; paidForGroup: number; net: number }[] }
