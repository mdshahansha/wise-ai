import { z } from 'zod';
import { CATEGORY_ICONS } from './constants';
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
export const updateExpenseRequest = createExpenseRequest.omit({ source: true }).extend({
  version: z.number().int().positive(), reason: z.string().max(300).optional(),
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
  createdAt: string; updatedAt: string; shares: { memberId: string; amount: number }[]; payers: { memberId: string; amount: number }[];
}
export interface RentGenerationDto { expense: ExpenseDto | null; created: boolean; warnings: string[] }
