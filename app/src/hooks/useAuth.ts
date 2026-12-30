import { chatPushOn, clearPushOnLogout, enableChatPush } from '@/lib/chatPush';
import { DEMO_MODE_ENABLED } from '@/lib/runtimeConfig';
import type { PreferenceAnswer } from '@/lib/preferenceSchema';
import { getSafeReturnDestination } from '@/lib/roleNavigation';
import { useState, useEffect, useCallback, useSyncExternalStore } from 'react';
import {
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  getAdditionalUserInfo,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  type User as FirebaseUser,
} from 'firebase/auth';
import { collection, doc, runTransaction, getDoc, onSnapshot, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { useStore } from '@/store/useStore';
import { hydrateOwnProfile, savePrivateUserData } from '@/lib/privateUserData';
import {
  consumeGoogleRedirectReturnTo,
  readPendingGoogleRedirect,
  rememberGoogleRedirectReturnTo,
  shouldUseGoogleRedirect,
  startGoogleRedirect,
} from '@/lib/googleRedirect';
import type { UserHousingPreferences } from '@/lib/userIntent';

export function extractGooglePhoto(
  firebaseUser: FirebaseUser | null,
  additionalProfile?: Record<string, any> | null
): string {
  if (!firebaseUser && !additionalProfile) return '';
  const rawUrl =
    (additionalProfile?.picture as string) ||
    firebaseUser?.photoURL ||
    firebaseUser?.providerData?.find((p) => p.photoURL)?.photoURL ||
    '';
  if (!rawUrl) return '';
  // Upgrade Google photo resolution: replace e.g. =s96-c with =s400-c
  if (rawUrl.includes('googleusercontent.com')) {
    return rawUrl.replace(/=s\d+(-c)?$/, '=s400-c');
  }
  return rawUrl;
}

async function persistPublicUser(
  uid: string,
  data: Record<string, unknown>,
  privateFields?: { phone?: string; email?: string; workEmail?: string },
  acceptedNotice?: string
) {
  if (privateFields && (privateFields.phone || privateFields.email || privateFields.workEmail)) {
    await savePrivateUserData(uid, privateFields);
  }
  const { phone: _p, email: _e, workEmail: _w, ...rest } = data;
  // Concurrent signup/session recovery must never overwrite an existing profile.
  await runTransaction(db, async transaction => {
    const ref = doc(db, 'users', uid);
    const existing = await transaction.get(ref);
    // Only the explicit email signup checkbox supplies a notice version.
    // Commit both evidence records with the new profile, even if session recovery won the race.
    if (acceptedNotice) {
      for (const consentType of ['age_18_plus', 'privacy_terms']) {
        transaction.set(doc(collection(db, 'consentLogs')), {
          userId: uid, consentType, noticeVersion: acceptedNotice,
          ageConfirmed18Plus: true, granted: true, createdAt: serverTimestamp(),
        });
      }
    }
    if (existing.exists()) return;
    transaction.set(ref, {
      ...rest,
      phone: '',
      email: '',
      workEmail: '',
      updatedAt: serverTimestamp(),
    });
  });
}

declare global {
  interface Window {
    confirmationResult?: any;
  }
}

export interface UserProfile {
  preferencesV2?: { schemaVersion: 2; revision: number; answers: Record<string, PreferenceAnswer> };
  uid: string;
  phone: string;
  name: string;
  email: string;
  role: 'seeker' | 'owner' | null;
  city: string;
  localities: string[];
  budget: number;
  budgetMin?: number;
  preferredRoomTypes?: string[];
  roommateGenderPreference?: 'Any' | 'Female' | 'Male';
  moveInDate: string;
  profession: string;
  company: string;
  bio?: string;
  age: number;
  gender: string;
  avatar: string;
  geoLocation?: { lat: number; lng: number; formattedAddress?: string } | null;
  quizAnswers: Record<string, string>;
  personalLifestyle?: { version: 1; answers: Record<string, string> };
  occupancyPreference?: string;
  preferencesComplete?: boolean;
  onboardingComplete: boolean;
  intentOnboardingComplete?: boolean;
  intentSelectedAt?: string;
  isPremium: boolean;
  isVerified: boolean;
  phoneVerified?: boolean;
  connectsUsed: number;
  connectsLimit: number;
  verificationLevel: number;
  settings?: Record<string, any>;
  locality?: string;
  // Persisted user action arrays
  savedProfileIds: string[];   // UIDs of saved match profiles
  savedRoomIds: string[];      // IDs of saved listings
  skippedUserIds: string[];    // UIDs excluded from match feed
  blockedUserIds: string[];    // UIDs blocked by user
  savedSearches?: {            // Saved search filters
    id: string;
    filters: any;
    name: string;
    createdAt: any;
  }[];
  workEmail?: string;
  workEmailVerified?: boolean;
  whatsappNumber?: string;
  socialLinks?: {
    linkedin?: string;
    instagram?: string;
  };
  ownerType?: string;
  propertyBasics?: any;
  householdExpectations?: any;
  preferences?: any;
  housingIntent?: string;
  housingPreferences?: UserHousingPreferences;
  /** Explicit opt-in to appear in the roommate discovery directory. */
  roommateDiscoveryEnabled?: boolean;
  /** Server-stamped consent version (1 = current explicit consent). */
  roommateDiscoveryConsentVersion?: number;
  preferredRoomType?: string;
  state?: string;
  status?: string;
  lastActiveAt?: any;
  createdAt: any;
  updatedAt: any;
}

interface AuthSingletonState {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  isLoading: boolean;
  error: string | null;
}

let stopProfileSnapshot: (() => void) | null = null;
let authSingleton: AuthSingletonState = {
  user: auth?.currentUser ?? null,
  profile: null,
  isLoading: Boolean(auth),
  error: null,
};

const authListeners = new Set<() => void>();

function getAuthSnapshot(): AuthSingletonState {
  return authSingleton;
}

function subscribeAuth(cb: () => void) {
  authListeners.add(cb);
  return () => {
    authListeners.delete(cb);
  };
}

function setAuthSingleton(partial: Partial<AuthSingletonState>) {
  // Auth can change in another tab without calling this tab's logout handler.
  if ('user' in partial && authSingleton.user && partial.user?.uid !== authSingleton.user.uid) {
    useStore.getState().resetAll();
    partial = { profile: null, ...partial };
  }
  if ('profile' in partial) profileRevision++;
  authSingleton = { ...authSingleton, ...partial };
  authListeners.forEach(cb => cb());
}

let authListenerInitialized = false;
let authLoadGeneration = 0;
let profileRevision = 0;
let activeSignupUid: string | null = null;

function initSharedAuthListener() {
  if (authListenerInitialized || !auth) return;
  authListenerInitialized = true;

  // Fallback timer: outlasts getDoc (2500ms) + hydrateOwnProfile (2000ms) so UI doesn't see user without profile early.
  let safetyTimer: any = null;
  const resetSafetyTimer = () => {
    if (safetyTimer) clearTimeout(safetyTimer);
    safetyTimer = setTimeout(() => {
      if (authSingleton.isLoading) {
        console.warn('[useAuth] Auth loading timed out after 5000ms, releasing UI.');
        setAuthSingleton({ isLoading: false });
      }
    }, 5000);
  };
  resetSafetyTimer();

  void readPendingGoogleRedirect(auth).then((redirectResult) => {
    const returnTo = getSafeReturnDestination(consumeGoogleRedirectReturnTo());
    if (redirectResult?.user && returnTo && typeof window !== 'undefined') {
      const location = window.location;
      if (returnTo !== location.pathname + location.search + location.hash) location.replace(returnTo);
    }
  });

  onAuthStateChanged(
    auth,
    async (firebaseUser) => {
      stopProfileSnapshot?.(); stopProfileSnapshot = null;
      const generation = ++authLoadGeneration;
      const isCurrent = () => generation === authLoadGeneration && auth.currentUser?.uid === firebaseUser?.uid;

      try {
        if (firebaseUser) {
          if (chatPushOn(firebaseUser.uid)) void enableChatPush(firebaseUser, true).catch(() => {});
          const sameSignedInUser =
            authSingleton.user?.uid === firebaseUser.uid &&
            authSingleton.profile?.uid === firebaseUser.uid;
          if (!sameSignedInUser) {
            setAuthSingleton({ user: firebaseUser, profile: null, isLoading: true, error: null });
            resetSafetyTimer();
          } else {
            setAuthSingleton({ user: firebaseUser, error: null });
          }

          const userRef = doc(db, 'users', firebaseUser.uid);
          let profileSnap: any = null;
          try {
            profileSnap = await Promise.race([
              getDoc(userRef),
              new Promise<any>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500))
            ]);
          } catch (snapErr) {
            console.warn('[useAuth] Profile getDoc note:', snapErr);
          }

          if (!isCurrent()) {
            if (generation === authLoadGeneration) setAuthSingleton({ isLoading: false });
            return;
          }

          if (!profileSnap) throw new Error('Your account could not be read. Retry without creating another account.');
          if (profileSnap.exists()) {
            const data = { ...profileSnap.data(), uid: firebaseUser.uid } as UserProfile;
            const googlePhoto = extractGooglePhoto(firebaseUser);
            if (googlePhoto && (!data.avatar || data.avatar.trim() === '' || data.avatar.includes('dicebear'))) {
              data.avatar = googlePhoto;
            }
            let hydrated: any = data;
            try {
              hydrated = await Promise.race([
                hydrateOwnProfile({ ...data, uid: firebaseUser.uid }),
                new Promise<any>((resolve) => setTimeout(() => resolve(data), 2000))
              ]);
            } catch {
              hydrated = data;
            }
            if (!isCurrent()) {
              if (generation === authLoadGeneration) setAuthSingleton({ isLoading: false });
              return;
            }
            if (safetyTimer) clearTimeout(safetyTimer);
            setAuthSingleton({ user: firebaseUser, profile: hydrated, isLoading: false, error: null });
          } else {
            if (activeSignupUid === firebaseUser.uid) {
              if (safetyTimer) clearTimeout(safetyTimer);
              return;
            }
            const createdProfile = authSingleton.profile?.uid === firebaseUser.uid ? authSingleton.profile : null;
            if (createdProfile) {
              if (safetyTimer) clearTimeout(safetyTimer);
              setAuthSingleton({ user: firebaseUser, profile: createdProfile, isLoading: false, error: null });
            } else {
              try {
                const defaultName = firebaseUser.displayName || (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'User');
                const googlePhoto = extractGooglePhoto(firebaseUser);
                const phone = firebaseUser.phoneNumber || '';
                const email = firebaseUser.email || '';
                const newProfile: UserProfile = {
                  uid: firebaseUser.uid,
                  phone: '',
                  name: defaultName,
                  email: '',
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
                  avatar: googlePhoto || '',
                  quizAnswers: {},
                  onboardingComplete: false,
                  isPremium: false,
                  connectsUsed: 0,
                  connectsLimit: 15,
                  verificationLevel: 0,
                  isVerified: false,
                  status: 'active',
                  workEmailVerified: false,
                  savedProfileIds: [],
                  savedRoomIds: [],
                  skippedUserIds: [],
                  blockedUserIds: [],
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                };
                await persistPublicUser(
                  firebaseUser.uid,
                  newProfile as unknown as Record<string, unknown>,
                  { phone, email }
                );
                if (!isCurrent()) {
                  if (generation === authLoadGeneration) setAuthSingleton({ isLoading: false });
                  return;
                }
                const hydrated = await hydrateOwnProfile({ ...newProfile, phone, email }).catch(() => newProfile);
                if (!isCurrent()) return;
                if (safetyTimer) clearTimeout(safetyTimer);
                setAuthSingleton({ user: firebaseUser, profile: hydrated, isLoading: false, error: null });
              } catch (healErr) {
                if (!isCurrent()) return;
                console.warn('Self-healing fallback user profile note:', healErr);
                if (safetyTimer) clearTimeout(safetyTimer);
                setAuthSingleton({ user: firebaseUser, profile: null, isLoading: false, error: null });
              }
            }
          }
        } else {
          if (safetyTimer) clearTimeout(safetyTimer);
          setAuthSingleton({ user: null, profile: null, isLoading: false, error: null });
        }
      } catch (err: any) {
        if (!isCurrent()) return;
        if (safetyTimer) clearTimeout(safetyTimer);
        console.error('Unable to read user profile during auth load:', err);
        setAuthSingleton({ user: firebaseUser, profile: null, isLoading: false, error: 'Unable to load profile data. Please refresh or contact support.' });
      } finally {
        if (firebaseUser && isCurrent()) {
          let firstSnapshot = true;
          let baselineProfileSig = '';
          if (authSingleton.profile && authSingleton.profile.uid === firebaseUser.uid) {
            baselineProfileSig = String((authSingleton.profile.updatedAt as any)?.toMillis?.() ?? authSingleton.profile.updatedAt ?? '');
          }
          try {
            stopProfileSnapshot = onSnapshot(doc(db, 'users', firebaseUser.uid), async snapshot => {
              if (!isCurrent()) return;
              const initial = firstSnapshot;
              firstSnapshot = false;
              if (!snapshot.exists()) {
                setAuthSingleton({ profile: null, isLoading: false, error: 'Your profile is unavailable. Please refresh or contact support.' });
                return;
              }
              const rawSnapData = snapshot.data() as Record<string, any>;
              const snapSig = String(rawSnapData.updatedAt?.toMillis?.() ?? rawSnapData.updatedAt ?? '');
              if (initial && baselineProfileSig && snapSig === baselineProfileSig && authSingleton.profile?.uid === firebaseUser.uid) {
                return;
              }
              const version = ++profileRevision;
              const profile = { ...rawSnapData, uid: firebaseUser.uid } as UserProfile;
              const googlePhoto = extractGooglePhoto(firebaseUser);
              if (googlePhoto && (!profile.avatar?.trim() || profile.avatar.includes('dicebear'))) profile.avatar = googlePhoto;
              const data = await hydrateOwnProfile(profile);
              if (isCurrent() && version === profileRevision) setAuthSingleton({ profile: data, error: null, isLoading: false });
            }, error => {
              if (!isCurrent()) return;
              profileRevision++;
              setAuthSingleton({ ...(['permission-denied', 'unauthenticated'].includes(error.code) ? { profile: null } : {}), error: 'Account updates could not refresh. Retry or contact support.' });
            });
          } catch (error) {
            console.warn('[useAuth] Profile subscription failed:', error);
            if (isCurrent()) setAuthSingleton({ error: 'Account updates could not start. Please refresh.' });
          }
        }
        if (generation === authLoadGeneration && authSingleton.isLoading) {
          setAuthSingleton({ isLoading: false });
        }
      }
    },
    (err) => {
      ++authLoadGeneration;
      stopProfileSnapshot?.(); stopProfileSnapshot = null;
      if (safetyTimer) clearTimeout(safetyTimer);
      console.warn('[useAuth] onAuthStateChanged error:', err);
      setAuthSingleton({ user: null, profile: null, isLoading: false, error: null });
    }
  );
}


export function useAuth() {
  useEffect(initSharedAuthListener, []);
  const state = useSyncExternalStore(subscribeAuth, getAuthSnapshot, getAuthSnapshot);
  const { user, profile, isLoading, error } = state;

  const setError = useCallback((err: string | null) => {
    setAuthSingleton({ error: err });
  }, []);

  const setUser = useCallback((u: FirebaseUser | null) => {
    if (u && auth.currentUser?.uid !== u.uid) return;
    setAuthSingleton({ user: u });
  }, []);

  const setProfile = useCallback((p: UserProfile | null) => {
    if (p && auth.currentUser?.uid !== p.uid) return;
    setAuthSingleton({ profile: p });
  }, []);

  const applyOptimisticProfile = useCallback((patch: Partial<UserProfile>, uid?: string) => {
    const targetUid = uid || auth.currentUser?.uid;
    if (!targetUid || auth.currentUser?.uid !== targetUid) return;
    const base = authSingleton.profile && authSingleton.profile.uid === targetUid
      ? authSingleton.profile
      : null;
    if (!base) return;
    setAuthSingleton({
      profile: {
        ...base,
        ...patch,
        housingPreferences: patch.housingPreferences
          ? { ...(base.housingPreferences || { activeIntents: [] }), ...patch.housingPreferences }
          : base.housingPreferences,
      },
    });
  }, []);

  const refreshProfile = useCallback(async (uid?: string): Promise<UserProfile | null> => {
    const currentUser = auth.currentUser;
    const profileUid = uid || currentUser?.uid;
    if (!profileUid || profileUid !== currentUser?.uid) return null;
    const generation = authLoadGeneration;
    const revision = profileRevision;

    try {
      const profileSnap = await getDoc(doc(db, 'users', profileUid));
      if (profileSnap.exists()) {
        const rawData = profileSnap.data() as UserProfile;
        const googlePhoto = extractGooglePhoto(currentUser);
        if (googlePhoto && (!rawData.avatar || rawData.avatar.trim() === '' || rawData.avatar.includes('dicebear'))) {
          rawData.avatar = googlePhoto;
        }
        const data = await hydrateOwnProfile({ ...rawData, uid: profileUid });
        if (generation !== authLoadGeneration || auth.currentUser?.uid !== profileUid) return null;
        if (revision !== profileRevision) return authSingleton.profile?.uid === profileUid ? authSingleton.profile : null;
        setProfile(data);
        return data;
      }
    } catch (err: any) {
      console.error('Unable to refresh profile:', err);
    }
    return null;
  }, [setProfile]);

  /**
   * Sign in with email + password.
   * Returns { isNew, role, onboardingComplete } for post-login routing.
   */
  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<{ isNew: boolean; role: string | null; onboardingComplete: boolean; intentOnboardingComplete: boolean; user: FirebaseUser; profile: UserProfile | null }> => {
      setError(null);
      try {
        const result = await signInWithEmailAndPassword(auth, email, password);
        const firebaseUser = result.user;
        activeSignupUid = firebaseUser.uid;

        try {
          const userRef = doc(db, 'users', firebaseUser.uid);
          const userSnap = await getDoc(userRef);
          const isNew = !userSnap.exists();

          if (isNew) {
            const defaultName = firebaseUser.displayName || email.split('@')[0];
            const phone = firebaseUser.phoneNumber || '';
            const userEmail = firebaseUser.email || email;
            const newProfile: UserProfile = {
              uid: firebaseUser.uid,
              phone: '',
              name: defaultName,
              email: '',
              role: null,
              city: '',
              localities: [],
              budget: 0,
              moveInDate: '',
              profession: '',
              company: '',
              bio: '',
              // Sprint 4A (truth): age/gender are NOT invented at signup.
              age: 0,
              gender: '',
              avatar: firebaseUser.photoURL || '',
              quizAnswers: {},
              onboardingComplete: false,
              isPremium: false,
              connectsUsed: 0,
              connectsLimit: 15,
              // Sprint 4A (truth): unverified by default — no implied verification.
              verificationLevel: 0,
              isVerified: false,
              workEmailVerified: false,
              savedProfileIds: [],
              savedRoomIds: [],
              skippedUserIds: [],
              blockedUserIds: [],
              status: 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await persistPublicUser(
              firebaseUser.uid,
              newProfile as unknown as Record<string, unknown>,
              { phone, email: userEmail }
            );
            setProfile(await hydrateOwnProfile({ ...newProfile, phone, email: userEmail }));
            setUser(firebaseUser);
            return { isNew: true, role: null, onboardingComplete: false, intentOnboardingComplete: false, user: firebaseUser, profile: newProfile };
          } else {
            const data = userSnap.data() as UserProfile;
            const hydrated = await hydrateOwnProfile({ ...data, uid: firebaseUser.uid });
            setProfile(hydrated);
            setUser(firebaseUser);
            const hasIntent = Boolean(
              data.intentOnboardingComplete === true ||
              data.onboardingComplete === true ||
              (typeof data.housingIntent === 'string' && data.housingIntent.trim().length > 0) ||
              (Array.isArray(data.housingPreferences?.activeIntents) && data.housingPreferences.activeIntents.length > 0) ||
              data.role === 'owner' || data.role === 'seeker'
            );
            return { isNew: false, role: data.role || null, onboardingComplete: !!data.onboardingComplete, intentOnboardingComplete: hasIntent, user: firebaseUser, profile: hydrated };
          }
        } finally {
          activeSignupUid = null;
        }
      } catch (err: any) {
        let msg = err.message || 'Sign in failed';
        if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
          msg = 'Invalid email or password. Please try again.';
        } else if (err.code === 'auth/too-many-requests') {
          msg = 'Too many failed attempts. Please try again later.';
        }
        setError(msg);
        const thrownError: any = new Error(msg);
        thrownError.code = err.code;
        throw thrownError;
      }
    },
    [setError, setProfile, setUser]
  );

  /**
   * Create account with email + password.
   * Creates a minimal Firestore profile; caller lands on /explore and can calibrate via Matching Preferences.
   */
  const signUpWithEmail = useCallback(
    async (email: string, password: string, fullName?: string, acceptedNotice?: string): Promise<{ isNew: boolean; role: string | null; onboardingComplete: boolean; intentOnboardingComplete: boolean; email: string | null; user: FirebaseUser }> => {
      setError(null);
      try {
        const result = await createUserWithEmailAndPassword(auth, email, password);
        const firebaseUser = result.user;
        activeSignupUid = firebaseUser.uid;

        try {
          const userEmail = firebaseUser.email || email;
          const resolvedName = (fullName && fullName.trim()) || (userEmail ? userEmail.split('@')[0] : 'User');
          const newProfile: Partial<UserProfile> = {
            uid: firebaseUser.uid,
            phone: '',
            name: resolvedName,
            email: '',
            role: null,
            city: '',
            localities: [],
            // BUG-2 FIX: budget is collected during onboarding, not fabricated.
            budget: 0,
            moveInDate: '',
            profession: '',
            company: '',
            age: 0,
            gender: '',
            avatar: '',
            quizAnswers: {},
            onboardingComplete: false,
            isPremium: false,
            connectsUsed: 0,
            connectsLimit: 15,
            verificationLevel: 0,
            isVerified: false,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await persistPublicUser(
            firebaseUser.uid,
            newProfile as Record<string, unknown>,
            { email: userEmail, phone: '' },
            acceptedNotice
          );
          setProfile(await hydrateOwnProfile({ ...newProfile, uid: firebaseUser.uid, email: userEmail } as UserProfile));
          setUser(firebaseUser);
          return {
            isNew: true,
            role: null,
            onboardingComplete: false,
            intentOnboardingComplete: false,
            email: userEmail,
            user: firebaseUser,
          };
        } finally {
          activeSignupUid = null;
        }
      } catch (err: any) {
        let msg = err.message || 'Account creation failed';
        if (err.code === 'auth/email-already-in-use') {
          msg = 'An account with this email already exists. Try signing in.';
        } else if (err.code === 'auth/invalid-email') {
          msg = 'Please enter a valid email address.';
        } else if (err.code === 'auth/weak-password') {
          msg = 'Password is too weak. Use at least 8 characters.';
        }
        setError(msg);
        throw new Error(msg);
      }
    },
    [setError, setProfile, setUser]
  );

  /**
   * Send a password reset email.
   */
  const resetPassword = useCallback(async (email: string): Promise<void> => {
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err: any) {
      let msg = err.message || 'Failed to send reset email';
      if (err.code === 'auth/user-not-found') {
        msg = 'No account found with this email address.';
      }
      setError(msg);
      throw new Error(msg);
    }
  }, [setError]);

  /**
   * Google Sign-in flow
   * Continues seamlessly, creates profile if new.
   */
  const signInWithGoogle = useCallback(async (returnTo?: string): Promise<{ isNew: boolean; role?: string | null; onboardingComplete?: boolean; intentOnboardingComplete?: boolean; email?: string | null; hasPhone: boolean; user?: FirebaseUser; profile?: UserProfile | null }> => {
    setError(null);
    const provider = new GoogleAuthProvider();
    try {
      const result = await signInWithPopup(auth, provider);
      const firebaseUser = result.user;
      activeSignupUid = firebaseUser.uid;

      try {
        const additionalInfo = getAdditionalUserInfo(result);
        const googlePhoto = extractGooglePhoto(firebaseUser, additionalInfo?.profile);

        const userRef = doc(db, 'users', firebaseUser.uid);
        const userSnap = await getDoc(userRef);
        const isNew = !userSnap.exists();

        if (isNew) {
          const defaultName = firebaseUser.displayName || (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'User');
          const phone = firebaseUser.phoneNumber || '';
          const email = firebaseUser.email || '';
          const newProfile: UserProfile = {
            uid: firebaseUser.uid,
            phone: '',
            name: defaultName,
            email: '',
            role: null,
            city: '',
            localities: [],
            budget: 0,
            moveInDate: '',
            profession: '',
            company: '',
            bio: '',
            // Sprint 4A (truth): age/gender are NOT invented at signup.
            age: 0,
            gender: '',
            avatar: googlePhoto || '',
            quizAnswers: {},
            onboardingComplete: false,
            isPremium: false,
            connectsUsed: 0,
            connectsLimit: 15,
            // Sprint 4A (truth): unverified by default — no implied verification.
            verificationLevel: 0,
            isVerified: false,
            status: 'active',
            workEmailVerified: false,
            savedProfileIds: [],
            savedRoomIds: [],
            skippedUserIds: [],
            blockedUserIds: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await persistPublicUser(
            firebaseUser.uid,
            newProfile as unknown as Record<string, unknown>,
            { phone, email }
          );
          setProfile(await hydrateOwnProfile({ ...newProfile, phone, email }));
          setUser(firebaseUser);
          const hasPhone = !!firebaseUser.phoneNumber;
          return { isNew: true, role: null, onboardingComplete: false, intentOnboardingComplete: false, email: firebaseUser.email, hasPhone, user: firebaseUser, profile: newProfile };
        } else {
          const existingProfile = userSnap.data() as UserProfile;
          if (googlePhoto && (!existingProfile.avatar || existingProfile.avatar.trim() === '' || existingProfile.avatar.includes('dicebear'))) {
            existingProfile.avatar = googlePhoto;
          }
          const hydrated = await hydrateOwnProfile({ ...existingProfile, uid: firebaseUser.uid });
          setProfile(hydrated);
          setUser(firebaseUser);
          const hasPhone = existingProfile.phoneVerified === true || !!firebaseUser.phoneNumber || !!(hydrated.phone && hydrated.phone.trim().length > 0);
          const hasIntent = Boolean(
            existingProfile.intentOnboardingComplete === true ||
            existingProfile.onboardingComplete === true ||
            (typeof existingProfile.housingIntent === 'string' && existingProfile.housingIntent.trim().length > 0) ||
            (Array.isArray(existingProfile.housingPreferences?.activeIntents) && existingProfile.housingPreferences.activeIntents.length > 0) ||
            existingProfile.role === 'owner' || existingProfile.role === 'seeker'
          );
          return { isNew: false, role: existingProfile.role || null, onboardingComplete: !!existingProfile.onboardingComplete, intentOnboardingComplete: hasIntent, email: firebaseUser.email, hasPhone, user: firebaseUser, profile: hydrated };
        }
      } finally {
        activeSignupUid = null;
      }
    } catch (err: any) {
      if (shouldUseGoogleRedirect(err?.code)) {
        rememberGoogleRedirectReturnTo(returnTo);
        await startGoogleRedirect(auth, provider);
      }
      let msg = err.message || 'Google Sign-in failed';
      if (err.code === 'auth/popup-closed-by-user') {
        msg = 'Sign-in cancelled.';
      }
      setError(msg);
      const thrownError: any = new Error(msg);
      thrownError.code = err.code;
      throw thrownError;
    }
  }, [setError, setProfile, setUser]);

  const createDemoAccount = useCallback(async (role: 'seeker' | 'owner'): Promise<void> => {
    setError(null);
    if (!DEMO_MODE_ENABLED) throw new Error('Demo sign-in is unavailable.');
    const stamp = Date.now();
    const demoEmail = `demo.${role}.${stamp}@nestmate.app`;
    const demoPassword = `Demo!${crypto.randomUUID()}`;
    const userCred = await createUserWithEmailAndPassword(auth, demoEmail, demoPassword);
    const uid = userCred.user.uid;
    activeSignupUid = uid;
    try {
      const publicDoc: UserProfile = {
        uid,
        name: role === 'seeker' ? 'Rohan (Demo Seeker)' : 'Priya (Demo Owner)',
        isDemo: true,
        phone: '',
        email: '',
        role,
        age: role === 'seeker' ? 25 : 28,
        gender: role === 'seeker' ? 'male' : 'female',
        city: 'Chennai',
        localities: role === 'seeker' ? ['Velachery', 'Adyar'] : ['Anna Nagar'],
        ...(role === 'seeker'
          ? {
            profession: 'Software Engineer',
            company: 'Zoho',
            budget: 12000,
            budgetMin: 8000,
            housingIntent: 'find_room',
            housingPreferences: {
              activeIntents: ['find_room'],
              preferredCities: ['Chennai'],
              preferredLocalities: ['Velachery', 'Adyar'],
              budgetMin: 8000,
              budgetMax: 12000,
            },
            preferredRoomTypes: ['Private room'],
            roommateGenderPreference: 'Any',
            personalLifestyle: {
              version: 1,
              answers: { diet: 'veg', smoking: 'never', sleep: 'early', cleanliness: 'high', guests: 'rarely', petsOwnership: 'none' },
            },
            quizAnswers: {
              diet: 'Vegetarian', food_pref: 'veg',
              smoke: 'Non-smoker', smoking: 'never',
              sleep: 'Early riser', sleep_time: 'before_10',
              clean: 'Very tidy', cleanliness: 'very',
              guests: 'Rarely', pets: 'no', roommate_gender: 'any',
            },
          }
          : {
            profession: 'Homeowner',
            company: '',
            budget: 0,
            housingIntent: 'have_room',
            housingPreferences: { activeIntents: ['have_room'] },
            quizAnswers: {},
            savedRoomIds: [],
          }),
        bio: '',
        moveInDate: '',
        avatar: '',
        onboardingComplete: true,
        isPremium: false,
        isVerified: false,
        verificationLevel: 0,
        status: 'active',
        workEmailVerified: false,
        connectsUsed: 0,
        connectsLimit: 15,
        savedProfileIds: [],
        savedRoomIds: [],
        skippedUserIds: [],
        blockedUserIds: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } as UserProfile & { isDemo: boolean };

      await persistPublicUser(uid, publicDoc as unknown as Record<string, unknown>, {
        phone: role === 'seeker' ? '+919999900001' : '+919999900002',
        email: demoEmail,
      });
      setProfile(await hydrateOwnProfile({
        ...publicDoc,
        phone: role === 'seeker' ? '+919999900001' : '+919999900002',
        email: demoEmail,
      }));
      setUser(userCred.user);
    } finally {
      activeSignupUid = null;
    }
  }, [setError, setProfile, setUser]);

  const logout = useCallback(async () => {
    const member = auth.currentUser;
    if (member) await clearPushOnLogout(member).catch(() => {});
    if (auth.currentUser !== member) return;
    await signOut(auth);
    if (auth.currentUser) return;
    setUser(null);
    setProfile(null);
    useStore.getState().resetAll();
  }, [setProfile, setUser]);

  return {
    user,
    profile,
    isLoading,
    isAuthenticated: !!user,
    error,
    // Email/Password auth (primary)
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    // Google auth
    signInWithGoogle,
    createDemoAccount,
    // Shared
    logout,
    refreshProfile,
    applyOptimisticProfile,
  };
}
