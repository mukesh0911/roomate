// Client-side draft persistence for the Post-a-Room wizard.
// Text fields live in localStorage (scoped per uid); compressed data-URL photos
// live in IndexedDB so large galleries never blow localStorage quota.

export interface PostDraftSnapshot {
  s: number;
  city: string;
  type: string;
  bhk: string;
  loc: string;
  title: string;
  desc: string;
  rent: string;
  dep: string;
  av: string;
  furn: string;
  inc: string[];
  lk: string;
  gd: string;
  lf: string[];
  qs: string[];
  occupancy?: string;
  bedCapacity?: string;
  pgKind?: string;
  pgFood?: string;
  isLiveInRoom: boolean | null;
  showHostCard: boolean;
  showHostHabits: boolean;
  hostBio: string;
  householdLifestyle: { answers: Record<string, string> };
  draftId?: string;
  draftListingId?: string;
  revisionVersion?: string;
  ph: string[];
  updatedAt: number;
}

const DRAFT_KEY_PREFIX = 'nm_post_draft_v1_';
const DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const DB_NAME = 'nm_post_drafts';
const STORE_NAME = 'photos';
const MAX_STEP_INDEX = 4;
const MAX_PHOTOS = 10;

export function postDraftKey(uid: string): string {
  return `${DRAFT_KEY_PREFIX}${uid}`;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asStringArray(value: unknown, maxItems = 30): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string').slice(0, maxItems);
}

export function isPostDraftDirty(draft: Partial<PostDraftSnapshot> | null | undefined): boolean {
  if (!draft) return false;
  return Boolean(
    (typeof draft.title === 'string' && draft.title.trim().length > 0) ||
    (typeof draft.desc === 'string' && draft.desc.trim().length > 0) ||
    (typeof draft.rent === 'string' && draft.rent.trim().length > 0) ||
    (typeof draft.dep === 'string' && draft.dep.trim().length > 0) ||
    (typeof draft.loc === 'string' && draft.loc.trim().length > 0) ||
    (typeof draft.type === 'string' && draft.type.trim().length > 0) ||
    (Array.isArray(draft.ph) && draft.ph.length > 0) ||
    Boolean(draft.draftListingId)
  );
}

export function serializePostDraft(pf: Record<string, any>, now = Date.now()): PostDraftSnapshot {
  const step = Number(pf.s);
  const safeStep = Number.isFinite(step) ? Math.max(0, Math.min(MAX_STEP_INDEX, Math.trunc(step))) : 0;
  const rawPh = Array.isArray(pf.ph) ? pf.ph : [];
  // Keep only remote URLs in localStorage; data URLs are stored in IndexedDB.
  const remotePhotos = rawPh
    .filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u.trim()))
    .slice(0, MAX_PHOTOS);
  const answers = pf.householdLifestyle && typeof pf.householdLifestyle.answers === 'object' && pf.householdLifestyle.answers
    ? Object.fromEntries(
        Object.entries(pf.householdLifestyle.answers)
          .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length > 0)
      )
    : {};

  return {
    s: safeStep,
    city: asString(pf.city),
    type: asString(pf.type),
    bhk: asString(pf.bhk),
    loc: asString(pf.loc),
    title: asString(pf.title),
    desc: asString(pf.desc),
    rent: pf.rent === undefined || pf.rent === null ? '' : String(pf.rent),
    dep: pf.dep === undefined || pf.dep === null ? '' : String(pf.dep),
    av: asString(pf.av),
    furn: asString(pf.furn),
    inc: asStringArray(pf.inc, 30),
    lk: asString(pf.lk, '1 roommate'),
    gd: asString(pf.gd, 'Any'),
    lf: asStringArray(pf.lf, 30),
    qs: asStringArray(pf.qs, 10),
    occupancy: asString(pf.occupancy),
    bedCapacity: pf.bedCapacity === undefined || pf.bedCapacity === null ? '' : String(pf.bedCapacity),
    pgKind: asString(pf.pgKind),
    pgFood: asString(pf.pgFood),
    isLiveInRoom: typeof pf.isLiveInRoom === 'boolean' ? pf.isLiveInRoom : null,
    showHostCard: Boolean(pf.showHostCard),
    showHostHabits: Boolean(pf.showHostHabits),
    hostBio: asString(pf.hostBio),
    householdLifestyle: { answers },
    ...(typeof pf.draftId === 'string' && pf.draftId ? { draftId: pf.draftId } : {}),
    ...(typeof pf.draftListingId === 'string' && pf.draftListingId ? { draftListingId: pf.draftListingId } : {}),
    ...(typeof pf.revisionVersion === 'string' && pf.revisionVersion ? { revisionVersion: pf.revisionVersion } : {}),
    ph: remotePhotos,
    updatedAt: now,
  };
}

function openPhotoDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePostDraftPhotos(uid: string, photos: unknown[]): Promise<void> {
  if (!uid) return;
  const db = await openPhotoDb();
  if (!db) return;
  const clean = (Array.isArray(photos) ? photos : [])
    .filter((u): u is string => typeof u === 'string' && u.length > 0)
    .slice(0, MAX_PHOTOS);
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (clean.length) store.put(clean, uid);
      else store.delete(uid);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); resolve(); };
    } catch {
      try { db.close(); } catch { /* ignore */ }
      resolve();
    }
  });
}

export async function loadPostDraftPhotos(uid: string): Promise<string[]> {
  if (!uid) return [];
  const db = await openPhotoDb();
  if (!db) return [];
  return new Promise<string[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(uid);
      req.onsuccess = () => {
        db.close();
        resolve(asStringArray(req.result, MAX_PHOTOS));
      };
      req.onerror = () => { db.close(); resolve([]); };
    } catch {
      try { db.close(); } catch { /* ignore */ }
      resolve([]);
    }
  });
}

export function savePostDraft(
  uid: string | null | undefined,
  pf: Record<string, any> | null | undefined,
  options: { includePhotos?: boolean; now?: number } = {},
): boolean {
  if (!uid || !pf || pf.pub || pf.edit != null || pf.editListingId) return false;
  if (!isPostDraftDirty(pf)) {
    clearPostDraft(uid);
    return false;
  }
  try {
    const snapshot = serializePostDraft(pf, options.now);
    localStorage.setItem(postDraftKey(uid), JSON.stringify(snapshot));
    if (options.includePhotos !== false) {
      void savePostDraftPhotos(uid, Array.isArray(pf.ph) ? pf.ph : []);
    }
    return true;
  } catch {
    return false;
  }
}

export function loadPostDraft(
  uid: string | null | undefined,
  now = Date.now(),
): PostDraftSnapshot | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(postDraftKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0;
    if (updatedAt && now - updatedAt > DRAFT_MAX_AGE_MS) {
      clearPostDraft(uid);
      return null;
    }
    const snapshot = serializePostDraft(parsed, updatedAt || now);
    return isPostDraftDirty(snapshot) ? snapshot : null;
  } catch {
    return null;
  }
}

export function clearPostDraft(uid: string | null | undefined): void {
  if (!uid) return;
  try {
    localStorage.removeItem(postDraftKey(uid));
  } catch {
    // ignore storage failures
  }
  void savePostDraftPhotos(uid, []);
}
