import {
  allocateByBasisPoints,
  allocateByWeights,
  allocateEqually,
  validateCustomAmounts,
} from './allocate';
import { MoneyError, paise, sum, type Paise } from './money';

export type AllocationMethod = 'EQUAL' | 'CUSTOM' | 'PERCENT' | 'WEIGHTED';

export type SplitInput =
  | { method: 'EQUAL'; participants: string[] }
  | { method: 'CUSTOM'; amounts: { memberId: string; amount: number }[] }
  | { method: 'PERCENT'; basisPoints: { memberId: string; basisPoints: number }[] }
  | { method: 'WEIGHTED'; weights: { memberId: string; weight: number }[] };

export interface Share {
  memberId: string;
  amount: Paise;
}

/**
 * Compute participant shares. Only listed participants receive a share; anyone
 * not listed is excluded and gets no row at all.
 */
export function computeShares(total: Paise, input: SplitInput): Share[] {
  let map: Map<string, Paise>;
  switch (input.method) {
    case 'EQUAL':
      map = allocateEqually(total, input.participants);
      break;
    case 'CUSTOM':
      map = validateCustomAmounts(total, input.amounts.map((a) => ({ key: a.memberId, amount: a.amount })));
      break;
    case 'PERCENT':
      map = allocateByBasisPoints(total, input.basisPoints.map((p) => ({ key: p.memberId, weight: p.basisPoints })));
      break;
    case 'WEIGHTED':
      map = allocateByWeights(total, input.weights.map((w) => ({ key: w.memberId, weight: w.weight })));
      break;
  }
  const shares = [...map].map(([memberId, amount]) => ({ memberId, amount }));
  if (sum(shares.map((s) => s.amount)) !== total) throw new MoneyError('Internal error: shares do not sum to total');
  return shares;
}

export interface PayerContribution {
  memberId: string;
  amount: number;
}

export function validatePayers(total: Paise, payers: readonly PayerContribution[]): Share[] {
  if (payers.length === 0) throw new MoneyError('At least one payer is required');
  const seen = new Set<string>();
  for (const p of payers) {
    if (seen.has(p.memberId)) throw new MoneyError(`Duplicate payer: ${p.memberId}`);
    seen.add(p.memberId);
    if (!Number.isSafeInteger(p.amount) || p.amount <= 0) throw new MoneyError(`Invalid payer amount for ${p.memberId}`);
  }
  const s = sum(payers.map((p) => p.amount));
  if (s !== total) throw new MoneyError(`Payers total ${s} paise but expense is ${total} paise`);
  return payers.map((p) => ({ memberId: p.memberId, amount: paise(p.amount) }));
}
