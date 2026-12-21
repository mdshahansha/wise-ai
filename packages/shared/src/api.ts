import { z } from 'zod';
import { CATEGORY_ICONS, type ExpenseSource } from './constants';
import { isoDate, paiseSchema, splitInputSchema, yearMonth } from './schemas';

const name = z.string().trim().min(1).max(80);
export const password = z.string().min(10, 'At least 10 characters').max(200);
export const username = z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, . _ - only');

export const setupRequest = z.object({
  flatName: name, displayName: name, username, password, deviceName: name.default('Browser'),
});
export const loginRequest = z.object({
  username: z.string().trim().min(1).max(40), password: z.string().min(1).max(200),
  deviceId: z.string().uuid().optional(), deviceName: name.default('Browser'),
});

export const createMemberRequest = z.object({
  displayName: name, username, password, role: z.enum(['ADMIN', 'MEMBER']).default('MEMBER'),
});
export const updateMemberRequest = z.object({
  version: z.number().int().positive(), displayName: name.optional(),
  role: z.enum(['ADMIN', 'MEMBER']).optional(), active: z.boolean().optional(),
});

export const createRoomRequest = z.object({ name, notes: z.string().max(500).optional(), monthlyRent: paiseSchema, effectiveFrom: isoDate });
export const updateRoomRequest = z.object({ version: z.number().int().positive(), name: name.optional(), notes: z.string().max(500).nullable().optional() });
export const rentScheduleRequest = z.object({ monthlyRent: paiseSchema, effectiveFrom: isoDate });
export const assignmentRequest = z.object({
  memberId: z.string().uuid(), startDate: isoDate, endDate: isoDate.nullable().default(null),
  shareType: z.enum(['EQUAL', 'FIXED']).default('EQUAL'), fixedShare: paiseSchema.nullable().default(null),
}).refine((v) => v.shareType === 'EQUAL' || v.fixedShare !== null, { message: 'Fixed share is required', path: ['fixedShare'] })
  .refine((v) => v.endDate === null || v.endDate >= v.startDate, { message: 'End date must be on or after start date', path: ['endDate'] });
export const endAssignmentRequest = z.object({ version: z.number().int().positive(), endDate: isoDate });

export const createCategoryRequest = z.object({ name, icon: z.enum(CATEGORY_ICONS), kind: z.enum(['BILL', 'EXTRA']) });

export const payerSchema = z.object({ memberId: z.string().uuid(), amount: paiseSchema.refine((v) => v > 0, 'Must be greater than zero') });
export const createExpenseRequest = z.object({
  /** Client-chosen key so an offline replay never creates the expense twice. */
  idempotencyKey: z.string().uuid().optional(),
  source: z.enum(['SHARED', 'EXTRA']),
  categoryId: z.string().uuid(),
  title: name,
  description: z.string().max(1000).optional(),
  notes: z.string().max(1000).optional(),
  total: paiseSchema.refine((v) => v > 0, 'Amount must be greater than zero'),
  expenseDate: isoDate,
  billingFrom: isoDate.optional(),
  billingTo: isoDate.optional(),
  dueDate: isoDate.optional(),
  split: splitInputSchema,
  payers: z.array(payerSchema).min(1),
});
export const updateExpenseRequest = createExpenseRequest.omit({ source: true, idempotencyKey: true }).extend({
  version: z.number().int().positive(), reason: z.string().max(300).optional(),
  /** Empty means "not paid yet"; only allowed for rent and Rentomojo bills. */
  payers: z.array(payerSchema),
});
export const voidExpenseRequest = z.object({ version: z.number().int().positive(), reason: z.string().min(1).max(300) });
export const generateRentParams = z.object({ ym: yearMonth });

export type SetupRequest = z.input<typeof setupRequest>;
export type LoginRequest = z.input<typeof loginRequest>;
export type CreateMemberRequest = z.input<typeof createMemberRequest>;
export type CreateRoomRequest = z.input<typeof createRoomRequest>;
export type AssignmentRequest = z.input<typeof assignmentRequest>;
export type CreateExpenseRequest = z.input<typeof createExpenseRequest>;

// ---- Response DTOs ----
export interface MemberDto { id: string; displayName: string; role: 'ADMIN' | 'MEMBER'; active: boolean; username: string; version: number }
export interface MeDto { member: MemberDto; flat: { id: string; name: string }; deviceId: string }
export interface RentScheduleDto { id: string; monthlyRent: number; effectiveFrom: string }
export interface AssignmentDto { id: string; roomId: string; memberId: string; startDate: string; endDate: string | null; shareType: 'EQUAL' | 'FIXED'; fixedShare: number | null; version: number }
export interface RoomDto { id: string; name: string; notes: string | null; version: number; currentRent: number | null; schedules: RentScheduleDto[]; assignments: AssignmentDto[] }
export interface CategoryDto { id: string; name: string; icon: string; kind: 'RENT' | 'BILL' | 'RENTOMOJO' | 'EXTRA'; archived: boolean }
export interface ExpenseDto {
  id: string; periodYm: string; categoryId: string; source: 'RENT' | 'SHARED' | 'RENTOMOJO' | 'EXTRA'; title: string;
  description: string | null; notes: string | null; total: number; expenseDate: string; billingFrom: string | null; billingTo: string | null;
  dueDate: string | null; allocationMethod: string; status: 'DRAFT' | 'CONFIRMED' | 'VOID'; createdBy: string; version: number;
  createdAt: string; updatedAt: string; shares: { memberId: string; amount: number; paid: number }[]; payers: { memberId: string; amount: number }[];
}
export interface RentGenerationDto { expense: ExpenseDto | null; created: boolean; warnings: string[] }

// ---- Phase 4: payments, balances, Rentomojo ----
export const PAYMENT_METHODS = ['UPI', 'CASH', 'BANK_TRANSFER', 'CARD', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const createPaymentRequest = z.object({
  idempotencyKey: z.string().uuid(),
  fromMemberId: z.string().uuid(),
  toMemberId: z.string().uuid(),
  amount: paiseSchema.refine((v) => v > 0, 'Amount must be greater than zero'),
  paidOn: isoDate,
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
}).refine((v) => v.fromMemberId !== v.toMemberId, { message: 'Payer and receiver must be different', path: ['toMemberId'] });
export const verifyPaymentRequest = z.object({ decision: z.enum(['VERIFIED', 'REJECTED']) });
export const reversePaymentRequest = z.object({ idempotencyKey: z.string().uuid(), reason: z.string().trim().min(1).max(300) });

export interface PaymentDto {
  id: string; fromMemberId: string; toMemberId: string; amount: number; paidOn: string; method: PaymentMethod;
  reference: string | null; notes: string | null; kind: 'PAYMENT' | 'REVERSAL'; reversesPaymentId: string | null;
  reversedBy: string | null; status: 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED'; createdBy: string; createdAt: string;
  verifiedBy: string | null; verifiedAt: string | null; allocated: number; possibleDuplicateOf?: string | null;
  /** Withdrawn by whoever recorded or made it, before the receiver answered. */
  cancelled: boolean;
}

export interface MemberBalanceDto {
  memberId: string;
  /** Positive: the flat owes this member. Negative: this member owes. All-time, confirmed records only. */
  net: number;
  monthResponsibility: number;
  monthPaidForHousehold: number;
  pendingVerification: number;
}
/** A payment the receiver has not answered yet. It changes no balance. */
export interface WaitingPaymentDto { id: string; fromMemberId: string; toMemberId: string; createdBy: string; amount: number; paidOn: string }
export interface BalancesDto { month: string; members: MemberBalanceDto[]; waiting: WaitingPaymentDto[] }

export interface NotificationDto {
  id: string; kind: 'PAYMENT_REQUEST' | 'PAYMENT_APPROVED' | 'PAYMENT_REJECTED'; createdAt: string; readAt: string | null;
  /** Set when the payment is inside a group. */
  group: { id: string; name: string } | null;
  payment: WaitingPaymentDto & { status: PaymentDto['status']; cancelled: boolean };
}
export const pushSubscribeRequest = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('WEB'), address: z.string().url().max(2000), p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100), locale: z.enum(['en', 'ar', 'ur']).default('en'), showDetails: z.boolean().default(false) }),
  z.object({ kind: z.literal('FCM'), address: z.string().min(20).max(4000), locale: z.enum(['en', 'ar', 'ur']).default('en'), showDetails: z.boolean().default(false) }),
]);
/** Alerts on this device. webKey and mobile say what the host has set up. */
export interface PushStatusDto { webKey: string | null; mobile: boolean; on: boolean; showDetails: boolean }

export interface NotificationsDto { unread: number; items: NotificationDto[] }

export const RENTOMOJO_CATEGORIES = ['FURNITURE', 'APPLIANCE', 'ELECTRONICS', 'OTHER'] as const;
export const createRentomojoItemRequest = z.object({
  name: name,
  category: z.enum(RENTOMOJO_CATEGORIES),
  icon: z.enum(CATEGORY_ICONS),
  description: z.string().trim().max(500).optional(),
  monthlyRent: paiseSchema,
  deposit: paiseSchema.default(0),
  startDate: isoDate,
  orderRef: z.string().trim().max(80).optional(),
  roomId: z.string().uuid().nullable().default(null),
  memberIds: z.array(z.string().uuid()).default([]),
  notes: z.string().trim().max(500).optional(),
});
export const updateRentomojoItemRequest = z.object({
  version: z.number().int().positive(),
  name: name.optional(),
  icon: z.enum(CATEGORY_ICONS).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  deposit: paiseSchema.optional(),
  orderRef: z.string().trim().max(80).nullable().optional(),
  roomId: z.string().uuid().nullable().optional(),
  memberIds: z.array(z.string().uuid()).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export const rentomojoPriceRequest = z.object({ monthlyRent: paiseSchema, effectiveFrom: isoDate });
export const returnRentomojoItemRequest = z.object({ version: z.number().int().positive(), endDate: isoDate });
export const confirmRentomojoRequest = z.object({ version: z.number().int().positive(), /** Leave out while nobody has paid yet. */ payerMemberId: z.string().uuid().optional(), dueDate: isoDate.optional() });

export interface RentomojoItemDto {
  id: string; name: string; category: (typeof RENTOMOJO_CATEGORIES)[number]; icon: string; description: string | null;
  deposit: number; startDate: string; endDate: string | null; orderRef: string | null; roomId: string | null;
  memberIds: string[]; notes: string | null; version: number; status: 'ACTIVE' | 'RETURNED'; currentRent: number;
  priceHistory: { monthlyRent: number; effectiveFrom: string }[];
}
export interface RentomojoMonthDto {
  month: string;
  expense: ExpenseDto | null;
  lines: { itemId: string; itemName: string; days: number; amount: number }[];
}

// ---- Phase 7: reports ----
export interface CategoryTotalDto { categoryId: string; name: string; icon: string; total: number }
export interface MemberMonthDto {
  memberId: string;
  /** Sum of this member's shares in confirmed expenses this month. */
  share: number;
  /** Part of those shares already covered by their own payments for the flat and verified payments. */
  paid: number;
  rent: number;
}
export interface MonthlyReportDto {
  month: string; expenseCount: number; total: number; collected: number; outstanding: number;
  /** Unpaid shares whose due date has passed. */
  overdueShares: number;
  bySource: Record<ExpenseSource, number>;
  byCategory: CategoryTotalDto[];
  members: MemberMonthDto[];
}
export interface TrendMonthDto { month: string; total: number; bySource: Record<ExpenseSource, number>; byCategory: Record<string, number> }
export interface TrendReportDto { months: TrendMonthDto[]; categories: { id: string; name: string; icon: string }[] }

// ---- Phase 8: AI (local, optional) ----
export interface RangeDto { low: number; expected: number; high: number }
export interface ForecastDto {
  month: string;
  /** Complete months the forecast is based on. */
  window: { from: string; to: string };
  total: RangeDto;
  categories: ({ categoryId: string; name: string; monthsWithData: number } & RangeDto)[];
  limitations: string[];
}
export interface InsightDto {
  kind: 'SPIKE' | 'DROP' | 'NEW' | 'TOP';
  categoryId: string | null;
  message: string;
  current: number;
  average: number | null;
}
export interface InsightsDto { month: string; partialMonth: boolean; window: { from: string; to: string }; insights: InsightDto[]; forecast: ForecastDto }
export interface AiStatusDto { llm: boolean; model: string | null; ocr: boolean }
export const askRequest = z.object({ question: z.string().trim().min(2).max(500) });
export interface AskResponse {
  answer: string;
  /** Which read-only tool produced the figures, and with what arguments. Shown so answers are checkable. */
  tool: string | null;
  args: Record<string, unknown>;
  data: unknown;
  via: 'rules' | 'llm';
}
export const scanBillRequest = z.object({
  /** Base64 image (PNG/JPEG), without the data: prefix. */
  image: z.string().min(100).max(7_000_000),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
});
export interface BillDraftDto {
  title: string | null; categoryId: string | null; total: number | null; expenseDate: string | null; dueDate: string | null;
  billingFrom: string | null; billingTo: string | null; provider: string | null;
  confidence: 'low' | 'medium' | 'high'; via: 'rules' | 'llm';
  duplicateOf: { expenseId: string; title: string; reason: string } | null;
  rawText: string;
}

// ---- Groups: trips, movies, dinners. Money here never mixes with the flat's. ----
export const GROUP_KINDS = ['TRIP', 'MOVIE', 'DINNER', 'OTHER'] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];
export const GROUP_CATEGORIES = ['FOOD', 'TRAVEL', 'STAY', 'TICKETS', 'SHOPPING', 'OTHER'] as const;
export type GroupCategory = (typeof GROUP_CATEGORIES)[number];

export const createGroupRequest = z.object({ name, kind: z.enum(GROUP_KINDS), memberIds: z.array(z.string().uuid()).max(50).default([]) });
export const updateGroupRequest = z.object({ version: z.number().int().positive(), name: name.optional(), kind: z.enum(GROUP_KINDS).optional() });
export const groupExpenseRequest = z.object({
  idempotencyKey: z.string().uuid().optional(),
  categoryId: z.enum(GROUP_CATEGORIES), title: name, description: z.string().max(1000).optional(),
  total: paiseSchema.refine((v) => v > 0, 'Amount must be greater than zero'), expenseDate: isoDate,
  split: splitInputSchema, payers: z.array(payerSchema).min(1),
});
export const updateGroupExpenseRequest = groupExpenseRequest.omit({ idempotencyKey: true }).extend({ version: z.number().int().positive() });

export interface GroupMemberDto { memberId: string; joinedAt: string; net: number; pendingVerification: number }
export interface GroupDto {
  id: string; name: string; kind: GroupKind; status: 'OPEN' | 'CLOSED'; ownerId: string; createdAt: string; closedAt: string | null; version: number;
  members: GroupMemberDto[]; total: number; expenseCount: number; waiting: WaitingPaymentDto[];
}
export interface GroupExpenseDto {
  id: string; groupId: string; categoryId: GroupCategory; title: string; description: string | null; total: number; expenseDate: string;
  allocationMethod: string; status: 'CONFIRMED' | 'VOID'; createdBy: string; createdAt: string; version: number;
  shares: { memberId: string; amount: number }[]; payers: { memberId: string; amount: number }[];
}
export interface GroupReportDto {
  total: number; byCategory: { categoryId: GroupCategory; total: number }[];
  members: { memberId: string; share: number; paidForGroup: number; net: number }[];
}
export interface GroupActivityDto { id: string; actorMemberId: string | null; action: string; entityId: string | null; at: string }
