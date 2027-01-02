import { noticeKind } from './notificationRouting';
import { managedType, pgHasMeals, pgOccupancy } from './discoveryDisplay';
import {
  gatewayPage,
  gatewayDocument,
  readDiscovery,
  getInteractionContext,
  subscribeDiscovery,
  submitRoomApplicationCallable,
  decideRoomApplicationCallable,
  sendConnectionRequestCallable,
  decideConnectionRequestCallable,
  manageListingV2,
  reviewListingV2,
  updatePreferencesV2,
  reviewPublisherIdentityV2,
} from './discoveryGateway';
import { preferenceAnswers, isCalendarDay } from './preferenceSchema';
import { listingRent, listingStatusLabel, pairIsBlocked } from './listingTruth';
import { assertApplicationTransition, applicationLabels, type ApplicationStatus } from './applicationState';
import { parseMoveInDays } from './matchEngine';
import { REPORT_REASONS, type ReportReason } from './reportValidation';
import {
  collection,
  doc,
  getDocs,
  getDoc,
  getDocFromServer,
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
  increment,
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
import { ref, uploadBytesResumable, getDownloadURL, getMetadata, getBlob } from 'firebase/storage';
import { db, auth, storage } from './firebase';
import {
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

function toCalendarDay(value: unknown, fallbackDays?: number): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (raw && isCalendarDay(raw)) return raw;
  const lower = raw.toLowerCase();
  let offset: number | undefined;
  if (!raw) {
    offset = fallbackDays;
  } else if (/^(now|immediate|today)$/.test(lower)) {
    offset = 0;
  } else if (/15\s*day|2\s*week|two\s*week/.test(lower)) {
    offset = 15;
  } else if (/month|30\s*day|flexible|later/.test(lower)) {
    offset = 30;
  } else {
    offset = fallbackDays;
  }
  if (offset === undefined) return '';
  const date = new Date(Date.now() + offset * 86400000);
  return date.toISOString().slice(0, 10);
}

function normalizeV2RoomType(rawType: unknown): string {
  const value = typeof rawType === 'string' ? rawType.trim() : '';
  if (!value) return '';
  if (value === 'Full flat' || /^entire\s*flat$/i.test(value)) return 'Entire flat';
  if (/^private\s*room$/i.test(value)) return 'Private room';
  if (/^shared\s*room$/i.test(value)) return 'Shared room';
  if (/pg|coliving|hostel/i.test(value)) {
    return 'PG / Coliving';
  }
  return value;
}

export function buildManageListingFields(listingData: any, imagesOverride?: string[]): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  if (listingData.title !== undefined) fields.title = String(listingData.title || '').trim();
  if (listingData.desc !== undefined) fields.description = String(listingData.desc || '').trim();
  if (listingData.city !== undefined) fields.city = String(listingData.city || '').trim();
  if (listingData.loc !== undefined) fields.locality = String(listingData.loc || '').trim();
  if (listingData.type !== undefined) {
    const roomType = normalizeV2RoomType(listingData.type);
    if (roomType) {
      fields.roomType = roomType;
      fields.priceUnit = roomType === 'Entire flat' ? 'property' : 'room';
    }
  }
  if (fields.roomType === 'PG / Coliving') {
    fields.priceUnit = 'bed';
    fields.flatType = managedType({flatType: listingData.pgKind}) || 'PG / Coliving';
    if (listingData.pgFood === 'Included' || listingData.pgFood === 'Not included') {
      fields.mealsIncluded = listingData.pgFood === 'Included';
    }
    fields.bedCapacity = listingData.bedCapacity ? Number(listingData.bedCapacity) : null;
  } else if (listingData.bhk !== undefined) {
    const bhk = String(listingData.bhk || '').trim();
    if (bhk) fields.flatType = bhk;
  } else if (!fields.flatType && listingData.draftId === undefined) {
    fields.flatType = 'Room';
  }
  if (listingData.furn !== undefined) fields.furnishing = String(listingData.furn || '').trim();
  if (listingData.rent !== undefined && listingData.rent !== '') {
    const rentNum = Number(listingData.rent);
    if (Number.isFinite(rentNum)) fields.monthlyRent = rentNum;
  }
  if (listingData.dep !== undefined && listingData.dep !== '') {
    const depNum = Number(listingData.dep);
    if (Number.isFinite(depNum)) fields.deposit = depNum;
  }
  if (listingData.av !== undefined) {
    fields.availableFrom = toCalendarDay(listingData.av, listingData.submitForReview ? 0 : undefined);
  }
  if (typeof listingData.isLiveInRoom === 'boolean') fields.isLiveInRoom = listingData.isLiveInRoom;
  if (listingData.gd !== undefined) fields.preferredGender = String(listingData.gd || '').trim();
  if (Array.isArray(listingData.lf)) fields.houseRules = listingData.lf;
  if (Array.isArray(listingData.inc)) fields.amenities = listingData.inc;
  if (Array.isArray(listingData.qs)) {
    fields.screeningQuestions = listingData.qs
      .map((q: any) => (typeof q === 'string' ? q : q?.question || q?.label || q?.text || '').trim())
      .filter(Boolean);
  }
  if (listingData.lk !== undefined) {
    const parsedPartners = Number.parseInt(String(listingData.lk), 10);
    if (Number.isFinite(parsedPartners) && parsedPartners > 0) {
      fields.partnersNeeded = parsedPartners;
    }
  }
  if (typeof listingData.occupancy === 'string' && ['single', 'shared'].includes(listingData.occupancy.trim().toLowerCase())) {
    fields.occupancy = listingData.occupancy.trim().toLowerCase();
  } else if (listingData.occupancy !== undefined || fields.roomType === 'PG / Coliving') {
    fields.occupancy = '';
  }
  if (listingData.isLiveInRoom === true) {
    // Only forward server-allowlisted household lifestyle values for live-in listings.
    const allowed: Record<string, string[]> = {
      diet: ['veg', 'non_veg', 'egg', 'flexible'],
      smoking: ['never', 'outside', 'regular'],
      sleep: ['early', 'late', 'flexible'],
      cleanliness: ['high', 'regular', 'relaxed'],
      guests: ['often', 'sometimes', 'rarely'],
      pets: ['none', 'has_pets', 'no_pets', 'pet_friendly'],
    };
    const rawAnswers = listingData.householdLifestyle?.answers || {};
    const cleanAnswers: Record<string, string> = {};
    for (const [k, vals] of Object.entries(allowed)) {
      const v = typeof rawAnswers[k] === 'string' ? rawAnswers[k].trim().toLowerCase() : '';
      if (v && vals.includes(v)) cleanAnswers[k] = v;
    }
    fields.householdLifestyle = { answers: cleanAnswers };
  }
  if (imagesOverride !== undefined) {
    fields.images = imagesOverride;
  } else if (Array.isArray(listingData.ph) && listingData.ph.every((item: unknown) => typeof item === 'string' && /^https?:\/\//i.test(item.trim()))) {
    fields.images = listingData.ph.map((item: string) => item.trim());
  }
  return fields;
}

function generateSafeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function normalizeListingFilterType(value: string): string {
  const s = value.toLowerCase().trim();
  if (s === 'entire flat' || s === 'full flat') return 'full flat';
  return s;
}

export function normalizeReportReason(rawReason: string): ReportReason {
  const s = String(rawReason || '').trim().toLowerCase();
  if ((REPORT_REASONS as readonly string[]).includes(s)) return s as ReportReason;
  if (s.includes('scam') || s.includes('advance payment')) return 'spam_or_scam';
  if (s.includes('fake')) return 'fake_profile';
  if (s.includes('harass')) return 'harassment';
  if (s.includes('inappropriate') || s.includes('offensive') || s.includes('misconduct')) return 'inappropriate_behavior';
  if (s.includes('spam')) return 'spam';
  return 'other';
}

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
  matchPct: number | null;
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
  matchPct: number | null;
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
  matchPct: number | null;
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
  let matchPct: number | null = null;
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
      const res = resolveCanonicalRoomCompatibility(currentUserProfile, listingSignal);
      if (res.calibrated && Number.isFinite(res.score)) matchPct = res.score;
    }
  } catch {
    matchPct = null;
  }

  const parsedMoveDays = parseMoveInDays(data.availableFrom);

  return {
    id,
    flatType,
    title: data.title || `${flatType} in ${data.locality || ''}`,
    locality: data.locality || '',
    city: data.city || '',
    rent,
    deposit,
    moveInDays: parsedMoveDays !== null ? parsedMoveDays : -1,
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
  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim() : 'Roommate';
  const initials = name
    .split(/\s+/)
    .map((w: string) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'RM';
  const exp = data.householdExpectations || {};
  const traits = data.lifestyleTraits || {};
  const lsSummary = (data.lifestyleSummary && typeof data.lifestyleSummary === 'object') ? data.lifestyleSummary : {};
  const quiz = data.quizAnswers || {};

  // Truthful data extraction: Never fabricate synthetic lifestyle defaults
  const diet = traits.diet || lsSummary.diet || exp.dietPref || quiz.diet || quiz.food_pref || (data.lifestyle && data.lifestyle.diet) || '';
  const smokeRaw = traits.smoking || lsSummary.smoke
    || (exp.smokingPolicy ? (exp.smokingPolicy === 'no_smoking' ? 'Non-smoker' : 'Smoker') : '')
    || (quiz.smoke ? (/non|never|no/i.test(String(quiz.smoke)) ? 'Non-smoker' : 'Smoker') : '')
    || (quiz.smoking ? (/never|no|non/i.test(String(quiz.smoking)) ? 'Non-smoker' : 'Smoker') : '');
  const smoking = smokeRaw;
  const sleep = traits.sleep || lsSummary.sleep || exp.quietHoursPolicy || quiz.sleep || quiz.sleep_time || (data.lifestyle && data.lifestyle.sleep) || '';
  const guests = traits.guests || lsSummary.guests
    || (exp.guestPolicy === 'guests_welcome' || /sometimes|welcome|yes|flex/i.test(String(quiz.guests || ''))
      ? 'Sometimes'
      : (/rarely|never|no/i.test(String(quiz.guests || '')) ? 'Rarely' : ''));
  const cleanRaw = String(quiz.clean || quiz.cleanliness || '').trim().toLowerCase();
  const cleanliness = traits.cleanliness || lsSummary.clean
    || (exp.cleanlinessPolicy === 'high' || cleanRaw === 'very tidy' || cleanRaw === 'very' || cleanRaw === 'high'
      ? 'Very tidy'
      : (cleanRaw === 'relaxed' ? 'Relaxed' : (cleanRaw ? 'Tidy' : '')));
  const budget = Number(data.housingPreferences?.budgetMax ?? data.budgetMax ?? data.budget ?? 0);
  const hostListingRent = Number(data.listingRent || data.residentListingRent || 0);
  const effectiveRentOrBudget = hostListingRent > 0 ? hostListingRent : (budget > 0 ? budget : 0);
  const budgetStr = effectiveRentOrBudget > 0 ? `\u20b9${effectiveRentOrBudget.toLocaleString('en-IN')}` : 'Not provided';

  const matchPct = Number.isFinite(data.compatibilityScore) ? data.compatibilityScore : null;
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
    moveInStr: data.housingPreferences?.moveInDate || data.moveInDate || data.housingPreferences?.moveInTimeline || data.availableFrom || 'Not provided',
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

function isManagedAccommodation(data: { flatType?: unknown; propertyType?: unknown; roomType?: unknown }): boolean {
  return /pg|coliving|hostel/i.test([data.roomType, data.flatType, data.propertyType].filter(Boolean).join(' '));
}

export function mapFirestorePG(docSnap: any, currentUserProfile?: any): PGItem {
  const data = (docSnap && docSnap.data) ? docSnap.data() : (docSnap || {});
  const isVerified = data.ownerVerified || data.isOwnerVerified ? 1 : 0;
  const rent = listingRent(data) ?? 0;
  let matchPct: number | null = null;
  try {
    if (currentUserProfile) {
      const res = resolveCanonicalRoomCompatibility(currentUserProfile, { ...data, monthlyRent: rent, partnerShare: rent });
      if (res.calibrated && Number.isFinite(res.score)) matchPct = res.score;
    }
  } catch {
    matchPct = null;
  }
  const tag = managedType(data) || 'PG';
  return {
    id: docSnap.id || data.id,
    ownerId: data.ownerId || '',
    title: data.title || 'PG in ' + (data.locality || ''),
    locality: data.locality || '',
    city: data.city || '',
    rent,
    sharingType: pgOccupancy(data.occupancy) || data.sharingType || data.occupancy || 'Ask about sharing',
    foodAmenities: data.mealsIncluded === true ? 'Meals included' : data.mealsIncluded === false ? 'Meals not included' : data.foodAmenities || data.food || data.foodType || '',
    residentsGender: data.preferredGender || data.genderPreference || 'Not specified',
    deposit: Number(data.deposit || 0),
    availableFrom: data.availableFrom || 'Not provided',
    isVerified,
    matchPct,
    tag,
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
  filters?: { q?: string; min?: number; max?: number; move?: number; types?: string[]; propertyType?: string; pgMeals?: number; pgSharing?: string; furn?: number; ver?: number; gender?: string };
  pageSize?: number;
  cursorDoc?: any | null;
  currentUserProfile?: any;
  maxReadBudget?: number;
}): Promise<BoundedListingsResult> {
  const category = options.category || 'all';
  const targetPageSize = options.pageSize || 12;
  const maxReadBudget = options.maxReadBudget || 36;
  const currentUserProfile = options.currentUserProfile;
  const activeFilters = options.filters;
  const hasClientFilters = Boolean(
    activeFilters && (
      activeFilters.q?.trim() ||
      (activeFilters.min || 0) > 0 ||
      (activeFilters.max != null && activeFilters.max > 0 && activeFilters.max < 100000) ||
      activeFilters.ver ||
      activeFilters.furn ||
      activeFilters.types?.length ||
      activeFilters.propertyType || activeFilters.pgMeals || activeFilters.pgSharing ||
      (activeFilters.gender && activeFilters.gender !== 'Any') ||
      (activeFilters.move != null && activeFilters.move < 999)
    )
  );

  const collectedRooms: RoomItem[] = [];
  const collectedPgs: PGItem[] = [];
  const collectedAll: (RoomItem | PGItem)[] = [];

  let currentCursor: any = options.cursorDoc || null;
  let totalDocsRead = 0;
  let hasMore = true;

  try {
    while (totalDocsRead < maxReadBudget) {
      const remainingBudget = maxReadBudget - totalDocsRead;
      const batchLimit = (hasClientFilters || category !== 'all')
        ? remainingBudget
        : Math.min(targetPageSize - collectedAll.length, remainingBudget);
      const snap = await gatewayPage('places', currentCursor, batchLimit, options.city);
      totalDocsRead += snap.scanned ?? snap.docs.length;
      if (!snap.docs.length) {
        if (snap.hasMore && snap.cursor && snap.cursor !== currentCursor?.id && snap.scanned > 0) {
          currentCursor = { id: snap.cursor };
          continue;
        }
        hasMore = false;
        break;
      }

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
          const upperMax = filters.max != null && filters.max > 0 && filters.max < 100000 ? filters.max : Infinity;
          if (((filters.min || 0) > 0 || upperMax < Infinity) && (rent == null || rent < (filters.min || 0) || rent > upperMax)) continue;
          if (filters.ver && data.ownerVerified !== true && data.isOwnerVerified !== true) continue;
          if (filters.furn && !/^fully furnished$/i.test(String(data.furnishing || '').trim())) continue;
          if (filters.types?.length) {
            const wantedTypes = filters.types.map(normalizeListingFilterType);
            const listingRoomType = normalizeListingFilterType(data.roomType || '');
            if (!wantedTypes.includes(listingRoomType)) continue;
          }
          if (filters.propertyType && managedType(data).toLowerCase() !== filters.propertyType) continue;
          const gender = String(data.preferredGender || data.genderPreference || 'Any').trim();
          if (filters.gender && filters.gender !== 'Any' && gender.toLowerCase() !== 'any' && gender.toLowerCase() !== filters.gender.toLowerCase()) continue;
          if (filters.move != null && filters.move < 999) {
            const days = parseMoveInDays(data.availableFrom);
            if (days === null || days > filters.move) continue;
          }
        }
        const isPg = isManagedAccommodation(data);

        if (isPg) {
          const pgItem = mapFirestorePG(docSnap, currentUserProfile);
          if (filters?.pgMeals && !pgHasMeals(data.mealsIncluded, pgItem.foodAmenities)) continue;
          if (filters?.pgSharing && pgOccupancy(pgItem.sharingType).toLowerCase() !== filters.pgSharing) continue;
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
    const trimmedCity = (options.city || '').trim();
    const queryCity = (trimmedCity && !/^(all|all cities|all india)$/i.test(trimmedCity)) ? trimmedCity : undefined;
    while (accumulated.length < targetPageSize && totalDocsRead < maxReadBudget) {
      const batchLimit = Math.min(targetPageSize - accumulated.length, maxReadBudget - totalDocsRead);
      const snap = queryCity
        ? await gatewayPage('people', currentCursor, batchLimit, queryCity)
        : await gatewayPage('people', currentCursor, batchLimit);
      totalDocsRead += snap.scanned ?? snap.docs.length;
      if (!snap.docs.length) {
        if (snap.hasMore && snap.cursor && snap.cursor !== currentCursor?.id && snap.scanned > 0) {
          currentCursor = { id: snap.cursor };
          continue;
        }
        hasMore = false;
        break;
      }

      const SEEDED_UIDS = new Set(['user_ananya_chennai', 'user_karthik_chennai', 'user_rohit_bengaluru']);
      let consumed = 0;
      for (const docSnap of snap.docs) {
        const data = docSnap.data() as any;
        // Supplemental hosts use the listing query and have no people cursor.
        if (data.discoverySource !== 'host_listing' && accumulated.length >= targetPageSize) break;
        consumed++;
        if (data.discoverySource !== 'host_listing') {
          currentCursor = docSnap;
        }
        const uid = docSnap.id;

        if (seenUids.has(uid)) continue;
        if (SEEDED_UIDS.has(uid) || uid.startsWith('demo_') || uid.startsWith('mock_')) continue;
        if (currentUid && (uid === currentUid || data.uid === currentUid)) continue;
        if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') continue;
        if (data.status && data.status !== 'active') continue;

        const mapped = mapFirestoreUser(docSnap, currentUserProfile);

        if (mapped.resolvedIntent?.isDiscoveryEligible === true) {
          seenUids.add(uid);
          accumulated.push(mapped);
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


export function subscribeFeedChanges(uid: string | undefined, invalidate: (places: boolean) => void): () => void {
  // The route owns the initial read. Subscribe only to revision documents, never a second feed.
  const signals = [doc(db, 'discoverySignals', 'rooms_all')];
  if (uid) signals.push(doc(db, 'discoverySignals', 'people_all'), doc(db, 'privateDiscoverySignals', uid));
  let closed = false, places = false;
  let scheduled: ReturnType<typeof setTimeout> | undefined;
  const changed = (includesPlaces: boolean) => {
    if (closed) return;
    places ||= includesPlaces;
    if (scheduled !== undefined) return;
    scheduled = setTimeout(() => {
      scheduled = undefined;
      const refreshPlaces = places;
      places = false;
      if (!closed) invalidate(refreshPlaces);
    }, 150);
  };
  const stops = signals.map((signal, index) => {
    let first = true;
    return onSnapshot(signal, () => {
      if (!first) changed(index !== 1);
      first = false;
    }, () => { /* Older projects can lack these signals. Retain the fallback timer. */ });
  });
  const fallback = setInterval(() => changed(true), 600000);
  return () => {
    closed = true;
    clearInterval(fallback);
    clearTimeout(scheduled);
    stops.forEach(stop => stop());
  };
}

export function subscribeLiveListings(profileOrCb: any, maybeCb?: (rooms: RoomItem[], pgs: PGItem[], error?: unknown) => void): () => void {
  const onUpdate = typeof maybeCb === 'function' ? maybeCb : profileOrCb;
  const profile = typeof maybeCb === 'function' ? profileOrCb : undefined;
  let lastRooms: RoomItem[] = [], lastPgs: PGItem[] = [];
  return subscribeDiscovery(() => gatewayPage('places', null, 24), page => {
    const rooms: RoomItem[] = [], pgs: PGItem[] = [];
    page.docs.forEach((record: any) => { if (isManagedAccommodation(record.data())) pgs.push(mapFirestorePG(record, profile)); else rooms.push(mapFirestoreListing(record, profile)); });
    lastRooms = rooms; lastPgs = pgs;
    onUpdate(rooms, pgs);
  }, error => onUpdate(lastRooms, lastPgs, error), ['rooms_all']);
}
export function subscribeLiveRoommates(currentUid: string | undefined, profileOrCb: any, maybeCb?: (people: RoommateItem[]) => void): () => void {
  const onUpdate = typeof maybeCb === 'function' ? maybeCb : profileOrCb;
  let lastPeople: RoommateItem[] = [];
  return subscribeDiscovery(() => fetchBoundedExploreRoommates({ currentUid, currentUserProfile: typeof maybeCb === 'function' ? profileOrCb : undefined }), result => { lastPeople = result.roommates; onUpdate(lastPeople); }, () => onUpdate(lastPeople), ['people_all']);
}

async function mapConcurrent<T, U>(items: readonly T[], concurrency: number, project: (item: T) => Promise<U>): Promise<U[]> {
  const result = new Array<U>(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) { const index = next++; result[index] = await project(items[index]); }
  }));
  return result;
}

export function deterministicChatRoomId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('___');
}

const ALLOWED_CHAT_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_CHAT_FILE_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const CHAT_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
type ChatAttachment = { url: string; type: string; isImage: boolean };

export class ChatAttachments {
  readonly urls = new Set<string>();
  private readonly loads = new Map<string, Promise<ChatAttachment | null>>();
  private readonly loadedPaths = new Map<string, string>();
  private closed = false;

  load(path: string): Promise<ChatAttachment | null> {
    if (this.closed) return Promise.resolve(null);
    const cached = this.loads.get(path);
    if (cached) return cached;
    const object = ref(storage, path);
    const member = auth.currentUser;
    const request = getBlob(object, CHAT_ATTACHMENT_MAX_BYTES).then(async blob => {
      if (this.closed || !blob.size || blob.size >= CHAT_ATTACHMENT_MAX_BYTES || auth.currentUser !== member) return null;
      // Firebase slices bounded downloads, which clears Blob.type in browsers.
      // Use authenticated object metadata, never a type supplied by the sender.
      const metadata = blob.type ? undefined : await getMetadata(object);
      if (metadata && metadata.size !== blob.size) return null;
      const type = (metadata?.contentType || blob.type).split(';')[0].trim().toLowerCase();
      const isImage = ALLOWED_CHAT_IMAGE_TYPES.has(type);
      if (this.closed || auth.currentUser !== member || (!isImage && !ALLOWED_CHAT_FILE_TYPES.has(type))) return null;
      const url = URL.createObjectURL(blob.type === type ? blob : blob.slice(0, blob.size, type));
      this.urls.add(url);
      this.loadedPaths.set(path, url);
      return { url, type, isImage };
    }).catch(() => null).then(result => {
      if (!result) this.loads.delete(path);
      return result;
    });
    this.loads.set(path, request);
    return request;
  }

  /** Revoke any cached object URLs whose storage path is no longer active. */
  retainPaths(activePaths: Set<string>) {
    for (const [path, url] of this.loadedPaths.entries()) {
      if (!activePaths.has(path)) {
        URL.revokeObjectURL(url);
        this.urls.delete(url);
        this.loadedPaths.delete(path);
        this.loads.delete(path);
      }
    }
  }

  /** Revoke any cached object URLs no longer referenced by retained thread messages. */
  retainUrls(activeUrls: Set<string>) {
    for (const [path, url] of this.loadedPaths.entries()) {
      if (!activeUrls.has(url)) {
        URL.revokeObjectURL(url);
        this.urls.delete(url);
        this.loadedPaths.delete(path);
        this.loads.delete(path);
      }
    }
    for (const url of Array.from(this.urls)) {
      if (!activeUrls.has(url)) {
        URL.revokeObjectURL(url);
        this.urls.delete(url);
      }
    }
  }

  close() {
    this.closed = true;
    this.loads.clear();
    this.loadedPaths.clear();
    this.urls.forEach(url => URL.revokeObjectURL(url));
    this.urls.clear();
  }
}

async function mapLiveChatMessage(
  docSnap: any,
  userId: string,
  attachments: ChatAttachments
): Promise<any[]> {
  const md = docSnap.data() || {};
  const isSystem = md.kind === 'system_event' || md.senderId === 'system';
  const isMe = !isSystem && md.senderId === userId;
  const date = md.createdAt?.toDate?.();
  const dateStr = date ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now';
  const day = date ? (date.toDateString() === new Date().toDateString() ? 'Today' : date.toLocaleDateString()) : 'Sending';
  let image = md.imageUrl || '';
  let kind = md.kind || 'text';
  let payload = md.payload || null;
  if (kind === 'file' && payload) {
    payload = { ...payload };
    delete payload.fileUrl;
  }
  if (md.imagePath) {
    const loaded = await attachments.load(md.imagePath);
    if (loaded?.isImage) image = loaded.url;
    else if (loaded) {
      kind = 'file';
      payload = { ...(payload || {}), fileUrl: loaded.url, fileType: loaded.type, fileName: payload?.fileName || md.content || 'Attachment' };
    } else image = '';
  }
  const hasResolvedAttachment = Boolean(image || (payload && payload.fileUrl));
  const who = isSystem ? 'sys' : isMe ? 'me' : 't';
  return [
    who,
    md.content || md.text || (md.imagePath && !hasResolvedAttachment ? 'Attachment unavailable' : ''),
    image,
    day,
    dateStr,
    docSnap.id,
    md.createdAt?.toMillis?.() || 0,
    kind,
    payload,
  ];
}

export function subscribeActiveChatMessages(
  roomId: string,
  userId: string,
  onUpdate: (result: { messages: any[]; historyCursor: any; hasOlder: boolean }) => void,
  onError: (error: unknown) => void = () => { },
  attachmentScope?: ChatAttachments
): () => void {
  let disposed = false;
  let generation = 0;
  const attachments = attachmentScope ?? new ChatAttachments();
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
            mapLiveChatMessage(m, userId, attachments)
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
      if (!attachmentScope) attachments.close();
    };
  } catch (err) {
    onError(err);
    return () => { };
  }
}

export function subscribeLiveUserChats(
  userId: string,
  onUpdate: (chats: any[]) => void,
  onError: (error: unknown) => void = () => { },
  attachmentScope?: ChatAttachments,
  historyMode: 'eager' | 'active-only' = 'eager'
): () => void {
  let disposed = false;
  let generation = 0;
  const attachments = attachmentScope ?? new ChatAttachments();
  const roomCache = new Map<string, { fingerprint: string; room: any }>();
  const roomMessagesCache = new Map<string, { sig: string; msgs: any[]; historyCursor: any; hasOlder: boolean }>();
  const contextCache = new Map<string, { value: any; at: number }>();
  const compatCache = new Map<string, { score: number | null; reasons: string[]; breakdown: any; applicantBudget: number }>();
  try {
    const q = query(
      collection(db, 'chatRooms'),
      where('participants', 'array-contains', userId)
    );

    const unsubscribe = onSnapshot(
      q,
      async (snap) => {
        const snapshotGeneration = ++generation;
        // Drop history and access decisions for conversations removed from the query.
        const currentIds = new Set(snap.docs.map(d => d.id));
        for (const id of roomCache.keys()) {
          if (!currentIds.has(id)) {
            roomCache.delete(id);
            roomMessagesCache.delete(id);
          }
        }
        const rooms = await mapConcurrent(snap.docs, 4, async docSnap => {
          if (disposed || snapshotGeneration !== generation) return null;
          const data = docSnap.data();
          const otherUserId = (data.participants || []).find((p: string) => p !== userId) || '';
          const peerDeleted = Array.isArray(data.deletedParticipants) && data.deletedParticipants.includes(otherUserId);
          const contextListingId = data.listingSnapshot?.id || data.listingId || data.contextListingId || (Array.isArray(data.listingContexts) ? data.listingContexts[0] : '') || '';
          const fingerprint = JSON.stringify([
            docSnap.id,
            otherUserId,
            peerDeleted,
            contextListingId,
            data.lastMessageId || '',
            data.lastMessage || '',
            data.lastMessageAt?.toMillis?.() || 0,
            data.updatedAt?.toMillis?.() || 0,
            data.compatibilityUpdatedAt || null,
            data.latestApplicationStatus || '',
            data.unlocked === true,
            data.unreadBy?.[userId] || 0,
            data.inboxBucketByUser || null,
            data.listingContexts || null,
            data.listingSnapshot || null,
            data.latestApplicationId || null,
          ]);
          const cached = roomCache.get(docSnap.id);
          if (cached && cached.fingerprint === fingerprint) {
            return cached.room;
          }

          // Fetch other user profile for name and avatar
          let otherName = peerDeleted ? 'Deleted member' : 'Roommate';
          let otherAvatar = '';
          let otherVerified = false;
          let context: any = null;

          if (otherUserId && !peerDeleted) {
            const ctxKey = `${otherUserId}::${docSnap.id}::${data.unlocked === true ? '1' : '0'}`;
            try {
              const cachedCtx = contextCache.get(ctxKey);
              const freshCtx = cachedCtx && (Date.now() - cachedCtx.at < 10_000) ? cachedCtx.value : null;
              context = freshCtx || await getInteractionContext(otherUserId, undefined, docSnap.id);
              if (context && !freshCtx) contextCache.set(ctxKey, { value: context, at: Date.now() });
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
          const contextApplicantId = data.applicantId || (data.ownerId && data.ownerId !== userId ? userId : (data.ownerId === userId ? otherUserId : ''));
          if (!peerDeleted && contextListingId && (contextApplicantId || otherUserId)) {
            const compatKey = JSON.stringify([contextListingId, contextApplicantId || otherUserId, data.compatibilityUpdatedAt, data.latestApplicationId]);
            const cachedCompat = compatCache.get(compatKey);
            if (cachedCompat) {
              liveMatchScore = cachedCompat.score;
              liveMatchReasons = cachedCompat.reasons;
              liveMatchBreakdown = cachedCompat.breakdown;
              liveApplicantBudget = cachedCompat.applicantBudget;
            } else {
              try {
                const compatRes = await readDiscovery({
                  action: 'listingCompatibility',
                  listingId: contextListingId,
                  allowUnavailable: true,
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
                compatCache.set(compatKey, {
                  score: liveMatchScore,
                  reasons: liveMatchReasons,
                  breakdown: liveMatchBreakdown,
                  applicantBudget: liveApplicantBudget,
                });
              } catch {
                // Fall back cleanly if discovery endpoint isn't available yet
              }
            }
          }

          if (disposed || snapshotGeneration !== generation) return null;
          // Fetch messages subcollection only if thread message head changed (avoids N+1 reads on read-state/bucket updates)
          let msgs: any[] = [], historyCursor: any = null, hasOlder = false, historyError = false;
          const msgSig = JSON.stringify([data.lastMessageId || '', data.lastMessageAt?.toMillis?.() || 0, liveMatchScore, peerDeleted]);
          const cachedMsgs = roomMessagesCache.get(docSnap.id);
          // The active thread owns its live history. Legacy rooms without a
          // stored preview still need their message query for the inbox row.
          const historyDeferred = historyMode === 'active-only' && typeof data.lastMessage === 'string' && !!data.lastMessage;
          if (historyDeferred) {
            roomMessagesCache.delete(docSnap.id);
          } else if (cachedMsgs && cachedMsgs.sig === msgSig) {
            msgs = cachedMsgs.msgs;
            historyCursor = cachedMsgs.historyCursor;
            hasOlder = cachedMsgs.hasOlder;
          } else {
            try {
              const msgSnap = await getDocs(
                query(collection(db, 'chatRooms', docSnap.id, 'messages'), orderBy('createdAt', 'desc'), limit(50))
              );
              if (disposed || snapshotGeneration !== generation) return null;
              historyCursor = msgSnap.docs[msgSnap.docs.length - 1] || null; hasOlder = msgSnap.docs.length === 50;
              msgs = await mapConcurrent([...msgSnap.docs].reverse(), 3, m =>
                mapLiveChatMessage(m, userId, attachments)
              );
              if (contextListingId) {
                msgs = msgs.map((m) => {
                  if (m && m[7] === 'application_card' && m[8] && typeof m[8] === 'object' && (!m[8].listingId || m[8].listingId === contextListingId)) {
                    return [
                      ...m.slice(0, 8),
                      {
                        ...m[8],
                        matchScore: liveMatchScore,
                        matchReasons: liveMatchReasons,
                        ...(liveApplicantBudget > 0 ? { applicantBudget: liveApplicantBudget } : {}),
                      },
                    ];
                  }
                  return m;
                });
              }
              roomMessagesCache.set(docSnap.id, { sig: msgSig, msgs, historyCursor, hasOlder });
            } catch {
              historyError = true;
            }
          }

          const authorized = context?.active === true && context.blocked !== true && context.accepted === true;
          const roomObj = {
            authorized, historyCursor, hasOlder, historyError, historyDeferred,
            id: docSnap.id,
            p: otherUserId,
            ctx: contextListingId ? [isManagedAccommodation(data.listingSnapshot || {}) ? 'pg' : 'room', contextListingId] : ['mate'],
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
            unlocked: authorized,
            inboxBucketByUser: data.inboxBucketByUser || null,
            lastMessageText: data.lastMessage || '',
            lastMessageAtMs: data.lastMessageAt?.toMillis?.() || 0,
            raw: data,
          };
          if (!historyError) {
            roomCache.set(docSnap.id, { fingerprint, room: roomObj });
          }
          return roomObj;
        });
        if (!disposed && snapshotGeneration === generation) onUpdate(rooms.filter(Boolean));
      },
      (err) => {
        generation++;
        console.warn('Live chat subscription note:', err?.message);
        if (!disposed) onError(err);
      }
    );
    return () => { disposed = true; generation++; unsubscribe(); if (!attachmentScope) attachments.close(); };
  } catch (err) {
    onError(err);
    return () => { };
  }
}

/**
 * Realtime subscription to user notifications
 */
export function subscribeLiveNotifications(
  userId: string,
  onUpdate: (notifs: any[]) => void,
  onError: (error: unknown) => void = () => { }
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
          const created = data.createdAt?.toDate?.();
          const timeAgo = created?.toDateString() === new Date().toDateString()
            ? 'Today'
            : created?.toLocaleDateString('en-IN') || 'Date unavailable';
          return {
            id: d.id,
            ty: noticeKind(data.type),
            x: `<b>${escapeDisplayText(data.title || 'Notification')}</b>: ${escapeDisplayText(data.description || '')}`,
            t: timeAgo,
            r: data.read ? 1 : 0,
            g: timeAgo === 'Today' ? 'Today' : 'Earlier',
            fromUserId: data.fromUserId || data.actorId || '',
            roomId: data.roomId || '', listingId: data.listingId || '',
            applicationId: data.applicationId || '', inboxBox: data.inboxBox || '',
            connectionId: data.connectionId || '',
            actionUrl: data.actionUrl || '',
            raw: data,
          };
        });
        onUpdate(notifs);
      },
      (err) => {
        console.warn('Live notifications note:', err?.message);
        onError(err);
      }
    );
  } catch (err) {
    onError(err);
    return () => { };
  }
}

/**
 * Realtime subscription to owner listings
 */
export function subscribeOwnerListings(
  ownerId: string,
  onUpdate: (items: any[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  let places: any[] = [], applications: any[] = [], legacy: any[] = [], generation = 0, disposed = false;
  let placesLoaded = false;
  const personRecordCache = new Map<string, any>();
  const publish = async () => {
    if (!placesLoaded) return;
    const version = ++generation;
    try {
      const items = await Promise.all(places.map(async d => {
        const data = d.data();
        const listingId = String(d.id || '').trim();
        const isSingleOwnerListing = places.length === 1;

        // Safely match applications to this listing (only unattributed legacy records on single-listing hosts)
        const related = applications.filter(a => {
          const aListingId = String(a.listingId || a.placeId || a.roomId || '').trim();
          return aListingId === listingId || (!aListingId && isSingleOwnerListing);
        }).map(a => ({
          ...a,
          fromUserId: a.applicantId || a.fromUserId || a.userId,
          applicationId: a.id
        }));

        // Safely match legacy connections to this listing
        const old = legacy.filter(c => {
          const cListingId = String(c.listingId || c.placeId || c.contextListingId || c.roomId || '').trim();
          const legacyApplication = c.schemaVersion !== 2 &&
            (cListingId === listingId || (!cListingId && isSingleOwnerListing && Boolean(c.applicantStage)));
          return legacyApplication && !related.some(a => a.fromUserId === (c.fromUserId || c.userId || c.applicantId));
        }).map(c => ({
          ...c,
          fromUserId: c.fromUserId || c.userId || c.applicantId,
        }));

        const all = [...related, ...old].sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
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
          const entry = compatByApplicant[a.fromUserId];
          const summary = entry?.applicantSummary;
          const canonicalCompat = entry?.compatibility;
          let user: any = personRecordCache.get(a.fromUserId) || null;
          if (!user && !summary) {
            try {
              const snap = gatewayDocument((await Promise.race([
                readDiscovery({ action: 'person', id: a.fromUserId, allowUnavailable: true }),
                new Promise<any>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500))
              ])).record);
              user = snap.exists() ? mapFirestoreUser(snap) : null;
              if (user) personRecordCache.set(a.fromUserId, user);
            } catch {
              user = null;
            }
          }
          const canonicalScore = Number.isFinite(canonicalCompat?.score) ? canonicalCompat.score : null;
          if (!user && summary) {
            user = mapFirestoreUser({ id: a.fromUserId, data: () => ({ ...summary, uid: a.fromUserId, compatibilityScore: canonicalScore }) });
          } else if (user) {
            const missingBudget = !user.budgetStr || user.budgetStr === 'Flexible' || user.budgetStr === 'Not provided';
            const missingMoveIn = !user.moveInStr || user.moveInStr === 'Flexible' || user.moveInStr === 'Not provided';
            const nextBudgetStr = missingBudget && summary?.budget > 0
              ? `₹${Number(summary.budget).toLocaleString('en-IN')}`
              : user.budgetStr;
            const nextLocality = user.locality || summary?.locality || summary?.city || '';
            const nextProfession = user.profession || summary?.occupation || '';
            const nextMoveIn = (a.moveIn && missingMoveIn)
              ? a.moveIn
              : (missingMoveIn && summary?.moveInDate ? summary.moveInDate : user.moveInStr);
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
            matchReasons: Array.isArray(canonicalCompat?.reasons) ? canonicalCompat.reasons : [],
            matchBreakdown: canonicalCompat || null,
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
      if (!disposed && version === generation) onError?.(publishErr);
    }
  };
  const fail = (error: unknown) => {
    const msg = (error as any)?.message || String(error);
    if (!disposed) onError?.(error);
    if (!msg.includes('permission-denied') && !msg.includes('Missing or insufficient permissions')) {
      console.warn('Owner records note:', msg);
    }
  };
  const safetyTimer = setTimeout(() => {
    if (!placesLoaded && !disposed) onError?.(new Error('Listings did not load. Check your connection and retry.'));
  }, 6000);
  const stops = [
    onSnapshot(query(collection(db, 'listings'), where('ownerId', '==', ownerId)), snap => {
      clearTimeout(safetyTimer);
      places = snap.docs;
      placesLoaded = true;
      void publish().catch(fail);
    }, fail),
    onSnapshot(query(collection(db, 'applications'), where('ownerId', '==', ownerId)), snap => {
      applications = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      void publish().catch(fail);
    }, fail),
    onSnapshot(query(collection(db, 'connections'), where('toUserId', '==', ownerId)), snap => {
      legacy = snap.docs.map(d => ({ id: d.id, ...d.data() }));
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
  onUpdate: (connections: { accepted: any[]; received: any[]; sent: any[]; restricted: any[] }) => void,
  onError: (error: unknown) => void = () => { }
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
    let generation = 0;
    const scoreCache = new Map<string, number | null>();
    const inflightScores = new Set<string>();

    const enrichWithScores = (list: any[]) =>
      list.map((c) => {
        if (!c?.listingId) return c;
        const applicantId = c.purpose === 'room_offer' ? c.toUserId : c.fromUserId || userId;
        const cached = scoreCache.get(JSON.stringify([generation, c.listingId, applicantId, c.compatibilityUpdatedAt]));
        return { ...c, matchScore: cached ?? null };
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
        if (!c?.listingId || !['pending', 'accepted'].includes(c.status)) continue;
        const applicantId = c.purpose === 'room_offer' ? c.toUserId : c.fromUserId || userId;
        const revision = generation;
        const key = JSON.stringify([revision, c.listingId, applicantId, c.compatibilityUpdatedAt]);
        if (scoreCache.has(key) || inflightScores.has(key)) continue;
        inflightScores.add(key);
        void readDiscovery({ action: 'listingCompatibility', listingId: c.listingId, applicantId, allowUnavailable: true })
          .then((res: any) => {
            if (disposed || revision !== generation) return;
            const score = res?.compatibility?.score;
            if (score === null || Number.isFinite(score)) {
              scoreCache.set(key, score);
              emit();
            }
          })
          .catch(() => null)
          .finally(() => inflightScores.delete(key));
      }
    };

    const updateAll = () => {
      emit();
      resolvePendingListingScores([...sentConns, ...recvConns]);
    };

    // Firestore propagates the per-inquiry revision. Retry failed reads on reconnect.
    const retryScores = () => resolvePendingListingScores([...sentConns, ...recvConns]);
    if (typeof window !== 'undefined') window.addEventListener('online', retryScores);
    const unsub1 = onSnapshot(
      q,
      (snap) => {
        sentConns = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        updateAll();
      },
      (err) => {
        if (!disposed) onError(err);
      }
    );

    const unsub2 = onSnapshot(
      q2,
      (snap) => {
        recvConns = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        updateAll();
      },
      (err) => {
        if (!disposed) onError(err);
      }
    );

    return () => {
      disposed = true;
      generation++;
      if (typeof window !== 'undefined') window.removeEventListener('online', retryScores);
      unsub1();
      unsub2();
    };
  } catch (err) {
    onError(err);
    onUpdate({ accepted: [], received: [], sent: [], restricted: [] });
    return () => { };
  }
}

/**
 * Fetch applicants for a listing
 */
export async function fetchListingApplicantsBackend(listingId: string): Promise<any[]> {
  try {
    const uid = auth.currentUser?.uid || '';
    if (!uid) return [];
    const [appSnap, connSnap] = await Promise.all([
      getDocs(query(collection(db, 'applications'), where('listingId', '==', listingId), where('ownerId', '==', uid))),
      getDocs(query(collection(db, 'connections'), where('listingId', '==', listingId), where('toUserId', '==', uid))),
    ]);

    const related = appSnap.docs.map(d => ({ id: d.id, ...d.data(), fromUserId: d.data().applicantId, applicationId: d.id }));
    const old = connSnap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter((c: any) => c.schemaVersion !== 2 && !related.some(a => a.fromUserId === c.fromUserId));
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

    const applicants: any[] = [];
    for (const item of latest.values()) {
      const userSnap = compatByApplicant[item.fromUserId]?.applicantSummary ? null : gatewayDocument((await readDiscovery({ action: "person", id: item.fromUserId })).record);
      const entry = compatByApplicant[item.fromUserId];
      const canonicalCompat = entry?.compatibility;
      const summary = entry?.applicantSummary;

      const canonicalScore = Number.isFinite(canonicalCompat?.score) ? canonicalCompat.score : null;
      if (userSnap?.exists() || summary) {
        const mappedUser = userSnap?.exists()
          ? mapFirestoreUser(userSnap)
          : mapFirestoreUser({ id: item.fromUserId, data: () => ({ ...summary, uid: item.fromUserId }) });
        if (canonicalScore !== undefined) mappedUser.matchPct = canonicalScore;
        const stage = item.applicationId ? item.status : item.applicantStage || 'pending';
        applicants.push({
          applicationId: item.applicationId,
          connectionId: item.id,
          status: stage === 'shortlisted' ? 'Shortlisted' : (stage === 'selected' ? 'Selected' : (stage === 'rejected' ? 'Declined' : 'New')),
          connectionStatus: item.status,
          matchScore: canonicalScore,
          matchBreakdown: canonicalCompat || null,
          matchReasons: Array.isArray(canonicalCompat?.reasons) && canonicalCompat.reasons.length > 0
            ? canonicalCompat.reasons
            : [],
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
/** Stage owned listing assets without publishing an edit. */
export interface StagePhotosOptions {
  skipOwnershipCheck?: boolean;
  onProgress?: (done: number, total: number) => void;
}

function requireUploadSession(member: typeof auth.currentUser) {
  if (!member || auth.currentUser !== member) throw new Error('Account changed. Sign in and choose the file again.');
}

// Check the final bytes and MIME type before handing the file to the Storage SDK.
// Browser decoding is still required for user-selected photos.
async function imageUploadType(blob: Blob) {
  if (!blob.size || blob.size >= 10 * 1024 * 1024) throw new Error('Choose a non-empty photo under 10 MiB.');
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const starts = (...prefix: number[]) => prefix.every((byte, index) => bytes[index] === byte);
  const mime = blob.type.toLowerCase();
  if (['image/jpeg', 'image/jpg'].includes(mime) && starts(255, 216, 255)) return 'image/jpeg';
  if (mime === 'image/png' && starts(137, 80, 78, 71, 13, 10, 26, 10)) return mime;
  if (mime === 'image/webp' && starts(82, 73, 70, 70) && String.fromCharCode(...bytes.slice(8)) === 'WEBP') return mime;
  throw new Error('Choose a valid JPG, PNG or WebP photo.');
}

export async function stageListingPhotosBackend(
  listingId: string,
  photos: unknown[],
  options: StagePhotosOptions = {},
): Promise<string[]> {
  const member = auth.currentUser;
  if (!member || photos.length > 10) throw new Error('Sign in and choose up to 10 photos.');
  if (!options.skipOwnershipCheck) {
    const listing = await getDoc(doc(db, 'listings', listingId));
    requireUploadSession(member);
    if (!listing.exists() || listing.data().ownerId !== member.uid) throw new Error('You cannot edit these photos.');
  }
  return uploadListingPhotos(listingId, photos, options.onProgress);
}

async function uploadListingPhotos(
  listingId: string,
  photos: unknown[],
  onProgress?: (done: number, total: number) => void,
): Promise<string[]> {
  if (photos.length > 10) throw new Error('Choose up to 10 listing photos.');
  const total = photos.length;
  let completed = 0;
  const member = auth.currentUser;
  if (!member) throw new Error('Sign in to upload photos.');
  const ownerId = member.uid;
  const indexed = photos.map((photo, index) => ({ photo, index }));

  return mapConcurrent(indexed, 4, async ({ photo, index }) => {
    requireUploadSession(member);
    if (typeof photo === 'string' && /^https?:\/\//i.test(photo.trim())) {
      completed++;
      onProgress?.(completed, total);
      return photo.trim();
    }

    let rawPhoto: unknown = photo;
    if (rawPhoto && typeof rawPhoto === 'object' && !(rawPhoto instanceof Blob)) {
      rawPhoto = (rawPhoto as any).url || (rawPhoto as any).src || (rawPhoto as any).data || rawPhoto;
      if (typeof rawPhoto === 'string' && /^https?:\/\//i.test(rawPhoto.trim())) {
        completed++;
        onProgress?.(completed, total);
        return rawPhoto.trim();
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

    const upload = await compressImage(image, 1200, 1200, 0.8);
    const contentType = await imageUploadType(upload);
    requireUploadSession(member);
    const ext = contentType === 'image/webp' ? 'webp' : contentType === 'image/png' ? 'png' : 'jpg';

    const uniqueId = generateSafeId();
    const storageRef = ref(storage, `listings/${listingId}/${Date.now()}_${index}_${uniqueId}.${ext}`);
    const metadata = {
      contentType,
      customMetadata: { ownerId },
    };
    const snapshot = await uploadBytesResumable(storageRef, upload, metadata);
    requireUploadSession(member);
    const url = await getDownloadURL(snapshot.ref);
    requireUploadSession(member);
    completed++;
    onProgress?.(completed, total);
    return url;
  });
}

function requirePendingRevision(result: any) {
  if (result?.status !== 'pending' || !result.version) {
    throw new Error('Review was not confirmed. Check My listings before retrying.');
  }
}

export async function createNewListingBackend(
  listingData: any,
  currentUser: any,
  onProgress?: (done: number, total: number) => void,
): Promise<any> {
  const user = currentUser || auth.currentUser;
  if (!user || user.uid !== auth.currentUser?.uid) throw new Error('Sign in to create a draft.');
  const photos: unknown[] = Array.isArray(listingData.ph) ? listingData.ph : [];
  if (photos.length > 10) throw new Error('Choose up to 10 listing photos.');
  const rentNum = Number(listingData.rent || 0);
  if (listingData.status !== 'draft' && (!Number.isFinite(rentNum) || rentNum <= 0)) {
    throw new Error('Please enter a monthly rent greater than ₹0 before posting.');
  }

  const listingId = listingData.draftId || doc(collection(db, 'listings')).id;
  const createFields = buildManageListingFields({
    ...listingData,
  }, []);
  const member = auth.currentUser;
  const result = await manageListingV2({ listingId, action: 'create', authority: true, fields: createFields });
  let images: string[] | undefined;
  try {
    requireUploadSession(member);
    images = photos.length
      ? await stageListingPhotosBackend(listingId, photos, { skipOwnershipCheck: true, onProgress })
      : [];
    requireUploadSession(member);
    const wantSubmit = listingData.status !== 'draft';
    if (wantSubmit || images.length) {
      const nextFields = buildManageListingFields({
        ...listingData,
        submitForReview: wantSubmit,
      }, images);
      const next = await manageListingV2({
        listingId,
        action: wantSubmit ? 'submit' : 'save',
        expectedVersion: result.version,
        authority: true,
        fields: nextFields,
      });
      if (wantSubmit) requirePendingRevision(next);
      return {
        id: listingId,
        images,
        revisionVersion: next?.version || result.version,
        status: wantSubmit ? 'pending_verification' : 'draft',
      };
    }
    return { id: listingId, images: [], revisionVersion: result.version, status: 'draft' };
  } catch (cause) {
    throw Object.assign(
      new Error(images ? 'Review submission failed. Check My listings.' : 'Photo upload failed. Retry from My listings.', { cause }),
      { draftListingId: listingId, revisionVersion: result.version, stagedImages: images }
    );
  }
}

export async function reconcileHostProfileState(uid: string): Promise<void> {
  if (!uid || uid !== auth.currentUser?.uid) return;
  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap || !userSnap.exists()) return;
    const userData = userSnap.data() || {};
    const existingHousingPrefs = userData.housingPreferences || {};

    const listingsQuery = query(
      collection(db, 'listings'),
      where('ownerId', '==', uid),
      where('status', 'in', ['active', 'pending_verification', 'paused']), limit(1)
    );
    const listingsSnap = await getDocs(listingsQuery);
    const activeCount = listingsSnap ? listingsSnap.size : 0;

    if (activeCount === 0) {
      const currentIntents: string[] = Array.isArray(existingHousingPrefs.activeIntents)
        ? [...existingHousingPrefs.activeIntents]
        : (userData.housingIntent ? [userData.housingIntent] : []);
      if (!currentIntents.includes('have_room')) return;
      const nextIntents = currentIntents.filter(i => i !== 'have_room');
      const budgetVal = Number(existingHousingPrefs.budgetMax || existingHousingPrefs.budget || userData.budget || userData.budgetMax || 0);
      if (nextIntents.length === 0 && budgetVal > 0) {
        nextIntents.push('find_room');
      }
      await updatePreferencesV2({
        schemaVersion: 2,
        expectedRevision: userData.preferencesV2?.revision || 0,
        intents: nextIntents,
        ...(!nextIntents.includes('team_up') && userData.roommateDiscoveryEnabled === true
          ? { profilePatch: { roommateDiscoveryEnabled: false } } : {}),
        patch: {},
      });
    }
  } catch (err) {
    console.warn('[reconcileHostProfileState] error reconciling host state for user:', uid, err);
  }
}

export async function updateListingStatusBackend(listingId: string, newStatus: string): Promise<void> {
  const ref = doc(db, 'listings', listingId);
  const normalized = newStatus.toLowerCase();
  let ownerId = '';
  let exists = false;
  try {
    const snap = await getDoc(ref);
    if (snap && snap.exists()) {
      exists = true;
      ownerId = snap.data()?.ownerId || '';
    }
  } catch (_) { }
  if (exists && ownerId && ownerId !== auth.currentUser?.uid) {
    await updateDoc(ref, { status: normalized, updatedAt: serverTimestamp() });
    return;
  }
  await manageListingV2({ listingId, action: 'status', status: normalized });
  if (ownerId) {
    await reconcileHostProfileState(ownerId);
  }
}

export async function readListingRevisionBackend(listingId: string) {
  try {
    const snapshot = await getDoc(doc(db, 'listingRevisions', listingId));
    const revision = snapshot.data();
    return revision ? { version: String(revision.version || ''), fields: revision.fields || {} } : null;
  } catch (error: any) {
    // A missing revision has no resource.ownerId for legacy records.
    if (error?.code !== 'permission-denied' || !auth.currentUser) throw error;
    const source = await getDoc(doc(db, 'listings', listingId));
    if (!source.exists() || source.data().ownerId !== auth.currentUser.uid) throw error;
    return null;
  }
}

export async function updateListingBackend(
  listingId: string,
  updatedData: any,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const member = auth.currentUser;
  const revision = await readListingRevisionBackend(listingId);
  requireUploadSession(member);
  const expectedVersion = typeof updatedData.revisionVersion === 'string'
    ? updatedData.revisionVersion
    : revision?.version || '';
  if (expectedVersion !== (revision?.version || '')) {
    throw new Error('This listing changed in another session. Reopen it before saving.');
  }
  const stagedImages = Array.isArray(updatedData.ph)
    ? await stageListingPhotosBackend(listingId, updatedData.ph, { skipOwnershipCheck: true, onProgress })
    : undefined;
  requireUploadSession(member);
  const fields = buildManageListingFields(updatedData, stagedImages);
  try {
    const result = await manageListingV2({
      listingId,
      action: updatedData.submitForReview === true ? 'submit' : 'save',
      expectedVersion,
      authority: true,
      fields,
    });
    if (updatedData.submitForReview === true) requirePendingRevision(result);
  } catch (cause) {
    if (!stagedImages || !updatedData.submitForReview) throw cause;
    throw Object.assign(new Error('Could not submit these changes.', { cause }), { stagedImages });
  }
}

export async function deleteListingBackend(listingId: string): Promise<void> {
  const ref = doc(db, 'listings', listingId);
  let ownerId = '';
  let exists = false;
  try {
    const snap = await getDoc(ref);
    if (snap && snap.exists()) {
      exists = true;
      ownerId = snap.data()?.ownerId || '';
    }
  } catch (_) { }
  if (exists && ownerId && ownerId !== auth.currentUser?.uid) {
    await updateDoc(ref, { status: 'closed', updatedAt: serverTimestamp() });
    return;
  }
  await manageListingV2({ listingId, action: 'remove' });
  if (ownerId) {
    await reconcileHostProfileState(ownerId);
  }
}


function interactionPeer(context: any, ownUid: string): any {
  return {
    status: context.active ? 'active' : 'restricted',
    blockedUserIds: context.blocked ? [ownUid] : [],
    communicationRevokedAt: { [ownUid]: Timestamp.fromMillis(context.peerRevokedAtMs || 0) },
    personCommunicationRevokedAt: { [ownUid]: Timestamp.fromMillis(context.peerPersonRevokedAtMs || 0) },
  };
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
 * Send a connection request through the server-enforced V2 callable (`sendConnectionRequestV2`).
 */
export async function sendConnectionRequestBackend(
  toUserId: string,
  listingId?: string,
  options?: SendConnectionRequestOptions | Record<string, unknown>
): Promise<string> {
  return (await sendContactRequest(toUserId, listingId, options)).connectionId;
}

export async function sendContactRequest(toUserId: string, listingId?: string, options?: SendConnectionRequestOptions | Record<string, unknown>) {
  const user = auth.currentUser;
  if (!user || !toUserId || user.uid === toUserId) throw new Error('Choose another member to connect with.');
  const key = JSON.stringify([user.uid, toUserId, listingId || '']);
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
        if (['purpose', 'note', 'moveIn', 'matchScore', 'matchReasons', 'answers', 'screeningAnswers'].includes(k)) continue;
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
    const resolvedNote = cleanNote.length >= 2
      ? cleanNote
      : (cleanMoveIn ? `Move-in: ${cleanMoveIn}` : 'Interested in connecting on NestMate.');

    const res = await sendConnectionRequestCallable({
      toUserId,
      note: resolvedNote,
      ...('purpose' in rawOptions ? { purpose: rawOptions.purpose } : {}),
      ...(listingId ? { listingId } : {}),
      ...(cleanMoveIn ? { moveIn: cleanMoveIn } : {}),
      ...(Object.keys(cleanAnswers).length > 0 ? { screeningAnswers: cleanAnswers } : {}),
      ...(cleanScore !== undefined ? { matchScore: cleanScore } : {}),
      ...(cleanReasons && cleanReasons.length > 0 ? { matchReasons: cleanReasons } : {}),
    });
    return res;
  } finally {
    inFlightConnectionRequests.delete(key);
  }
}

/**
 * Decide an incoming connection request (`accepted`, `rejected`, or `blocked`).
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
  return decideConnectionRequestCallable({ connectionId, status });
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
  await deleteDoc(doc(db, 'notifications', `${connectionId}_pending`)).catch(() => null);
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
    const listing = gatewayDocument((await readDiscovery({ action: 'place', id: listingId })).record);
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
  const matching = existing.docs.filter(d => d.data().participants?.length === 2 && d.data().participants.includes(targetUserId)).sort((a, b) => a.id.localeCompare(b.id));
  const id = matching[0]?.id || [user.uid, targetUserId].sort().join('___'), roomRef = doc(db, 'chatRooms', id);
  let chosenId = id;
  await runTransaction(db, async tx => {
    const [snap, index] = await Promise.all([tx.get(roomRef), tx.get(indexRef)]);
    if (index.exists()) { chosenId = index.data().roomId; return; }
    if (snap.exists()) {
      if (snap.data().participants?.length !== 2 || !snap.data().participants.includes(user.uid) || !snap.data().participants.includes(targetUserId)) throw new Error('Conversation participants do not match.');
      if (listingId) tx.update(roomRef, { listingContexts: arrayUnion(listingId), contextListingId: listingId });
    } else tx.set(roomRef, { participants: [user.uid, targetUserId], listingId: listingId || null, listingContexts: listingId ? [listingId] : [], lastMessage: '', unreadBy: {}, lastMessageAt: serverTimestamp(), createdAt: serverTimestamp() });
    const indexValue = { participants: [user.uid, targetUserId], roomId: id };
    tx.set(indexRef, indexValue); tx.set(doc(db, 'conversationPairs', targetUserId + '___' + user.uid), indexValue);
  });
  return chosenId;
}

export interface ChatAttachmentUploadResult {
  path: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  isImage: boolean;
}

export async function uploadChatAttachmentBackend(roomId: string, file: File): Promise<ChatAttachmentUploadResult> {
  const member = auth.currentUser;
  if (!member) throw new Error('Sign in required to send attachments.');
  if (!file?.size) throw new Error('Choose a non-empty file.');
  if (!roomId || roomId.includes('/')) throw new Error('Select an active conversation.');
  const rawType = String(file?.type || '').toLowerCase();
  const nameLower = String(file?.name || '').toLowerCase();
  const isImageInput = rawType.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(nameLower);
  const inferredDocType = ALLOWED_CHAT_FILE_TYPES.has(rawType)
    ? rawType
    : nameLower.endsWith('.pdf')
      ? 'application/pdf'
      : nameLower.endsWith('.txt')
        ? 'text/plain'
        : nameLower.endsWith('.doc')
          ? 'application/msword'
          : nameLower.endsWith('.docx')
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : '';

  if (!isImageInput && !inferredDocType) {
    throw new Error('Choose a photo (JPEG, PNG, WebP) or document (PDF, DOC, TXT) under 10 MiB.');
  }

  let uploadBlob: Blob = file;
  let uploadType = inferredDocType || rawType;
  if (isImageInput) {
    uploadBlob = await compressImage(file, 1600, 1600, 0.84);
    uploadType = await imageUploadType(uploadBlob);
  }

  if (uploadBlob.size >= CHAT_ATTACHMENT_MAX_BYTES) {
    throw new Error('File must be under 10 MiB.');
  }

  requireUploadSession(member);
  const object = ref(storage, 'chats/' + roomId + '/' + member.uid + '/' + generateSafeId().replace(/[^a-zA-Z0-9-]/g, '-'));
  await uploadBytesResumable(object, uploadBlob, { contentType: uploadType });
  requireUploadSession(member);
  // Private object path; render with authenticated getBlob, not a bearer token.
  return {
    path: object.fullPath,
    fileName: file.name || (isImageInput ? 'Photo' : 'Attachment'),
    fileType: uploadType,
    fileSize: uploadBlob.size,
    isImage: isImageInput,
  };
}

export async function uploadChatImageBackend(roomId: string, file: File): Promise<string> {
  if (!auth.currentUser) throw new Error('Choose a JPEG, PNG or WebP image under 10 MiB.');
  const rawType = String(file?.type || '').toLowerCase();
  if (!ALLOWED_CHAT_IMAGE_TYPES.has(rawType) && !rawType.startsWith('image/')) {
    throw new Error('Choose a JPEG, PNG or WebP image under 10 MiB.');
  }
  const uploaded = await uploadChatAttachmentBackend(roomId, file);
  return uploaded.path;
}

export async function sendMessageBackend(
  chatRoomId: string,
  content: string,
  imagePath = '',
  clientMessageId = generateSafeId().replace(/[^a-zA-Z0-9_-]/g, '-'),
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
      if (previous.data().senderId !== user.uid || previous.data().content !== content || previous.data().imagePath !== imagePath || (previous.data().kind || 'text') !== kind) throw new Error('Message retry does not match.');
      return;
    }
    const recipient = room.data().participants.find((uid: string) => uid !== user.uid);
    if (!recipient || room.data().participants.length !== 2) throw new Error('Conversation unavailable.');
    const msgData: any = { senderId: user.uid, content, imagePath, read: false, createdAt: serverTimestamp(), kind };
    if (payload) msgData.payload = payload;
    tx.set(messageRef, msgData);
    // Apply the delta to just the recipient at commit time. Concurrent sends
    // and reads must not overwrite the other participant's counter.
    tx.update(roomRef,
      'lastMessage', content || 'Photo',
      'lastMessageId', clientMessageId,
      'lastMessageAt', serverTimestamp(),
      new FieldPath('unreadBy', recipient), increment(1));
    const rawDescription = content || (kind === 'tour_proposal' ? 'New visit proposal' : kind === 'file' ? 'Sent an attachment' : imagePath ? 'Sent a photo' : 'You received a message.');
    const safeDescription = rawDescription.length > 1000 ? rawDescription.slice(0, 997) + '...' : rawDescription;
    tx.set(doc(db, 'notifications', chatRoomId + '_' + clientMessageId), {
      userId: recipient,
      actorId: user.uid,
      type: 'message',
      title: kind === 'tour_proposal' ? 'Room Visit Proposed' : 'New message',
      description: safeDescription,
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
    tx.update(ref, new FieldPath('unreadBy', user.uid), 0);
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

const profileWriteQueues = new Map<string, Promise<void>>();

/**
 * Persist owner/seeker profile & matching preference updates to `users/{uid}`.
 * Serializes concurrent writes per user so optimistic background intent saves
 * never race with rapid follow-up Matching Preferences submissions.
 */
export async function updateUserProfileBackend(profileData: Record<string, any>, draftRevision?: number): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to save changes.');
  const uid = user.uid;
  const previous = profileWriteQueues.get(uid) || Promise.resolve();
  const runPromise: Promise<void> = previous
    .catch(() => { /* keep queue healthy after an earlier error */ })
    .then(() => executeUserProfileUpdate(user, profileData, draftRevision));
  profileWriteQueues.set(uid, runPromise);
  try {
    await runPromise;
  } finally {
    if (profileWriteQueues.get(uid) === runPromise) {
      profileWriteQueues.delete(uid);
    }
  }
}

async function executeUserProfileUpdate(
  user: NonNullable<typeof auth.currentUser>,
  profileData: Record<string, any>,
  draftRevision?: number,
): Promise<void> {

  const requireSameUser = () => {
    if (user.uid !== auth.currentUser?.uid) {
      throw Object.assign(new Error('Account changed. Reopen your profile.'), { code: 'functions/cancelled' });
    }
  };
  requireSameUser();
  const userRef = doc(db, 'users', user.uid);
  const incomingName = typeof profileData?.name === 'string' ? profileData.name.trim() : '';
  const fallbackName =
    incomingName || user.displayName?.trim() || user.email?.split('@')[0] || 'NestMate Member';

  let docExists: boolean | null = null;
  const readFreshSnap = async () => {
    try {
      return await getDocFromServer(userRef);
    } catch {
      return await getDoc(userRef);
    }
  };
  try {
    const snap = await readFreshSnap();
    requireSameUser();
    docExists = snap.exists();

    if (!docExists) {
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
        connectsLimit: 15,
        verificationLevel: 0,
        isVerified: false,
        workEmailVerified: false,
        savedProfileIds: [],
        savedRoomIds: [],
        skippedUserIds: [],
        blockedUserIds: [],
        status: 'active',
        name: fallbackName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await executeUserProfileUpdate(user, profileData, draftRevision);
      return;
    }

    const governed = ['name', 'city', 'localities', 'bio', 'profession', 'gender', 'avatar', 'acceptRoomOffers', 'roommateDiscoveryEnabled', 'housingPreferences', 'housingIntent', 'budget', 'budgetMin', 'budgetMax', 'moveInDate', 'preferredRoomTypes', 'occupancyPreference', 'roommateGenderPreference', 'personalLifestyle', 'desiredRoommatePreferences'];
    if (governed.some(k => Object.hasOwn(profileData, k))) {
      const current = snap.data() || {};
      const normalizedRoomTypes = Array.isArray(profileData.preferredRoomTypes)
        ? profileData.preferredRoomTypes
          .map((t: string) => (t === 'Full flat' ? 'Entire flat' : t))
          .filter((t: string) => ['Private room', 'Shared room', 'Entire flat', 'PG / Coliving'].includes(t))
        : profileData.preferredRoomTypes;
      const normalizedMoveIn = Object.hasOwn(profileData, 'moveInDate')
        ? toCalendarDay(profileData.moveInDate)
        : profileData.moveInDate;
      const moveInTimeline = Object.hasOwn(profileData, 'moveInDate') && typeof profileData.moveInDate === 'string' && profileData.moveInDate.trim() && !isCalendarDay(profileData.moveInDate.trim())
        ? profileData.moveInDate.trim()
        : undefined;
      const candidate: Record<string, any> = {
        ...current,
        ...profileData,
        ...(normalizedRoomTypes !== undefined ? { preferredRoomTypes: normalizedRoomTypes } : {}),
        ...(normalizedMoveIn !== undefined ? { moveInDate: normalizedMoveIn } : {}),
        housingPreferences: {
          ...current.housingPreferences,
          ...profileData.housingPreferences,
          ...(profileData.housingPreferences?.moveInDate !== undefined
            ? { moveInDate: toCalendarDay(profileData.housingPreferences.moveInDate) }
            : {}),
        },
      };
      delete candidate.preferencesV2;
      const patch: Record<string, unknown> = {};
      const adapted = preferenceAnswers(candidate);
      const ALL_PERSONAL_KEYS = ['diet', 'smoking', 'drinking', 'sleep', 'cleanliness', 'privacy', 'guests', 'workFromHome', 'petsOwnership', 'noise'];
      const ALL_DESIRED_KEYS = ['diet', 'smoking', 'drinking', 'sleep', 'cleanliness', 'privacy', 'guests', 'workFromHome', 'pets', 'noise', 'gender'];
      const mapped: Record<string, string[]> = {
        budget: ['search.budgetMax'],
        budgetMax: ['search.budgetMax'],
        budgetMin: ['search.budgetMin'],
        moveInDate: ['search.moveIn'],
        preferredRoomTypes: ['search.roomTypes'],
        occupancyPreference: ['search.occupancy'],
        roommateGenderPreference: ['desired.gender'],
        personalLifestyle: ALL_PERSONAL_KEYS.map(k => 'personal.' + k),
        desiredRoommatePreferences: ALL_DESIRED_KEYS.map(k => 'desired.' + k),
        housingPreferences: ['search.cities', 'search.localities', 'search.budgetMin', 'search.budgetMax', 'search.moveIn'],
      };
      const hpFieldMap: Record<string, string> = {
        preferredCities: 'search.cities',
        preferredLocalities: 'search.localities',
        budgetMin: 'search.budgetMin',
        budgetMax: 'search.budgetMax',
        moveInDate: 'search.moveIn',
      };
      for (const key of Object.keys(profileData)) {
        if (key === 'housingPreferences' && profileData.housingPreferences && typeof profileData.housingPreferences === 'object') {
          for (const hpKey of Object.keys(profileData.housingPreferences)) {
            const target = hpFieldMap[hpKey];
            if (target) patch[target] = adapted[target] || { state: 'unanswered' };
          }
          continue;
        }
        for (const field of mapped[key] || []) {
          patch[field] = adapted[field] || { state: 'unanswered' };
        }
      }
      const profilePatch = Object.fromEntries(
        ['name', 'city', 'localities', 'bio', 'profession', 'gender', 'avatar', 'acceptRoomOffers', 'roommateDiscoveryEnabled']
          .filter(k => Object.hasOwn(profileData, k))
          .filter(k => !(k === 'avatar' && typeof profileData[k] === 'string' && profileData[k].length > 4096))
          .map(k => [k, profileData[k]])
      );
      if (profileData.preferredRoomTypes?.length === 1 && profileData.preferredRoomTypes[0] === 'Any') {
        patch['search.roomTypes'] = { state: 'answered', value: 'any' };
      }
      const fallbackIntents = Array.isArray(profileData.housingPreferences?.activeIntents)
        ? profileData.housingPreferences.activeIntents
        : (typeof profileData.housingIntent === 'string' && ['find_room', 'team_up', 'have_room'].includes(profileData.housingIntent)
          ? [profileData.housingIntent]
          : undefined);
      const associatedId = profileData.housingPreferences?.associatedListingId;
      const changedListing = associatedId && associatedId !== current.housingPreferences?.associatedListingId;
      const isSingleVisibilityToggle =
        Object.keys(profileData).length === 1 && Object.hasOwn(profileData, 'roommateDiscoveryEnabled');
      try {
        await updatePreferencesV2({
          schemaVersion: 2,
          expectedUid: user.uid,
          expectedRevision: draftRevision ?? current.preferencesV2?.revision ?? 0,
          ...(profileData.preferencesComplete === true ? { completeRoomSearch: true } : {}),
          ...(changedListing ? { associatedListingId: associatedId } : {}),
          profilePatch,
          patch,
          ...(fallbackIntents ? { intents: fallbackIntents } : {}),
        });
      } catch (prefErr: any) {
        const errMsg = String(prefErr?.message || '');
        if (isSingleVisibilityToggle && profilePatch.roommateDiscoveryEnabled === false && prefErr?.code === 'functions/failed-precondition' && /another session/i.test(errMsg)) {
          const latestSnap = await readFreshSnap();
          requireSameUser();
          const latestRevision = latestSnap.data()?.preferencesV2?.revision || 0;
          await updatePreferencesV2({
            schemaVersion: 2,
            expectedUid: user.uid,
            expectedRevision: latestRevision,
            profilePatch,
            patch,
            ...(fallbackIntents ? { intents: fallbackIntents } : {}),
          });
        } else {
          throw prefErr;
        }
      }
      const remaining = Object.fromEntries(
        Object.entries(profileData).filter(([k]) => !governed.includes(k) && !['preferencesComplete', 'onboardingComplete', 'budgetMax'].includes(k))
      );
      if (moveInTimeline || (Object.hasOwn(profileData, 'moveInDate') && current.moveInTimeline)) {
        remaining.moveInTimeline = moveInTimeline || '';
      }
      if (profileData.onboardingComplete === true && current.onboardingComplete !== true) {
        const effCity = String(profilePatch.city ?? current.city ?? profileData.housingPreferences?.preferredCities?.[0] ?? current.housingPreferences?.preferredCities?.[0] ?? '').trim();
        const effLocs = Array.isArray(profilePatch.localities)
          ? profilePatch.localities
          : (Array.isArray(current.localities) && current.localities.length > 0
            ? current.localities
            : (Array.isArray(profileData.housingPreferences?.preferredLocalities)
              ? profileData.housingPreferences.preferredLocalities
              : current.housingPreferences?.preferredLocalities));
        const effName = String(profilePatch.name ?? current.name ?? '').trim();
        if (effName && effCity && Array.isArray(effLocs) && effLocs.length > 0 && effLocs.length <= 3) {
          remaining.onboardingComplete = true;
        }
      }
      if (Object.keys(remaining).length) {
        await updateDoc(userRef, { ...remaining, updatedAt: serverTimestamp() });
      }
      return;
    }

    const existingName = typeof snap.data()?.name === 'string' ? snap.data()!.name.trim() : '';
    const payload: Record<string, any> = {
      ...profileData,
      updatedAt: serverTimestamp(),
    };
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
  const contentType = await imageUploadType(compressed);
  const extension = contentType === 'image/jpeg' ? 'jpg' : contentType.slice(6);
  requireUploadSession(user);
  const storageRef = ref(storage, `profiles/${user.uid}/avatar_${generateSafeId()}.${extension}`);
  const snap = await uploadBytesResumable(storageRef, compressed, { contentType });
  requireUploadSession(user);
  const url = await getDownloadURL(snap.ref);
  requireUploadSession(user);

  // Upload is staged. Only the existing profile form Save publishes the URL.
  return url;
}

const ID_DOCUMENT_LIMIT = 5 * 1024 * 1024;

async function validateIdentityBytes(file: Blob) {
  if (!file.size || file.size > ID_DOCUMENT_LIMIT) {
    throw new Error('Choose a non-empty document up to 5MB.');
  }
  if (file.type === 'application/pdf') {
    if (await file.slice(0, 5).text() !== '%PDF-') throw new Error('Choose a valid PDF document.');
  } else {
    await imageUploadType(file);
  }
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
  if (['aadhaar', 'full_aadhaar', 'unmasked_aadhaar', 'aadhaar_full'].includes(normalizedDocType)) {
    throw new Error('Full 12-digit Aadhaar is not accepted. Upload Masked Aadhaar (last 4 digits visible) or another accepted ID.');
  }
  if (!['masked_aadhaar', 'passport', 'voter_id', 'driving_license'].includes(normalizedDocType)) {
    throw new Error('Choose a supported identity document type.');
  }
  if (file.size === 0) throw new Error('The selected document is empty.');
  // Validate file type (JPEG, PNG, WebP, PDF)
  const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  if (!validTypes.includes(file.type)) {
    throw new Error('Invalid file type. Only JPEG, PNG, WebP, or PDF documents are permitted.');
  }

  await validateIdentityBytes(file);
  requireUploadSession(user);

  const verificationRef = doc(db, 'verifications', user.uid);
  const previousSubmission = await getDoc(verificationRef);
  const previous = previousSubmission.exists() ? previousSubmission.data() : null;
  if (previous && !['REJECTED', 'RESUBMISSION_REQUIRED'].includes(previous.status)) {
    throw new Error('Your identity submission is already awaiting review or approved.');
  }
  const cleanExt = file.type === 'application/pdf' ? 'pdf' : file.type === 'image/jpeg' ? 'jpg' : file.type.slice(6);
  const filename = `${generateSafeId()}_id_document.${cleanExt}`;
  requireUploadSession(user);

  // Upload to private verificationDocs storage path (gated to owner & admin)
  const storageRef = ref(storage, `verificationDocs/${user.uid}/${filename}`);
  await uploadBytesResumable(storageRef, file, { contentType: file.type });
  requireUploadSession(user);
  const documentPath = storageRef.fullPath;

  const submissionData = {
    userId: user.uid,
    userEmail: user.email || '',
    userName: user.displayName || declaredName || 'NestMate Member',
    declaredName: declaredName.trim(),
    documentType: normalizedDocType, // 'masked_aadhaar' | 'passport' | 'voter_id' | 'driving_license'
    documentPath,
    documentUrl: deleteField(),
    documentDeleted: deleteField(), documentDeletedAt: deleteField(), reviewId: deleteField(),
    consentGiven: true,
    consentNoticeVersion: '2026-12-v1',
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
    documentType: normalizedDocType,
    documentPath,
    documentUrl: deleteField(),
    documentDeleted: deleteField(), documentDeletedAt: deleteField(), reviewId: deleteField(),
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
  const member = auth.currentUser;
  // Read one extra byte to distinguish an exact-limit document from a truncated one.
  const document = await getBlob(ref(storage, documentPath), ID_DOCUMENT_LIMIT + 1);
  requireUploadSession(member);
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

  const preview = resolvedType === document.type ? document : document.slice(0, document.size, resolvedType);
  await validateIdentityBytes(preview);
  requireUploadSession(member);
  return preview;
}

export function subscribeUserKycStatus(
  userId: string,
  onUpdate: (data: any) => void
): () => void {
  try {
    return onSnapshot(
      doc(db, 'verifications', userId),
      { includeMetadataChanges: true },
      (snap) => {
        // A local write may still be rejected. Keep the form until the server confirms it.
        if (snap.metadata.hasPendingWrites) return;
        if (snap.exists()) {
          onUpdate({ id: snap.id, ...snap.data() });
        } else {
          onUpdate(null);
        }
      },
      () => onUpdate(null)
    );
  } catch {
    return () => { };
  }
}

async function reviewVerificationBackend(userId: string, _adminEmail: string, approved: boolean, note: string, expectedDocumentPath?: string): Promise<void> {
  if (!expectedDocumentPath) throw new Error('Open the current private submission before deciding it.');
  await reviewPublisherIdentityV2({ userId, approve: approved, note, documentPath: expectedDocumentPath });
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
  if (!user) throw new Error('Sign in required to submit a report.');
  const cleanTargetId = String(targetId || '').trim();
  if (!cleanTargetId || cleanTargetId === user.uid) {
    throw new Error('Choose another member or listing to report.');
  }
  const cleanReason = normalizeReportReason(reason);
  const cleanDescription = String(details || '').trim().slice(0, 2000);
  const reportData = {
    reporterId: user.uid,
    targetType: String(targetType || 'user').trim().slice(0, 32),
    targetId: cleanTargetId,
    reason: cleanReason,
    ...(cleanDescription ? { description: cleanDescription } : {}),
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

/** Acknowledge receipt separately from an explicit read action. */
export async function markNotificationsDeliveredBackend(ids: string[]): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    ids.slice(i, i + 400).forEach(id => batch.update(doc(db, 'notifications', id), { deliveredAt: serverTimestamp() }));
    await batch.commit();
  }
}

export async function markVisibleAlertsReadBackend(ids: string[]): Promise<void> {
  const batch = writeBatch(db);
  for (const id of new Set(ids)) {
    batch.update(doc(db, 'notifications', id), { read: true, readAt: serverTimestamp() });
  }
  await batch.commit();
}

export async function notificationRoomAvailable(roomId: string, uid: string): Promise<boolean> {
  const member = auth.currentUser;
  if (!member || member.uid !== uid || !roomId || typeof roomId !== 'string' || roomId.includes('/')) return false;
  const snapshot = await getDocFromServer(doc(db, 'chatRooms', roomId));
  const participants = snapshot.data()?.participants;
  return auth.currentUser === member && snapshot.exists() && Array.isArray(participants) && participants.includes(uid);
}

export async function markNotificationReadBackend(notificationId: string): Promise<void> {
  const ref = doc(db, 'notifications', notificationId);
  await updateDoc(ref, { read: true, readAt: serverTimestamp() });
}

export async function markAllNotificationsReadBackend(userId: string): Promise<void> {
  const q = query(collection(db, 'notifications'), where('userId', '==', userId), where('read', '==', false));
  let page = await getDocs(query(q, limit(400)));
  while (!page.empty) {
    const batch = writeBatch(db);
    for (const notification of page.docs) {
      batch.update(notification.ref, { read: true, readAt: serverTimestamp() });
    }
    await batch.commit();
    if (page.size < 400) break;
    page = await getDocs(query(q, startAfter(page.docs[page.size - 1]), limit(400)));
  }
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

export async function adminVerifyListingBackend(listingId: string, isVerified: boolean, note?: string, reviewedVersion?: string): Promise<void> {
  if (reviewedVersion) {
    await reviewListingV2({ listingId, version: reviewedVersion, approve: isVerified, note: note || '' });
    return;
  }
  const revSnap = await getDoc(doc(db, 'listingRevisions', listingId));
  if (!revSnap.exists()) {
    throw new Error('No pending listing submission found. Ask the host to save and re-submit the listing for V2 content review.');
  }
  const rev = revSnap.data() || {};
  if (rev.status === 'approved' && isVerified) return;
  if (!rev.version || rev.status !== 'pending') {
    throw new Error('This listing revision is not awaiting content review.');
  }
  await reviewListingV2({
    listingId,
    version: rev.version,
    approve: isVerified,
    note: note || (isVerified ? 'Listing content approved by admin' : 'Changes requested by admin'),
  });
}

export async function adminUpdateUserStatusBackend(userId: string, status: string): Promise<void> {
  const ref = doc(db, 'users', userId);
  await updateDoc(ref, { status, updatedAt: serverTimestamp() });
}

export async function adminResolveReportBackend(reportId: string, action: string, outcome?: string, internalNote?: string): Promise<void> {
  const ref = doc(db, 'reports', reportId);
  await updateDoc(ref, {
    status: action,
    ...(outcome ? { outcome } : {}),
    ...(internalNote ? { internalNote: internalNote.slice(0, 2000) } : {}),
    ...(action === 'resolved' || action === 'dismissed' ? { resolvedAt: serverTimestamp() } : {}),
  });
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
  const placeSnapshot = gatewayDocument((await readDiscovery({ action: 'place', id: listingId })).record);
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

export function subscribeUserApplications(applicantId: string, onUpdate: (items: any[]) => void, onError: (error: unknown) => void = () => { }): () => void {
  let disposed = false, generation = 0;
  const placeCache = new Map<string, Promise<any>>();
  function lookupPlace(id: string) {
    const cached = placeCache.get(id);
    if (cached) return cached;
    const pending = readDiscovery({ action: 'place', id, allowUnavailable: true }).then(({ record, unavailable }) => {
      if (unavailable || !record) {
        placeCache.delete(id);
        return null;
      }
      return record;
    }).catch(error => {
      placeCache.delete(id);
      if (!disposed && error?.code !== 'functions/not-found') {
        console.warn('Application listing metadata unavailable', error?.code || 'unknown');
      }
      return null;
    });
    placeCache.set(id, pending);
    return pending;
  }
  const q = query(collection(db, 'applications'), where('applicantId', '==', applicantId));
  const unsub = onSnapshot(q, async snap => {
    const version = ++generation;
    try {
      const items = await Promise.all(snap.docs.map(async d => {
        const data = d.data();
        const p = data.listingId ? await lookupPlace(data.listingId) : null;
        const listing = p ? {
          title: p.title,
          loc: p.locality || p.city,
          rent: listingRent(p),
          photo: p.images?.[0],
          ownerId: p.ownerId,
          ownerName: p.ownerName,
          ownerAvatar: p.ownerAvatar || p.ownerPhoto,
          ownerVerified: p.isOwnerVerified === true,
          viewerCompatibility: p.viewerCompatibility,
        } : null;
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
          listingTitle: listing?.title || data.listingTitle || 'Room Listing',
          listingLocality: listing?.loc || '',
          listingLoc: listing?.loc || '',
          listingRent: listing?.rent ?? null,
          listingPhoto: listing?.photo || '',
          status: data.status || 'pending',
          roomId: data.roomId || (applicantId && (data.ownerId || listing?.ownerId) ? deterministicChatRoomId(applicantId, data.ownerId || listing?.ownerId) : ''),
          decisionReason: typeof data.decisionReason === 'string' ? data.decisionReason : '',
          moveIn: typeof data.moveIn === 'string' ? data.moveIn : '',
          note: typeof data.note === 'string' ? data.note : '',
          screeningAnswers: data.screeningAnswers || {},
          matchScore: typeof listing?.viewerCompatibility?.score === 'number'
            ? listing.viewerCompatibility.score
            : null,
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
    } catch (err) {
      if (!disposed && version === generation) onError(err);
    }
  }, (err) => {
    generation++;
    if (!disposed) onError(err);
  });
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

const PERMANENT_DETAIL_READ_ERRORS = new Set([
  'functions/not-found',
  'functions/permission-denied',
  'functions/invalid-argument',
  'functions/unauthenticated',
  'functions/cancelled',
  'not-found',
  'permission-denied',
  'invalid-argument',
]);

async function readDiscoveryDetailWithRetry(data: Record<string, unknown>): Promise<any> {
  try {
    return await readDiscovery(data);
  } catch (error: any) {
    if (PERMANENT_DETAIL_READ_ERRORS.has(String(error?.code || ''))) throw error;
    await new Promise(resolve => setTimeout(resolve, 200));
    return readDiscovery(data);
  }
}

export async function fetchPersonByIdBackend(uid: string): Promise<RoommateItem> {
  if (!auth.currentUser) throw new Error('Sign in to view this profile.');
  const res = uid === auth.currentUser.uid ? null : await readDiscoveryDetailWithRetry({ action: 'person', id: uid, allowUnavailable: true });
  if (res?.unavailable || (res && !res.record)) throw Object.assign(new Error('Profile unavailable.'), { code: 'functions/not-found' });
  const snap = uid === auth.currentUser.uid ? await getDoc(doc(db, 'users', uid)) : gatewayDocument(res!.record);
  if (!snap.exists()) throw Object.assign(new Error('Profile unavailable.'), { code: 'functions/not-found' });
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
  try {
    const res = await readDiscoveryDetailWithRetry({ action: 'place', id, allowUnavailable: true });
    if (res?.unavailable || !res?.record) {
      throw Object.assign(new Error('Listing unavailable.'), { code: 'functions/not-found' });
    }
    snap = gatewayDocument(res.record);
  }
  catch (error) {
    if (!auth.currentUser) throw error;
    snap = await getDoc(doc(db, 'listings', id)).catch(() => null);
    if (!snap?.exists() || snap.data().ownerId !== auth.currentUser.uid) throw error;
  }
  return isManagedAccommodation(snap.data()) ? mapFirestorePG(snap, profile) : mapFirestoreListing(snap, profile);
}

export async function loadOlderMessagesBackend(
  roomId: string,
  cursor: QueryDocumentSnapshot,
  attachmentScope?: ChatAttachments
): Promise<{ messages: any[]; cursor: any; hasOlder: boolean; objectUrls: string[] }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');
  const page = await getDocs(query(collection(db, 'chatRooms', roomId, 'messages'), orderBy('createdAt', 'desc'), startAfter(cursor), limit(50)));
  if (auth.currentUser !== user) throw new Error('Account changed. Reopen the conversation.');
  const attachments = attachmentScope ?? new ChatAttachments();
  const prevUrls = new Set(attachments.urls);
  try {
    const messages = await mapConcurrent([...page.docs].reverse(), 3, snap => mapLiveChatMessage(snap, user.uid, attachments));
    if (auth.currentUser !== user) throw new Error('Account changed. Reopen the conversation.');
    const objectUrls = [...attachments.urls].filter(url => !prevUrls.has(url));
    return { messages, cursor: page.docs.at(-1) || null, hasOlder: page.docs.length === 50, objectUrls };
  } catch (error) {
    if (!attachmentScope) attachments.close();
    throw error;
  }
}

/** Record an immutable DPDP Act 2023 itemised consent audit entry. */
export async function recordDpdpConsentBackend(
  consentType: 'age_18_plus' | 'privacy_terms' | 'kyc_review' | 'roommate_discovery' | 'newsletter',
  options: { noticeVersion?: string; ageConfirmed18Plus?: boolean; granted?: boolean } = {}
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await addDoc(collection(db, 'consentLogs'), {
    userId: user.uid,
    consentType,
    noticeVersion: options.noticeVersion || '2026-12-v1',
    ageConfirmed18Plus: options.ageConfirmed18Plus === true,
    granted: options.granted !== false,
    createdAt: serverTimestamp(),
  });
}

/** Add a user to the empty-state locality waitlist ("Notify me when available"). */
export async function joinAvailabilityWaitlistBackend(params: {
  email: string;
  city: string;
  locality?: string;
  category: 'pg' | 'roommates' | 'rooms';
}): Promise<{ id: string }> {
  const email = String(params.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error('Enter a valid email address to get notified.');
  }
  const city = String(params.city || '').trim().slice(0, 80);
  if (!city) throw new Error('Select a city first.');
  const locality = String(params.locality || '').trim().slice(0, 80);
  const docRef = await addDoc(collection(db, 'availabilityWaitlist'), {
    userId: auth.currentUser?.uid || null,
    email,
    city,
    locality,
    category: params.category,
    createdAt: serverTimestamp(),
  });
  return { id: docRef.id };
}
