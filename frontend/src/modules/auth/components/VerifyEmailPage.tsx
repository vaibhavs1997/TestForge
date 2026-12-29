import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { httpClient } from '../../../services/HttpClient';

export function VerifyEmailPage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (window.location.hash) window.history.replaceState(null, '', window.location.pathname); }, []);
  async function submit(resend: boolean) {
    setBusy(true);
    try {
      await httpClient.post(resend ? '/auth/resend-verification' : '/auth/verify-email', resend ? { email } : { token });
      setMessage(resend ? 'If verification is pending, an email will be sent.' : 'Email verified. You can sign in now.');
    } catch { setMessage('Unable to verify. Request a new link.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-md space-y-5 px-5 py-16 text-text">
    <h1 className="text-2xl font-semibold">Verify your email</h1>
    {token && <button disabled={busy} onClick={() => void submit(false)} className="rounded-lg bg-primary px-4 py-2 text-white">Verify email</button>}
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); void submit(true); }}>
      <label className="block">Email address
        <input required type="email" value={email} onChange={e => setEmail(e.target.value)} className="mt-2 w-full rounded border border-border bg-surface p-2" />
      </label>
      <button disabled={busy} className="rounded-lg border border-border px-4 py-2">Request another link</button>
    </form>
    {message && <p role="status">{message}</p>}
    <Link to="/?auth=login" className="text-primary underline">Sign in</Link>
  </main>;
}
