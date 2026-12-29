import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { httpClient } from '../../../services/HttpClient';

export function PasswordRecoveryPage({ reset = false }: { reset?: boolean }) {
  const [token] = useState(() => window.location.hash.slice(1));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (reset && window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, [reset]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await httpClient.post(reset ? '/auth/reset-password' : '/auth/forgot-password', reset ? { token, password } : { email });
      setMessage(reset ? 'Password updated. You can sign in now.' : 'If the account exists, a reset link will be sent.');
      if (reset) setPassword('');
    } catch { setMessage('Unable to complete the request. Check the link or try again later.'); }
    finally { setBusy(false); }
  }
  return <main className="flex min-h-screen items-center justify-center bg-background px-4 text-text">
    <section className="w-full max-w-md space-y-5 rounded-xl border border-border bg-surface p-6">
      <h1 className="text-2xl font-semibold">{reset ? 'Set a new password' : 'Recover your account'}</h1>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          {reset ? 'New password' : 'Email address'}
          <input required type={reset ? 'password' : 'email'} autoComplete={reset ? 'new-password' : 'email'}
            minLength={reset ? 12 : undefined} maxLength={reset ? 72 : 254}
            value={reset ? password : email} onChange={e => reset ? setPassword(e.target.value) : setEmail(e.target.value)}
            className="mt-2 w-full rounded-lg border border-border bg-background p-2" />
        </label>
        {reset && <p className="text-sm text-text-secondary">Use at least 12 characters and no more than 72 UTF-8 bytes.</p>}
        <button disabled={busy || (reset && !token)} className="rounded-lg bg-primary px-4 py-2 text-white">
          {busy ? 'Please wait…' : reset ? 'Update password' : 'Send reset link'}
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      <Link to="/?auth=login" className="text-primary underline">Back to sign in</Link>
    </section>
  </main>;
}
