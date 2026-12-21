import { useState, useEffect, useRef } from 'react';
import { toUserFriendlyError } from '@/lib/errorMessage';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { X, User, Building2, ShieldCheck, Loader2, Eye, EyeOff, BedDouble, Users, Home, Layers, Compass, ChevronRight } from 'lucide-react';
import { DEMO_MODE_ENABLED, DPDP_NOTICE_VERSION } from '@/lib/runtimeConfig';
import { getSafeReturnDestination } from '@/lib/roleNavigation';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  redirectAfterLogin?: string;
}

export default function AuthModal({
  isOpen,
  onClose,
  title = 'Sign in to Connect with Roommates',
  subtitle,
  redirectAfterLogin,
}: AuthModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>('button,input')?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab' || event.key === 'Escape') event.stopImmediatePropagation();
      if (event.key === 'Escape') { event.preventDefault(); if (!submitting.current) onClose(); return; }
      if (event.key !== 'Tab' || !dialog) return;
      const elements = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),a[href]'));
      const first = elements[0], last = elements[elements.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('keydown', handleKey, true);
      document.body.style.overflow = prevOverflow;
      previous?.focus();
    };
  }, [isOpen, onClose]);
  const navigate = useNavigate();
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, resetPassword, refreshProfile, createDemoAccount } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset' | 'intent'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ageConsentAccepted, setAgeConsentAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [intentBusy, setIntentBusy] = useState(false);
  const [loadingRole, setLoadingRole] = useState<'seeker' | 'owner' | null>(null);
  const signInBusy = authBusy || loadingRole !== null;
  const [pendingRedirect, setPendingRedirect] = useState('');
  const [pendingUid, setPendingUid] = useState('');
  useEffect(() => {
    if (!isOpen) {
      setMode('signin');
      setAuthError('');
      setIntentBusy(false);
      setPendingRedirect('');
      setPendingUid('');
      setAgeConsentAccepted(false);
    }
  }, [isOpen]);
  const continueAfterAuth = (authRes: any) => {
    const safeRedirect = getSafeReturnDestination(redirectAfterLogin) || '';
    const uid = authRes?.user?.uid || '';
    const skippedKey = uid ? `nm_onboarding_skipped:${uid}` : '';
    let skipped = false;
    try { skipped = Boolean(skippedKey) && localStorage.getItem(skippedKey) === '1'; } catch { /* ignore */ }
    if (authRes?.isNew || (authRes?.onboardingComplete === false && !skipped)) {
      setPendingRedirect(safeRedirect);
      setPendingUid(uid);
      setMode('intent');
      setAuthError('');
      return;
    }
    onClose();
    navigate(safeRedirect || '/explore');
  };
  const submitAuth = async (google = false) => {
    if (submitting.current) return;
    submitting.current = true;
    setAuthBusy(true); setAuthError('');
    try {
      let authRes: any = null;
      if (google) authRes = await signInWithGoogle(getSafeReturnDestination(redirectAfterLogin) || undefined);
      else if (mode === 'reset') {
        await resetPassword(email.trim());
        toast.success('Password reset requested. Check your email.');
        setMode('signin'); return;
      } else if (mode === 'signup') {
        if (!ageConsentAccepted) {
          setAuthError('Please confirm you are 18+ and agree to the Privacy Notice & Terms to create an account.');
          return;
        }
        const { recordDpdpConsentBackend } = await import('@/lib/nestmateBackend');
        authRes = await signUpWithEmail(email.trim(), password, fullName.trim());
        await Promise.allSettled([
          recordDpdpConsentBackend('age_18_plus', { noticeVersion: DPDP_NOTICE_VERSION, ageConfirmed18Plus: true }),
          recordDpdpConsentBackend('privacy_terms', { noticeVersion: DPDP_NOTICE_VERSION, ageConfirmed18Plus: true }),
        ]);
      }
      else authRes = await signInWithEmail(email.trim(), password);
      continueAfterAuth(authRes);
    } catch (error: any) {
      if (error?.code === 'auth/redirect-initiated') return;
      setAuthError(toUserFriendlyError(error, 'Unable to sign in. Please try again.', 'auth:submit'));
    }
    finally { submitting.current = false; setAuthBusy(false); }
  };
  const resolvedSubtitle = subtitle || (DEMO_MODE_ENABLED
    ? 'Create your account or try a local demo to evaluate the complete workflow.'
    : 'Sign in or create your account to connect, chat, and save rooms.');

  if (!isOpen) return null;

  const chooseIntent = async (intent: 'find_room' | 'team_up' | 'have_room' | 'both' | 'explore') => {
    if (submitting.current) return;
    submitting.current = true;
    setIntentBusy(true);
    setAuthError('');
    try {
      if (intent !== 'explore') {
        const activeIntents = intent === 'team_up'
          ? ['find_room', 'team_up']
          : intent === 'both'
            ? ['find_room', 'have_room']
            : [intent];
        const { updateUserProfileBackend } = await import('@/lib/nestmateBackend');
        await updateUserProfileBackend({
          role: intent === 'have_room' ? 'owner' : 'seeker',
          housingIntent: activeIntents.length === 1 ? activeIntents[0] : '',
          housingPreferences: { activeIntents },
        });
        if (pendingUid) {
          try { localStorage.removeItem(`nm_onboarding_skipped:${pendingUid}`); } catch { /* ignore */ }
        }
        await refreshProfile();
      } else if (pendingUid) {
        try { localStorage.setItem(`nm_onboarding_skipped:${pendingUid}`, '1'); } catch { /* ignore */ }
      }
      onClose();
      const nonProfileRedirect = pendingRedirect && !pendingRedirect.startsWith('/profile') ? pendingRedirect : '';
      if (intent === 'have_room') {
        navigate(nonProfileRedirect || '/explore?post=1');
      } else if (intent === 'team_up') {
        navigate('/profile?section=prefs&intent=team_up&returnTo=' + encodeURIComponent(nonProfileRedirect || '/explore?tab=roommates'));
      } else if (intent === 'both') {
        navigate('/profile?section=prefs&intent=both&returnTo=' + encodeURIComponent(nonProfileRedirect || '/explore?tab=rooms'));
      } else if (intent === 'find_room') {
        navigate('/profile?section=prefs&returnTo=' + encodeURIComponent(nonProfileRedirect || '/explore?tab=rooms'));
      } else {
        navigate(pendingRedirect || '/explore');
      }
    } catch (error: any) {
      setAuthError(toUserFriendlyError(error, 'Could not save your starting goal. Please try again.', 'auth:intent'));
    } finally {
      submitting.current = false;
      setIntentBusy(false);
    }
  };

  const handleDemoLogin = async (role: 'seeker' | 'owner') => {
    if (!DEMO_MODE_ENABLED || submitting.current) return;
    submitting.current = true;
    setLoadingRole(role);
    try {
      await createDemoAccount(role);
      toast.success(`Demo ${role} account ready`);
      onClose();
      const safeRedirect = getSafeReturnDestination(redirectAfterLogin);
      if (safeRedirect) {
        navigate(safeRedirect);
      } else {
        navigate(role === 'owner' ? '/listings' : '/explore?tab=rooms');
      }
    } catch (err: any) {
      toast.error(toUserFriendlyError(err, 'Demo login failed. Please try email signup instead.', 'auth:demo'));
    } finally {
      submitting.current = false;
      setLoadingRole(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-ink/60 backdrop-blur-sm animate-fade-in"
      onClick={() => { if (!submitting.current) onClose(); }}
    >
      <div
        ref={dialogRef}
        role="dialog" aria-modal="true" aria-labelledby="auth-modal-title"
        className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md lg:max-w-[860px] lg:grid lg:grid-cols-[44%_1fr] w-full shadow-2xl border border-border relative animate-scale-up max-h-[90dvh] overflow-y-auto lg:overflow-hidden overscroll-contain"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative hidden lg:block" aria-hidden="true">
          <img src="/assets/nestmate/photos/06-roommates-couch.webp" alt="" className="absolute inset-0 size-full object-cover" />
          <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 via-transparent to-transparent p-8 text-white">
            <strong className="text-3xl leading-tight tracking-tight">A good home starts with good company.</strong>
          </div>
        </div>
        <div className="relative min-w-0 p-5 sm:p-8 lg:overflow-y-auto overscroll-contain pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <button
          disabled={signInBusy || intentBusy}
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 min-w-[44px] min-h-[44px] p-2 rounded-full text-ink/70 hover:text-ink hover:bg-cream/60 transition-all flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center pt-2 pb-4 px-6">
          <div className="mb-4 text-lg font-extrabold tracking-tight text-ink">Nest<span className="text-fire">Mate</span></div>
          <h2 id="auth-modal-title" className="text-2xl font-bold text-ink tracking-tight">{mode === 'intent' ? 'What brings you to NestMate?' : mode === 'reset' ? 'Reset your password' : mode === 'signup' ? 'Create an account' : title}</h2>
          <p className="text-sm text-ink/75 mt-2 leading-relaxed">{mode === 'intent' ? 'Choose a starting goal. You can change it or do both later.' : mode === 'reset' ? 'Enter the email address you use for NestMate.' : resolvedSubtitle}</p>
        </div>

        {mode === 'intent' ? (
          <div className="space-y-2.5" aria-label="Choose your starting goal">
            {[
              ['find_room', 'Find a room', 'Set your city, budget, and matching preferences.', BedDouble],
              ['team_up', 'Team up with roommates', 'Build your preferences and appear in roommate discovery.', Users],
              ['have_room', 'List a room or flat', 'Create a listing and manage interested applicants.', Home],
              ['both', 'Find a room and host too', 'Start with room preferences; list a place whenever you are ready.', Layers],
              ['explore', 'Explore first', 'Browse rooms now and choose a goal later.', Compass],
            ].map(([value, label, description, Icon]) => {
              const IconComponent = Icon as typeof BedDouble;
              return (
                <button
                  key={value as string}
                  type="button"
                  disabled={intentBusy}
                  onClick={() => void chooseIntent(value as 'find_room' | 'team_up' | 'have_room' | 'both' | 'explore')}
                  className="group w-full flex items-center gap-3.5 rounded-2xl border border-[#E7E2DA] bg-white p-3.5 text-left hover:border-[#F0541E] hover:bg-[#FFF8F5] transition-all disabled:opacity-60"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EA] text-[#F0541E] group-hover:bg-[#F0541E] group-hover:text-white transition-colors">
                    <IconComponent className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-[#14171F]">{label as string}</span>
                    <span className="mt-0.5 block text-xs text-[#525866] leading-snug">{description as string}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#9CA3AF] group-hover:text-[#F0541E] transition-colors" aria-hidden="true" />
                </button>
              );
            })}
            {intentBusy && <p role="status" className="text-center text-xs text-ink/60">Saving your choice…</p>}
            {authError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{authError}</p>}
          </div>
        ) : <>

          {DEMO_MODE_ENABLED && <div className="space-y-3 my-4">
            <div className="text-[11px] font-bold text-ink/70 uppercase tracking-wider text-center">
              Instant 1-Click Evaluation
            </div>

            <button
              onClick={() => handleDemoLogin('seeker')}
              disabled={signInBusy}
              className="w-full flex items-center justify-between p-3.5 rounded-2xl border border-fire/30 bg-gradient-to-r from-fire/5 to-transparent hover:from-fire/10 hover:border-fire transition-all group text-left"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-fire/10 text-fire flex items-center justify-center group-hover:scale-105 transition-transform">
                  {loadingRole === 'seeker' ? <Loader2 className="w-5 h-5 animate-spin" /> : <User className="w-5 h-5" />}
                </div>
                <div>
                  <div className="text-sm font-bold text-ink">Continue as Seeker</div>
                  <div className="text-[11px] text-ink/70">Browse matches &amp; send connects</div>
                </div>
              </div>
              <ShieldCheck className="w-4 h-4 text-fire/70" />
            </button>

            <button
              onClick={() => handleDemoLogin('owner')}
              disabled={signInBusy}
              className="w-full flex items-center justify-between p-3.5 rounded-2xl border border-navy/20 bg-gradient-to-r from-navy/5 to-transparent hover:from-navy/10 hover:border-navy/40 transition-all group text-left"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-navy/10 text-navy flex items-center justify-center group-hover:scale-105 transition-transform">
                  {loadingRole === 'owner' ? <Loader2 className="w-5 h-5 animate-spin" /> : <Building2 className="w-5 h-5" />}
                </div>
                <div>
                  <div className="text-sm font-bold text-ink">Continue as Owner</div>
                  <div className="text-[11px] text-ink/70">Manage listing &amp; applicants</div>
                </div>
              </div>
              <ShieldCheck className="w-4 h-4 text-navy/70" />
            </button>
          </div>}

          {DEMO_MODE_ENABLED && <div className="relative my-5">
            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border" /></div>
            <div className="relative flex justify-center text-[10px] uppercase tracking-widest">
              <span className="bg-white px-3 text-ink/70 font-bold">or</span>
            </div>
          </div>}

          <form className="space-y-3 mb-4" onSubmit={(event) => { event.preventDefault(); void submitAuth(); }}>
            {mode === 'signup' && (
              <label className="block text-xs font-semibold text-ink">Full Name
                <input
                  className="mt-1 w-full rounded-xl border border-[#D8CFC3] bg-white p-3 text-base sm:text-sm focus:border-[#F0541E] focus:outline-none focus:ring-2 focus:ring-[#F0541E]/15"
                  type="text"
                  autoComplete="name"
                  minLength={2}
                  maxLength={80}
                  placeholder="Your full name"
                  required
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                />
              </label>
            )}
            <label className="block text-xs font-semibold text-ink">Email
              <input className="mt-1 w-full rounded-xl border border-[#D8CFC3] bg-white p-3 text-base sm:text-sm focus:border-[#F0541E] focus:outline-none focus:ring-2 focus:ring-[#F0541E]/15" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            {mode !== 'reset' && <label className="block text-xs font-semibold text-ink">Password
              <div className="relative mt-1">
                <input
                  className="w-full rounded-xl border border-[#D8CFC3] bg-white p-3 pr-12 text-base sm:text-sm focus:border-[#F0541E] focus:outline-none focus:ring-2 focus:ring-[#F0541E]/15"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  minLength={mode === 'signup' ? 8 : undefined}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-ink/70 hover:text-ink"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>}
            {mode === 'signup' && (
              <label className="flex items-start gap-2.5 rounded-xl border border-[#E7E2DA] bg-[#FAF8F5] px-3 py-2.5 text-xs leading-relaxed text-[#525866] cursor-pointer">
                <input
                  type="checkbox"
                  checked={ageConsentAccepted}
                  onChange={(event) => setAgeConsentAccepted(event.target.checked)}
                  required
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#D8CFC3] accent-[#E5501A]"
                />
                <span>
                  I confirm that I am <strong className="text-[#14171F]">18 years or older</strong> and consent to NestMate processing my account details under the{' '}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#C94318] underline underline-offset-2">Privacy Notice (DPDP)</a> and{' '}
                  <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#C94318] underline underline-offset-2">Terms</a>.
                </span>
              </label>
            )}
            {authError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">{authError}</p>}
            <button disabled={signInBusy} className="w-full min-h-[44px] py-3 rounded-xl bg-ink text-white text-sm font-bold hover:bg-black transition-colors disabled:opacity-60" type="submit">{authBusy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset email' : 'Sign in with email'}</button>
            <div className="flex justify-between gap-2 text-xs">
              <button type="button" disabled={signInBusy} className="min-h-[44px] px-2 text-left text-ink/80 hover:text-ink font-medium underline-offset-2 hover:underline" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setAuthError(''); }}>{mode === 'signup' ? 'Already have an account? Sign in' : 'Create an account'}</button>
              <button type="button" disabled={signInBusy} className="min-h-[44px] px-2 text-right text-ink/80 hover:text-ink font-medium underline-offset-2 hover:underline" onClick={() => { setMode(mode === 'reset' ? 'signin' : 'reset'); setAuthError(''); }}>{mode === 'reset' ? 'Back to sign in' : 'Forgot password?'}</button>
            </div>
          </form>
          <button
            disabled={signInBusy}
            onClick={() => void submitAuth(true)}
            className="w-full py-3.5 rounded-2xl bg-white border border-border text-ink text-sm font-bold hover:bg-stone-50 transition-all flex items-center justify-center gap-2.5 shadow-xs"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google
          </button>
        </>}
        </div>
      </div>
    </div>
  );
}
