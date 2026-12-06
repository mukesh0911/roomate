import type { Auth, GoogleAuthProvider, UserCredential } from 'firebase/auth';

const PENDING_GOOGLE_REDIRECT_KEY = 'nm_google_redirect_return_to';

export function shouldUseGoogleRedirect(code?: string): boolean {
  if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
    return true;
  }
  return false;
}

export function rememberGoogleRedirectReturnTo(returnTo?: string): void {
  if (typeof window === 'undefined' || !returnTo) return;
  try {
    window.sessionStorage.setItem(PENDING_GOOGLE_REDIRECT_KEY, returnTo);
  } catch {
    // Ignore storage unavailability
  }
}

export function consumeGoogleRedirectReturnTo(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.sessionStorage.getItem(PENDING_GOOGLE_REDIRECT_KEY);
    if (val) window.sessionStorage.removeItem(PENDING_GOOGLE_REDIRECT_KEY);
    return val;
  } catch {
    return null;
  }
}

export async function startGoogleRedirect(auth: Auth, provider: GoogleAuthProvider): Promise<never> {
  const { signInWithRedirect } = await import('firebase/auth');
  await signInWithRedirect(auth, provider);
  const err: Error & { code?: string } = new Error('Redirecting to Google Sign-In...');
  err.code = 'auth/redirect-initiated';
  throw err;
}

export async function readPendingGoogleRedirect(auth: Auth): Promise<UserCredential | null> {
  if (typeof window === 'undefined' || !auth) return null;
  try {
    const { getRedirectResult } = await import('firebase/auth');
    return await getRedirectResult(auth);
  } catch {
    return null;
  }
}
