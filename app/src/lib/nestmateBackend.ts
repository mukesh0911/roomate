import { gatewayPage, gatewayDocument, readDiscovery, getInteractionContext, subscribeDiscovery, submitRoomApplicationCallable, decideRoomApplicationCallable } from './discoveryGateway';
import { listingRent, listingStatusLabel, pairIsBlocked, consentIsCurrent } from './listingTruth';
import { assertApplicationTransition, applicationLabels, type ApplicationStatus } from './applicationState';
import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  arrayUnion,
  arrayRemove,
  runTransaction,
  writeBatch,
  startAfter,
  deleteField,
  FieldPath,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL, getBlob } from 'firebase/storage';
import { db, auth, storage } from './firebase';
import { FREE_CONNECT_LIMIT } from './connectionGuards';
import {
  calculateProfileCompatibility,
  calculateRoomCompatibility,
  calculateCanonicalRoomCompatibility,
  resolveCanonicalRoomCompatibility,
} from './matching';
import {
  resolveUserHousingIntent,
  type HousingIntent,
  type ResolvedHousingIntent,
  type UserHousingPreferences,
} from './userIntent';
import { compressImage, dataURLtoBlob } from './imageCompressor';

const escapeDisplayText = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g,
  character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

export interface RoomItem {
  id: string;
  flatType: string;
  title: string;
  locality: string;
  city: string;
  rent: number;
  deposit: number;
  moveInDays: number;
  availableFrom: string;
  roomType: string;
  isFurnished: number;
  isOwnerVerified: number;
  preferredGender: string;
  matchPct: number;
  images: string[];
  amenities: string[];
  houseRules: string[];
  ownerId: string;
  ownerName: string;
  ownerAvatar: string;
  housingIntent?: string;
  resolvedIntents?: HousingIntent[];
  resolvedIntent?: ResolvedHousingIntent;
  associatedListingId?: string;
  housingPreferences?: UserHousingPreferences;
  raw: any;
}

export interface RoommateItem {
  uid: string;
  initials: string;
  name: string;
  profession: string;
  locality: string;
  city: string;
  budgetStr: string;
  moveInStr: string;
  isVerified: number;
  matchPct: number;
  tags: string[];
  diet: string;
  smoking: string;
  sleep: string;
  guests: string;
  cleanliness: string;
  bio: string;
  avatar: string;
  housingIntent?: string;
  resolvedIntents?: HousingIntent[];
  resolvedIntent?: ResolvedHousingIntent;
  associatedListingId?: string;
  housingPreferences?: UserHousingPreferences;
  raw: any;
}

export interface PGItem {
  id: string;
  ownerId: string;
  title: string;
  locality: string;
  city: string;
  rent: number;
  sharingType: string;
  foodAmenities: string;
  residentsGender: string;
  deposit: number;
  availableFrom: string;
  isVerified: number;
  matchPct: number;
  tag: string;
  raw: any;
  images?: string[];
  managerName?: string;
  managerAvatar?: string;
}

/**
 * Convert Firestore listing document to UI RoomItem
 */
export function mapFirestoreListing(d: any, currentUserProfile?: any): RoomItem {
  const data = d.data ? d.data() : d;
  const id = d.id || data.id || '';
  const rent = listingRent(data) ?? 0;
  const deposit = Number(data.deposit || 0);
  const flatType = data.flatType || 'Room';
  const roomType = data.roomType || (flatType.toLowerCase().includes('pg')
    ? 'PG / Coliving'
    : (data.partnersNeeded && data.partnersNeeded > 0) || flatType.includes('BHK')
      ? 'Private room'
      : 'Full flat');
  const furn = String(data.furnishing || '').toLowerCase();
  const isFurnished = furn.includes('full') || furn.includes('semi') ? 1 : 0;
  const isOwnerVerified = data.ownerVerified || data.isOwnerVerified ? 1 : 0;

  // Truthful dynamic multi-factor canonical compatibility calculation
  let matchPct = 0;
  try {
    if (currentUserProfile) {
      const listingSignal = {
        ...data,
        monthlyRent: rent,
        partnerShare: rent,
        city: data.city || '',
        locality: data.locality || '',
        genderPreference: data.preferredGender || data.genderPreference,
        houseRules: Array.isArray(data.houseRules) ? data.houseRules : [],
      };
      const res = resolveCanonicalRoomCompatibility(currentUserProfile, listingSignal).score;
      if (typeof res === 'number' && Number.isFinite(res) && res >= 0) matchPct = res;
    }
  } catch {
    matchPct = 0;
  }

  return {
    id,
    flatType,
    title: data.title || `${flatType} in ${data.locality || ''}`,
    locality: data.locality || '',
    city: data.city || '',
    rent,
    deposit,
    moveInDays: data.availableFrom === 'Immediate' || data.availableFrom === 'Now' ? 0 : -1,
    availableFrom: data.availableFrom || 'Not provided',
    roomType,
    isFurnished,
    isOwnerVerified,
    preferredGender: data.preferredGender || data.genderPreference || 'Any',
    matchPct,
    images: Array.isArray(data.images) ? data.images.filter((img: any) => typeof img === 'string' && img.trim().length > 0) : [],
    amenities: Array.isArray(data.amenities) ? data.amenities.filter(Boolean) : [],
    houseRules: Array.isArray(data.houseRules) ? data.houseRules.filter(Boolean) : [],
    ownerId: data.ownerId || '',
    ownerName: data.ownerName || '',
    ownerAvatar: data.ownerAvatar || '',
    raw: data,
  };
}

/**
 * Convert Firestore user profile to UI RoommateItem
 */
export function mapFirestoreUser(d: any, currentUserProfile?: any, userListings?: any, options?: { allowFindRoomSeekers?: boolean }): RoommateItem {
  const data = d.data ? d.data() : d;
  const uid = d.uid || d.id || data.uid || '';
  const name = data.name || (data.email ? data.email.split('@')[0] : 'Roommate');
  const initials = name
    .split(/\s+/)
    .map((w: string) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'RM';
  const exp = data.householdExpectations || {};
  const quiz = data.quizAnswers || {};

  // Truthful data extraction: Never fabricate synthetic lifestyle defaults
  const diet = exp.dietPref || quiz.diet || quiz.food_pref || (data.lifestyle && data.lifestyle.diet) || '';
  const smoking = exp.smokingPolicy
    ? (exp.smokingPolicy === 'no_smoking' ? 'Non-smoker' : 'Smoker')
    : (quiz.smoke ? (quiz.smoke === 'Non-smoker' ? 'Non-smoker' : 'Smoker') : (quiz.smoking ? (quiz.smoking === 'never' ? 'Non-smoker' : 'Smoker') : ''));
  const sleep = exp.quietHoursPolicy || quiz.sleep || quiz.sleep_time || (data.lifestyle && data.lifestyle.sleep) || '';
  const guests = exp.guestPolicy === 'guests_welcome' || quiz.guests === 'sometimes' ? 'Sometimes' : (quiz.guests ? 'Rarely' : '');
  const cleanliness = exp.cleanlinessPolicy === 'high' || quiz.clean === 'Very tidy' || quiz.cleanliness === 'very' ? 'Very tidy' : (quiz.clean || quiz.cleanliness ? 'Tidy' : '');
  const budget = Number(data.budget || 0);
  const budgetStr = budget > 0 ? `\u20b9${budget.toLocaleString('en-IN')}` : 'Not provided';

  let matchPct = 0;
  try {
    if (currentUserProfile) {
      const res: any = calculateProfileCompatibility(currentUserProfile, data);
      if (res && typeof res.score === 'number' && Number.isFinite(res.score) && res.score >= 0) {
        matchPct = res.score;
      }
    }
  } catch {
    matchPct = 0;
  }

  if (typeof data.compatibilityScore === 'number') matchPct = data.compatibilityScore;
  const tags: string[] = [];
  if (smoking === 'Non-smoker') tags.push('Non-smoker');
  if (diet && ['veg', 'vegetarian'].includes(diet.toLowerCase())) tags.push('Vegetarian');
  if (sleep && sleep.toLowerCase().includes('early')) tags.push('Early riser');
  if (data.profession) tags.push(data.profession);

  // Canonical resolution engine computes canonical intent data structure
  // Firestore's authoritative document ID may not be duplicated in stored fields.
  const resolved = data.serverResolvedIntent || resolveUserHousingIntent({ ...data, uid }, userListings, options);

  // Preserve actual stored machine-readable value; if absent, return undefined.
  // Never fabricate find_room or any default value when the field is absent.
  const rawHousingIntent = typeof data.housingIntent === 'string' && data.housingIntent.trim().length > 0
    ? data.housingIntent.trim()
    : undefined;
  const housingIntent = rawHousingIntent;

  return {
    uid,
    initials,
    name,
    profession: data.profession || '',
    locality: Array.isArray(data.localities) && data.localities[0] ? data.localities[0] : (data.locality || data.city || ''),
    city: data.city || '',
    budgetStr,
    moveInStr: data.moveInDate || data.availableFrom || 'Not provided',
    isVerified: data.isVerified === true ? 1 : 0,
    matchPct,
    tags,
    diet,
    smoking,
    sleep,
    guests,
    cleanliness,
    bio: data.bio || '',
    avatar: data.avatar || '',
    housingIntent,
    resolvedIntents: resolved.activeIntents,
    resolvedIntent: resolved,
    associatedListingId: resolved.associatedListingId,
    housingPreferences: data.housingPreferences,
    raw: data,
  };
}

export function mapFirestorePG(docSnap: any, currentUserProfile?: any): PGItem {
  const data = (docSnap && docSnap.data) ? docSnap.data() : (docSnap || {});
  const isVerified = data.ownerVerified || data.isOwnerVerified ? 1 : 0;
  const rent = listingRent(data) ?? 0;
  let matchPct = 0;
  try {
    if (currentUserProfile) {
      const res = resolveCanonicalRoomCompatibility(currentUserProfile, { ...data, monthlyRent: rent, partnerShare: rent }).score;
      if (typeof res === 'number' && Number.isFinite(res) && res >= 0) matchPct = res;
    }
  } catch {
    matchPct = 0;
  }
  const flatType = (data.flatType || '').toLowerCase();
  return {
    id: docSnap.id || data.id,
    ownerId: data.ownerId || '',
    title: data.title || 'PG in ' + (data.locality || ''),
    locality: data.locality || '',
    city: data.city || '',
    rent,
    sharingType: data.sharingType || 'Single/Shared',
    foodAmenities: data.foodAmenities || (data.mealsIncluded ? 'Meals included' : 'Self-cooking'),
    residentsGender: data.preferredGender || data.genderPreference || 'Co-ed',
    deposit: Number(data.deposit || 0),
    availableFrom: data.availableFrom || 'Not provided',
    isVerified,
    matchPct,
    tag: flatType.includes('coliving') ? 'Coliving' : 'PG',
    raw: data,
    images: Array.isArray(data.images) ? data.images.filter((img: any) => typeof img === 'string' && img.trim().length > 0) : [],
    managerName: data.ownerName || data.managerName || '',
    managerAvatar: data.ownerAvatar || data.managerAvatar || '',
  };
}

export interface BoundedListingsResult {
  rooms: RoomItem[];
  pgs: PGItem[];
  all: (RoomItem | PGItem)[];
  cursorDoc: any | null;
  hasMore: boolean;
  totalDocsRead: number;
}

export async function fetchBoundedExploreListings(options: {
  category?: 'all' | 'rooms' | 'pg';
  city?: string;
  filters?: { q?: string; min?: number; max?: number; move?: number; types?: string[]; propertyType?: string; furn?: number; ver?: number; gender?: string };
  pageSize?: number;
  cursorDoc?: any | null;
  currentUserProfile?: any;
  maxReadBudget?: number;
}): Promise<BoundedListingsResult> {
  const category = options.category || 'all';
  const targetPageSize = options.pageSize || 12;
  const maxReadBudget = options.maxReadBudget || 36;
  const currentUserProfile = options.currentUserProfile;

  const collectedRooms: RoomItem[] = [];
  const collectedPgs: PGItem[] = [];
  const collectedAll: (RoomItem | PGItem)[] = [];
  
  let currentCursor: any = options.cursorDoc || null;
  let totalDocsRead = 0;
  let hasMore = true;

  try {
    while (totalDocsRead < maxReadBudget) {
      const batchLimit = Math.min(targetPageSize, maxReadBudget - totalDocsRead);
      const snap = await gatewayPage('places', currentCursor, batchLimit, options.city);
      if (snap.empty) {
        hasMore = false;
        break;
      }

      totalDocsRead += snap.scanned ?? snap.docs.length;

      let consumed = 0;
      for (const docSnap of snap.docs) {
        consumed++; currentCursor = docSnap;
        const data = docSnap.data() as any;
        if (data.isDeleted === true) continue;
        if (data.expiresAt && typeof data.expiresAt.toDate === 'function') {
          if (data.expiresAt.toDate() < new Date()) continue;
        }

        const filters = options.filters;
        if (filters) {
          const rent = listingRent(data);
          const text = [data.title, data.locality, data.city].filter(Boolean).join(' ').toLowerCase();
          if (filters.q && !text.includes(filters.q.toLowerCase().trim())) continue;
          if (rent == null || rent < (filters.min || 0) || rent > (filters.max || 100000)) continue;
          if (filters.ver && data.ownerVerified !== true && data.isOwnerVerified !== true) continue;
          if (filters.furn && !/full|semi/i.test(data.furnishing || '')) continue;
          if (filters.types?.length && !filters.types.includes(data.roomType || '')) continue;
          if (filters.propertyType && !String(data.flatType || '').toLowerCase().includes(filters.propertyType)) continue;
          const gender = data.preferredGender || data.genderPreference || 'Any';
          if (filters.gender && filters.gender !== 'Any' && gender !== 'Any' && gender !== filters.gender) continue;
          if (filters.move != null && filters.move < 999) {
            const days = /^(now|immediate|immediately)$/i.test(data.availableFrom || '') ? 0 : Math.ceil((Date.parse(data.availableFrom) - Date.now()) / 86400000);
            if (!Number.isFinite(days) || days > filters.move) continue;
          }
        }
        const flatType = (data.flatType || '').toLowerCase();
        const isPg = flatType.includes('pg') || flatType.includes('coliving') || flatType.includes('hostel');

        if (isPg) {
          const pgItem = mapFirestorePG(docSnap, currentUserProfile);
          if (category === 'all' || category === 'pg') {
            collectedPgs.push(pgItem);
            collectedAll.push(pgItem);
          }
        } else {
          const roomItem = mapFirestoreListing(docSnap, currentUserProfile);
          if (category === 'all' || category === 'rooms') {
            collectedRooms.push(roomItem);
            collectedAll.push(roomItem);
          }
        }

        const currentTargetCount = category === 'pg' 
          ? collectedPgs.length 
          : category === 'rooms' 
            ? collectedRooms.length 
            : collectedAll.length;

        if (currentTargetCount >= targetPageSize) {
          break;
        }
      }

      // A server page can contain only hidden records; advance past those too.
      if (consumed === snap.docs.length && snap.cursor) currentCursor = { id: snap.cursor };
      if (consumed === snap.docs.length && !snap.hasMore) {
        hasMore = false;
        break;
      }

      const currentTargetCount = category === 'pg' 
        ? collectedPgs.length 
        : category === 'rooms' 
          ? collectedRooms.length 
          : collectedAll.length;

      if (currentTargetCount >= targetPageSize) {
        hasMore = true;
        break;
      }
    }

    return {
      rooms: collectedRooms,
      pgs: collectedPgs,
      all: collectedAll,
      cursorDoc: currentCursor,
      hasMore,
      totalDocsRead,
    };
  } catch (err: any) {
    console.error('fetchBoundedExploreListings error:', err?.message);
    throw err;
  }
}

export interface BoundedRoommatesResult {
  roommates: RoommateItem[];
  cursorDoc: any | null;
  hasMore: boolean;
  totalDocsRead: number;
}

export async function fetchBoundedExploreRoommates(options: {
  pageSize?: number;
  cursorDoc?: any | null;
  currentUid?: string;
  currentUserProfile?: any;
  maxReadBudget?: number;
  city?: string;
}): Promise<BoundedRoommatesResult> {
  const targetPageSize = options.pageSize || 12;
  const maxReadBudget = options.maxReadBudget || 48;
  const currentUid = options.currentUid;
  const currentUserProfile = options.currentUserProfile;

  const accumulated: RoommateItem[] = [];
  const seenUids = new Set<string>();

  let currentCursor: any = options.cursorDoc || null;
  let totalDocsRead = 0;
  let hasMore = true;

  try {
    const queryCity = (options.city && options.city.toLowerCase() !== 'all cities' && options.city.toLowerCase() !== 'all') ? options.city : undefined;
    while (accumulated.length < targetPageSize && totalDocsRead < maxReadBudget) {
      const batchLimit = Math.min(targetPageSize, maxReadBudget - totalDocsRead);
      const snap = queryCity
        ? await gatewayPage('people', currentCursor, batchLimit, queryCity)
        : await gatewayPage('people', currentCursor, batchLimit);
      if (snap.empty) {
        hasMore = false;
        break;
      }

      totalDocsRead += snap.scanned ?? snap.docs.length;

      const SEEDED_UIDS = new Set(['user_ananya_chennai', 'user_karthik_chennai', 'user_rohit_bengaluru']);
      const listingsByOwner: Record<string, any[]> = {};
      let consumed = 0;
      for (const docSnap of snap.docs) {
        consumed++;
        const data = docSnap.data() as any;
        currentCursor = docSnap;
        const uid = docSnap.id;

        if (seenUids.has(uid)) continue;
        if (SEEDED_UIDS.has(uid) || uid.startsWith('demo_') || uid.startsWith('mock_')) continue;
        if (currentUid && (uid === currentUid || data.uid === currentUid)) continue;
        if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') continue;
        if (data.status !== 'active') continue;

        const userListings = listingsByOwner[uid] || [];
        const mapped = mapFirestoreUser(docSnap, currentUserProfile, userListings, { allowFindRoomSeekers: true });

        if (mapped.resolvedIntent?.isDiscoveryEligible === true) {
          seenUids.add(uid);
          accumulated.push(mapped);
          if (accumulated.length >= targetPageSize) {
            break;
          }
        }
      }


      if (consumed === snap.docs.length && snap.cursor) currentCursor = { id: snap.cursor };
      if (consumed === snap.docs.length && !snap.hasMore) {
        hasMore = false;
        break;
      }
    }

    return {
      roommates: accumulated,
      cursorDoc: currentCursor,
      hasMore,
      totalDocsRead,
    };
  } catch (err: any) {
    if (err?.message !== 'Complete an active profile first.') {
      console.warn('fetchBoundedExploreRoommates note:', err?.message);
    }
    throw err;
  }
}

export function subscribeBoundedListingsHead(onUpdate: (latest: RoomItem | PGItem | null) => void): () => void {
  return subscribeDiscovery(() => gatewayPage('places', null, 1), page => {
    const record = page.docs[0];
    onUpdate(!record ? null : /pg|coliving|hostel/i.test(record.data().flatType || '') ? mapFirestorePG(record) : mapFirestoreListing(record));
  }, () => onUpdate(null));
}

export function subscribeLiveListings(profileOrCb: any, maybeCb?: (rooms: RoomItem[], pgs: PGItem[], error?: unknown) => void): () => void {
  const onUpdate = typeof maybeCb === 'function' ? maybeCb : profileOrCb;
  const profile = typeof maybeCb === 'function' ? profileOrCb : undefined;
  let lastRooms: RoomItem[] = [], lastPgs: PGItem[] = [];
  return subscribeDiscovery(() => gatewayPage('places', null, 24), page => {
    const rooms: RoomItem[] = [], pgs: PGItem[] = [];
    page.docs.forEach((record: any) => { if (/pg|coliving|hostel/i.test(record.data().flatType || '')) pgs.push(mapFirestorePG(record, profile)); else rooms.push(mapFirestoreListing(record, profile)); });
    lastRooms = rooms; lastPgs = pgs;
    onUpdate(rooms, pgs);
  }, error => onUpdate(lastRooms, lastPgs, error));
}
export function subscribeLiveRoommates(currentUid: string | undefined, profileOrCb: any, maybeCb?: (people: RoommateItem[]) => void): () => void {
  const onUpdate = typeof maybeCb === 'function' ? maybeCb : profileOrCb;
  let lastPeople: RoommateItem[] = [];
  return subscribeDiscovery(() => fetchBoundedExploreRoommates({ currentUid, currentUserProfile: typeof maybeCb === 'function' ? profileOrCb : undefined }), result => { lastPeople = result.roommates; onUpdate(lastPeople); }, () => onUpdate(lastPeople));
}

async function mapConcurrent<T, U>(items: readonly T[], concurrency: number, project: (item: T) => Promise<U>): Promise<U[]> {
  const result = new Array<U>(items.length); let next = 0;
  await Promise.all(Array.from({length: Math.min(concurrency, items.length)}, async () => {
    while (next < items.length) { const index = next++; result[index] = await project(items[index]); }
  }));
  return result;
}

export function deterministicChatRoomId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('___');
}

async function mapLiveChatMessage(
  docSnap: any,
  userId: string,
  imageCache: Map<string, string>,
  objectUrls: Set<string>
): Promise<any[]> {
  const md = docSnap.data() || {};
  const isSystem = md.kind === 'system_event' || md.senderId === 'system';
  const isMe = !isSystem && md.senderId === userId;
  const date = md.createdAt?.toDate?.();
  const dateStr = date ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now';
  const day = date ? (date.toDateString() === new Date().toDateString() ? 'Today' : date.toLocaleDateString()) : 'Sending';
  let image = md.imageUrl || '';
  if (md.imagePath) {
    image = imageCache.get(md.imagePath) || '';
    if (!image) {
      try {
        const blob = await getBlob(ref(storage, md.imagePath), 10 * 1024 * 1024);
        if (['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) {
          image = URL.createObjectURL(blob);
          objectUrls.add(image);
          imageCache.set(md.imagePath, image);
        } else {
          image = '';
        }
      } catch {
        image = '';
      }
    }
  }
  const who = isSystem ? 'sys' : isMe ? 'me' : 't';
  return [
    who,
    md.content || (md.imagePath && !image ? 'Attachment unavailable' : ''),
    image,
    day,
    dateStr,
    docSnap.id,
    md.createdAt?.toMillis?.() || 0,
    md.kind || 'text',
    md.payload || null,
  ];
}

export function subscribeActiveChatMessages(
  roomId: string,
  userId: string,
  onUpdate: (result: { messages: any[]; historyCursor: any; hasOlder: boolean }) => void,
  onError: (error: unknown) => void = () => {}
): () => void {
  let disposed = false;
  let generation = 0;
  const objectUrls = new Set<string>();
  const imageCache = new Map<string, string>();
  try {
    const q = query(
      collection(db, 'chatRooms', roomId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubscribe = onSnapshot(
      q,
      async (msgSnap) => {
        const version = ++generation;
        try {
          const historyCursor = msgSnap.docs[msgSnap.docs.length - 1] || null;
          const hasOlder = msgSnap.docs.length === 50;
          const messages = await mapConcurrent([...msgSnap.docs].reverse(), 3, (m) =>
            mapLiveChatMessage(m, userId, imageCache, objectUrls)
          );
          if (!disposed && version === generation) {
            onUpdate({ messages, historyCursor, hasOlder });
          }
        } catch (err) {
          if (!disposed && version === generation) onError(err);
        }
      },
      (err) => {
        generation++;
        if (!disposed) onError(err);
      }
    );
    return () => {
      disposed = true;
      generation++;
      unsubscribe();
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  } catch (err) {
    onError(err);
    return () => {};
  }
}

export function subscribeLiveUserChats(
  userId: string,
  onUpdate: (chats: any[]) => void,
  onError: (error: unknown) => void = () => {}
): () => void {
  let disposed = false;
  let generation = 0;
  const objectUrls = new Set<string>();
  const imageCache = new Map<string, string>();
  try {
    const q = query(
      collection(db, 'chatRooms'),
      where('participants', 'array-contains', userId)
    );

    const unsubscribe = onSnapshot(
      q,
      async (snap) => {
        const snapshotGeneration = ++generation;
        const rooms = await mapConcurrent(snap.docs, 4, async docSnap => {
          if (disposed || snapshotGeneration !== generation) return null;
          const data = docSnap.data();
          const otherUserId = (data.participants || []).find((p: string) => p !== userId) || '';

          // Fetch other user profile for name and avatar
          let otherName = 'Roommate';
          let otherAvatar = '';
          let otherVerified = false;
          let context: any = null;

          if (otherUserId) {
            try {
              context = await getInteractionContext(otherUserId, undefined, docSnap.id);
              const uSnap = gatewayDocument(context.identity);
              if (uSnap.exists()) {
                const ud = uSnap.data();
                otherName = ud.name || 'Roommate';
                otherAvatar = ud.avatar || '';
                otherVerified = !!ud.isVerified;
              }
            } catch {
              // ignore
            }
          }

          if (disposed || snapshotGeneration !== generation) return null;
          // Resolve live canonical (seeker vs listing) compatibility for application threads
          let liveMatchScore: number | null = null;
          let liveMatchReasons: string[] = [];
          let liveMatchBreakdown: any = null;
          let liveApplicantBudget = 0;
          const contextListingId = data.listingSnapshot?.id || data.listingId || data.contextListingId || (Array.isArray(data.listingContexts) ? data.listingContexts[0] : '') || '';
          const contextApplicantId = data.applicantId || (data.ownerId && data.ownerId !== userId ? userId : (data.ownerId === userId ? otherUserId : ''));
          if (contextListingId && (contextApplicantId || otherUserId)) {
            try {
              const compatRes = await readDiscovery({
                action: 'listingCompatibility',
                listingId: contextListingId,
                ...(contextApplicantId ? { applicantId: contextApplicantId } : { peerId: otherUserId }),
              });
              const c = compatRes?.compatibility;
              if (c && typeof c.score === 'number' && Number.isFinite(c.score)) {
                liveMatchScore = Math.max(0, Math.min(100, Math.round(c.score)));
                liveMatchReasons = Array.isArray(c.reasons) ? c.reasons : [];
                liveMatchBreakdown = c;
              }
              if (typeof compatRes?.applicantSummary?.budget === 'number' && compatRes.applicantSummary.budget > 0) {
                liveApplicantBudget = compatRes.applicantSummary.budget;
              }
            } catch {
              // Fall back cleanly if discovery endpoint isn't available yet
            }
          }

          if (disposed || snapshotGeneration !== generation) return null;
          // Fetch messages subcollection
          let msgs: any[] = [], historyCursor: any = null, hasOlder = false, historyError = false;
          try {
            const msgSnap = await getDocs(
              query(collection(db, 'chatRooms', docSnap.id, 'messages'), orderBy('createdAt', 'desc'), limit(50))
            );
            if (disposed || snapshotGeneration !== generation) return null;
            historyCursor = msgSnap.docs[msgSnap.docs.length-1] || null; hasOlder = msgSnap.docs.length === 50;
            msgs = await mapConcurrent([...msgSnap.docs].reverse(), 3, m =>
              mapLiveChatMessage(m, userId, imageCache, objectUrls)
            );
            if (liveMatchScore !== null) {
              msgs = msgs.map((m) => {
                if (m && m[7] === 'application_card' && m[8] && typeof m[8] === 'object') {
                  return [
                    ...m.slice(0, 8),
                    {
                      ...m[8],
                      matchScore: liveMatchScore,
                      matchReasons: liveMatchReasons.length ? liveMatchReasons : (m[8].matchReasons || []),
                      ...(liveApplicantBudget > 0 ? { applicantBudget: liveApplicantBudget } : {}),
                    },
                  ];
                }
                return m;
              });
            }
          } catch {
            historyError = true;
          }

          // The same fresh context supplies identity and permission. Do not
          // repeat its network/Firestore reads for every room snapshot.
          const authorized = context?.active === true && context.blocked !== true && context.accepted === true;
          return {
            authorized, historyCursor, hasOlder, historyError,
            id: docSnap.id,
            p: otherUserId,
            ctx: data.listingId ? ['room', data.listingId] : ['mate'],
            un: data.unreadBy?.[userId] || 0,
            m: msgs,
            otherName,
            otherAvatar,
            otherVerified,
            threadType: data.threadType || (data.latestApplicationId ? 'application' : 'direct'),
            latestApplicationId: data.latestApplicationId || '',
            latestApplicationStatus: data.latestApplicationStatus || '',
            listingSnapshot: data.listingSnapshot || null,
            applicantId: data.applicantId || '',
            ownerId: data.ownerId || '',
            liveMatchScore,
            liveMatchReasons,
            liveMatchBreakdown,
            liveApplicantBudget,
            unlocked: data.unlocked === true || authorized,
            inboxBucketByUser: data.inboxBucketByUser || null,
            lastMessageText: data.lastMessage || '',
            lastMessageAtMs: data.lastMessageAt?.toMillis?.() || 0,
            raw: data,
          };
        });
        if (!disposed && snapshotGeneration === generation) onUpdate(rooms.filter(Boolean));
      },
      (err) => {
        generation++;
        console.warn('Live chat subscription note:', err?.message);
        if (!disposed) onError(err);
      }
    );
    return () => { disposed = true; generation++; unsubscribe(); objectUrls.forEach(url => URL.revokeObjectURL(url)); };
  } catch (err) {
    onError(err);
    return () => {};
  }
}

/**
 * Realtime subscription to user notifications
 */
export function subscribeLiveNotifications(
  userId: string,
  onUpdate: (notifs: any[]) => void
): () => void {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'), limit(30)
    );

    return onSnapshot(
      q,
      (snap) => {
        const notifs = snap.docs.map((d) => {
          const data = d.data();
          const timeAgo = data.createdAt?.toDate ? data.createdAt.toDate().toLocaleDateString() : 'Today';
          return {
            id: d.id,
            ty: data.type === 'application' ? 'app' : data.type === 'message' ? 'msg' : data.type === 'connect' ? 'req' : data.type === 'verification' ? 'ver' : 'match',
            x: `<b>${escapeDisplayText(data.title || 'Notification')}</b>: ${escapeDisplayText(data.description || '')}`,
            t: timeAgo,
            r: data.read ? 1 : 0,
            g: data.createdAt?.toDate?.().toDateString() === new Date().toDateString() ? 'Today' : 'Earlier',
            roomId: data.roomId || '', listingId: data.listingId || '',
            applicationId: data.applicationId || '', inboxBox: data.inboxBox || '',
            actionable: data.type === 'connect' && Boolean(data.connectionId) && (String(data.title || '').includes('Request') || String(data.description || '').toLowerCase().includes('requested')),
            connectionId: data.connectionId || '',
            actionUrl: data.actionUrl || '',
            raw: data,
          };
        });
        onUpdate(notifs);
      },
      (err) => {
        console.warn('Live notifications note:', err?.message);
        onUpdate([]);
      }
    );
  } catch (err) {
    onUpdate([]);
    return () => {};
  }
}

/**
 * Realtime subscription to owner listings
 */
export function subscribeOwnerListings(ownerId: string, onUpdate: (items: any[]) => void): () => void {
  let places: any[] = [], applications: any[] = [], legacy: any[] = [], generation = 0, disposed = false;
  let placesLoaded = false;
  const publish = async () => {
    if (!placesLoaded) return;
    const version = ++generation;
    try {
      const items = await Promise.all(places.map(async d => {
        const data = d.data();
        const listingId = String(d.id || '').trim();
        const isSingleOwnerListing = places.length === 1;

        // Safely match applications to this listing (or sole listing if single-listing owner)
        const related = applications.filter(a => {
          const aListingId = String(a.listingId || a.placeId || a.roomId || '').trim();
          return aListingId === listingId || isSingleOwnerListing;
        }).map(a => ({
          ...a,
          fromUserId: a.applicantId || a.fromUserId || a.userId,
          applicationId: a.id
        }));

        // Safely match legacy connections to this listing
        const old = legacy.filter(c => {
          const cListingId = String(c.listingId || c.placeId || c.contextListingId || c.roomId || '').trim();
          return (cListingId === listingId || isSingleOwnerListing)
            && !related.some(a => a.fromUserId === (c.fromUserId || c.userId || c.applicantId));
        }).map(c => ({
          ...c,
          fromUserId: c.fromUserId || c.userId || c.applicantId,
        }));

        const all = [...related, ...old].sort((a,b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
        const latest = new Map(all.filter(a => a && a.fromUserId).map(a => [a.fromUserId, a]));
        let compatByApplicant: Record<string, any> = {};
        if (latest.size > 0) {
          try {
            const compatRes = await Promise.race([
              readDiscovery({ action: 'listingApplicantsCompatibility', listingId: d.id }),
              new Promise<any>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500))
            ]);
            if (compatRes?.applicants && typeof compatRes.applicants === 'object') {
              compatByApplicant = compatRes.applicants;
            }
          } catch {
            // Graceful fallback when running against mocks, timeout, or prior backend revision
          }
        }
        const ap = (await Promise.all([...latest.values()].map(async a => {
          if (!a || !a.fromUserId) return null;
          let user: any = null;
          try {
            const snap = gatewayDocument((await Promise.race([
              readDiscovery({ action: 'person', id: a.fromUserId }),
              new Promise<any>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500))
            ])).record);
            user = snap.exists() ? mapFirestoreUser(snap) : null;
          } catch {
            user = null;
          }
          const entry = compatByApplicant[a.fromUserId];
          const summary = entry?.applicantSummary;
          const canonicalCompat = entry?.compatibility;
          let calculatedRoomScore: number | null = null;
          let calculatedRoomReasons: string[] = [];
          let calculatedRoomCompat: any = null;
          if (canonicalCompat?.score == null) {
            try {
              const rawSeeker = (user && user.raw) || (user ? {
                name: user.name,
                city: user.city || 'Bengaluru',
                locality: user.locality || '',
                localities: user.locality ? [user.locality] : [],
                budget: Number(user.budget || (user.budgetStr ? parseInt(user.budgetStr.replace(/\D/g, ''), 10) : 0)),
                gender: user.gender || (user.raw && user.raw.gender) || 'Any',
                onboardingComplete: true,
              } : {});
              const placeData = d.data() || {};
              const rentVal = Number(placeData.rent || placeData.monthlyRent || placeData.partnerShare || 0);
              const roomSignal = {
                ...placeData,
                id: d.id,
                monthlyRent: rentVal,
                partnerShare: rentVal,
                rent: rentVal,
                locality: placeData.locality || placeData.loc || '',
                city: placeData.city || 'Bengaluru',
                roomType: placeData.roomType || placeData.type || 'Full flat',
                preferredGender: placeData.preferredGender || placeData.genderPreference || 'Any',
              };
              const fit = calculateCanonicalRoomCompatibility(rawSeeker, roomSignal, placeData.ownerProfile || {});
              if (typeof fit.score === 'number' && Number.isFinite(fit.score) && fit.score > 0) {
                calculatedRoomScore = fit.score;
                calculatedRoomReasons = Array.isArray(fit.reasons) ? fit.reasons : [];
                calculatedRoomCompat = fit;
              }
            } catch {
              // ignore
            }
          }
          const canonicalScore = typeof canonicalCompat?.score === 'number' && Number.isFinite(canonicalCompat.score)
            ? Math.max(0, Math.min(100, Math.round(canonicalCompat.score)))
            : (typeof calculatedRoomScore === 'number' && calculatedRoomScore > 0
              ? calculatedRoomScore
              : (typeof a.matchScore === 'number' && Number.isFinite(a.matchScore) && a.matchScore > 0 && a.matchScore !== 34
                ? Math.max(0, Math.min(100, Math.round(a.matchScore)))
                : (typeof user?.matchPct === 'number' && Number.isFinite(user.matchPct) ? user.matchPct : 0)));
          if (!user && summary) {
            user = mapFirestoreUser({ id: a.fromUserId, data: () => ({ ...summary, uid: a.fromUserId, compatibilityScore: canonicalScore }) });
          } else if (user) {
            const nextBudgetStr = (!user.budgetStr || user.budgetStr === 'Flexible') && summary?.budget > 0
              ? `₹${Number(summary.budget).toLocaleString('en-IN')}`
              : user.budgetStr;
            const nextLocality = user.locality || summary?.locality || summary?.city || '';
            const nextProfession = user.profession || summary?.occupation || '';
            const nextMoveIn = (a.moveIn && (!user.moveInStr || user.moveInStr === 'Flexible'))
              ? a.moveIn
              : ((!user.moveInStr || user.moveInStr === 'Flexible') && summary?.moveInDate ? summary.moveInDate : user.moveInStr);
            user = {
              ...user,
              locality: nextLocality,
              city: user.city || summary?.city || '',
              profession: nextProfession,
              budgetStr: nextBudgetStr,
              moveInStr: nextMoveIn || 'Flexible',
              matchPct: canonicalScore,
            };
          }
          return {
            ...a,
            matchScore: canonicalScore,
            matchReasons: Array.isArray(canonicalCompat?.reasons) ? canonicalCompat.reasons : (calculatedRoomReasons.length ? calculatedRoomReasons : (Array.isArray(a.matchReasons) ? a.matchReasons : [])),
            matchBreakdown: canonicalCompat || calculatedRoomCompat || null,
            note: typeof a.note === 'string' ? a.note : '',
            moveIn: typeof a.moveIn === 'string' ? a.moveIn : '',
            roomId: a.roomId || (a.fromUserId && ownerId ? deterministicChatRoomId(a.fromUserId, ownerId) : ''),
            applicantStage: a.applicationId ? a.status : a.applicantStage || 'pending',
            user,
          };
        }))).filter(Boolean);
        return { id: d.id, t: data.title || 'Untitled listing', loc: data.locality || '', rent: listingRent(data) ?? 0, photo: data.images?.[0] || '', pct: 0, st: listingStatusLabel(data.status), ap, f: data };
      }));
      if (!disposed && version === generation) onUpdate(items);
    } catch (publishErr) {
      console.warn('[NestMate Backend] Error during owner listings publish:', publishErr);
      if (!disposed && version === generation) {
        onUpdate([]);
      }
    }
  };
  const fail = (error: unknown) => {
    const msg = (error as any)?.message || String(error);
    if (!placesLoaded) {
      placesLoaded = true;
      if (!disposed) onUpdate([]);
    }
    if (!msg.includes('permission-denied') && !msg.includes('Missing or insufficient permissions')) {
      console.warn('Owner records note:', msg);
    }
  };
  const safetyTimer = setTimeout(() => {
    if (!placesLoaded && !disposed) {
      placesLoaded = true;
      onUpdate([]);
    }
  }, 2000);
  const stops = [
    onSnapshot(query(collection(db, 'listings'), where('ownerId', '==', ownerId)), snap => {
      clearTimeout(safetyTimer);
      places = snap.docs;
      placesLoaded = true;
      console.log('[NestMate Backend] Owner listings snapshot docs count:', snap.docs.length, 'for ownerId:', ownerId);
      void publish().catch(fail);
    }, fail),
    onSnapshot(query(collection(db, 'applications'), where('ownerId', '==', ownerId)), snap => {
      applications = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      console.log('[NestMate Backend] Owner applications snapshot docs count:', snap.docs.length, 'for ownerId:', ownerId);
      void publish().catch(fail);
    }, fail),
    onSnapshot(query(collection(db, 'connections'), where('toUserId', '==', ownerId)), snap => {
      legacy = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      console.log('[NestMate Backend] Owner legacy connections snapshot docs count:', snap.docs.length, 'for ownerId:', ownerId);
      void publish().catch(fail);
    }, fail),
  ];
  return () => {
    disposed = true;
    generation++;
    clearTimeout(safetyTimer);
    stops.forEach(stop => stop());
  };
}

/**
 * Realtime subscription to user connections
 */
export function subscribeLiveConnections(
  userId: string,
  onUpdate: (connections: { accepted: any[]; received: any[]; sent: any[]; restricted: any[] }) => void
): () => void {
  try {
    const q = query(
      collection(db, 'connections'),
      where('fromUserId', '==', userId)
    );
    const q2 = query(
      collection(db, 'connections'),
      where('toUserId', '==', userId)
    );

    let sentConns: any[] = [];
    let recvConns: any[] = [];
    let disposed = false;
    const scoreCache = new Map<string, number>();
    const inflightScores = new Set<string>();

    const enrichWithScores = (list: any[]) =>
      list.map((c) => {
        if (typeof c.matchScore === 'number' && Number.isFinite(c.matchScore) && c.matchScore > 0 && c.matchScore !== 34) return c;
        if (!c?.listingId) return c;
        const applicantId = c.fromUserId || userId;
        const cached = scoreCache.get(`${c.listingId}:${applicantId}`);
        return cached !== undefined ? { ...c, matchScore: cached } : c;
      });

    const emit = () => {
      if (disposed) return;
      const accepted = enrichWithScores([...sentConns, ...recvConns].filter((c) => c.status === 'accepted'));
      const received = enrichWithScores(recvConns.filter((c) => c.status === 'pending'));
      const sent = enrichWithScores(sentConns.filter((c) => c.status === 'pending'));
      const restricted = [...sentConns, ...recvConns].filter((c) => ['blocked', 'rejected', 'superseded', 'withdrawn', 'disconnected'].includes(c.status));
      onUpdate({ accepted, received, sent, restricted });
    };

    const resolvePendingListingScores = (conns: any[]) => {
      for (const c of conns) {
        if (!c?.listingId) continue;
        if (typeof c.matchScore === 'number' && Number.isFinite(c.matchScore) && c.matchScore > 0 && c.matchScore !== 34) continue;
        const applicantId = c.fromUserId || userId;
        const key = `${c.listingId}:${applicantId}`;
        if (scoreCache.has(key) || inflightScores.has(key)) continue;
        inflightScores.add(key);
        void readDiscovery({ action: 'listingCompatibility', listingId: c.listingId, applicantId })
          .then((res: any) => {
            if (disposed) return;
            const score = res?.compatibility?.score;
            if (typeof score === 'number' && Number.isFinite(score)) {
              scoreCache.set(key, score);
              emit();
            }
          })
          .catch(() => null);
      }
    };

    const updateAll = () => {
      emit();
      resolvePendingListingScores([...sentConns, ...recvConns]);
    };

    const unsub1 = onSnapshot(q, (snap) => {
      sentConns = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      updateAll();
    });

    const unsub2 = onSnapshot(q2, (snap) => {
      recvConns = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      updateAll();
    });

    return () => {
      disposed = true;
      unsub1();
      unsub2();
    };
  } catch {
    onUpdate({ accepted: [], received: [], sent: [], restricted: [] });
    return () => {};
  }
}

/**
 * Fetch applicants for a listing
 */
export async function fetchListingApplicantsBackend(listingId: string): Promise<any[]> {
  try {
    const [appSnap, connSnap, placeSnap] = await Promise.all([
      getDocs(query(collection(db, 'applications'), where('listingId', '==', listingId))),
      getDocs(query(collection(db, 'connections'), where('listingId', '==', listingId))),
      readDiscovery({ action: 'place', id: listingId }).then(r => gatewayDocument(r.record)).catch(() => null),
    ]);

    const related = appSnap.docs.map(d => ({ id: d.id, ...d.data(), fromUserId: d.data().applicantId, applicationId: d.id }));
    const old = connSnap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter((c: any) => !related.some(a => a.fromUserId === c.fromUserId));
    const all = [...related, ...old].sort((a: any, b: any) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
    const latest = new Map(all.map((a: any) => [a.fromUserId, a]));

    let compatByApplicant: Record<string, any> = {};
    if (latest.size > 0) {
      try {
        const compatRes = await readDiscovery({ action: 'listingApplicantsCompatibility', listingId });
        if (compatRes?.applicants && typeof compatRes.applicants === 'object') {
          compatByApplicant = compatRes.applicants;
        }
      } catch {
        // Graceful fallback
      }
    }

    const listingData = placeSnap?.exists() ? placeSnap.data() : null;
    const applicants: any[] = [];
    for (const item of latest.values()) {
      const userSnap = gatewayDocument((await readDiscovery({action:'person',id:item.fromUserId})).record);
      const entry = compatByApplicant[item.fromUserId];
      const canonicalCompat = entry?.compatibility;
      const summary = entry?.applicantSummary;

      let dynamicRoomScore: number | undefined;
      let dynamicRoomReasons: string[] = [];
      if (listingData && userSnap.exists()) {
        try {
          const fit = calculateCanonicalRoomCompatibility(userSnap.data(), { ...listingData, id: listingId }, auth.currentUser || {});
          if (typeof fit?.score === 'number' && Number.isFinite(fit.score) && fit.score > 0) {
            dynamicRoomScore = fit.score;
            dynamicRoomReasons = fit.reasons || [];
          }
        } catch {
          // Graceful fallback
        }
      }

      const canonicalScore = typeof canonicalCompat?.score === 'number' && Number.isFinite(canonicalCompat.score) && canonicalCompat.score > 0
        ? Math.max(0, Math.min(100, Math.round(canonicalCompat.score)))
        : (dynamicRoomScore !== undefined
          ? dynamicRoomScore
          : (typeof item.matchScore === 'number' && Number.isFinite(item.matchScore) && item.matchScore > 0
            ? Math.max(0, Math.min(100, Math.round(item.matchScore)))
            : undefined));

      if (userSnap.exists() || summary) {
        const mappedUser = userSnap.exists()
          ? mapFirestoreUser(userSnap)
          : mapFirestoreUser({ id: item.fromUserId, data: () => ({ ...summary, uid: item.fromUserId }) });
        if (canonicalScore !== undefined) mappedUser.matchPct = canonicalScore;
        const stage = item.applicationId ? item.status : item.applicantStage || 'pending';
        applicants.push({
          applicationId: item.applicationId,
          connectionId: item.id,
          status: stage === 'shortlisted' ? 'Shortlisted' : (stage === 'selected' ? 'Selected' : (stage === 'rejected' ? 'Declined' : 'New')),
          connectionStatus: item.status,
          matchScore: canonicalScore !== undefined ? canonicalScore : mappedUser.matchPct,
          matchReasons: Array.isArray(canonicalCompat?.reasons) && canonicalCompat.reasons.length > 0
            ? canonicalCompat.reasons
            : (dynamicRoomReasons.length > 0
              ? dynamicRoomReasons
              : (Array.isArray(item.matchReasons) ? item.matchReasons : [])),
          user: mappedUser,
          screeningAnswers: item.screeningAnswers || {},
          note: item.note || '',
          moveIn: item.moveIn || '',
        });
      }
    }
    return applicants;
  } catch (err) {
    console.warn('Fetch listing applicants note:', err);
    return [];
  }
}

/**
 * Backend Mutations
 */
async function uploadListingPhotos(listingId: string, photos: unknown[]): Promise<string[]> {
  if (photos.length > 10) throw new Error('Choose up to 10 listing photos.');
  const urls: string[] = [];
  for (const [index, photo] of photos.entries()) {
    if (typeof photo === 'string' && /^https?:\/\//i.test(photo.trim())) {
      urls.push(photo.trim());
      continue;
    }

    let rawPhoto: unknown = photo;
    if (rawPhoto && typeof rawPhoto === 'object' && !(rawPhoto instanceof Blob)) {
      rawPhoto = (rawPhoto as any).url || (rawPhoto as any).src || (rawPhoto as any).data || rawPhoto;
      if (typeof rawPhoto === 'string' && /^https?:\/\//i.test(rawPhoto.trim())) {
        urls.push(rawPhoto.trim());
        continue;
      }
    }

    let image: Blob;
    if (rawPhoto instanceof Blob) {
      image = rawPhoto;
    } else if (typeof rawPhoto === 'string' && rawPhoto.trim().startsWith('blob:')) {
      image = await (await fetch(rawPhoto.trim())).blob();
    } else if (typeof rawPhoto === 'string' && rawPhoto.trim().startsWith('data:')) {
      image = dataURLtoBlob(rawPhoto.trim());
    } else if (typeof rawPhoto === 'string' && rawPhoto.trim().length > 100) {
      image = dataURLtoBlob(`data:image/jpeg;base64,${rawPhoto.trim()}`);
    } else {
      throw new Error('Please choose a valid photo (JPG, PNG, WebP or AVIF).');
    }

    if (image.size >= 25 * 1024 * 1024) {
      throw new Error('Each photo must be smaller than 25 MB.');
    }

    let upload: Blob = image;
    try {
      upload = await compressImage(rawPhoto instanceof Blob ? rawPhoto : image, 1200, 1200, 0.82);
    } catch {
      upload = image;
    }

    let contentType = upload.type || image.type || 'image/jpeg';
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(contentType)) {
      contentType = 'image/jpeg';
    }

    const uniqueId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
    const storageRef = ref(storage, `listings/${listingId}/${Date.now()}_${index}_${uniqueId}.jpg`);
    const metadata = {
      contentType,
      customMetadata: {
        ownerId: auth.currentUser?.uid || '',
      },
    };
    const snapshot = await uploadBytesResumable(storageRef, upload, metadata);
    urls.push(await getDownloadURL(snapshot.ref));
  }
  return urls;
}

export async function createNewListingBackend(listingData: any, currentUser: any): Promise<any> {
  const user = currentUser || auth.currentUser;
  if (!user || user.uid !== auth.currentUser?.uid) throw new Error('Sign in required to post a listing');
  const photos: unknown[] = Array.isArray(listingData.ph) ? listingData.ph : [];
  if (photos.length > 10) throw new Error('Choose up to 10 listing photos.');
  const uploadedUrls: string[] = [];

  const rentNum = Number(listingData.rent || 0);
  if (rentNum <= 0) {
    throw new Error('Please enter a monthly rent greater than ₹0 before posting.');
  }

  const userRef = doc(db, 'users', user.uid);
  let existingUserData: any = {};
  try {
    const userSnap = await getDoc(userRef);
    if (userSnap && typeof userSnap.data === 'function') {
      existingUserData = userSnap.data() || {};
    }
  } catch (readErr) {
    console.warn('Could not read existing user document before listing create:', readErr);
  }

  const existingHousingPrefs = existingUserData?.housingPreferences || {};
  const currentIntents: string[] = Array.isArray(existingHousingPrefs.activeIntents)
    ? [...existingHousingPrefs.activeIntents]
    : (existingUserData?.housingIntent ? [existingUserData.housingIntent] : []);
  const nextIntents = Array.from(new Set([...currentIntents, 'have_room']));

  const localityVal = String(listingData.loc || 'Bengaluru').trim() || 'Bengaluru';
  const cityVal = String(listingData.city || 'Bengaluru').trim() || 'Bengaluru';
  const flatTypeVal = String(listingData.bhk || listingData.type || 'Room').trim() || 'Room';
  const titleVal = String(listingData.title || (listingData.loc ? `${flatTypeVal} in ${localityVal}` : `${flatTypeVal} in ${cityVal}`)).trim().slice(0, 160);
  const cleanTitle = titleVal.length >= 3 ? titleVal : `${flatTypeVal} in ${localityVal}`;

  const listingRef = doc(collection(db, 'listings'));
  const initialStatus = (photos.length > 0 || listingData.status === 'draft') ? 'draft' : 'pending_verification';

  const newDoc = {
    id: listingRef.id,
    ownerId: user.uid,
    ownerName: user.displayName || user.name || (existingUserData?.name || 'Host'),
    ownerAvatar: user.photoURL || user.avatar || (existingUserData?.avatar || ''),
    title: cleanTitle,
    description: String(listingData.desc || '').trim(),
    flatType: flatTypeVal,
    ...(listingData.type ? { roomType: listingData.type } : { roomType: flatTypeVal }),
    furnishing: listingData.furn || 'Furnished',
    city: cityVal,
    locality: localityVal,
    address: `${localityVal}, ${cityVal}`,
    totalRent: rentNum,
    monthlyRent: rentNum,
    partnerShare: rentNum,
    partnersNeeded: 1,
    isLiveInRoom: listingData.isLiveInRoom === true,
    deposit: Number(listingData.dep || 0),
    amenities: Array.isArray(listingData.inc) ? listingData.inc : [],
    houseRules: Array.isArray(listingData.lf) ? listingData.lf : [],
    screeningQuestions: Array.isArray(listingData.qs) ? listingData.qs : [],
    images: uploadedUrls,
    availableFrom: listingData.av || 'Now',
    status: initialStatus,
    applicants: 0,
    views: 0,
    isOwnerVerified: false,
    ownerVerified: false,
    preferredGender: listingData.gd || 'Any',
    genderPreference: listingData.gd || 'Any',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Atomically commit listing document and host intent on user profile
  const isLandlordVal = listingData.isLiveInRoom !== true;
  const userPayload: any = {
    isLandlord: isLandlordVal,
    housingPreferences: {
      ...existingHousingPrefs,
      activeIntents: nextIntents,
    },
    updatedAt: serverTimestamp(),
  };
  if (listingData.isLiveInRoom === true) {
    userPayload.housingPreferences.associatedListingId = listingRef.id;
  }

  // Auto-sync host house rules, gender preference & city into quizAnswers & user profile baseline
  const existingQuiz = existingUserData?.quizAnswers || {};
  const syncedQuiz: Record<string, string> = { ...existingQuiz };
  const rules = Array.isArray(listingData.lf) ? listingData.lf : [];
  if (rules.includes('Vegetarian') && !syncedQuiz.diet) {
    syncedQuiz.diet = 'veg';
    syncedQuiz.food_pref = 'veg';
  }
  if (rules.includes('Non-smoker') && !syncedQuiz.smoke) {
    syncedQuiz.smoke = 'never';
    syncedQuiz.smoking = 'never';
  }
  if (rules.includes('Early riser') && !syncedQuiz.sleep) {
    syncedQuiz.sleep = 'before_10';
    syncedQuiz.sleep_time = 'before_10';
  } else if (rules.includes('Night owl') && !syncedQuiz.sleep) {
    syncedQuiz.sleep = 'after_12';
    syncedQuiz.sleep_time = 'after_12';
  }
  if (listingData.gd && listingData.gd !== 'Any' && !syncedQuiz.roommate_gender) {
    syncedQuiz.roommate_gender = listingData.gd;
  }
  if (Object.keys(syncedQuiz).length > Object.keys(existingQuiz).length) {
    userPayload.quizAnswers = syncedQuiz;
  }

  const batch = writeBatch(db);
  batch.set(listingRef, { ...newDoc });
  batch.set(userRef, userPayload, { merge: true });

  await batch.commit();

  if (photos.length) {
    try {
      newDoc.images = await uploadListingPhotos(listingRef.id, photos);
      const finalStatus = listingData.status === 'draft' ? 'draft' : 'pending_verification';
      await updateDoc(listingRef, { images: newDoc.images, status: finalStatus, updatedAt: serverTimestamp() });
      newDoc.status = finalStatus;
    } catch (cause) {
      const failure = new Error('Photo upload or submission failed. Your draft is in My listings; no publication was confirmed.', { cause });
      Object.assign(failure, { draftListingId: listingRef.id });
      throw failure;
    }
  }
  return { ...newDoc, id: listingRef.id };
}

export async function reconcileHostProfileState(uid: string): Promise<void> {
  if (!uid) return;
  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap || !userSnap.exists()) return;
    const userData = userSnap.data() || {};
    const existingHousingPrefs = userData.housingPreferences || {};

    const listingsQuery = query(
      collection(db, 'listings'),
      where('ownerId', '==', uid),
      where('status', 'in', ['active', 'pending_verification'])
    );
    const listingsSnap = await getDocs(listingsQuery);
    const activeCount = listingsSnap ? listingsSnap.size : 0;

    if (activeCount === 0) {
      const currentIntents: string[] = Array.isArray(existingHousingPrefs.activeIntents)
        ? [...existingHousingPrefs.activeIntents]
        : (userData.housingIntent ? [userData.housingIntent] : []);
      const nextIntents = currentIntents.filter(i => i !== 'have_room');
      const budgetVal = Number(existingHousingPrefs.budgetMax || existingHousingPrefs.budget || userData.budget || userData.budgetMax || 0);
      if (nextIntents.length === 0 && budgetVal > 0) {
        nextIntents.push('find_room');
      }
      await updateDoc(userRef, {
        isLandlord: false,
        'housingPreferences.activeIntents': nextIntents,
        'housingPreferences.associatedListingId': deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('[reconcileHostProfileState] error reconciling host state for user:', uid, err);
  }
}

export async function updateListingStatusBackend(listingId: string, newStatus: string): Promise<void> {
  const ref = doc(db, 'listings', listingId);
  let ownerId = '';
  try {
    const snap = await getDoc(ref);
    if (snap && snap.exists()) {
      ownerId = snap.data()?.ownerId || '';
    }
  } catch (_) {}
  if (!ownerId) ownerId = auth.currentUser?.uid || '';

  await updateDoc(ref, { status: newStatus.toLowerCase(), updatedAt: serverTimestamp() });

  if (ownerId) {
    await reconcileHostProfileState(ownerId);
  }
}

export async function updateListingBackend(listingId: string, updatedData: any): Promise<void> {
  const ref = doc(db, 'listings', listingId);
  const updatePayload: any = {
    updatedAt: serverTimestamp(),
  };
  if (updatedData.submitForReview === true) updatePayload.status = 'pending_verification';

  if (updatedData.title !== undefined) updatePayload.title = String(updatedData.title).trim();
  if (updatedData.loc !== undefined) updatePayload.locality = updatedData.loc;
  if (updatedData.rent !== undefined) {
    const rentNum = Number(updatedData.rent);
    updatePayload.monthlyRent = rentNum;
    updatePayload.totalRent = rentNum;
    updatePayload.partnerShare = rentNum;
  }
  if (updatedData.dep !== undefined) updatePayload.deposit = Number(updatedData.dep);
  if (updatedData.desc !== undefined) updatePayload.description = updatedData.desc;
  if (typeof updatedData.isLiveInRoom === 'boolean') updatePayload.isLiveInRoom = updatedData.isLiveInRoom;
  if (updatedData.type !== undefined) updatePayload.roomType = updatedData.type;
  if (updatedData.bhk !== undefined) updatePayload.flatType = updatedData.bhk;
  if (updatedData.av !== undefined) updatePayload.availableFrom = updatedData.av;
  if (updatedData.furn !== undefined) updatePayload.furnishing = updatedData.furn;
  if (Array.isArray(updatedData.inc)) updatePayload.amenities = updatedData.inc;
  if (updatedData.gd !== undefined) {
    updatePayload.preferredGender = updatedData.gd;
    updatePayload.genderPreference = updatedData.gd;
  }
  if (Array.isArray(updatedData.lf)) updatePayload.houseRules = updatedData.lf;
  if (Array.isArray(updatedData.qs)) updatePayload.screeningQuestions = updatedData.qs;
  if (Array.isArray(updatedData.ph)) {
    updatePayload.images = await uploadListingPhotos(listingId, updatedData.ph);
  }

  await updateDoc(ref, updatePayload);

  // Auto-sync host house rules & gender preference into user profile baseline if updated
  if (auth.currentUser && (Array.isArray(updatedData.lf) || updatedData.gd)) {
    try {
      const userRef = doc(db, 'users', auth.currentUser.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap && typeof userSnap.data === 'function') {
        const uData = userSnap.data() || {};
        const qAnswers: Record<string, string> = { ...(uData.quizAnswers || {}) };
        let dirty = false;
        const uRules = Array.isArray(updatedData.lf) ? updatedData.lf : [];
        if (uRules.includes('Vegetarian') && !qAnswers.diet) {
          qAnswers.diet = 'veg';
          qAnswers.food_pref = 'veg';
          dirty = true;
        }
        if (uRules.includes('Non-smoker') && !qAnswers.smoke) {
          qAnswers.smoke = 'never';
          qAnswers.smoking = 'never';
          dirty = true;
        }
        if (uRules.includes('Early riser') && !qAnswers.sleep) {
          qAnswers.sleep = 'before_10';
          qAnswers.sleep_time = 'before_10';
          dirty = true;
        } else if (uRules.includes('Night owl') && !qAnswers.sleep) {
          qAnswers.sleep = 'after_12';
          qAnswers.sleep_time = 'after_12';
          dirty = true;
        }
        if (updatedData.gd && updatedData.gd !== 'Any' && !qAnswers.roommate_gender) {
          qAnswers.roommate_gender = updatedData.gd;
          dirty = true;
        }
        if (dirty) {
          await updateDoc(userRef, { quizAnswers: qAnswers, updatedAt: serverTimestamp() });
        }
      }
    } catch (uErr) {
      console.warn('Could not auto-sync host rules on listing update:', uErr);
    }
  }
}

export async function deleteListingBackend(listingId: string): Promise<void> {
  const ref = doc(db, 'listings', listingId);
  let ownerId = '';
  try {
    const snap = await getDoc(ref);
    if (snap && snap.exists()) {
      ownerId = snap.data()?.ownerId || '';
    }
  } catch (_) {}
  if (!ownerId) ownerId = auth.currentUser?.uid || '';

  await deleteDoc(ref);

  if (ownerId) {
    await reconcileHostProfileState(ownerId);
  }
}


function interactionPeer(context: any, ownUid: string): any {
  return { status: context.active ? 'active' : 'restricted', blockedUserIds: context.blocked ? [ownUid] : [],
    communicationRevokedAt: { [ownUid]: Timestamp.fromMillis(context.peerRevokedAtMs || 0) },
    personCommunicationRevokedAt: { [ownUid]: Timestamp.fromMillis(context.peerPersonRevokedAtMs || 0) } };
}

const inFlightConnectionRequests = new Set<string>();

export interface SendConnectionRequestOptions {
  note?: string;
  moveIn?: string;
  answers?: Record<string, string>;
  screeningAnswers?: Record<string, string>;
  matchScore?: number;
  matchReasons?: string[];
}

/**
 * Send a connection request from authenticated user to target user.
 * Prevents self-connection, duplicate forward/reverse pending, duplicate accepted,
 * and rapid double-clicks/concurrent attempts via deterministic document key transaction.
 */
export async function sendConnectionRequestBackend(
  toUserId: string,
  listingId?: string,
  options?: SendConnectionRequestOptions | Record<string, unknown>
): Promise<string> {
  const user = auth.currentUser;
  if (!user || !toUserId || user.uid === toUserId) throw new Error('Choose another member to connect with.');
  const key = [user.uid, toUserId].sort().join('___');
  if (inFlightConnectionRequests.has(key)) throw new Error('Request in progress.');
  inFlightConnectionRequests.add(key);
  try {
    const rawOptions = (typeof options === 'object' && options !== null) ? options : {};
    const cleanNote = typeof (rawOptions as any).note === 'string' ? (rawOptions as any).note.trim().slice(0, 2000) : '';
    const cleanMoveIn = typeof (rawOptions as any).moveIn === 'string' ? (rawOptions as any).moveIn.trim().slice(0, 64) : '';
    const rawAnswers = (rawOptions as any).screeningAnswers || (rawOptions as any).answers || rawOptions;
    const cleanAnswers: Record<string, string> = {};
    if (typeof rawAnswers === 'object' && rawAnswers !== null) {
      for (const [k, v] of Object.entries(rawAnswers)) {
        if (['note', 'moveIn', 'matchScore', 'matchReasons', 'answers', 'screeningAnswers'].includes(k)) continue;
        const valStr = typeof v === 'string' ? v.trim().slice(0, 2000) : '';
        if (valStr) cleanAnswers[k.slice(0, 300)] = valStr;
      }
    }
    const rawScore = (rawOptions as any).matchScore;
    const cleanScore = typeof rawScore === 'number' && Number.isFinite(rawScore) && rawScore > 0
      ? Math.max(0, Math.min(100, Math.round(rawScore)))
      : undefined;
    const rawReasons = (rawOptions as any).matchReasons;
    const cleanReasons = Array.isArray(rawReasons)
      ? rawReasons.slice(0, 4).map(r => String(r || '').trim().slice(0, 120)).filter(Boolean)
      : undefined;

    const [forward, reverse] = await Promise.all([
      getDocs(query(collection(db, 'connections'), where('fromUserId', '==', user.uid), where('toUserId', '==', toUserId))),
      getDocs(query(collection(db, 'connections'), where('fromUserId', '==', toUserId), where('toUserId', '==', user.uid))),
    ]);
    const history = [...forward.docs, ...reverse.docs];
    // Retain legacy active records; terminal history is never rewritten.
    const active = history.find(d => ['pending', 'accepted'].includes(d.data().status) && (d.data().listingId || null) === (listingId || null));
    const requestRef = doc(collection(db, 'connections'));
    const ownLock = doc(db, 'connectionPairs', user.uid + '___' + toUserId);
    const reverseLock = doc(db, 'connectionPairs', toUserId + '___' + user.uid);
    const context = await getInteractionContext(toUserId, listingId);
    const publicListing = listingId ? gatewayDocument((await readDiscovery({action:"place",id:listingId})).record) : null;
    const attempt = () => runTransaction(db, async tx => {
      const [me, lock] = await Promise.all([tx.get(doc(db, 'users', user.uid)), tx.get(ownLock)]);
      const previous = lock.exists() ? await tx.get(doc(db, 'connections', lock.data().connectionId)) : null;
      const existing = previous?.exists() && ['pending', 'accepted'].includes(previous.data().status) ? previous : active;
      const a = me.data(), b = interactionPeer(context, user.uid);
      if (!a || !b || (a.status || 'active') !== 'active' || (b.status || 'active') !== 'active' || pairIsBlocked(a, b, user.uid, toUserId)) throw new Error('Communication is unavailable.');
      const fresh = (record: any) => consentIsCurrent(record.fromUserId === user.uid ? a : b, record.fromUserId === user.uid ? b : a, record);
      if (context.accepted) {
        const accepted = history.find(d => d.data().status === 'accepted' && fresh(d.data()));
        if (accepted) return accepted.id;
      }
      let scoreToSave = cleanScore;
      let reasonsToSave = cleanReasons;
      if (scoreToSave === undefined) {
        if (listingId && publicListing?.exists()) {
          const compat = calculateCanonicalRoomCompatibility(a, { ...publicListing.data(), id: listingId }, b);
          if (typeof compat?.score === 'number' && Number.isFinite(compat.score) && compat.score > 0) {
            scoreToSave = Math.max(0, Math.min(100, Math.round(compat.score)));
            reasonsToSave = Array.isArray(compat.reasons) ? compat.reasons.slice(0, 4) : [];
          }
        } else {
          const compat = calculateProfileCompatibility(a, b);
          if (typeof compat?.score === 'number' && Number.isFinite(compat.score) && compat.score > 0) {
            scoreToSave = Math.max(0, Math.min(100, Math.round(compat.score)));
            reasonsToSave = Array.isArray(compat.reasons) ? compat.reasons.slice(0, 4) : [];
          }
        }
      }
      if (existing && fresh(existing.data()) && (existing.data().listingId || null) === (listingId || null)) {
        if (scoreToSave !== undefined && (existing.data().matchScore === undefined || existing.data().matchScore === 34)) {
          tx.update(doc(db, 'connections', existing.id), { matchScore: scoreToSave, ...(reasonsToSave ? { matchReasons: reasonsToSave } : {}) });
        }
        return existing.id;
      }
      // One outstanding request per pair, even when another entry point is used.
      if (previous?.exists() && previous.data().status === 'pending' && fresh(previous.data())) return previous.id;
      if (listingId) {
        const listing = publicListing!;
        if (!listing.exists() || listing.data().ownerId !== toUserId || listing.data().status !== 'active') throw new Error('This listing is unavailable.');
      }
      if (a.isPremium !== true && (a.connectsUsed || 0) >= FREE_CONNECT_LIMIT) throw new Error('Connection request allowance reached.');
      if (a.isPremium !== true) tx.update(doc(db, 'users', user.uid), { connectsUsed: (a.connectsUsed || 0) + 1, lastConnectionId: requestRef.id, updatedAt: serverTimestamp() });
      tx.set(requestRef, {
        fromUserId: user.uid,
        toUserId,
        status: 'pending',
        ...(listingId ? { listingId } : {}),
        ...(cleanNote ? { note: cleanNote } : {}),
        ...(cleanMoveIn ? { moveIn: cleanMoveIn } : {}),
        ...(Object.keys(cleanAnswers).length > 0 ? { screeningAnswers: cleanAnswers } : {}),
        ...(scoreToSave !== undefined ? { matchScore: scoreToSave } : {}),
        ...(reasonsToSave && reasonsToSave.length > 0 ? { matchReasons: reasonsToSave } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const lockValue = { participants: [user.uid, toUserId], connectionId: requestRef.id };
      tx.set(ownLock, lockValue); tx.set(reverseLock, lockValue);
      const notifDesc = [
        cleanMoveIn ? 'Move-in: ' + cleanMoveIn : '',
        cleanNote ? (cleanNote.length > 120 ? cleanNote.slice(0, 117) + '...' : cleanNote) : '',
      ].filter(Boolean).join(' · ') || ((user.displayName || 'A member') + ' requested permission to communicate.');
      tx.set(doc(db, 'notifications', requestRef.id + '_pending'), {
        userId: toUserId,
        actorId: user.uid,
        type: 'connect',
        title: 'New Connection Request',
        description: notifDesc,
        connectionId: requestRef.id,
        ...(listingId ? { listingId } : {}),
        ...(scoreToSave !== undefined ? { matchScore: scoreToSave } : {}),
        read: false,
        createdAt: serverTimestamp(),
      });
      return requestRef.id;
    });
    try { return await attempt(); }
    catch (error) {
      // A competing opposite-direction request can commit while rules evaluate
      // this transaction. Re-read the pair lock instead of reporting a false
      // failure or charging another allowance. Genuine denials still fail.
      if (!['permission-denied', 'aborted', 'firestore/permission-denied', 'firestore/aborted'].includes((error as any)?.code)) throw error;
      return await attempt();
    }
  } finally { inFlightConnectionRequests.delete(key); }
}

/**
 * Update connection status (accepted, rejected, blocked).
 * When accepting: atomically updates connections/{id} AND creates acceptedPairs in both directions.
 * When rejecting: updates connections/{id} and removes any stale acceptedPairs.
 * When blocking: updates connections/{id} and removes any stale acceptedPairs.
 */
export async function updateConnectionStatusBackend(connectionId: string, newStatus: string): Promise<{ status: string; roomId: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const status = newStatus.toLowerCase();
  if (status === 'blocked') {
    const snap = await getDoc(doc(db, 'connections', connectionId));
    if (!snap.exists() || ![snap.data().fromUserId, snap.data().toUserId].includes(user.uid)) throw new Error('Not authorized.');
    await blockUserBackend(snap.data().fromUserId === user.uid ? snap.data().toUserId : snap.data().fromUserId);
    return { status: 'blocked', roomId: '' };
  }
  if (!['accepted', 'rejected'].includes(status)) throw new Error('Unsupported decision.');
  const initial = await getDoc(doc(db, 'connections', connectionId));
  if (!initial.exists()) throw new Error('Request not found.');
  if (initial.data().toUserId !== user.uid) throw new Error('Only the recipient can decide this request.');
  let context: any = null;
  try {
    context = await getInteractionContext(initial.data().fromUserId, initial.data().listingId);
  } catch (err) {
    console.warn('getInteractionContext non-fatal fallback in updateConnectionStatusBackend:', err);
  }
  const acceptRoomId = deterministicChatRoomId(initial.data().fromUserId, initial.data().toUserId);
  await runTransaction(db, async tx => {
    const connRef = doc(db, 'connections', connectionId), snap = await tx.get(connRef);
    if (!snap.exists()) throw new Error('Request not found.');
    const c = snap.data();
    if (c.toUserId !== user.uid) throw new Error('Only the recipient can decide this request.');
    const recipient = await tx.get(doc(db, 'users', user.uid));
    const senderData = context ? interactionPeer(context, user.uid) : { status: 'active', uid: c.fromUserId };
    const sender = { exists: () => true, data: () => senderData };
    if (!sender.exists() || !recipient.exists() || pairIsBlocked(sender.data(), recipient.data(), c.fromUserId, c.toUserId) || (sender.data().status || 'active') !== 'active' || (recipient.data().status || 'active') !== 'active') throw new Error('Communication unavailable.');
    if (status === 'accepted' && !consentIsCurrent(sender.data(), recipient.data(), c)) throw new Error('Fresh consent is required after a block.');
    if (c.status === status) return;
    if (c.status !== 'pending') throw new Error('This request is no longer pending.');
    tx.update(connRef, { status, updatedAt: serverTimestamp() });
    if (status === 'accepted') {
      const collectionName = c.listingId ? 'listingPairs' : 'acceptedPairs';
      tx.set(doc(db, collectionName, c.fromUserId + '_' + c.toUserId), { user1: c.fromUserId, user2: c.toUserId, connectionId, ...(c.listingId ? { listingId: c.listingId } : {}), createdAt: serverTimestamp() });
      tx.set(doc(db, collectionName, c.toUserId + '_' + c.fromUserId), { user1: c.toUserId, user2: c.fromUserId, connectionId, ...(c.listingId ? { listingId: c.listingId } : {}), createdAt: serverTimestamp() });
      if (c.listingId) {
        tx.set(doc(db, 'acceptedPairs', c.fromUserId + '_' + c.toUserId), { user1: c.fromUserId, user2: c.toUserId, connectionId, createdAt: serverTimestamp() });
        tx.set(doc(db, 'acceptedPairs', c.toUserId + '_' + c.fromUserId), { user1: c.toUserId, user2: c.fromUserId, connectionId, createdAt: serverTimestamp() });
      }
      const roomRef = doc(db, 'chatRooms', acceptRoomId);
      tx.set(roomRef, {
        participants: [c.fromUserId, c.toUserId],
        unlocked: true,
        inboxBucketByUser: {
          [c.fromUserId]: 'chats',
          [c.toUserId]: 'chats',
        },
        updatedAt: serverTimestamp(),
      }, { merge: true });
    }
    tx.set(doc(db, 'notifications', connectionId + '_' + status), { userId: c.fromUserId, actorId: user.uid, type: 'connect', title: status === 'accepted' ? 'Communication accepted' : 'Request declined', description: status === 'accepted' ? 'You can now message each other.' : 'Your request was declined.', connectionId, ...(status === 'accepted' ? { roomId: acceptRoomId, inboxBox: 'chats', actionUrl: '/messages?box=chats&chat=' + encodeURIComponent(acceptRoomId) } : {}), read: false, createdAt: serverTimestamp() });
  });
  return { status, roomId: acceptRoomId };
}

/**
 * Withdraw a pending connection request.
 * Only the original sender may withdraw a pending request.
 * Cleans up associated notifications and deletes connection record.
 * Never reports success if operation fails.
 */
export async function withdrawConnectionRequestBackend(connectionId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  await runTransaction(db, async tx => {
    const ref = doc(db, 'connections', connectionId), snap = await tx.get(ref);
    if (!snap.exists() || snap.data().fromUserId !== user.uid) throw new Error('Request not found.');
    if (snap.data().status === 'withdrawn') return;
    if (snap.data().status !== 'pending') throw new Error('This request is no longer pending.');
    tx.update(ref, { status: 'withdrawn', updatedAt: serverTimestamp() });
  });
}

/**
 * Fetch private WhatsApp contact information for an accepted connection partner.
 */
export async function getConnectedUserWhatsApp(targetUserId: string): Promise<string | null> {
  if (!targetUserId) return null;
  try {
    const snap = await getDoc(doc(db, 'userContacts', targetUserId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return data?.whatsappNumber || null;
  } catch {
    return null;
  }
}

async function assertCommunicationBackend(targetUserId: string, listingId?: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid === targetUserId) throw new Error('Choose another member.');
  const context = await getInteractionContext(targetUserId, listingId);
  if (!context.active || context.blocked || !context.accepted) throw new Error('Request communication consent and wait for the recipient to accept.');
}

export async function getOrCreateChatRoomBackend(targetUserId: string, listingId?: string): Promise<string> {
  await assertCommunicationBackend(targetUserId, listingId);
  const user = auth.currentUser!;
  if (listingId) {
    const listing = gatewayDocument((await readDiscovery({action:'place',id:listingId})).record);
    if (!listing.exists() || listing.data().ownerId !== targetUserId) throw new Error('Listing poster does not match.');
  }
  const indexRef = doc(db, 'conversationPairs', user.uid + '___' + targetUserId);
  const indexed = await getDoc(indexRef);
  if (indexed.exists()) {
    const room = await getDoc(doc(db, 'chatRooms', indexed.data().roomId));
    if (!room.exists() || room.data().participants.length !== 2 || !room.data().participants.includes(targetUserId) || !room.data().participants.includes(user.uid)) throw new Error('Conversation unavailable.');
    if (listingId && !room.data().listingContexts?.includes(listingId)) await updateDoc(room.ref, { listingContexts: arrayUnion(listingId), contextListingId: listingId });
    return room.id;
  }
  const existing = await getDocs(query(collection(db, 'chatRooms'), where('participants', 'array-contains', user.uid)));
  const matching = existing.docs.filter(d => d.data().participants?.length === 2 && d.data().participants.includes(targetUserId)).sort((a,b) => a.id.localeCompare(b.id));
  const id = matching[0]?.id || [user.uid, targetUserId].sort().join('___'), roomRef = doc(db, 'chatRooms', id);
  let chosenId=id;
  await runTransaction(db, async tx => {
    const [snap, index] = await Promise.all([tx.get(roomRef), tx.get(indexRef)]);
    if(index.exists()){chosenId=index.data().roomId;return;}
    if (snap.exists()) {
      if (snap.data().participants?.length !== 2 || !snap.data().participants.includes(user.uid) || !snap.data().participants.includes(targetUserId)) throw new Error('Conversation participants do not match.');
      if(listingId)tx.update(roomRef,{listingContexts:arrayUnion(listingId),contextListingId:listingId});
    } else tx.set(roomRef, { participants: [user.uid, targetUserId], listingId: listingId || null, listingContexts: listingId ? [listingId] : [], lastMessage: '', unreadBy: {}, lastMessageAt: serverTimestamp(), createdAt: serverTimestamp() });
    const indexValue={participants:[user.uid,targetUserId],roomId:id};
    tx.set(indexRef,indexValue);tx.set(doc(db,'conversationPairs',targetUserId+'___'+user.uid),indexValue);
  });
  return chosenId;
}

export async function uploadChatImageBackend(roomId: string, file: File): Promise<string> {
  if (!auth.currentUser || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size >= 10 * 1024 * 1024) throw new Error('Choose a JPEG, PNG or WebP image under 10 MiB.');
  const object = ref(storage, 'chats/' + roomId + '/' + auth.currentUser.uid + '/' + crypto.randomUUID());
  await uploadBytesResumable(object, file, { contentType: file.type });
  // Private object path; render with authenticated getBlob, not a bearer token.
  return object.fullPath;
}

export async function sendMessageBackend(
  chatRoomId: string,
  content: string,
  imagePath = '',
  clientMessageId = crypto.randomUUID(),
  kind = 'text',
  payload: any = null
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  if (!content.trim() && !imagePath && !payload) throw new Error('Enter a message or attach an image.');
  if (content.length > 10000 || !/^[a-zA-Z0-9_-]{1,128}$/.test(clientMessageId)) throw new Error('Invalid message.');
  if (imagePath && !imagePath.startsWith('chats/' + chatRoomId + '/' + user.uid + '/')) throw new Error('Upload an authorized attachment first.');
  await runTransaction(db, async tx => {
    const roomRef = doc(db, 'chatRooms', chatRoomId), messageRef = doc(db, 'chatRooms', chatRoomId, 'messages', clientMessageId);
    const [room, previous] = await Promise.all([tx.get(roomRef), tx.get(messageRef)]);
    if (!room.exists() || !room.data().participants.includes(user.uid)) throw new Error('Conversation unavailable.');
    if (previous.exists()) {
      if (previous.data().senderId !== user.uid || previous.data().content !== content || previous.data().imagePath !== imagePath) throw new Error('Message retry does not match.');
      return;
    }
    const recipient = room.data().participants.find((uid: string) => uid !== user.uid);
    const msgData: any = { senderId: user.uid, content, imagePath, read: false, createdAt: serverTimestamp(), kind };
    if (payload) msgData.payload = payload;
    tx.set(messageRef, msgData);
    tx.update(roomRef, {
      lastMessage: content || (kind === 'tour_proposal' ? 'Visit proposed' : 'Photo'),
      lastMessageId: clientMessageId,
      lastMessageAt: serverTimestamp(),
      unreadBy: { ...room.data().unreadBy, [recipient]: (room.data().unreadBy?.[recipient] || 0) + 1 }
    });
    tx.set(doc(db, 'notifications', chatRoomId + '_' + clientMessageId), {
      userId: recipient,
      actorId: user.uid,
      type: 'message',
      title: kind === 'tour_proposal' ? 'Room Visit Proposed' : 'New message',
      description: content || 'You received a message.',
      roomId: chatRoomId,
      messageId: clientMessageId,
      read: false,
      createdAt: serverTimestamp()
    });
  });
}

export async function updateTourProposalStatusBackend(
  chatRoomId: string,
  messageId: string,
  status: 'confirmed' | 'rescheduled' | 'declined'
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const msgRef = doc(db, 'chatRooms', chatRoomId, 'messages', messageId);
  const snap = await getDoc(msgRef);
  if (!snap.exists()) throw new Error('Proposal not found.');
  const data = snap.data();
  const currentPayload = data.payload || {};
  await updateDoc(msgRef, {
    payload: {
      ...currentPayload,
      status,
      updatedBy: user.uid,
      updatedAt: Date.now(),
    },
  });
}

export async function markConversationReadBackend(roomId: string, visibleMessageId?: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  return runTransaction(db, async tx => {
    const ref = doc(db, 'chatRooms', roomId), room = await tx.get(ref);
    if (!room.exists() || !room.data().participants.includes(user.uid)) throw new Error('Conversation unavailable.');
    // A new message may arrive after history loaded but before this transaction.
    // Never mark that unseen message read merely because its room was open.
    if (visibleMessageId && room.data().lastMessageId && room.data().lastMessageId !== visibleMessageId) return false;
    if (!(room.data().unreadBy?.[user.uid] > 0)) return true;
    tx.update(ref, { unreadBy: { ...room.data().unreadBy, [user.uid]: 0 } });
    return true;
  });
}

export async function saveUserBookmarkBackend(id: string, isRoom: boolean, isSaved: boolean): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to save changes.');

  const userRef = doc(db, 'users', user.uid);
  const field = isRoom ? 'savedRoomIds' : 'savedProfileIds';

  await updateDoc(userRef, {
    [field]: isSaved ? arrayUnion(id) : arrayRemove(id),
    updatedAt: serverTimestamp(),
  });
}

const PROTECTED_USER_DOC_KEYS = new Set([
  'uid',
  'phone',
  'email',
  'workEmail',
  'whatsappNumber',
  'isVerified',
  'isPremium',
  'workEmailVerified',
  'verificationLevel',
  'verificationDetails',
  'premiumSince',
  'isAadhaarVerified',
  'isWorkIdVerified',
  'isStudentIdVerified',
  'connectsUsed',
  'connectsLimit',
  'status',
  'createdAt',
]);

/**
 * Persist owner/seeker profile & matching preference updates to `users/{uid}`.
 * Recovers via `setDoc` when an authenticated account is missing its initial user doc,
 * and fills a safe display name before flipping `onboardingComplete` to `true`.
 */
export async function updateUserProfileBackend(profileData: Record<string, any>): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to save changes.');

  const userRef = doc(db, 'users', user.uid);
  const incomingName = typeof profileData?.name === 'string' ? profileData.name.trim() : '';
  const fallbackName =
    incomingName || user.displayName?.trim() || user.email?.split('@')[0] || 'NestMate Member';

  let docExists: boolean | null = null;
  try {
    const snap = await getDoc(userRef);
    docExists = snap.exists();

    if (!docExists) {
      const safeProfileData = Object.fromEntries(
        Object.entries(profileData || {}).filter(([key]) => !PROTECTED_USER_DOC_KEYS.has(key))
      );
      await setDoc(userRef, {
        uid: user.uid,
        phone: '',
        email: '',
        workEmail: '',
        role: null,
        city: '',
        localities: [],
        budget: 0,
        moveInDate: '',
        profession: '',
        company: '',
        bio: '',
        age: 0,
        gender: '',
        avatar: user.photoURL || '',
        quizAnswers: {},
        onboardingComplete: false,
        isPremium: false,
        connectsUsed: 0,
        connectsLimit: 5,
        verificationLevel: 0,
        isVerified: false,
        workEmailVerified: false,
        savedProfileIds: [],
        savedRoomIds: [],
        skippedUserIds: [],
        blockedUserIds: [],
        status: 'active',
        ...safeProfileData,
        name: fallbackName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const existingName = typeof snap.data()?.name === 'string' ? snap.data()!.name.trim() : '';
    const payload: Record<string, any> = {
      ...profileData,
      updatedAt: serverTimestamp(),
    };
    if (
      payload.housingPreferences &&
      (payload.housingPreferences.budgetMax || payload.housingPreferences.preferredCities?.length || payload.housingPreferences.activeIntents?.length) &&
      payload.roommateDiscoveryEnabled === undefined
    ) {
      payload.roommateDiscoveryEnabled = true;
    }
    if (payload.onboardingComplete === true && !incomingName && !existingName) {
      payload.name = fallbackName;
    }

    await updateDoc(userRef, payload);
  } catch (err: any) {
    console.error('updateUserProfileBackend failed:', {
      code: err?.code,
      message: err?.message,
      docExists,
      payloadKeys: Object.keys(profileData || {}),
    });
    throw err;
  }
}

export async function uploadProfileAvatarBackend(file: File): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to update avatar');

  const compressed = await compressImage(file, 800, 800, 0.85);
  const storageRef = ref(storage, `profiles/${user.uid}/avatar_${Date.now()}.jpg`);
  const snap = await uploadBytesResumable(storageRef, compressed);
  const url = await getDownloadURL(snap.ref);

  // Upload is staged. Only the existing profile form Save publishes the URL.
  return url;
}

/**
 * Manual KYC Document Verification Submissions & Admin Moderation
 */
export async function submitManualKycBackend(
  file: File,
  documentType: string,
  declaredName: string,
  consentGiven: boolean
): Promise<{ success: boolean; url: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to submit verification documents');
  if (!consentGiven) throw new Error('Explicit consent required for identity verification review');

  if (!declaredName.trim()) throw new Error('Enter the name shown on your document.');
  const normalizedDocType = String(documentType || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!['masked_aadhaar', 'passport', 'voter_id', 'driving_license'].includes(normalizedDocType)) {
    throw new Error('Choose a supported identity document type.');
  }
  if (file.size === 0) throw new Error('The selected document is empty.');
  // Validate file type (JPEG, PNG, WebP, PDF)
  const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  if (!validTypes.includes(file.type)) {
    throw new Error('Invalid file type. Only JPEG, PNG, WebP, or PDF documents are permitted.');
  }

  // Validate file size: 5MB maximum limit for MVP
  const MAX_SIZE = 5 * 1024 * 1024;
  if (file.size > MAX_SIZE) {
    throw new Error('File size exceeds the 5MB limit. Please upload a smaller document.');
  }

  const verificationRef = doc(db, 'verifications', user.uid);
  const previousSubmission = await getDoc(verificationRef);
  const previous = previousSubmission.exists() ? previousSubmission.data() : null;
  if (previous && !['REJECTED', 'RESUBMISSION_REQUIRED'].includes(previous.status)) {
    throw new Error('Your identity submission is already awaiting review or approved.');
  }
  // Sanitize file extension
  const ext = file.name.split('.').pop()?.toLowerCase() || (file.type === 'application/pdf' ? 'pdf' : 'jpg');
  const cleanExt = ['jpg', 'jpeg', 'png', 'webp', 'pdf'].includes(ext) ? ext : 'jpg';
  const filename = `${Date.now()}_id_document.${cleanExt}`;

  // Upload to private verificationDocs storage path (gated to owner & admin)
  const storageRef = ref(storage, `verificationDocs/${user.uid}/${filename}`);
  await uploadBytesResumable(storageRef, file, { contentType: file.type });
  const documentPath = storageRef.fullPath;

  const submissionData = {
    userId: user.uid,
    userEmail: user.email || '',
    userName: user.displayName || declaredName || 'NestMate Member',
    declaredName: declaredName.trim(),
    documentType: normalizedDocType, // 'masked_aadhaar' | 'passport' | 'voter_id' | 'driving_license'
    documentPath,
    documentUrl: deleteField(),
    consentGiven: true,
    consentTimestamp: serverTimestamp(),
    status: 'PENDING',
    submittedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    resubmissionCount: previous ? Number(previous.resubmissionCount || 0) + 1 : 0,
    reviewedBy: deleteField(), reviewedAt: deleteField(), reviewNote: deleteField(),
    auditTrail: arrayUnion(
      {
        status: 'PENDING',
        timestamp: new Date().toISOString(),
        actorId: user.uid,
        note: 'Document uploaded and submitted for manual admin review',
      },
    ),
  };

  const batch = writeBatch(db);
  batch.set(verificationRef, submissionData, { merge: true });
  batch.set(doc(db, 'ownerVerifications', user.uid), {
      userId: user.uid,
      status: 'SUBMITTED',
      documentType: documentType.toLowerCase().replace(/\s+/g, '_'),
      documentPath,
      documentUrl: deleteField(),
      declaredName: declaredName.trim(),
      submittedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      reviewedBy: deleteField(), reviewedAt: deleteField(), reviewNote: deleteField(),
      resubmissionCount: submissionData.resubmissionCount,
    }, { merge: true });
  await batch.commit();

  return { success: true, url: '' };
}

export async function fetchUserKycStatusBackend(userId: string): Promise<any> {
  try {
    const snap = await getDoc(doc(db, 'verifications', userId));
    if (snap.exists()) return { id: snap.id, ...snap.data() };
    const snap2 = await getDoc(doc(db, 'ownerVerifications', userId));
    if (snap2.exists()) return { id: snap2.id, ...snap2.data() };
    return null;
  } catch {
    return null;
  }
}

/** Fetch private bytes with the current Firebase session; never issue a token URL. */
export async function getVerificationDocumentBlobBackend(documentPath: string): Promise<Blob> {
  if (!auth.currentUser) throw new Error('Sign in required to review verification documents.');
  if (typeof documentPath !== 'string' || !/^verificationDocs\/[^/]+\/[^/]+$/.test(documentPath)) {
    throw new Error('This submission has no supported private document path.');
  }
  const document = await getBlob(ref(storage, documentPath), 5 * 1024 * 1024);
  const rawType = (document.type || '').split(';')[0].trim().toLowerCase();

  const ext = documentPath.split('.').pop()?.toLowerCase();
  const extToMime: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    pdf: 'application/pdf',
  };

  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];

  let resolvedType = '';
  if (allowedMimes.includes(rawType)) {
    resolvedType = rawType === 'image/jpg' ? 'image/jpeg' : rawType;
  } else if (!rawType || rawType === 'application/octet-stream') {
    if (ext && extToMime[ext]) {
      resolvedType = extToMime[ext];
    }
  }

  if (!resolvedType) {
    throw new Error('Unsupported identity document format. Request a JPG, PNG, WebP or PDF resubmission.');
  }

  return resolvedType === document.type ? document : new Blob([document], { type: resolvedType });
}

export function subscribeUserKycStatus(
  userId: string,
  onUpdate: (data: any) => void
): () => void {
  try {
    return onSnapshot(
      doc(db, 'verifications', userId),
      (snap) => {
        if (snap.exists()) {
          onUpdate({ id: snap.id, ...snap.data() });
        } else {
          onUpdate(null);
        }
      },
      () => onUpdate(null)
    );
  } catch {
    return () => {};
  }
}

async function reviewVerificationBackend(userId: string, adminEmail: string, approved: boolean, note: string, expectedDocumentPath?: string): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Sign in required to review verification.');
  if (!expectedDocumentPath) throw new Error('Open the current private submission before deciding it.');
  const listings = await getDocs(query(collection(db, 'listings'), where('ownerId', '==', userId), limit(498)));
  if (listings.docs.length > 497) throw new Error('This account requires server-side verification review. No changes were saved.');
  await runTransaction(db, async tx => {
    const verificationRef = doc(db, 'verifications', userId), current = await tx.get(verificationRef);
    if (!current.exists() || current.data().documentPath !== expectedDocumentPath || String(current.data().status).toLowerCase() !== 'pending') throw new Error('This submission changed or was already reviewed. Reopen and inspect the current version.');
    const status = approved ? 'APPROVED' : 'REJECTED';
    const review = { status, reviewedBy: actor.email || adminEmail, reviewedAt: serverTimestamp(), reviewNote: note, updatedAt: serverTimestamp() };
    tx.set(verificationRef, { ...review, auditTrail: arrayUnion({ status, timestamp: new Date().toISOString(), actorId: actor.uid, note, documentPath: expectedDocumentPath }) }, { merge: true });
    tx.set(doc(db, 'ownerVerifications', userId), review, { merge: true });
    tx.update(doc(db, 'users', userId), { isVerified: approved, verificationLevel: approved ? 2 : 0, isAadhaarVerified: false, verifiedAt: approved ? serverTimestamp() : deleteField(), updatedAt: serverTimestamp() });
    for (const listing of listings.docs) {
      tx.update(listing.ref, { ownerVerified: approved, isOwnerVerified: approved, updatedAt: serverTimestamp() });
    }
    tx.set(doc(db, 'notifications', userId + '_identity_' + expectedDocumentPath.split('/').pop() + '_' + status), { userId, actorId: actor.uid, type: 'verification', title: approved ? 'Identity review approved' : 'Identity review rejected', description: note, read: false, createdAt: serverTimestamp() });
  });
}
export async function adminApproveVerificationBackend(userId: string, adminEmail: string, note?: string, expectedDocumentPath?: string): Promise<void> {
  await reviewVerificationBackend(userId, adminEmail, true, note || 'Approved by safety admin', expectedDocumentPath);
}
export async function adminRejectVerificationBackend(userId: string, adminEmail: string, reason: string, expectedDocumentPath?: string): Promise<void> {
  if (!reason.trim()) throw new Error('Enter the reason for rejection.');
  await reviewVerificationBackend(userId, adminEmail, false, reason.trim(), expectedDocumentPath);
}

// Deprecated backward-compatible stub
export async function verifyUserGovernmentIdBackend(): Promise<void> {
  throw new Error('Identity verification requires manual administrator review.');
}

export async function submitReportBackend(targetType: string, targetId: string, reason: string, details: string): Promise<string> {
  const user = auth.currentUser;
  const reportData = {
    targetType,
    targetId,
    reportedBy: user ? user.uid : 'anonymous',
    reason,
    details: details || '',
    status: 'pending',
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(collection(db, 'reports'), reportData);
  return docRef.id;
}

export async function blockUserBackend(targetUserId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to save changes.');

  if (!targetUserId || targetUserId === user.uid) throw new Error('Choose another member.');
  const histories = await Promise.all([
    getDocs(query(collection(db, 'connections'), where('fromUserId', '==', user.uid), where('toUserId', '==', targetUserId))),
    getDocs(query(collection(db, 'connections'), where('fromUserId', '==', targetUserId), where('toUserId', '==', user.uid))),
  ]);
  const active = histories.flatMap(s => s.docs).filter(d => ['accepted', 'pending'].includes(d.data().status));
  // A block is safe even for large legacy portfolios. Never partially revoke
  // consent and then report success or silently restore it on unblock.
  if (active.length > 450) throw new Error('This relationship needs staff assistance to revoke its legacy permissions.');
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', user.uid), 'blockedUserIds', arrayUnion(targetUserId),
    new FieldPath('communicationRevokedAt', targetUserId), serverTimestamp(),
    'lastBlockTarget', targetUserId, 'updatedAt', serverTimestamp());
  for (const connection of active) batch.update(connection.ref, {
    status: connection.data().status === 'accepted' ? 'disconnected' : 'superseded', updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function unblockUserBackend(targetUserId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to save changes.');

  const userRef = doc(db, 'users', user.uid);
  await updateDoc(userRef, {
    blockedUserIds: arrayRemove(targetUserId),
    lastBlockTarget: targetUserId,
    updatedAt: serverTimestamp(),
  });
}

export async function markNotificationReadBackend(notificationId: string): Promise<void> {
  const ref = doc(db, 'notifications', notificationId);
  await updateDoc(ref, { read: true });
}

export async function markAllNotificationsReadBackend(userId: string): Promise<void> {
  const q = query(collection(db, 'notifications'), where('userId', '==', userId), where('read', '==', false));
  const snap = await getDocs(q);
  const promises = snap.docs.map((d) => updateDoc(d.ref, { read: true }));
  await Promise.all(promises);
}

/**
 * Admin portal queries and actions
 */
export async function fetchAdminDataBackend(): Promise<{ users: any[]; listings: any[]; reports: any[]; verifications: any[] }> {
  try {
    const [userSnap, listSnap, repSnap, verSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(50))),
      getDocs(query(collection(db, 'listings'), limit(50))),
      getDocs(query(collection(db, 'reports'), limit(50))),
      getDocs(query(collection(db, 'verifications'), limit(50))),
    ]);

    const users = userSnap.docs.map((d) => ({ ...d.data(), uid: d.id }));
    const listings = listSnap.docs.map((d) => ({ ...d.data(), id: d.id }));
    const reports = repSnap.docs.map((d) => ({ ...d.data(), id: d.id }));
    const verifications = verSnap.docs.map((d) => ({ ...d.data(), id: d.id }));

    return { users, listings, reports, verifications };
  } catch (err) {
    console.warn('Admin fetch data note:', err);
    throw err;
  }
}

export async function adminVerifyListingBackend(listingId: string, isVerified: boolean): Promise<void> {
  const ref = doc(db, 'listings', listingId);
  await updateDoc(ref, { ownerVerified: isVerified, isOwnerVerified: isVerified, updatedAt: serverTimestamp() });
}

export async function adminUpdateUserStatusBackend(userId: string, status: string): Promise<void> {
  const ref = doc(db, 'users', userId);
  await updateDoc(ref, { status, updatedAt: serverTimestamp() });
}

export async function adminResolveReportBackend(reportId: string, action: string, outcome?: string): Promise<void> {
  const ref = doc(db, 'reports', reportId);
  await updateDoc(ref, { status: action, ...(outcome ? { outcome } : {}), resolvedAt: serverTimestamp() });
}

async function hasFirebaseFunctions(): Promise<boolean> {
  const fb = (await import('./firebase')) as Record<string, unknown>;
  return Boolean(fb && Object.keys(fb).includes('functions') && fb.functions);
}

const submittedApplicationRooms = new Map<string, { applicationId: string; roomId: string; unlocked: boolean; inboxBox: string }>();

export function getSubmittedApplicationRoom(applicationId: string) {
  return submittedApplicationRooms.get(applicationId) || null;
}

export async function submitApplicationChatBackend(
  listingId: string,
  answers: Record<string, string> = {},
  options?: { note?: string; moveIn?: string }
): Promise<{ applicationId: string; roomId: string; status: string; unlocked: boolean; inboxBox: string; alreadyExists?: boolean }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to apply.');
  if (!listingId) throw new Error('Listing unavailable.');
  const res = await submitRoomApplicationCallable({
    listingId,
    answers,
    note: options?.note || '',
    moveIn: options?.moveIn || '',
  });
  if (res?.applicationId && res?.roomId) {
    submittedApplicationRooms.set(res.applicationId, {
      applicationId: res.applicationId,
      roomId: res.roomId,
      unlocked: Boolean(res.unlocked),
      inboxBox: res.inboxBox || (res.unlocked ? 'chats' : 'requests'),
    });
  }
  return res;
}

export async function decideApplicationChatBackend(
  applicationId: string,
  next: ApplicationStatus,
  reason = ''
): Promise<{ applicationId: string; roomId: string; status: string; unlocked: boolean; inboxBox: string; alreadyInState?: boolean }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const res = await decideRoomApplicationCallable({ applicationId, nextStatus: next, reason });
  if (res?.applicationId && res?.roomId) {
    submittedApplicationRooms.set(res.applicationId, {
      applicationId: res.applicationId,
      roomId: res.roomId,
      unlocked: Boolean(res.unlocked),
      inboxBox: res.inboxBox || (res.unlocked ? 'chats' : 'requests'),
    });
  }
  return res;
}

export async function submitApplicationBackend(listingId: string, answers: Record<string, string> = {}, options?: { note?: string; moveIn?: string }): Promise<string> {
  if (await hasFirebaseFunctions()) {
    const res = await submitApplicationChatBackend(listingId, answers, options);
    return res.applicationId;
  }
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to apply.');
  if (!listingId) throw new Error('Listing unavailable.');
  const placeSnapshot = gatewayDocument((await readDiscovery({action:'place',id:listingId})).record);
  if (!placeSnapshot.exists() || !placeSnapshot.data()?.ownerId) throw new Error('Listing unavailable.');
  const context = await getInteractionContext(placeSnapshot.data().ownerId, listingId);
  const application = doc(collection(db, 'applications'));
  const lockRef = doc(db, 'applicationLocks', listingId + '___' + user.uid);
  return runTransaction(db, async tx => {
    const listing = placeSnapshot;
    const [applicant, lock] = await Promise.all([tx.get(doc(db, 'users', user.uid)), tx.get(lockRef)]);
    if (!listing.exists()) throw new Error('Listing unavailable.');
    const place = listing.data();
    const owner = { exists: () => true, data: () => interactionPeer(context, user.uid) };
    const old = lock.exists() ? await tx.get(doc(db, 'applications', lock.data().applicationId)) : null;
    if (place.ownerId === user.uid || place.status !== 'active' || place.isDeleted === true || !owner.exists() || !applicant.exists() || (applicant.data().status || 'active') !== 'active' || (owner.data().status || 'active') !== 'active' || pairIsBlocked(applicant.data(), owner.data(), user.uid, place.ownerId)) throw new Error('This listing cannot receive your application.');
    if (old?.exists() && ['pending', 'shortlisted', 'selected'].includes(old.data().status)) return old.id;
    const questions: string[] = place.screeningQuestions || [];
    const submittedAnswers = Object.fromEntries(questions.map(q => [q, String(answers[q] || '').trim()]));
    if (questions.some(q => !submittedAnswers[q] || submittedAnswers[q].length > 2000)) throw new Error('Answer every screening question (up to 2000 characters each).');
    const cleanNote = String(options?.note || '').trim().slice(0, 2000);
    const cleanMoveIn = String(options?.moveIn || '').trim().slice(0, 64);
    const canonicalMatch = calculateCanonicalRoomCompatibility(applicant.data(), { ...place, id: listingId }, owner.data());
    tx.set(application, {
      listingId,
      applicantId: user.uid,
      ownerId: place.ownerId,
      status: 'pending',
      listingVersion: place.updatedAt || place.createdAt || null,
      screeningAnswers: submittedAnswers,
      matchScore: canonicalMatch.score,
      matchReasons: canonicalMatch.reasons.slice(0, 4),
      ...(cleanNote ? { note: cleanNote } : {}),
      ...(cleanMoveIn ? { moveIn: cleanMoveIn } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    tx.set(lockRef, { listingId, applicantId: user.uid, applicationId: application.id });
    const applicantLabel = String(applicant.data().name || user.displayName || 'A member').trim();
    const noteSnippet = cleanNote ? (cleanNote.length > 140 ? cleanNote.slice(0, 137) + '...' : cleanNote) : '';
    const notifDesc = [cleanMoveIn ? 'Move-in: ' + cleanMoveIn : '', noteSnippet].filter(Boolean).join(' · ')
      || `${applicantLabel} applied to ${place.title || 'your listing'}.`;
    tx.set(doc(db, 'notifications', application.id + '_pending'), { userId: place.ownerId, actorId: user.uid, type: 'application', title: 'Application received', description: notifDesc.slice(0, 500), applicationId: application.id, listingId, read: false, createdAt: serverTimestamp() });
    return application.id;
  });
}

export function subscribeUserApplications(applicantId: string, onUpdate: (items: any[]) => void): () => void {
  let disposed = false, generation = 0;
  const placeCache = new Map<string, any>();
  const q = query(collection(db, 'applications'), where('applicantId', '==', applicantId));
  const unsub = onSnapshot(q, async snap => {
    try {
      const version = ++generation;
      const items = await Promise.all(snap.docs.map(async d => {
        const data = d.data();
        let listing = data.listingId ? placeCache.get(data.listingId) : null;
        if (!listing && data.listingId) {
          try {
            const placeSnap = gatewayDocument((await readDiscovery({ action: 'place', id: data.listingId })).record);
            if (placeSnap.exists()) {
              const p = placeSnap.data();
              listing = {
                title: p.title || 'Room Listing',
                loc: p.locality || p.city || '',
                rent: listingRent(p) ?? 0,
                photo: p.images?.[0] || '',
                ownerId: p.ownerId || data.ownerId || '',
                ownerName: p.ownerName || 'Host',
                ownerAvatar: p.ownerAvatar || p.ownerPhoto || '',
                ownerVerified: p.isOwnerVerified === true,
                viewerCompatibility: p.viewerCompatibility || null,
              };
            }
          } catch {
            listing = null;
          }
          placeCache.set(data.listingId, listing || {
            title: 'Room Listing',
            loc: '',
            rent: 0,
            photo: '',
            ownerId: data.ownerId || '',
            ownerName: 'Host',
            ownerAvatar: '',
            ownerVerified: false,
          });
          listing = placeCache.get(data.listingId);
        }
        const createdMs = data.createdAt?.toMillis?.() || (data.createdAt?.seconds ? data.createdAt.seconds * 1000 : 0);
        const updatedMs = data.updatedAt?.toMillis?.() || (data.updatedAt?.seconds ? data.updatedAt.seconds * 1000 : createdMs);
        const dateLabel = createdMs ? new Date(createdMs).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }) : 'Recently';
        return {
          id: d.id,
          listingId: data.listingId || '',
          ownerId: data.ownerId || listing?.ownerId || '',
          hostUid: data.ownerId || listing?.ownerId || '',
          ownerName: listing?.ownerName || 'Host',
          hostName: listing?.ownerName || 'Host',
          ownerAvatar: listing?.ownerAvatar || '',
          ownerVerified: !!listing?.ownerVerified,
          listingTitle: listing?.title || 'Room Listing',
          listingLocality: listing?.loc || '',
          listingLoc: listing?.loc || '',
          listingRent: listing?.rent || 0,
          listingPhoto: listing?.photo || '',
          status: data.status || 'pending',
          roomId: data.roomId || (applicantId && (data.ownerId || listing?.ownerId) ? deterministicChatRoomId(applicantId, data.ownerId || listing?.ownerId) : ''),
          decisionReason: typeof data.decisionReason === 'string' ? data.decisionReason : '',
          moveIn: typeof data.moveIn === 'string' ? data.moveIn : '',
          note: typeof data.note === 'string' ? data.note : '',
          screeningAnswers: data.screeningAnswers || {},
          matchScore: typeof listing?.viewerCompatibility?.score === 'number'
            ? listing.viewerCompatibility.score
            : (typeof data.matchScore === 'number' && Number.isFinite(data.matchScore) ? data.matchScore : undefined),
          matchReasons: Array.isArray(listing?.viewerCompatibility?.reasons)
            ? listing.viewerCompatibility.reasons
            : (Array.isArray(data.matchReasons) ? data.matchReasons : []),
          updatedAtMs: updatedMs,
          appliedAt: dateLabel,
          createdAt: dateLabel,
        };
      }));
      items.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      if (!disposed && version === generation) onUpdate(items);
    } catch {
      // keep existing state on transient error
    }
  }, () => {});
  return () => {
    disposed = true;
    unsub();
  };
}

export async function updateApplicationStatusBackend(applicationId: string, next: ApplicationStatus, reason = ''): Promise<void> {
  if (await hasFirebaseFunctions()) {
    await decideApplicationChatBackend(applicationId, next, reason);
    return;
  }
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  await runTransaction(db, async tx => {
    const application = doc(db, 'applications', applicationId), snap = await tx.get(application);
    if (!snap.exists()) throw new Error('Application not found.');
    const a = snap.data(), owner = a.ownerId === user.uid;
    if (!owner && a.applicantId !== user.uid) throw new Error('Not authorized.');
    assertApplicationTransition(a.status, next, owner);
    if (a.status === next) return;
    tx.update(application, { status: next, updatedAt: serverTimestamp() });
    const notificationTitles: Record<ApplicationStatus, string> = {
      pending: 'Application received',
      shortlisted: 'Application shortlisted',
      selected: 'Application selected',
      rejected: 'Application declined',
      withdrawn: 'Application withdrawn',
      declined_by_applicant: 'Selection offer declined',
    };
    const notificationDescriptions: Record<ApplicationStatus, string> = {
      pending: 'A member applied to your listing.',
      shortlisted: 'Your application has been shortlisted by the host.',
      selected: 'You have been selected for this listing.',
      rejected: 'The host has declined this application.',
      withdrawn: 'The applicant has withdrawn their application.',
      declined_by_applicant: 'The applicant has declined the selection offer.',
    };
    tx.set(doc(db, 'notifications', applicationId + '_' + next), {
      userId: owner ? a.applicantId : a.ownerId,
      actorId: user.uid,
      type: 'application',
      title: notificationTitles[next] || 'Application updated',
      description: notificationDescriptions[next] || applicationLabels[next],
      applicationId,
      listingId: a.listingId,
      read: false,
      createdAt: serverTimestamp(),
    });
  });
}

export async function disconnectConnectionBackend(connectionId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  await runTransaction(db, async tx => {
    const ref = doc(db, 'connections', connectionId), snap = await tx.get(ref);
    if (!snap.exists() || ![snap.data().fromUserId, snap.data().toUserId].includes(user.uid)) throw new Error('Not authorized.');
    if (snap.data().status === 'disconnected') return;
    if (snap.data().status !== 'accepted') throw new Error('This connection is no longer accepted.');
    const connection = snap.data();
    tx.update(ref, { status: 'disconnected', updatedAt: serverTimestamp() });
    if (!connection.listingId) {
      const peer = connection.fromUserId === user.uid ? connection.toUserId : connection.fromUserId;
      // Revoke every older person-consent alias, including legacy duplicates.
      // Listing-specific permission has an independent scope and stays valid.
      tx.update(doc(db, 'users', user.uid),
        new FieldPath('personCommunicationRevokedAt', peer), serverTimestamp(),
        'lastDisconnectTarget', peer, 'updatedAt', serverTimestamp());
      tx.set(doc(db, 'notifications', connectionId + '_disconnected'), {
        userId: peer,
        actorId: user.uid,
        type: 'connect',
        title: 'Connection disconnected',
        description: 'A member disconnected your roommate connection.',
        connectionId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    // History and any separately authorized listing conversation are preserved.
  });
}

export async function fetchPersonByIdBackend(uid: string): Promise<RoommateItem> {
  if (!auth.currentUser) throw new Error('Sign in to view this profile.');
  const snap = uid === auth.currentUser.uid ? await getDoc(doc(db, 'users', uid)) : gatewayDocument((await readDiscovery({action:'person',id:uid})).record);
  if (!snap.exists()) throw new Error('Profile unavailable.');
  return mapFirestoreUser(snap);
}

export async function fetchOwnApplicationBackend(listingId: string): Promise<any | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const lock = await getDoc(doc(db, 'applicationLocks', listingId + '___' + user.uid));
  if (!lock.exists()) return null;
  const application = await getDoc(doc(db, 'applications', lock.data().applicationId));
  return application.exists() ? { id: application.id, ...application.data() } : null;
}

export async function fetchPlaceByIdBackend(id: string, profile?: any): Promise<RoomItem | PGItem> {
  let snap;
  try { snap = gatewayDocument((await readDiscovery({action:'place',id})).record); }
  catch (error) {
    if (!auth.currentUser) throw error;
    snap = await getDoc(doc(db, 'listings', id));
    if (!snap.exists() || snap.data().ownerId !== auth.currentUser.uid) throw error;
  }
  return /pg|coliving|hostel/i.test(snap.data().flatType || '') ? mapFirestorePG(snap, profile) : mapFirestoreListing(snap, profile);
}

export async function loadOlderMessagesBackend(roomId: string, cursor: QueryDocumentSnapshot): Promise<{messages:any[];cursor:any;hasOlder:boolean;objectUrls:string[]}> {
  const user=auth.currentUser;
  if(!user)throw new Error('Sign in required.');
  const page=await getDocs(query(collection(db,'chatRooms',roomId,'messages'),orderBy('createdAt','desc'),startAfter(cursor),limit(50)));
  const objectUrls = new Set<string>(), imageCache = new Map<string, string>();
  const messages = await mapConcurrent([...page.docs].reverse(), 3, snap => mapLiveChatMessage(snap, user.uid, imageCache, objectUrls));
  return {messages,cursor:page.docs[page.docs.length-1]||null,hasOlder:page.docs.length===50,objectUrls:[...objectUrls]};
}
