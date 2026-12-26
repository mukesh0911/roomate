import { useState, useEffect, useRef } from 'react';
import { toUserFriendlyError } from '@/lib/errorMessage';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { X, User, Building2, ShieldCheck, Loader2, Eye, EyeOff, Search, Home, ChevronRight } from 'lucide-react';
import { DEMO_MODE_ENABLED, DPDP_NOTICE_VERSION } from '@/lib/runtimeConfig';
import { getPostIntentDestination, getSafeReturnDestination } from '@/lib/roleNavigation';
import { hasCompletedIntentOnboarding, markIntentOnboardingDoneLocal, type PrimaryOnboardingIntent } from '@/lib/userIntent';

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
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, resetPassword, refreshProfile, applyOptimisticProfile, createDemoAccount } = useAuth();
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
  // Preload ExplorePage and backend modules while the user reads the 2-intent picker
  // so clicking either choice transitions instantaneously with zero cold-chunk stall.
  useEffect(() => {
    if (!isOpen || (mode !== 'signup' && mode !== 'intent')) return;
    void import('@/pages/ExplorePage').catch(() => { /* Router retries on navigation. */ });
    void import('@/lib/nestmateBackend');
  }, [isOpen, mode]);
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
    const alreadyOnboarded = hasCompletedIntentOnboarding(authRes?.profile || authRes, uid);
    if (authRes?.isNew || !alreadyOnboarded) {
      setPendingRedirect(safeRedirect);
      setPendingUid(uid);
      setMode('intent');
      setAuthError('');
      return;
    }
    onClose();
    navigate(safeRedirect || '/explore?tab=rooms');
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
        const consentResults = await Promise.allSettled([
          recordDpdpConsentBackend('age_18_plus', { noticeVersion: DPDP_NOTICE_VERSION, ageConfirmed18Plus: true }),
          recordDpdpConsentBackend('privacy_terms', { noticeVersion: DPDP_NOTICE_VERSION, ageConfirmed18Plus: true }),
        ]);
        const failedConsents = consentResults.filter(r => r.status === 'rejected');
        if (failedConsents.length) {
          console.warn('[AuthModal] DPDP consent write failed, retrying once:', failedConsents);
          await Promise.allSettled([
            ...(consentResults[0].status === 'rejected' ? [recordDpdpConsentBackend('age_18_plus', { noticeVersion: DPDP_NOTICE_VERSION, ageConfirmed18Plus: true })] : []),
            ...(consentResults[1].status === 'rejected' ? [recordDpdpConsentBackend('privacy_terms', { noticeVersion: DPDP_NOTICE_VERSION, ageConfirmed18Plus: true })] : []),
          ]);
        }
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

  const chooseIntent = (intent: PrimaryOnboardingIntent) => {
    if (submitting.current) return;
    submitting.current = true;
    setIntentBusy(true);
    setAuthError('');

    const canonicalIntent = intent === 'list_room' ? 'have_room' : 'find_room';
    const nextRole = intent === 'list_room' ? 'owner' : 'seeker';
    const selectedAt = new Date().toISOString();
    const uid = pendingUid;
    const target = getPostIntentDestination(intent, pendingRedirect);
    const intentPatch = {
      role: nextRole as 'owner' | 'seeker',
      housingIntent: canonicalIntent,
      housingPreferences: { activeIntents: [canonicalIntent] as ('find_room' | 'have_room')[] },
      intentOnboardingComplete: true,
      intentSelectedAt: selectedAt,
    };

    // 0ms optimistic update: persist flag locally, update in-memory profile,
    // close modal and navigate immediately so there is zero blocking delay.
    if (uid) markIntentOnboardingDoneLocal(uid);
    applyOptimisticProfile(intentPatch, uid);
    submitting.current = false;
    setIntentBusy(false);
    onClose();
    navigate(target);

    // Persist server-side in the background without blocking route transition.
    void import('@/lib/nestmateBackend')
      .then(({ updateUserProfileBackend }) => updateUserProfileBackend(intentPatch))
      .then(() => refreshProfile(uid || undefined))
      .catch((error: any) => {
        console.error('Background onboarding intent save failed:', error);
        toast.error(toUserFriendlyError(error, 'Could not save your starting goal. You can update it in Profile.', 'auth:intent'));
      });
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
        className="bg-white rounded-t-3xl sm:rounded-[24px] max-w-[404px] w-full shadow-[0_28px_72px_-20px_rgba(20,16,12,0.24),0_2px_8px_rgba(20,16,12,0.06)] border border-[#EBE7E0] relative animate-scale-up max-h-[94dvh] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:overflow-visible overscroll-contain"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative min-w-0 px-6 pt-5 pb-5 sm:px-7 sm:pt-6 sm:pb-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <button
            disabled={signInBusy || intentBusy}
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 w-8 h-8 rounded-full text-[#78726A] hover:text-[#1C1B1A] hover:bg-[#F5F3EF] transition-colors flex items-center justify-center focus-visible:outline-[#C84214]"
          >
            <X className="w-[17px] h-[17px]" strokeWidth={1.9} />
          </button>

          <div className="text-center pb-4">
            <div className="mx-auto mb-2.5 w-9 h-9 rounded-[11px] bg-gradient-to-br from-[#DA5520] to-[#B5370D] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_12px_-4px_rgba(181,55,13,0.45)] flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] fill-white" aria-hidden="true">
                <path d="M12 3 3 10.6V20a1 1 0 0 0 1 1h5.5v-5.5h5V21H20a1 1 0 0 0 1-1v-9.4L12 3Z" />
              </svg>
            </div>
            <h2 id="auth-modal-title" className="text-[21px] font-medium text-[#181716] tracking-[-0.025em] leading-tight">
              {mode === 'intent' ? 'What brings you here?' : mode === 'reset' ? 'Reset password' : mode === 'signup' ? 'Create your account' : (title === 'Sign in to Connect with Roommates' || title === 'Welcome back' ? 'Continue to NestMate' : title)}
            </h2>
            <p className="text-[13.5px] text-[#6E6A63] mt-1.5 leading-snug">
              {mode === 'intent' ? 'Choose your starting goal. You can switch anytime.' : mode === 'reset' ? 'We will send a reset link to your email.' : mode === 'signup' ? 'Join NestMate — zero brokerage.' : (resolvedSubtitle === 'Sign in or create an account to access your NestMate account.' || resolvedSubtitle === 'Sign in or create an account to access this section.' ? 'Verified rooms & roommates, zero brokerage.' : resolvedSubtitle)}
            </p>
          </div>

          {mode === 'intent' ? (
            <div className="space-y-2.5 pt-1" aria-label="Choose your starting goal">
              {([
                ['find_room', 'Find a Room', 'Browse rooms, flats, and compatible flatmates.', Search],
                ['list_room', 'List a Room', 'Add photos and details to reach verified seekers.', Home],
              ] as const).map(([value, label, description, Icon]) => (
                <button
                  key={value}
                  type="button"
                  data-onboarding-intent={value}
                  disabled={intentBusy}
                  onClick={() => void chooseIntent(value)}
                  className="group w-full flex items-center gap-3.5 rounded-2xl border border-[#E8E4DE] bg-[#FAF9F7] hover:bg-white px-4 py-4 text-left hover:border-[#C84214]/45 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C84214]/25 disabled:opacity-60"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white border border-[#EAE6E0] text-[#C84214] group-hover:bg-[#FFF5F0] group-hover:border-[#C84214]/25 transition-colors">
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-medium text-[#181716] tracking-[-0.01em]">{label}</span>
                    <span className="mt-0.5 block text-[12.5px] text-[#6E6A63] leading-snug">{description}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#A8A29A] group-hover:text-[#C84214] group-hover:translate-x-0.5 transition-all" strokeWidth={1.7} aria-hidden="true" />
                </button>
              ))}
              {intentBusy && <p role="status" className="text-center text-xs text-[#6E6A63] pt-1">Saving your choice…</p>}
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

            {DEMO_MODE_ENABLED && <div className="relative my-3.5">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border" /></div>
              <div className="relative flex justify-center text-[10px] uppercase tracking-widest">
                <span className="bg-white px-3 text-ink/70 font-bold">or</span>
              </div>
            </div>}

            {mode !== 'reset' && (
              <>
                <button
                  type="button"
                  disabled={signInBusy}
                  onClick={() => void submitAuth(true)}
                  className="w-full h-10 rounded-xl bg-white border border-[#E2DED7] text-[#1C1B1A] text-[13.5px] font-medium hover:bg-[#FAF9F7] hover:border-[#D0CBC2] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
                >
                  <svg className="w-[16px] h-[16px] shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  Continue with Google
                </button>
                <div className="relative my-3.5">
                  <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-[#EEEBE5]" /></div>
                  <div className="relative flex justify-center text-[11px] font-medium">
                    <span className="bg-white px-3 text-[#8C877E]">or</span>
                  </div>
                </div>
              </>
            )}

            <form className="space-y-2.5" onSubmit={(event) => { event.preventDefault(); void submitAuth(); }}>
              {mode === 'signup' && (
                <label className="block text-[12px] font-medium text-[#3F3D39]">Full name
                  <input
                    className="mt-1 w-full h-10 rounded-xl border border-[#E2DED7] bg-[#FAF9F7] px-3.5 text-[14px] text-[#181716] placeholder:text-[#9A958D] focus:bg-white focus:border-[#C84214] focus:outline-none focus:ring-2 focus:ring-[#C84214]/12 transition-colors"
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
              <label className="block text-[12px] font-medium text-[#3F3D39]">Email
                <input
                  className="mt-1 w-full h-10 rounded-xl border border-[#E2DED7] bg-[#FAF9F7] px-3.5 text-[14px] text-[#181716] placeholder:text-[#9A958D] focus:bg-white focus:border-[#C84214] focus:outline-none focus:ring-2 focus:ring-[#C84214]/12 transition-colors"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              {mode !== 'reset' && <label className="block text-[12px] font-medium text-[#3F3D39]">Password
                <div className="relative mt-1">
                  <input
                    className="w-full h-10 rounded-xl border border-[#E2DED7] bg-[#FAF9F7] pl-3.5 pr-10 text-[14px] text-[#181716] placeholder:text-[#9A958D] focus:bg-white focus:border-[#C84214] focus:outline-none focus:ring-2 focus:ring-[#C84214]/12 transition-colors"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    minLength={mode === 'signup' ? 8 : undefined}
                    placeholder="Enter password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(v => !v)}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-[#858077] hover:text-[#1C1B1A] rounded-lg"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>}
              {mode === 'signup' && (
                <label className="flex items-start gap-2.5 rounded-xl border border-[#EAE6DF] bg-[#FAF8F5] px-3 py-2 text-[11.5px] leading-snug text-[#5D5A54] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ageConsentAccepted}
                    onChange={(event) => setAgeConsentAccepted(event.target.checked)}
                    required
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#D8CFC3] accent-[#C84214]"
                  />
                  <span>
                    I confirm that I am <strong className="text-[#181716]">18 years or older</strong> and consent to NestMate processing my account details under the{' '}
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-[#B83B11] underline underline-offset-2">Privacy Notice (DPDP)</a> and{' '}
                    <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-medium text-[#B83B11] underline underline-offset-2">Terms</a>.
                  </span>
                </label>
              )}
              {authError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 font-medium">{authError}</p>}
              <button disabled={signInBusy} className="w-full h-10 mt-1 rounded-xl bg-[#C84214] text-white text-[13.5px] font-medium tracking-[-0.01em] hover:bg-[#B1380F] active:scale-[0.99] transition-all disabled:opacity-60" type="submit">{authBusy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in with email'}</button>
            </form>
            <div className="mt-3.5 flex items-center justify-center gap-3 text-[12.5px] text-[#6E6A63]">
              <button type="button" disabled={signInBusy} className="hover:text-[#181716] font-medium transition-colors" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setAuthError(''); }}>{mode === 'signup' ? 'Sign in instead' : 'Create account'}</button>
              <span className="text-[#D4CFC7]" aria-hidden="true">·</span>
              <button type="button" disabled={signInBusy} className="hover:text-[#181716] font-medium transition-colors" onClick={() => { setMode(mode === 'reset' ? 'signin' : 'reset'); setAuthError(''); }}>{mode === 'reset' ? 'Back to sign in' : 'Forgot password?'}</button>
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
