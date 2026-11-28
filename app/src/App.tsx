import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import LandingPage from '@/pages/LandingPage';
import { RouteErrorBoundary } from '@/lib/RouteErrorBoundary';
import AuthModal from '@/components/AuthModal';
import { useStore } from '@/store/useStore';
import { getSafeReturnDestination } from '@/lib/roleNavigation';

const ExplorePage = lazy(() => import('@/pages/MarketplacePage'));
const AdminPage = lazy(() => import('@/pages/StaffPage'));
const HelpPage = lazy(() => import('@/pages/HelpPage'));

function LoginRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  const openAuthModal = useStore(state => state.openAuthModal);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const returnTo = getSafeReturnDestination(params.get('returnTo')) || '/explore?tab=rooms';
    openAuthModal({
      title: 'Sign in to NestMate',
      subtitle: 'Sign in or create an account to continue.',
      redirect: returnTo,
    });
    navigate('/', { replace: true });
  }, [location.search, navigate, openAuthModal]);

  return <main id="main-content" tabIndex={-1} role="status" aria-live="polite" style={{ padding: '2rem' }}>Opening sign-in…</main>;
}

export default function App() {
  const {
    authModalOpen,
    authModalTitle,
    authModalSubtitle,
    authModalRedirect,
    closeAuthModal,
  } = useStore();

  return (
    <>
      <Toaster position="top-center" richColors closeButton />
      <AuthModal
        isOpen={authModalOpen}
        onClose={closeAuthModal}
        title={authModalTitle}
        subtitle={authModalSubtitle}
        redirectAfterLogin={authModalRedirect}
      />
      <RouteErrorBoundary>
      <Suspense fallback={<main id="main-content" tabIndex={-1} role="status" aria-live="polite" style={{ padding: '2rem' }}>Loading NestMate…</main>}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/saved" element={<ExplorePage />} />
        <Route path="/messages" element={<ExplorePage />} />
        <Route path="/notifications" element={<ExplorePage />} />
        <Route path="/connections" element={<Navigate to="/messages?box=requests" replace />} />
        <Route path="/listings" element={<ExplorePage />} />
        <Route path="/profile" element={<ExplorePage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      </RouteErrorBoundary>
    </>
  );
}
