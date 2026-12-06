import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useStore } from '@/store/useStore';
import { submitSupportTicket, supportTopics } from '@/lib/support';

interface HelpPageProps {
  section?: 'about' | 'safety' | 'trust' | 'how-it-works' | 'privacy' | 'terms';
}

export default function HelpPage({ section }: HelpPageProps) {
  const { user, isLoading } = useAuth();
  const openAuthModal = useStore(state => state.openAuthModal);
  const [topic, setTopic] = useState(() => {
    try { return window.sessionStorage.getItem('nm_support_topic') || 'account'; } catch { return 'account'; }
  });
  const [message, setMessage] = useState(() => {
    try { return window.sessionStorage.getItem('nm_support_message') || ''; } catch { return ''; }
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');

  useEffect(() => {
    if (!section) return;
    const el = document.getElementById(section);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [section]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!user) {
      try {
        window.sessionStorage.setItem('nm_support_topic', topic);
        window.sessionStorage.setItem('nm_support_message', message);
      } catch {
        // Ignore storage unavailable errors
      }
      openAuthModal({
        title: 'Sign in to contact support',
        subtitle: 'Your support request will be saved while you sign in.',
        redirect: '/help',
      });
      return;
    }
    setPending(true); setError('');
    try {
      setReceipt(await submitSupportTicket(topic, message));
      try {
        window.sessionStorage.removeItem('nm_support_topic');
        window.sessionStorage.removeItem('nm_support_message');
      } catch {
        // Ignore storage unavailable errors
      }
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not send your request. Try again.'); }
    finally { setPending(false); }
  }

  const inputClass = 'mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-orange-600';
  return (
    <div className="min-h-screen bg-[#F7F5F1] text-slate-900">
      <header className="border-b bg-white px-4 sm:px-6 py-4">
        <nav aria-label="Main" className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-4">
          <Link to="/" className="min-h-[44px] inline-flex items-center text-xl font-bold text-[#c94318]">NestMate</Link>
          <div className="flex flex-wrap items-center gap-4 text-sm font-medium">
            <Link to="/explore?tab=rooms" className="min-h-[44px] inline-flex items-center hover:text-[#c94318]">Explore rooms</Link>
            <Link to="/explore?tab=roommates" className="min-h-[44px] inline-flex items-center hover:text-[#c94318]">Explore flatmates</Link>
          </div>
        </nav>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-4xl px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Help, safety &amp; platform guide</h1>
          <p className="mt-2 text-slate-700">Get help with your account, conversations, listings, verification, privacy, and platform guidelines.</p>
        </div>

        <section id="how-it-works" aria-labelledby="workflow-help" className="rounded-2xl border bg-white p-6">
          <h2 id="workflow-help" className="text-xl font-semibold">How NestMate works</h2>
          <dl className="mt-4 space-y-4">
            <div>
              <dt className="font-semibold">Starting a conversation</dt>
              <dd className="mt-1 text-slate-700">Sending a request on a room or flatmate asks permission from the recipient. Chat opens once they accept. Review requests in <Link className="underline text-[#c94318]" to="/messages?box=requests">Inbox Requests</Link>.</dd>
            </div>
            <div>
              <dt className="font-semibold">Applying for a place</dt>
              <dd className="mt-1 text-slate-700">Applications and general chats stay organized in one thread. Shortlisting or selecting an applicant does not automatically mark a room as filled until the host closes or fills the listing.</dd>
            </div>
            <div>
              <dt className="font-semibold">Lifestyle compatibility</dt>
              <dd className="mt-1 text-slate-700">Scores compare budget, location, move-in timing, gender preference, and living habits deterministically—no hidden black-box guesswork.</dd>
            </div>
          </dl>
        </section>

        <section id="about" aria-labelledby="about-heading" className="rounded-2xl border bg-white p-6">
          <h2 id="about-heading" className="text-xl font-semibold">About NestMate</h2>
          <p className="mt-2 text-slate-700 leading-relaxed">
            NestMate helps flat-hunters and verified room hosts across India connect directly with transparent rent breakdowns, lifestyle matching, and consent-first messaging—zero brokerage fees.
          </p>
        </section>

        <section id="safety" aria-labelledby="safety-heading" className="rounded-2xl border bg-white p-6">
          <h2 id="safety-heading" className="text-xl font-semibold">Safety &amp; moderation</h2>
          <ul id="trust" className="mt-3 list-disc pl-5 space-y-2 text-slate-700">
            <li>Identity verification is manually reviewed when submitted by hosts; look for the Verified badge rather than assuming all accounts are verified.</li>
            <li>Never transfer security deposits or token advances before inspecting a room in person and confirming lease terms.</li>
            <li>Use the Report or Block option on any profile, listing, or conversation to stop contact immediately and notify moderators.</li>
          </ul>
        </section>

        <section id="privacy" aria-labelledby="privacy-heading" className="rounded-2xl border bg-white p-6">
          <h2 id="privacy-heading" className="text-xl font-semibold">Privacy &amp; your data</h2>
          <p className="mt-2 text-slate-700">
            Your email and phone stay isolated in private contact records and are only shared when explicitly enabled on an accepted connection. Manage roommate directory visibility and request an export anytime in{' '}
            <Link className="underline text-[#c94318]" to="/profile?section=settings">Settings</Link>.
          </p>
        </section>

        <section id="terms" aria-labelledby="terms-heading" className="rounded-2xl border bg-white p-6">
          <h2 id="terms-heading" className="text-xl font-semibold">Terms &amp; community guidelines</h2>
          <p className="mt-2 text-slate-700">
            Listings must represent genuine available accommodation with accurate rent and deposit numbers. Brokers posing as flatmates, harassment, discrimination, or advance-fee scams result in account suspension.
          </p>
        </section>

        <section aria-labelledby="support-heading" className="rounded-2xl border bg-white p-6">
          <h2 id="support-heading" className="text-xl font-semibold">Contact support</h2>
          {receipt ? (
            <div role="status" className="mt-4">
              <p>Your support request was stored.</p>
              <p className="mt-2 break-all">Reference: <strong>{receipt}</strong></p>
              <button className="mt-4 min-h-[44px] rounded-xl border px-4 py-2.5 font-medium" onClick={() => { setReceipt(''); setMessage(''); }}>Send another request</button>
            </div>
          ) : (
            <form onSubmit={send} className="mt-4 space-y-5" aria-busy={pending}>
              <p className="text-sm text-slate-700">Include the relevant listing or conversation reference. Do not include passwords, identity-document numbers, or payment credentials.</p>
              <div>
                <label htmlFor="support-topic" className="font-medium">Topic</label>
                <select id="support-topic" value={topic} onChange={e => setTopic(e.target.value)} disabled={pending} className={inputClass}>
                  {supportTopics.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="support-message" className="font-medium">Message</label>
                <textarea id="support-message" required maxLength={4000} rows={6} value={message} onChange={e => setMessage(e.target.value)} disabled={pending} aria-describedby={error ? 'support-error' : undefined} className={inputClass} />
              </div>
              {error && <p id="support-error" role="alert" className="text-red-700 font-medium">{error}</p>}
              <button type="submit" disabled={pending || isLoading} className="min-h-[44px] rounded-xl bg-[#c94318] px-5 py-3 font-semibold text-white hover:bg-[#b23812] disabled:opacity-50">
                {pending ? 'Sending...' : user ? 'Send request' : 'Sign in to send'}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
