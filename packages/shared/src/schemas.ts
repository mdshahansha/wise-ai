import { z } from 'zod';

export const uuid = z.string().uuid();
export const paiseSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
export const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');

export const splitInputSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('EQUAL'), participants: z.array(z.string().min(1)).min(1) }),
  z.object({
    method: z.literal('CUSTOM'),
    amounts: z.array(z.object({ memberId: z.string().min(1), amount: paiseSchema })).min(1),
  }),
  z.object({
    method: z.literal('PERCENT'),
    basisPoints: z.array(z.object({ memberId: z.string().min(1), basisPoints: z.number().int().min(0).max(10000) })).min(1),
  }),
  z.object({
    method: z.literal('WEIGHTED'),
    weights: z.array(z.object({ memberId: z.string().min(1), weight: z.number().int().min(0) })).min(1),
  }),
]);
export type SplitInputDto = z.infer<typeof splitInputSchema>;

export const splitPreviewRequest = z.object({ total: paiseSchema, split: splitInputSchema });

export const apiErrorCodes = [
  'VALIDATION', 'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT',
  'PERIOD_CLOSED', 'DUPLICATE', 'RATE_LIMITED', 'GONE', 'INTERNAL',
] as const;
export type ApiErrorCode = (typeof apiErrorCodes)[number];
export interface ApiError {
  error: { code: ApiErrorCode; message: string; details?: unknown };
}

export interface HealthResponse {
  status: 'ok';
  version: string;
  time: string;
}

export interface SyncChange { seq: number; entity: string; recordId: string; op: 'UPSERT' | 'DELETE'; version: number }
export interface SyncPullResponse { changes: SyncChange[]; nextCursor: number; hasMore: boolean }
export interface BackupDto { name: string; sizeBytes: number; createdAt: string }
