import { useCallback, useEffect, useState } from 'react';
import { httpClient } from '../../../services/HttpClient';
import { authStore } from '../../../store/authStore';

interface Session { id: string; agent: string; createdAt: string; expiresAt: string }
export function AccountSecurityPanel() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [current, setCurrent] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [secret, setSecret] = useState('');
  const [recovery, setRecovery] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const [s, m] = await Promise.all([
      httpClient.get<{ sessions: Session[]; currentId: string }>('/account/sessions'),
      httpClient.get<{ enabled: boolean }>('/account/mfa'),
    ]);
    setSessions(s.sessions); setCurrent(s.currentId); setEnabled(m.enabled);
  }, []);
  useEffect(() => { void load().catch(() => setMessage('Account security is unavailable for this session.')); }, [load]);
  async function action(path: string, body: unknown, logout = false) {
    setBusy(true); setMessage('');
    try {
      const result = await httpClient.post<{ recoveryCodes?: string[] }>(path, body);
      setPassword(''); setCode(''); setSecret('');
      if (result.recoveryCodes) { setRecovery(result.recoveryCodes); return; }
      if (logout) { authStore.getState().logout(); window.location.assign('/?auth=login'); return; }
      await load(); setMessage('Security settings updated.');
    } catch { setMessage('Request failed. Check your password and code.'); }
    finally { setBusy(false); }
  }
  async function revoke(id: string) {
    setBusy(true);
    try {
      await httpClient.delete('/account/sessions/' + encodeURIComponent(id));
      if (id === current) { authStore.getState().logout(); window.location.assign('/?auth=login'); return; }
      await load(); setMessage('Session revoked.');
    } catch { setMessage('Unable to revoke session.'); }
    finally { setBusy(false); }
  }
  return <section className="space-y-6 rounded-xl border border-border bg-surface p-5 text-text">
    <h2 className="text-xl font-semibold">Account security</h2>
    {recovery.length > 0 && <div className="space-y-3 rounded border border-border p-3">
      <p>Save these single-use recovery codes somewhere safe. They are shown once.</p>
      <ul className="font-mono text-sm">{recovery.map(c => <li key={c}>{c}</li>)}</ul>
      <button className="rounded bg-primary px-3 py-2 text-white" onClick={() => {
        setRecovery([]); authStore.getState().logout(); window.location.assign('/?auth=login');
      }}>I saved the codes, sign in again</button>
    </div>}
    <div className="space-y-3">
      <h3 className="font-semibold">Authenticator</h3>
      <p className="text-sm text-text-secondary">{enabled ? 'Two-factor authentication is enabled.' : 'Add a time-based authenticator.'}</p>
      {secret && <p className="break-all">Enter this secret in your authenticator: <code>{secret}</code></p>}
      <form className="space-y-3" onSubmit={e => {
        e.preventDefault();
        void action(enabled ? '/account/mfa/disable' : secret ? '/account/mfa/confirm' : '/account/mfa/setup',
          { password, code }, enabled || Boolean(secret));
      }}>
        {!secret && <label className="block text-sm">Current password
          <input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded border border-border bg-background p-2" />
        </label>}
        {(enabled || secret) && <label className="block text-sm">Authenticator or recovery code
          <input required autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} className="mt-1 w-full rounded border border-border bg-background p-2" />
        </label>}
        <button disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-white">{enabled ? 'Disable authenticator' : secret ? 'Confirm authenticator' : 'Set up authenticator'}</button>
      </form>
    </div>
    <div className="space-y-3">
      <h3 className="font-semibold">Active sessions</h3>
      {sessions.map(session => <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
        <div className="min-w-0 break-all text-sm">{session.agent} {session.id === current && '· Current session'}
          <p className="text-text-secondary">Created {new Date(session.createdAt).toLocaleString()}</p>
        </div>
        <button disabled={busy} onClick={() => void revoke(session.id)} className="rounded border border-border px-3 py-2">Revoke</button>
      </div>)}
    </div>
    {message && <p role="status">{message}</p>}
  </section>;
}
