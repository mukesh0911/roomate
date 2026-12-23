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
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return null;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code <= 31 || code === 127) return null;
  }
  try {
    const decoded = decodeURIComponent(trimmed);
    if (decoded.startsWith('//') || decoded.includes('\\')) return null;
  } catch {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed, 'https://nestmate.invalid');
  } catch {
    return null;
  }
  if (parsed.origin !== 'https://nestmate.invalid') return null;
  const normalized = parsed.pathname + parsed.search + parsed.hash;
  if (parsed.pathname === '/login' || parsed.pathname.startsWith('/onboarding/')) return null;
  return normalized;
}

export function getPostOnboardingDestination(
  housingIntent: 'find_room' | 'team_up',
  returnDestination?: string | null
): string {
  return getSafeReturnDestination(returnDestination)
    || (housingIntent === 'team_up' ? '/explore?tab=roommates' : '/explore?tab=rooms');
}

/**
 * Resolves direct post-signup destination for the simplified 2-intent flow:
 * - 'list_room' jumps straight into the Post Room wizard (/explore?post=1)
 * - 'find_room' jumps straight into Matching Preferences (/profile?section=prefs&returnTo=...)
 */
export function getPostIntentDestination(
  intent: 'find_room' | 'list_room',
  returnDestination?: string | null
): string {
  const safe = getSafeReturnDestination(returnDestination);
  if (intent === 'list_room') {
    if (safe && (safe.includes('post=1') || safe.includes('action=post'))) return safe;
    return '/explore?post=1';
  }
  const returnTarget = (safe && !safe.startsWith('/profile')) ? safe : '/explore';
  return `/profile?section=prefs&returnTo=${encodeURIComponent(returnTarget)}`;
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
 * - Unauthenticated: prompts auth with /explore?post=1 redirect
 * - Authenticated (Seeker or Owner): navigates directly to /explore?post=1
 */
export function resolvePostRoomAction(
  isAuthenticated: boolean,
  _role?: UserRole
): { type: 'auth_prompt' | 'navigate_new_listing'; path: string } {
  if (!isAuthenticated) {
    return { type: 'auth_prompt', path: '/explore?post=1' };
  }
  return { type: 'navigate_new_listing', path: '/explore?post=1' };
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
