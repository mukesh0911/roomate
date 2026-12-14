import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useStore } from '@/store/useStore';
import { accountDeletionAvailable, requestAccountDeletion, setNewsletterSubscription } from '@/lib/accountJobs';
import { toUserFriendlyError } from '@/lib/errorMessage';

export default function AccountActionPage({ action }: { action: 'deletion' | 'newsletter' }) {
  const { user, isLoading, logout } = useAuth();
  const openAuthModal = useStore(state => state.openAuthModal);
  const navigate = useNavigate();
  const [status, setStatus] = useState<boolean>();
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const main = useRef<HTMLElement>(null);
  const removing = action === 'deletion';
  const path = removing ? '/account/delete' : '/newsletter';
  const title = removing ? 'Delete your account' : 'NestMate newsletter';
  const uid = user?.uid;

  useEffect(() => { main.current?.focus(); }, []);

  useEffect(() => {
    setStatus(undefined);
    setError('');
    setConfirmation('');
    if (!uid) return;
    let active = true;
    const load = action === 'deletion' ? accountDeletionAvailable : setNewsletterSubscription;
    load().then(value => { if (active) setStatus(value); }).catch(() => {
      if (active) setError('Could not load account preferences. Try again.');
    });
    return () => { active = false; };
  }, [uid, action, attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !uid || status === undefined) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (removing) {
        await requestAccountDeletion(confirmation, uid);
        setNotice('Your deletion request was submitted. Your account will be removed in the background.');
        setStatus(false);
        await logout();
      } else {
        const subscribed = await setNewsletterSubscription(!status);
        setStatus(subscribed);
        setNotice(subscribed ? 'You are subscribed.' : 'You are unsubscribed.');
      }
    } catch (cause) {
      setError(toUserFriendlyError(cause, 'Could not complete your request. Try again.', 'accountAction'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main-content" ref={main} tabIndex={-1} className="min-h-screen bg-[#F7F5F1] px-5 py-16 text-slate-900">
      <section className="mx-auto max-w-lg space-y-5 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <Link className="text-sm underline" to={removing && user ? '/profile?section=settings' : '/'}>Back to {removing && user ? 'settings' : 'NestMate'}</Link>
        <h1 className="text-2xl font-bold">{title}</h1>
        <p>{removing
          ? 'Deleting your account permanently removes your account identity and owned data. Shared conversation history remains available to the people you spoke with.'
          : 'Opt in to receive occasional NestMate news at your verified account email. You can unsubscribe here at any time.'}</p>
        {isLoading && <p role="status">Checking your account…</p>}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {uid && status === undefined && error && <button type="button" className="underline" onClick={() => setAttempt(count => count + 1)}>Try again</button>}
        {!isLoading && !user && !notice && <button type="button" className="rounded-xl bg-slate-900 px-4 py-3 text-white"
          onClick={() => openAuthModal({ title: 'Sign in to NestMate', redirect: path })}>Sign in</button>}
        {uid && removing && status === false && !notice && <p role="status">Account deletion is currently unavailable.</p>}
        {uid && status !== undefined && (!removing || status) && (
          <form className="space-y-4" onSubmit={submit}>
            {removing && user?.email && <p className="text-sm">Signed in as <strong>{user.email}</strong></p>}
            {removing && (
              <label className="block">
                Type DELETE to confirm
                <input className="mt-2 block w-full rounded-xl border p-3" autoComplete="off" required
                  value={confirmation} onChange={event => setConfirmation(event.target.value)} />
              </label>
            )}
            <button type="submit" className="rounded-xl bg-slate-900 px-4 py-3 text-white disabled:opacity-50"
              disabled={busy || (removing && confirmation !== 'DELETE')}>
              {busy ? 'Submitting…' : removing ? 'Permanently delete account' : status ? 'Unsubscribe' : 'Subscribe'}
            </button>
            {removing && error.includes('sign in again') && <button type="button" className="ml-3 underline"
              onClick={() => void logout().then(() => navigate('/login?returnTo=%2Faccount%2Fdelete')).catch(() => setError('Could not sign out. Try again.'))}>Sign in again</button>}
          </form>
        )}
      </section>
    </main>
  );
}
