import { useMemo } from 'react';
import type { CategoryDto, MemberDto } from '../types/api';
import { useApi } from './useApi';

export function useMembers() {
  const r = useApi<MemberDto[]>('/members');
  const nameOf = useMemo(() => {
    const m = new Map((r.data ?? []).map((x) => [x.id, x.displayName]));
    return (id: string) => m.get(id) ?? '—';
  }, [r.data]);
  return { ...r, nameOf, active: (r.data ?? []).filter((m) => m.active) };
}

export function useCategories() {
  return useApi<CategoryDto[]>('/categories');
}
