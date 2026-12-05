import type { MeDto } from '@flatmate/shared';
import { create } from 'zustand';
import { api, ApiRequestError, setUnauthorizedHandler } from '../services/api';

type Status = 'loading' | 'needsSetup' | 'anonymous' | 'authenticated' | 'unreachable';
const DEVICE_KEY = 'flatmate.deviceId';

interface AuthState {
  status: Status;
  me: MeDto | null;
  init: () => Promise<void>;
  signedIn: (me: MeDto) => void;
  logout: () => Promise<void>;
}

export function storedDeviceId(): string | undefined {
  try { return localStorage.getItem(DEVICE_KEY) ?? undefined; } catch { return undefined; }
}

export function deviceName(): string {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Device';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${br} on ${os}`;
}

export const useAuth = create<AuthState>((set) => ({
  status: 'loading',
  me: null,
  init: async () => {
    try {
      const { needsSetup } = await api.get<{ needsSetup: boolean }>('/setup/status');
      if (needsSetup) return set({ status: 'needsSetup', me: null });
      const me = await api.get<MeDto>('/auth/me');
      set({ status: 'authenticated', me });
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 401) set({ status: 'anonymous', me: null });
      else set({ status: 'unreachable', me: null });
    }
  },
  signedIn: (me) => {
    try { localStorage.setItem(DEVICE_KEY, me.deviceId); } catch { /* storage unavailable */ }
    set({ status: 'authenticated', me });
  },
  logout: async () => {
    try { await api.post('/auth/logout'); } finally { set({ status: 'anonymous', me: null }); }
  },
}));

setUnauthorizedHandler(() => {
  if (useAuth.getState().status === 'authenticated') useAuth.setState({ status: 'anonymous', me: null });
});

export const useIsAdmin = () => useAuth((s) => s.me?.member.role === 'ADMIN');
