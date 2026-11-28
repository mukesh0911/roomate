/**
 * Role-Aware Navigation Utilities for NestMate
 * Ensures strict separation of Owner and Seeker experiences across
 * desktop headers, mobile bottom bars, deep-links, and marketplace routing.
 */

export type UserRole = 'owner' | 'seeker' | null | undefined;

/**
 * Accept only local, non-auth destinations when resuming a user journey.
 * This avoids open redirects and prevents an onboarding loop.
 */
export function getSafeReturnDestination(value?: string | null): string | null {
  if (!value || !value.startsWith('/') || Array.from(value).some(c => c === String.fromCharCode(92) || c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return null;
  try {
    const decoded = decodeURIComponent(value);
    if (!decoded.startsWith('/') || decoded.startsWith('//') || Array.from(decoded).some(c => c === String.fromCharCode(92) || c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) return null;
    const url = new URL(value, 'https://nestmate.invalid');
    if (url.origin !== 'https://nestmate.invalid') return null;
    const allowed = new Set(['/', '/explore', '/saved', '/messages', '/connections', '/notifications', '/listings', '/profile', '/help', '/admin']);
    if (!allowed.has(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch { return null; }
}

export function getPostOnboardingDestination(
  housingIntent: 'find_room' | 'team_up',
  returnDestination?: string | null
): string {
  return getSafeReturnDestination(returnDestination)
    || (housingIntent === 'team_up' ? '/explore?tab=roommates' : '/explore?tab=rooms');
}

/**
 * Returns the appropriate dashboard route depending on authentication and role.
 * Includes optional tab persistence.
 */
export function getDashboardRoute(
  isAuthenticated: boolean,
  _role?: UserRole,
  tab?: string | null
): string {
  if (!isAuthenticated) return '/login';
  if (tab === 'listings') return '/listings';
  return tab ? `/explore?tab=${tab}` : '/explore?tab=rooms';
}

/**
 * Resolves seeker/roommate discovery route:
 * - All users explore flatmates and roommates on the unified discovery tab (/explore?tab=roommates)
 */
export function getBrowseSeekersRoute(_role?: UserRole): string {
  return '/explore?tab=roommates';
}

/**
 * Resolves room browsing route:
 * - Directs to public room discovery (/explore?tab=rooms)
 */
export function getBrowseRoomsRoute(_role?: UserRole): string {
  return '/explore?tab=rooms';
}

/**
 * Checks if an Owner landing on ExplorePage should be redirected.
 * Under unified architecture, owners can freely browse public rooms and flatmates.
 */
export function resolveOwnerExploreRedirect(
  _role: UserRole,
  _activeTab: string
): string | null {
  return null;
}

/**
 * Returns the logo click destination:
 * - All authenticated & guest users return to the home discovery experience
 */
export function getLogoDestination(_role?: UserRole): string {
  return '/';
}

/**
 * Action resolver when user clicks "+ Post Room":
 * - Unauthenticated: prompts auth with /listings?new=1 redirect
 * - Authenticated (Seeker or Owner): navigates directly to /listings?new=1
 */
export function resolvePostRoomAction(
  isAuthenticated: boolean,
  _role?: UserRole
): { type: 'auth_prompt' | 'navigate_new_listing'; path: string } {
  if (!isAuthenticated) {
    return { type: 'auth_prompt', path: '/listings?new=1' };
  }
  return { type: 'navigate_new_listing', path: '/listings?new=1' };
}

/**
 * Route to manage properties and applicants
 */
export function getManageListingsRoute(): string {
  return '/listings';
}

/**
 * Route to view public room listing detail
 */
export function getListingDetailRoute(listingId: string): string {
  return `/explore?room=${encodeURIComponent(listingId)}`;
}
