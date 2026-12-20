import { formatRupees } from '@flatmate/financial-engine';
import type { BalancesDto, MemberDto } from '@flatmate/shared';
import { useMemo, useState } from 'react';
import { LedgerCore } from '../../components/core/LedgerCore';

/**
 * Dashboard centrepiece for the Doomsday look: the Ledger Core with live balances.
 * Members orbit the core, sized by balance.
 * The member list beside it is the accessible, keyboard-friendly way to pick a member;
 * the 3D scene mirrors the same selection.
 */
export function CoreHero({ balances, members, meId }: { balances: BalancesDto; members: MemberDto[]; meId: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? 'Former member';
  const coreMembers = useMemo(
    () => balances.members.map((b) => ({ id: b.memberId, name: nameOf(b.memberId), net: b.net })),
    [balances, members],
  );
  const pick = selected ? balances.members.find((b) => b.memberId === selected) : undefined;

  return (
    <div className="core-panel">
      <LedgerCore members={coreMembers} selected={selected} onSelect={setSelected} className="core-stage" />
      <div className="core-legend">
        <div className="hero-label">Balances</div>
        <ul role="list">
          {coreMembers.map((m) => (
            <li key={m.id}>
              <button type="button" className="core-chip" aria-pressed={selected === m.id}
                onClick={() => setSelected(selected === m.id ? null : m.id)}>
                <span className={`core-dot ${m.net > 0 ? 'is-owed' : m.net < 0 ? 'is-owing' : ''}`} aria-hidden />
                <span className="core-chip-name">{m.id === meId ? 'You' : m.name.split(' ')[0]}</span>
                <span className="num">{m.net === 0 ? 'Even' : `${m.net > 0 ? '+' : '−'}${formatRupees(Math.abs(m.net))}`}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="core-detail" aria-live="polite">
          {pick && (
            <>
              <strong>{nameOf(pick.memberId)}</strong>{' '}
              {pick.net > 0 ? `is owed ${formatRupees(pick.net)}` : pick.net < 0 ? `owes ${formatRupees(-pick.net)}` : 'is even'}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
