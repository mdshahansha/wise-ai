import { BrandMark } from '../../components/BrandMark';
import type { MeDto } from '@flatmate/shared';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { FormField } from '../../components/Inputs';
import { api, errorMessage } from '../../services/api';
import { deviceName, storedDeviceId, useAuth } from '../../store/authStore';
import { LedgerCore } from '../../components/core/LedgerCore';
import { useThemeStore } from '../../theme/themeStore';

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const skin = useThemeStore((s) => s.skin);
  return (
    <div className="auth-wrap">
      {skin === 'doomsday' && <LedgerCore members={[]} flows={[]} className="auth-core" />}
      <div className="card auth-card">
        <div className="brand">
          <BrandMark />
          <div><div className="brand-name">FlatMate</div><div className="brand-tag">Shared Living, Simplified.</div></div>
        </div>
        <h1 className="page-title" style={{ fontSize: 22 }}>{title}</h1>
        <p className="page-sub" style={{ marginBottom: 20 }}>{subtitle}</p>
        {children}
      </div>
    </div>
  );
}

export function LoginPage() {
  const signedIn = useAuth((s) => s.signedIn);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      signedIn(await api.post<MeDto>('/auth/login', { username, password, deviceId: storedDeviceId(), deviceName: deviceName() }));
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <AuthShell title="Sign in" subtitle="Use the account your flat admin created for you.">
      <form className="form" onSubmit={submit} noValidate>
        {error && <div className="form-error" role="alert">{error}</div>}
        <FormField label="Username">{(p) => <input {...p} className="input" autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} required />}</FormField>
        <FormField label="Password">{(p) => <input {...p} className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />}</FormField>
        <button className="btn btn-primary" disabled={busy || !username || !password}>{busy && <Loader2 size={16} className="spin" />}Sign in</button>
      </form>
    </AuthShell>
  );
}

export function SetupPage() {
  const signedIn = useAuth((s) => s.signedIn);
  const [f, setF] = useState({ flatName: '', displayName: '', username: '', password: '', confirm: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = f.confirm.length > 0 && f.confirm !== f.password;
  const short = f.password.length > 0 && f.password.length < 10;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mismatch || short) return;
    setBusy(true); setError(null);
    try {
      const { confirm: _c, ...body } = f;
      signedIn(await api.post<MeDto>('/setup', { ...body, deviceName: deviceName() }));
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <AuthShell title="Set up your flat" subtitle="Create the flat and the first admin account. You can add flatmates next.">
      <form className="form" onSubmit={submit} noValidate>
        {error && <div className="form-error" role="alert">{error}</div>}
        <FormField label="Flat name">{(p) => <input {...p} className="input" placeholder="e.g. Flat 4B, Koramangala" value={f.flatName} onChange={set('flatName')} />}</FormField>
        <FormField label="Your name">{(p) => <input {...p} className="input" autoComplete="name" value={f.displayName} onChange={set('displayName')} />}</FormField>
        <FormField label="Username" hint="Letters, numbers, . _ -">{(p) => <input {...p} className="input" autoComplete="username" autoCapitalize="none" value={f.username} onChange={set('username')} />}</FormField>
        <FormField label="Password" error={short ? 'At least 10 characters' : undefined}>{(p) => <input {...p} className="input" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} />}</FormField>
        <FormField label="Confirm password" error={mismatch ? 'Passwords do not match' : undefined}>{(p) => <input {...p} className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} />}</FormField>
        <button className="btn btn-primary" disabled={busy || !f.flatName || !f.displayName || !f.username || f.password.length < 10 || f.password !== f.confirm}>
          {busy && <Loader2 size={16} className="spin" />}Create flat
        </button>
      </form>
    </AuthShell>
  );
}
