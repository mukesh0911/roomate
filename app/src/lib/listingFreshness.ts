/**
 * Listing freshness & availability integrity.
 *
 * Single source of truth for availability semantics:
 *   - Rooms & flats: reminder starting at day 10, expires at day 14.
 *   - PG & coliving: reminder starting at day 25, expires at day 30.
 *
 * Freshness anchor: `lastConfirmedAt` = "the owner most recently confirmed
 * this room is still available". Legacy listings created before this feature
 * fall back to updatedAt ?? createdAt so valid old rooms do not silently vanish.
 */

export const FRESHNESS_CONFIG = {
    /** Days after confirmation before a room/flat shows a confirmation reminder. */
    STALE_AFTER_DAYS: 10,
    /** Days after confirmation before a room/flat expires from discovery. */
    EXPIRES_AFTER_DAYS: 14,
    /** Days after confirmation before a PG/coliving shows a confirmation reminder. */
    PG_STALE_AFTER_DAYS: 25,
    /** Days after confirmation before a PG/coliving expires from discovery. */
    PG_EXPIRES_AFTER_DAYS: 30,
} as const;

export type AvailabilityState =
    | 'available'
    | 'needs_confirmation'
    | 'expired'
    | 'closed'
    | 'paused';

/** Minimal shape needed — accepts Firestore Timestamps or millis numbers. */
type ListingTime = Date | { toMillis?: () => number; seconds?: number } | number | null;
export interface FreshnessListingLike {
    status?: string;
    roomType?: string;
    flatType?: string;
    propertyType?: string;
    lastConfirmedAt?: ListingTime;
    expiresAt?: ListingTime;
    isDeleted?: boolean;
    bedCapacity?: number;
    pgOccupants?: unknown[];
    updatedAt?: ListingTime;
    createdAt?: ListingTime;
}

export function isPgFreshnessListing(listing: FreshnessListingLike): boolean {
    const combined = [listing.roomType, listing.flatType, listing.propertyType].filter(Boolean).join(' ');
    return /pg|coliving|hostel/i.test(combined);
}

export function getStaleAfterDays(listing: FreshnessListingLike): number {
    return isPgFreshnessListing(listing)
        ? FRESHNESS_CONFIG.PG_STALE_AFTER_DAYS
        : FRESHNESS_CONFIG.STALE_AFTER_DAYS;
}

export function getExpiresAfterDays(listing: FreshnessListingLike): number {
    return isPgFreshnessListing(listing)
        ? FRESHNESS_CONFIG.PG_EXPIRES_AFTER_DAYS
        : FRESHNESS_CONFIG.EXPIRES_AFTER_DAYS;
}

function toMillis(t: FreshnessListingLike['lastConfirmedAt']): number | null {
    if (t == null) return null;
    if (t instanceof Date) return t.getTime();
    if (typeof t === 'number') return Number.isFinite(t) ? t : null;
    if (typeof t.seconds === 'number' && Number.isFinite(t.seconds)) return t.seconds * 1000;
    if (typeof t.toMillis === 'function') return t.toMillis();
    return null;
}

/** The effective freshness anchor (ms), with legacy fallback. */
export function getFreshnessAnchorMs(listing: FreshnessListingLike): number {
    return (
        toMillis(listing.lastConfirmedAt) ??
        toMillis(listing.updatedAt) ??
        toMillis(listing.createdAt) ??
        0
    );
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function hasExplicitExpiry(listing: FreshnessListingLike, now: number): boolean {
    const expiry = toMillis(listing.expiresAt);
    return listing.expiresAt != null && (expiry == null || !Number.isFinite(expiry) || expiry <= now);
}

export function getAvailabilityState(listing: FreshnessListingLike, now: number = Date.now()): AvailabilityState {
    const status = listing.status ?? 'active';
    if (status === 'closed' || status === 'filled') return 'closed';
    if (status === 'paused') return 'paused';
    if (status !== 'active') return 'paused'; // malformed/unknown → treat as not actively available

    if (listing.isDeleted || (isPgFreshnessListing(listing) && Number.isInteger(listing.bedCapacity)
        && (listing.pgOccupants?.length ?? 0) >= listing.bedCapacity!)) return 'closed';
    if (hasExplicitExpiry(listing, now)) return 'expired';
    const anchor = getFreshnessAnchorMs(listing);
    // The gateway keeps undated legacy inventory visible and asks the host to confirm.
    if (!anchor) return 'needs_confirmation';
    const ageDays = (now - anchor) / DAY_MS;
    if (ageDays >= getExpiresAfterDays(listing)) return 'expired';
    if (ageDays >= getStaleAfterDays(listing)) return 'needs_confirmation';
    return 'available';
}

/** May this listing appear in normal seeker discovery? */
export function isDiscoverable(listing: FreshnessListingLike, now: number = Date.now()): boolean {
    const s = getAvailabilityState(listing, now);
    return s === 'available' || s === 'needs_confirmation';
}

/** Human-readable label for UI badges (kept minimal by design). */
export function availabilityLabel(state: AvailabilityState): string {
    switch (state) {
        case 'available': return 'Available';
        case 'needs_confirmation': return 'Availability needs confirmation';
        case 'expired': return 'No longer available';
        case 'closed': return 'Room no longer available';
        case 'paused': return 'Paused by owner';
    }
}

/** "3 days ago" style relative time for the owner dashboard. */
export function formatRelativeDays(ms: number, now: number = Date.now()): string {
    const days = Math.floor((now - ms) / DAY_MS);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    return `${days} days ago`;
}
