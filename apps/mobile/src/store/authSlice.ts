import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import type { MeDto } from '../types/api';
import { ApiError, NETWORK } from '../services/api';
import { apiFor, normaliseHostUrl } from '../services/client';
import { prefs } from '../storage/prefs';
import { getDeviceId, setDeviceId } from '../storage/secure';
import { Platform } from 'react-native';
import { dropPushToken } from '../notifications/push';
import { localStore } from '../offline/localStore';

const ME_KEY = 'me';

export type AuthStatus = 'booting' | 'needsHost' | 'signedOut' | 'signedIn' | 'offline';

export interface AuthState {
  status: AuthStatus;
  hostUrl: string | null;
  me: MeDto | null;
  busy: boolean;
  error: string | null;
}

const initialState: AuthState = { status: 'booting', hostUrl: null, me: null, busy: false, error: null };

const message = (e: unknown) => (e instanceof ApiError ? (e.code === NETWORK ? 'host.unreachable' : e.message) : 'errors.unknown');

/** Start-up: no host means first run; otherwise ask the host who we are (the OS keeps the cookie). */
export const restoreSession = createAsyncThunk('auth/restore', async () => {
  const hostUrl = prefs.hostUrl();
  if (!hostUrl) return { status: 'needsHost' as const, hostUrl: null, me: null };
  try {
    const me = await apiFor(hostUrl).get<MeDto>('/auth/me');
    await localStore.metaSet(ME_KEY, me).catch(() => undefined);
    return { status: 'signedIn' as const, hostUrl, me };
  } catch (e) {
    if (e instanceof ApiError && e.code === NETWORK) {
      // Host unreachable: open with the saved copy if this device was signed in before.
      const saved = await localStore.metaGet<MeDto>(ME_KEY).catch(() => undefined);
      return saved ? { status: 'signedIn' as const, hostUrl, me: saved } : { status: 'offline' as const, hostUrl, me: null };
    }
    return { status: 'signedOut' as const, hostUrl, me: null };
  }
});

/** Check the address answers as a FlatMate host before saving it. */
export const connectHost = createAsyncThunk('auth/connect', async (input: string, { rejectWithValue }) => {
  const url = normaliseHostUrl(input);
  if (!url) return rejectWithValue('host.invalid');
  try {
    const h = await apiFor(url).health();
    if (h.status !== 'ok') return rejectWithValue('host.notFlatmate');
  } catch (e) {
    return rejectWithValue(message(e));
  }
  prefs.setHostUrl(url);
  return url;
});

export const login = createAsyncThunk('auth/login', async (p: { username: string; password: string }, { getState, rejectWithValue }) => {
  const { auth } = getState() as { auth: AuthState };
  if (!auth.hostUrl) return rejectWithValue('host.invalid');
  try {
    const deviceId = (await getDeviceId()) ?? undefined;
    const me = await apiFor(auth.hostUrl).post<MeDto>('/auth/login', {
      username: p.username.trim(), password: p.password, deviceId, deviceName: `FlatMate ${Platform.OS === 'ios' ? 'iPhone' : 'Android'}`,
    });
    await setDeviceId(me.deviceId);
    // A different member on this device must not see the previous member's saved data.
    const previous = await localStore.metaGet<MeDto>(ME_KEY).catch(() => undefined);
    if (previous && previous.member.id !== me.member.id) await localStore.clearAll().catch(() => undefined);
    await localStore.metaSet(ME_KEY, me).catch(() => undefined);
    prefs.setUsername(p.username.trim());
    return me;
  } catch (e) {
    return rejectWithValue(message(e));
  }
});

export const logout = createAsyncThunk('auth/logout', async (_: void, { getState }) => {
  const { auth } = getState() as { auth: AuthState };
  // Best effort: if the host is unreachable the session still expires there on its own.
  if (auth.hostUrl) await apiFor(auth.hostUrl).post('/auth/logout').catch(() => undefined);
  await dropPushToken().catch(() => undefined);
  // Sign-out wipes this device's saved copy, including unsent writes.
  await localStore.clearAll().catch(() => undefined);
});

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    changeHost(s) { prefs.setHostUrl(null); s.hostUrl = null; s.me = null; s.status = 'needsHost'; s.error = null; },
    clearError(s) { s.error = null; },
  },
  extraReducers: (b) => {
    b.addCase(restoreSession.fulfilled, (s, a) => { s.status = a.payload.status; s.hostUrl = a.payload.hostUrl; s.me = a.payload.me; });
    b.addCase(connectHost.pending, (s) => { s.busy = true; s.error = null; });
    b.addCase(connectHost.fulfilled, (s, a) => { s.busy = false; s.hostUrl = a.payload; s.status = 'signedOut'; });
    b.addCase(connectHost.rejected, (s, a) => { s.busy = false; s.error = (a.payload as string) ?? 'errors.unknown'; });
    b.addCase(login.pending, (s) => { s.busy = true; s.error = null; });
    b.addCase(login.fulfilled, (s, a) => { s.busy = false; s.me = a.payload; s.status = 'signedIn'; });
    b.addCase(login.rejected, (s, a) => { s.busy = false; s.error = (a.payload as string) ?? 'errors.unknown'; });
    b.addCase(logout.fulfilled, (s) => { s.me = null; s.status = 'signedOut'; });
  },
});

export const { changeHost, clearError } = authSlice.actions;
export default authSlice.reducer;
