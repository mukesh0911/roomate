import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Compass, ShieldCheck, Lock, FileText, MessageSquareText, Info, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useStore } from '@/store/useStore';
import { submitSupportTicket, supportTopics } from '@/lib/support';
import { toUserFriendlyError } from '@/lib/errorMessage';
import { GRIEVANCE_EMAIL, GRIEVANCE_OFFICER_NAME, SUPPORT_EMAIL } from '@/lib/runtimeConfig';

const navPills = [
    ['#how-it-works', 'How it works'],
    ['#about', 'About'],
    ['#safety', 'Safety'],
    ['#privacy', 'Privacy'],
    ['#terms', 'Terms'],
    ['#grievance', 'Grievance'],
    ['#support', 'Contact support'],
  ] as const;

interface HelpPageProps {
  section?: 'about' | 'safety' | 'trust' | 'how-it-works' | 'privacy' | 'terms';
}

export default function HelpPage({ section }: HelpPageProps) {
  const { hash } = useLocation();
  const { user, isLoading } = useAuth();
  const openAuthModal = useStore(state => state.openAuthModal);
  const [topic, setTopic] = useState<string>(() => {
    try {
      const saved = window.sessionStorage.getItem('nm_support_topic');
      return supportTopics.find(topic => topic === saved) || 'account';
    } catch { return 'account'; }
  });
  const [message, setMessage] = useState(() => {
    try { return window.sessionStorage.getItem('nm_support_message') || ''; } catch { return ''; }
  });
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const request = useRef<{ uid: string; topic: string; message: string; id: string } | null>(null);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');

  useEffect(() => {
    const anchor = navPills.find(([href]) => href === hash);
    const target = anchor ? anchor[0].slice(1) : hash === '#trust' ? 'trust' : section;
    if (!target) { window.scrollTo(0, 0); return; }
    const el = document.getElementById(target);
    if (el) {
      el.tabIndex = -1;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'start' });
    }
  }, [section, hash]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading || submitting.current) return;
    if (!message.trim()) {
      setError('Enter a message before continuing.');
      document.getElementById('support-message')?.focus();
      return;
    }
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
        redirect: '/help#support',
      });
      return;
    }
    submitting.current = true;
    setPending(true); setError('');
    try {
      const text = message.trim();
      if (request.current?.uid !== user.uid || request.current.topic !== topic || request.current.message !== text) {
        request.current = { uid: user.uid, topic, message: text, id: crypto.randomUUID() };
      }
      setReceipt(await submitSupportTicket(topic, text, request.current.id));
      request.current = null;
      try {
        window.sessionStorage.removeItem('nm_support_topic');
        window.sessionStorage.removeItem('nm_support_message');
      } catch {
        // Ignore storage unavailable errors
      }
    }
    catch (cause) { setError(toUserFriendlyError(cause, 'Could not send your request. Try again.', 'help:support')); }
    finally { submitting.current = false; setPending(false); }
  }

  const inputClass = 'mt-2 w-full rounded-xl border border-[#D8CFC3] bg-white px-3.5 py-3 text-base sm:text-sm text-[#14171F] placeholder:text-[#7A756D] focus:border-[#F0541E] focus:outline-none focus:ring-2 focus:ring-[#F0541E]/15';
  const cardClass = 'scroll-mt-32 sm:scroll-mt-20 rounded-[22px] border border-[#E7E2DA] bg-white p-5 sm:p-7 shadow-[0_1px_4px_rgba(20,23,31,0.03)]';


  return (
    <div className="nm-support min-h-screen">
      <header className="sticky top-0 z-30 border-b border-[#E7E2DA] bg-white/90 backdrop-blur-md">
        <nav aria-label="Main" className="mx-auto flex flex-wrap sm:flex-nowrap min-h-16 max-w-4xl items-center justify-between gap-x-3 gap-y-2 py-2 sm:py-0 sm:h-16 px-4 sm:px-6">
          <Link to="/" className="flex min-h-[44px] items-center gap-2 shrink-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F0541E] text-white shadow-xs">
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
                <path d="M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6" />
              </svg>
            </div>
            <span className="text-xl font-bold tracking-tight text-[#14171F]">NestMate</span>
          </Link>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 text-xs sm:text-sm font-semibold">
            <Link to="/explore?tab=rooms" className="inline-flex min-h-[40px] sm:min-h-[38px] items-center whitespace-nowrap rounded-full border border-[#D8CFC3] bg-white px-3 sm:px-3.5 py-1.5 text-[#14171F] hover:border-[#14171F] transition-colors">
              Explore rooms
            </Link>
            <Link to="/explore?tab=roommates" className="inline-flex min-h-[40px] sm:min-h-[38px] items-center whitespace-nowrap rounded-full bg-[#14171F] px-3 sm:px-3.5 py-1.5 text-white hover:bg-black transition-colors">
              Explore flatmates
            </Link>
          </div>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-4xl px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <div className="space-y-4">
          <div>
            <span className="inline-flex items-center rounded-full border border-[#E7DDD2] bg-white px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-[#C2410C]">
              Support &amp; Trust Center
            </span>
            <h1 className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-[#14171F]">Help, safety &amp; platform guide</h1>
            <p className="mt-2 max-w-2xl text-sm sm:text-base leading-relaxed text-[#525866]">
              Get help with your account, conversations, listings, verification, privacy, and platform guidelines.
            </p>
          </div>

          <nav className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar" aria-label="Guide sections">
            {navPills.map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="inline-flex h-9 shrink-0 items-center rounded-full border border-[#E7E2DA] bg-white px-3.5 text-xs font-semibold text-[#525866] hover:border-[#F0541E] hover:text-[#F0541E] transition-colors"
              >
                {label}
              </a>
            ))}
          </nav>
        </div>

        <section id="how-it-works" aria-labelledby="workflow-help" className={cardClass}>
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EA] text-[#F0541E]">
              <Compass className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <h2 id="workflow-help" className="text-lg sm:text-xl font-bold tracking-tight text-[#14171F]">How NestMate works</h2>
          </div>
          <dl className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#EFECE6] bg-[#FAF8F5] p-4">
              <dt className="text-sm font-bold text-[#14171F]">Starting a conversation</dt>
              <dd className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#525866]">
                Sending a request on a room or flatmate asks permission from the recipient. Chat opens once they accept. Review requests in{' '}
                <Link className="inline-block min-h-6 font-semibold text-[#C94318] underline underline-offset-2" to="/messages?box=requests">Inbox Requests</Link>.
              </dd>
            </div>
            <div className="rounded-2xl border border-[#EFECE6] bg-[#FAF8F5] p-4">
              <dt className="text-sm font-bold text-[#14171F]">Applying for a place</dt>
              <dd className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#525866]">
                Track your applications in the Inbox. Messaging requires an accepted communication request. Shortlisting or selecting an applicant does not mark a room filled until the host closes it.
              </dd>
            </div>
            <div className="rounded-2xl border border-[#EFECE6] bg-[#FAF8F5] p-4">
              <dt className="text-sm font-bold text-[#14171F]">Lifestyle compatibility</dt>
              <dd className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[#525866]">
                Scores compare budget, location, move-in timing, gender preference, and living habits deterministically—no hidden black-box guesswork.
              </dd>
            </div>
          </dl>
        </section>

        <section id="about" aria-labelledby="about-heading" className={cardClass}>
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EA] text-[#F0541E]">
              <Info className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <h2 id="about-heading" className="text-lg sm:text-xl font-bold tracking-tight text-[#14171F]">About NestMate</h2>
          </div>
          <p className="mt-3 text-sm sm:text-base text-[#525866] leading-relaxed">
            NestMate helps flat-hunters and room hosts across India connect directly with transparent rent breakdowns, lifestyle matching, and consent-first messaging—zero brokerage fees.
          </p>
        </section>

        <section id="safety" aria-labelledby="safety-heading" className={cardClass}>
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <h2 id="safety-heading" className="text-lg sm:text-xl font-bold tracking-tight text-[#14171F]">Safety &amp; moderation</h2>
          </div>
          <ul id="trust" className="scroll-mt-32 sm:scroll-mt-20 mt-4 list-disc pl-5 space-y-2.5 text-sm leading-relaxed text-[#525866]">
            <li>Identity verification is manually reviewed when submitted by hosts; look for the Verified badge rather than assuming all accounts are verified.</li>
            <li>Never transfer security deposits or token advances before inspecting a room in person and confirming lease terms.</li>
            <li>Report suspicious listings or profiles for moderation. Block a member to prevent further contact.</li>
          </ul>
        </section>

        <div className="grid gap-6 sm:grid-cols-2">
          <section id="privacy" aria-labelledby="privacy-heading" className={cardClass}>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <Lock className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <h2 id="privacy-heading" className="text-lg font-bold tracking-tight text-[#14171F]">Privacy &amp; DPDP Act 2023</h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#525866]">
              Your account contact details are stored privately. You must be <strong>18+</strong> to use NestMate, and we record itemised consent timestamps and notice versions for transparency. Uploaded identity verification documents are auto-deleted from private storage immediately after review—only verification status, method, and review timestamp are retained. Never upload unmasked 12-digit Aadhaar.
            </p>
            <p className="mt-2.5 text-sm leading-relaxed text-[#525866]">
              Manage roommate directory visibility, email alerts, account export, and deletion requests in{' '}
              <Link className="inline-block min-h-6 font-semibold text-[#C94318] underline underline-offset-2" to="/profile?section=settings">Settings</Link>.
            </p>
          </section>

          <section id="terms" aria-labelledby="terms-heading" className={cardClass}>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <FileText className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <h2 id="terms-heading" className="text-lg font-bold tracking-tight text-[#14171F]">Terms &amp; marketplace disclaimer</h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#525866]">
              NestMate is an intermediary discovery platform connecting room hosts and prospective flatmates. We do <strong>not</strong> act as a broker, collect rent/deposits, execute leases, or guarantee property ownership or user conduct. <strong>Never pay token advances or deposits before visiting a room in person.</strong>
            </p>
            <p className="mt-2.5 text-sm leading-relaxed text-[#525866]">
              Brokers posing as flatmates, harassment, discrimination, fake listings, or advance-fee scams result in immediate account suspension.
            </p>
          </section>
        </div>

        <section id="grievance" aria-labelledby="grievance-heading" className={cardClass}>
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EA] text-[#F0541E]">
              <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <h2 id="grievance-heading" className="text-lg sm:text-xl font-bold tracking-tight text-[#14171F]">Grievance Officer &amp; IT Rules Compliance (India)</h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[#525866]">
            In accordance with the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 (including the February 2026 amendments) and the Digital Personal Data Protection Act, 2023, complaints and takedown requests may be sent directly to our Grievance Officer:
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
            <div className="rounded-2xl border border-[#EFECE6] bg-[#FAF8F5] p-4 space-y-1">
              <div className="font-bold text-[#14171F]">{GRIEVANCE_OFFICER_NAME}</div>
              <div className="text-[#525866]">Grievance email: <a className="font-semibold text-[#C94318] underline underline-offset-2" href={`mailto:${GRIEVANCE_EMAIL}`}>{GRIEVANCE_EMAIL}</a></div>
              <div className="text-[#525866]">General support: <a className="font-semibold text-[#C94318] underline underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></div>
            </div>
            <div className="rounded-2xl border border-[#EFECE6] bg-[#FAF8F5] p-4 space-y-1.5 text-xs sm:text-sm text-[#525866]">
              <div><strong className="text-[#14171F]">24 hours:</strong> Complaint acknowledgement</div>
              <div><strong className="text-[#14171F]">7 days:</strong> General grievance resolution</div>
              <div><strong className="text-[#14171F]">36 hours:</strong> Restricted / unlawful content removal</div>
              <div><strong className="text-[#14171F]">2 hours:</strong> Emergency non-consensual or morphed media takedown</div>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#525866]">
            <strong>180-day evidence preservation:</strong> Records and account information linked to removed content, moderation actions, or withdrawn listings are preserved securely for at least 180 days (or longer if required by law or an ongoing investigation) to support lawful inquiries and dispute resolution.
          </p>
        </section>

        <section id="support" aria-labelledby="support-heading" className={cardClass}>
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EA] text-[#F0541E]">
              <MessageSquareText className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <h2 id="support-heading" className="text-lg sm:text-xl font-bold tracking-tight text-[#14171F]">Contact support</h2>
          </div>
          {receipt ? (
            <div role="status" className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" aria-hidden="true" />
                <span>Your support request was stored.</span>
              </div>
              <p className="text-xs sm:text-sm text-emerald-900/90 break-all">
                Reference: <strong className="font-mono font-bold text-[#14171F]">{receipt}</strong>
              </p>
              <button
                className="inline-flex min-h-[42px] items-center rounded-xl border border-[#D8CFC3] bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#14171F] hover:border-[#14171F] transition-colors"
                onClick={() => { setReceipt(''); setMessage(''); }}
              >
                Send another request
              </button>
            </div>
          ) : (
            <form onSubmit={send} className="mt-4 space-y-4" aria-busy={pending}>
              <p className="text-xs sm:text-sm text-[#525866]">
                Include the relevant listing or conversation reference. Do not include passwords, identity-document numbers, or payment credentials.
              </p>
              <div>
                <label htmlFor="support-topic" className="text-xs font-semibold text-[#14171F]">Topic</label>
                <select id="support-topic" value={topic} onChange={e => setTopic(e.target.value)} disabled={pending} className={inputClass}>
                  {supportTopics.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="support-message" className="text-xs font-semibold text-[#14171F]">Message</label>
                <textarea
                  id="support-message"
                  required
                  maxLength={4000}
                  rows={5}
                  placeholder="Describe what happened and include any relevant listing or conversation ID..."
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  disabled={pending}
                  aria-describedby={error ? 'support-error' : undefined}
                  className={inputClass}
                />
              </div>
              {error && (
                <p id="support-error" role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}
              <button
                type="submit"
                disabled={pending || isLoading}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#F0541E] px-6 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[#D9480F] transition-colors disabled:opacity-50"
              >
                {pending ? 'Sending...' : user ? 'Send request' : 'Sign in to send'}
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
