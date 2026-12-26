import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { RouteErrorBoundary } from '@/lib/RouteErrorBoundary';
import { useStore } from '@/store/useStore';
import { useAuth } from '@/hooks/useAuth';
import { firebaseConfigError } from '@/lib/firebase';
import { getSafeReturnDestination } from '@/lib/roleNavigation';

const Toaster = lazy(() => import('sonner').then(({ Toaster }) => ({ default: Toaster })));
const AuthModal = lazy(() => import('@/components/AuthModal'));
const LandingPage = lazy(() => import('@/pages/LandingPage'));
const ExplorePage = lazy(() => import('@/pages/ExplorePage'));
const AdminPage = lazy(() => import('@/pages/AdminPage'));
const HelpPage = lazy(() => import('@/pages/HelpPage'));
const AccountActionPage = lazy(() => import('@/pages/AccountActionPage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

function LoginRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isLoading } = useAuth();
  const openAuthModal = useStore(state => state.openAuthModal);
  const openedByRoute = useRef(false);

  const params = new URLSearchParams(location.search);
  const returnTo = getSafeReturnDestination(params.get('returnTo')) || '/explore?tab=rooms';

  useEffect(() => {
    if (isLoading || openedByRoute.current) return;
    if (user) {
      navigate(returnTo, { replace: true });
      return;
    }
    openedByRoute.current = true;
    openAuthModal({
      title: 'Sign in to NestMate',
      subtitle: 'Sign in or create an account to continue.',
      redirect: returnTo,
    });
  }, [isLoading, user, returnTo, navigate, openAuthModal]);

  return <LandingPage />;
}

function ConnectionsRoute() {
  const { search } = useLocation();
  return new URLSearchParams(search).has('requests')
    ? <ExplorePage initialNav="connections" />
    : <Navigate to="/messages?box=requests" replace />;
}

export default function App() {
  const location = useLocation();
  const authModalOpen = useStore(state => state.authModalOpen);
  // Keep notifications mounted across navigation once sign-in has been opened.
  const [hasOpenedAuth, setHasOpenedAuth] = useState(false);
  useEffect(() => {
    if (authModalOpen) setHasOpenedAuth(true);
  }, [authModalOpen]);
  const authModalTitle = useStore(state => state.authModalTitle);
  const authModalSubtitle = useStore(state => state.authModalSubtitle);
  const authModalRedirect = useStore(state => state.authModalRedirect);
  const closeAuthModal = useStore(state => state.closeAuthModal);

  if (firebaseConfigError) {
    return (
      <main id="main-content" tabIndex={-1} role="alert" style={{ padding: '2rem', maxWidth: '38rem', margin: '3rem auto', fontFamily: 'sans-serif' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.75rem' }}>App configuration incomplete</h1>
        <p style={{ color: '#475569', lineHeight: 1.5 }}>{firebaseConfigError}</p>
      </main>
    );
  }

  return (
    <RouteErrorBoundary resetKey={location.pathname + location.search}>
      {(authModalOpen || hasOpenedAuth) && (
        <Suspense fallback={null}>
          <Toaster
            position="top-center"
            richColors
            closeButton
            offset={12}
            toastOptions={{
              style: {
                borderRadius: '10px',
                fontSize: '13px',
                fontWeight: 500,
                boxShadow: '0 4px 12px rgba(28, 27, 26, 0.12)',
              },
            }}
          />
        </Suspense>
      )}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            isOpen={authModalOpen}
            onClose={closeAuthModal}
            title={authModalTitle}
            subtitle={authModalSubtitle}
            redirectAfterLogin={authModalRedirect}
          />
        </Suspense>
      )}
      <div inert={authModalOpen} className="relative z-0">
      <Suspense fallback={<main id="main-content" tabIndex={-1} role="status" aria-live="polite" style={{ padding: '2rem' }}>Loading NestMate…</main>}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/explore" element={<ExplorePage initialNav="explore" />} />
          <Route path="/rooms" element={<Navigate to="/explore?tab=rooms" replace />} />
          <Route path="/roommates" element={<Navigate to="/explore?tab=roommates" replace />} />
          <Route path="/room" element={<ExplorePage initialNav="explore" />} />
          <Route path="/pg" element={<ExplorePage initialNav="explore" />} />
          <Route path="/roommate" element={<ExplorePage initialNav="explore" />} />
          <Route path="/saved" element={<ExplorePage initialNav="saved" />} />
          <Route path="/inbox" element={<Navigate to="/messages" replace />} />
          <Route path="/messages" element={<ExplorePage initialNav="messages" />} />
          <Route path="/notifications" element={<ExplorePage initialNav="notifications" />} />
          <Route path="/connections" element={<ConnectionsRoute />} />
          <Route path="/listings" element={<ExplorePage initialNav="listings" />} />
          <Route path="/profile" element={<ExplorePage initialNav="profile" />} />
          <Route path="/settings" element={<Navigate to="/profile?section=settings" replace />} />
          <Route path="/verify" element={<Navigate to="/profile?section=verify" replace />} />
          <Route path="/account/delete" element={<AccountActionPage key="deletion" action="deletion" />} />
          <Route path="/newsletter" element={<AccountActionPage key="newsletter" action="newsletter" />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/about" element={<HelpPage section="about" />} />
          <Route path="/safety" element={<HelpPage section="safety" />} />
          <Route path="/trust" element={<HelpPage section="trust" />} />
          <Route path="/how-it-works" element={<HelpPage section="how-it-works" />} />
          <Route path="/privacy" element={<HelpPage section="privacy" />} />
          <Route path="/terms" element={<HelpPage section="terms" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      </div>
    </RouteErrorBoundary>
  );
}
