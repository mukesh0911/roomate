import { Timestamp } from 'firebase/firestore';

function revive(value: any): any {
  if (value && value.__timestamp === true && Number.isInteger(value.seconds) && Number.isInteger(value.nanoseconds)) {
    return new Timestamp(value.seconds, value.nanoseconds);
  }
  if (Array.isArray(value)) return value.map(revive);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, revive(item)]));
  return value;
}
// Share only concurrent reads. Never retain permission/profile responses after
// completion, or share a request between Firebase User instances.
const memberReads = new WeakMap<object, Map<string, Promise<any>>>();
const anonymousReads = new Map<string, Promise<any>>();
// A missing callable can return HTML/empty HTTP 404 rather than the callable
// entity-error contract. Preserve Saved IDs instead of treating it as removal.
function callableError(error: any): any {
  if (error?.code === 'functions/not-found' && /^(?:not[- _]?found|404(?: not found)?)$/i.test(String(error.message || 'not-found').trim())) {
    return Object.assign(new Error('NestMate is temporarily unavailable. Please try again shortly.'), { code: 'functions/internal' });
  }
  return error;
}
let transport: Promise<[typeof import('./firebase'), typeof import('firebase/functions')]> | undefined;
async function call(name: string, data: Record<string, unknown>): Promise<any> {
  transport ??= Promise.all([import('./firebase'), import('firebase/functions')]);
  const [{ functions, auth }, { httpsCallable }] = await transport;
  // Firebase restores a persisted session asynchronously. Capture the member
  // after restoration, just as the callable SDK does when attaching its token.
  await auth.authStateReady?.();
  const member = auth.currentUser;
  let reads = member ? memberReads.get(member) : anonymousReads;
  if (!reads) { reads = new Map(); memberReads.set(member!, reads); }
  const key = JSON.stringify([name, Object.entries(data).sort(([a], [b]) => a.localeCompare(b))]);
  const existing = reads.get(key);
  if (existing) return existing;
  const request = (async () => {
    const invoke = httpsCallable(functions, name, { timeout: 20000 });
    let response;
    try { response = await invoke(data); }
    catch (error: any) {
      const failure = callableError(error);
      if (!['functions/unavailable', 'functions/deadline-exceeded'].includes(failure?.code) || auth.currentUser !== member) throw failure;
      try { response = await invoke(data); } // One retry, only for idempotent transient reads.
      catch (retryError) { throw callableError(retryError); }
    }
    if (auth.currentUser !== member) throw Object.assign(new Error('Your account changed. Please try again.'), { code: 'functions/cancelled' });
    return revive(response.data);
  })();
  reads.set(key, request);
  try { return await request; }
  finally { if (reads.get(key) === request) reads.delete(key); }
}
async function callMutation(name: string, data: Record<string, unknown>): Promise<any> {
  transport ??= Promise.all([import('./firebase'), import('firebase/functions')]);
  const [{ functions, auth }, { httpsCallable }] = await transport;
  await auth.authStateReady?.();
  const member = auth.currentUser;
  if (!member) throw new Error('Sign in required.');
  const invoke = httpsCallable(functions, name, { timeout: 20000 });
  let response;
  try { response = await invoke(data); } catch (error) { throw callableError(error); }
  if (auth.currentUser !== member) throw Object.assign(new Error('Your account changed. Please try again.'), { code: 'functions/cancelled' });
  // A new read after a confirmed write must not join a request from before it.
  memberReads.delete(member);
  return revive(response.data);
}
export const submitRoomApplicationCallable = (data: Record<string, unknown>) => callMutation('submitRoomApplication', data);
export const decideRoomApplicationCallable = (data: Record<string, unknown>) => callMutation('decideRoomApplication', data);
export const sendConnectionRequestCallable = (data: Record<string, unknown>) => callMutation('sendConnectionRequestV2', data);
export const decideConnectionRequestCallable = (data: Record<string, unknown>) => callMutation('decideConnectionRequestV2', data);
export const getRequestAllowance = () => call('getRequestAllowance', {});
export const manageListingV2 = (data: Record<string, unknown>) => callMutation('manageListingV2', data);
export const reviewListingV2 = (data: Record<string, unknown>) => callMutation('reviewListingV2', data);
export const updateSupportTicket = (data: Record<string, unknown>) => callMutation('updateSupportTicket', data);
export const readDiscovery = (data: Record<string, unknown>) => call('readDiscovery', data);
export const readDiscoveryV2 = (data: Record<string, unknown>) => call('readDiscoveryV2', data);
export const readDashboardV2 = (): Promise<Record<string, unknown>> => call('readDashboardV2', {});
export const getInteractionContext = (targetUid: string, listingId?: string, roomId?: string) => call('getInteractionContext', { targetUid, ...(listingId ? { listingId } : {}), ...(roomId ? { roomId } : {}) });
export function gatewayDocument(record: any): any {
  if (!record || typeof record !== 'object') {
    return { id: undefined, uid: undefined, exists: () => false, data: () => undefined };
  }
  return { id: record.id || record.uid, uid: record.uid, exists: () => true, data: () => record };
}
export async function gatewayPage(action: 'places' | 'people', cursor: any, size: number, city?: string): Promise<any> {
  const page = await readDiscovery({ action, limit: size, ...(cursor ? { cursor: typeof cursor === 'string' ? cursor : cursor.id } : {}), ...(city ? { city } : {}) });
  if (!Array.isArray(page?.records) || !Number.isInteger(page.scanned) || page.scanned < 0 || typeof page.hasMore !== 'boolean'
    || (page.hasMore && (typeof page.cursor !== 'string' || !page.cursor))) {
    throw new Error('Discovery returned an incomplete response. Please try again.');
  }
  return {
    docs: page.records.map(gatewayDocument), empty: page.scanned === 0 && page.records.length === 0,
    scanned: page.scanned, cursor: page.cursor, hasMore: page.hasMore
  };
}
/** Public invalidation signal contains no account/listing IDs or source fields. */
export function subscribeDiscovery<T>(
  read: () => Promise<T>,
  update: (data: T) => void,
  fail: (error: unknown) => void,
  topics: string[] = [],
  options: { pollIntervalMs?: number } = {}
): () => void {
  let disposed = false, busy = false, pending = false, stopPolling = false;
  const stops: Array<() => void> = [];
  const refresh = async () => {
    if (disposed || stopPolling) return;
    if (busy) { pending = true; return; }
    busy = true;
    try { const data = await read(); if (!disposed) update(data); }
    catch (error: any) {
      if (disposed) return;
      if (error?.code === 'functions/not-found') {
        stopPolling = true;
        stops.splice(0).forEach(stop => stop());
      }
      fail(error);
    }
    finally { busy = false; if (!disposed && !stopPolling && pending) { pending = false; void refresh(); } }
  };
  void refresh();
  void Promise.all([import('./firebase'), import('firebase/firestore')]).then(async ([{ db }, { doc, onSnapshot }]) => {
    // The initial query is already running. A listener's initial snapshot is a
    // baseline, not a second refresh. Missing legacy signal permissions must not
    // erase a successful feed; the fallback timer remains active.
    const sources = [...new Set(topics.filter(t => /^(rooms|people)_[a-z0-9-]+$/.test(t)))].map(t => doc(db, 'discoverySignals', t));
    const { auth } = await import('./firebase'); if (auth.currentUser) sources.push(doc(db, 'privateDiscoverySignals', auth.currentUser.uid));
    if (!disposed && !stopPolling) for (const source of sources) { let baseline = true; stops.push(onSnapshot(source, () => { if (baseline) { baseline = false; return; } void refresh(); }, () => { })); }

  }).catch(() => { /* Optional invalidation; polling still refreshes the feed. */ });
  const pollIntervalMs = Number.isFinite(options.pollIntervalMs) && Number(options.pollIntervalMs) >= 10000
    ? Number(options.pollIntervalMs)
    : 60000;
  const timer = setInterval(() => {
    if (!stopPolling && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) void refresh();
  }, pollIntervalMs);
  stops.push(() => clearInterval(timer));
  if (typeof window !== 'undefined') {
    const reconnect = () => { void refresh(); };
    window.addEventListener('online', reconnect);
    stops.push(() => window.removeEventListener('online', reconnect));
  }
  return () => { disposed = true; stops.splice(0).forEach(stop => stop()); };
}

export const manageStaffV2 = (data: Record<string, unknown>) => callMutation('manageStaffV2', data);

export const updatePreferencesV2 = (data: Record<string, unknown>) => callMutation('updatePreferencesV2', data);

export const reviewPublisherIdentityV2 = (data: Record<string, unknown>) => callMutation('reviewPublisherIdentityV2', data);
export const submitSupportTicketV2 = (data: Record<string, unknown>) => callMutation('submitSupportTicketV2', data);
