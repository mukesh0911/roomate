import { auth } from '@/lib/firebase';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, AlertTriangle, CheckCircle2, Mail, ShieldAlert, Loader2 } from 'lucide-react';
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
  const [pending, setPending] = useState(false);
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
    setPending(false);
    // Keep deletion acknowledgement visible across the automatic logout.
    if (uid || action !== 'deletion') setNotice('');
    if (!uid) return;
    let active = true;
    const load = action === 'deletion'
      ? accountDeletionAvailable().then(value => ({ subscribed: value, pending: false }))
      : setNewsletterSubscription(uid);
    load.then(value => {
      if (active) {
        setStatus(value.subscribed);
        setPending(value.pending);
      }
    }).catch(() => {
      if (active) setError('Could not load account preferences. Try again.');
    });
    return () => { active = false; };
  }, [uid, action, attempt]);

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy || !uid || status === undefined) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (removing) {
        await requestAccountDeletion(confirmation, uid);
        if (auth.currentUser && auth.currentUser.uid !== uid) return;
        setNotice('Your deletion request was submitted. Your account will be removed in the background.');
        setStatus(false);
        if (auth.currentUser?.uid === uid) await logout();
      } else {
        const { subscribed, pending: outstanding } = await setNewsletterSubscription(uid, event ? !status : 'retry');
        if (auth.currentUser?.uid !== uid) return;
        setStatus(subscribed);
        setPending(outstanding);
        if (outstanding) return;
        setNotice(subscribed ? 'You are subscribed.' : 'You are unsubscribed.');
      }
    } catch (cause) {
      if (auth.currentUser?.uid !== uid) return;
      setError(toUserFriendlyError(cause, 'Could not complete your request. Try again.', 'accountAction'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="nm-support min-h-screen flex flex-col">
      <header className="border-b border-[#E7E2DA] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex min-h-[44px] items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F0541E] text-white shadow-xs">
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
                <path d="M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6" />
              </svg>
            </div>
            <span className="text-xl font-bold tracking-tight text-[#14171F]">NestMate</span>
          </Link>
          <Link
            to="/explore?tab=rooms"
            className="inline-flex min-h-[40px] items-center rounded-full border border-[#D8CFC3] bg-white px-4 py-1.5 text-xs font-semibold text-[#14171F] hover:border-[#14171F] transition-colors"
          >
            Explore rooms
          </Link>
        </div>
      </header>

      <main id="main-content" ref={main} tabIndex={-1} className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 sm:py-16">
        <section className="w-full max-w-lg rounded-[24px] border border-[#E7E2DA] bg-white p-6 shadow-sm sm:p-8 space-y-5">
          <Link
            className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#525866] hover:text-[#14171F] transition-colors"
            to={removing && user ? '/profile?section=settings' : '/'}
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to {removing && user ? 'settings' : 'NestMate'}</span>
          </Link>

          <div className="flex items-start gap-3.5">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${removing ? 'bg-red-50 text-[#D92D20]' : 'bg-[#FFF1EA] text-[#F0541E]'}`}>
              {removing ? <ShieldAlert className="h-5 w-5" aria-hidden="true" /> : <Mail className="h-5 w-5" aria-hidden="true" />}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#14171F]">{title}</h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[#525866]">
                {removing
                  ? 'Deleting your account permanently removes your account identity and owned data. Shared conversation history remains available to the people you spoke with.'
                  : 'Opt in to receive occasional NestMate news at your verified account email. You can unsubscribe here at any time.'}
              </p>
            </div>
          </div>

          {isLoading && (
            <div role="status" className="flex items-center gap-2.5 rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] px-4 py-3 text-sm text-[#525866]">
              <Loader2 className="h-4 w-4 animate-spin text-[#F0541E]" aria-hidden="true" />
              <span>Checking your account…</span>
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D92D20]" aria-hidden="true" />
              <div className="flex-1">
                <p>{error}</p>
                {uid && status === undefined && (
                  <button type="button" className="mt-2 inline-flex min-h-[36px] items-center rounded-lg border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-100 transition-colors" onClick={() => setAttempt(count => count + 1)}>
                    Try again
                  </button>
                )}
              </div>
            </div>
          )}

          {pending && uid && !removing && (
            <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              Your preference is saved. The mailing list update is still pending.
              <button type="button" disabled={busy} onClick={() => void submit()} className="block min-h-[44px] font-semibold underline">Retry update</button>
            </div>
          )}

          {notice && (
            <div role="status" className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <p>{notice}</p>
            </div>
          )}

          {!isLoading && !user && !notice && (
            <button
              type="button"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[#1C222A] px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[#333F4D] transition-colors"
              onClick={() => openAuthModal({ title: 'Sign in to NestMate', redirect: path })}
            >
              Sign in to continue
            </button>
          )}

          {uid && removing && status === false && !notice && (
            <div role="status" className="rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] px-4 py-3 text-sm text-[#525866]">
              Account deletion is currently unavailable.
            </div>
          )}

          {uid && status !== undefined && (!removing || status) && (
            <form className="space-y-4 border-t border-[#E7E2DA] pt-4" onSubmit={submit}>
              {removing && user?.email && (
                <p className="rounded-xl bg-[#FAF8F5] border border-[#E7E2DA] px-3.5 py-2.5 text-xs text-[#525866]">
                  Signed in as <strong className="font-semibold text-[#14171F]">{user.email}</strong>
                </p>
              )}
              {removing && (
                <label className="block text-xs font-semibold text-[#14171F]">
                  Type <span className="font-mono font-bold text-[#D92D20]">DELETE</span> to confirm
                  <input
                    className="mt-2 block w-full rounded-xl border border-[#D8CFC3] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#14171F] focus:border-[#D92D20] focus:outline-none focus:ring-2 focus:ring-red-500/15"
                    autoComplete="off"
                    placeholder="DELETE"
                    required
                    value={confirmation}
                    onChange={event => setConfirmation(event.target.value)}
                  />
                </label>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50 ${removing ? 'bg-[#D92D20] hover:bg-[#B42318]' : 'bg-[#F0541E] hover:bg-[#333F4D]'}`}
                  disabled={busy || (removing && confirmation !== 'DELETE')}
                >
                  {busy ? 'Submitting…' : removing ? 'Permanently delete account' : status ? 'Unsubscribe' : 'Subscribe'}
                </button>
                {removing && error.includes('sign in again') && (
                  <button
                    type="button"
                    className="inline-flex min-h-[44px] items-center rounded-xl border border-[#D8CFC3] bg-white px-4 py-2 text-xs font-semibold text-[#14171F] hover:border-[#14171F] transition-colors"
                    onClick={() => void logout().then(() => navigate('/login?returnTo=%2Faccount%2Fdelete')).catch(() => setError('Could not sign out. Try again.'))}
                  >
                    Sign in again
                  </button>
                )}
              </div>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
