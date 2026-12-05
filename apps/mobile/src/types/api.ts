/**
 * Mirrors of the host DTOs in packages/shared/src/api.ts. The mobile app is outside the pnpm
 * workspace, so these are copied; keep them in step with the shared package.
 */
export interface MemberDto {
  id: string; displayName: string; role: 'ADMIN' | 'MEMBER'; active: boolean; username: string; version: number;
}
export interface MeDto { member: MemberDto; flat: { id: string; name: string }; deviceId: string }
