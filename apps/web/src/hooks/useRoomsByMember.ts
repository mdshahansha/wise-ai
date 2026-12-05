import type { RoomDto } from '@flatmate/shared';
import { useMemo } from 'react';
import { useApi } from './useApi';

/** Current room name per member (assignment active today). */
export function useRoomsByMember(today: string): Map<string, string> {
  const rooms = useApi<RoomDto[]>('/rooms');
  return useMemo(() => {
    const out = new Map<string, string>();
    for (const r of rooms.data ?? []) {
      for (const a of r.assignments) {
        if (a.startDate <= today && (a.endDate === null || a.endDate >= today)) out.set(a.memberId, r.name);
      }
    }
    return out;
  }, [rooms.data, today]);
}
