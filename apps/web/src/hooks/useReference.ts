import type { CategoryDto, MemberDto } from '@flatmate/shared';
import { useApi } from './useApi';

export const useMembers = () => useApi<MemberDto[]>('/members');
export const useCategories = () => useApi<CategoryDto[]>('/categories');
