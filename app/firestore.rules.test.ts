/**
 * Sprint 3C — Firestore Security Rules emulator tests.
 *
 * MANDATORY production-readiness gate: these tests exercise the REAL
 * security rules against the Firebase Firestore Emulator — not source-code
 * inspection. They cover positive AND negative cases for the highest-risk
 * authorization boundaries:
 *
 *   - connections: creation, listing attribution ownership enforcement
 *   - users: trust fields (isVerified etc.) admin-only writes
 *   - reports: reporter identity binding, admin-only reads
 *   - listings: suspended/banned owners blocked
 *   - chat: participant authorization
 *
 * Run with:  npm run test:rules   (starts the Firestore emulator)
 * The suite is SKIPPED unless RUN_RULES_TESTS=1 so plain `npm test`
 * never fails due to a missing emulator.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import {
    assertSucceeds,
    assertFails,
    initializeTestEnvironment,
    type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
    doc,
    setDoc,
    getDoc,
    getDocs,
    query,
    where,
    collection,
    addDoc,
    updateDoc,
    writeBatch,
    runTransaction,
    serverTimestamp,
    type Firestore,
} from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildMatchingPreferencesUpdate } from './src/lib/profileEditor';

const runRules = process.env.RUN_RULES_TESTS === '1';
const d = runRules ? describe : describe.skip;

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-nestmate';
const RULES_PATH = resolve(__dirname, 'firestore.rules');

const ADMIN_EMAIL = 'admin@nestmate.test';

// Fixture UIDs
const SEEKER = 'seeker-1';
const OWNER = 'owner-1';
const OTHER_OWNER = 'owner-2';
const ATTACKER = 'attacker-1';
const ROLE_FREE_MEMBER = 'role-free-member';
const DISCOVERABLE = 'discoverable-1';

function validListing(overrides: Record<string, unknown> = {}) {
    return {
        title: 'Legitimate Pending Room',
        ownerId: OWNER,
        city: 'Chennai',
        locality: 'Adyar',
        flatType: '2 BHK',
        furnishing: 'Furnished',
        totalRent: 24000,
        partnerShare: 12000,
        partnersNeeded: 1,
        images: [],
        amenities: [],
        houseRules: [],
        screeningQuestions: [],
        status: 'pending_verification',
        ownerVerified: false,
        publicationVersion: 2,
        ...overrides,
    };
}

let env: RulesTestEnvironment;

// rules-unit-testing bundles its own firebase types; cast to the app's
// Firestore so the shared firebase/firestore helpers type-check.
function fsOf(raw: ReturnType<RulesTestEnvironment['authenticatedContext']> extends never ? never : { firestore(): unknown }): Firestore {
    return raw.firestore() as unknown as Firestore;
}

/**
 * Rules-DISABLED fixture writes. The temporary context is terminated when
 * the callback returns, so ALL writes must happen inside `fn`.
 * Needed because the admins registry cannot bootstrap itself through the
 * rules (chicken-and-egg).
 */
async function seedDisabled<T = void>(fn: (db: Firestore) => Promise<T>): Promise<T> {
    return await env.withSecurityRulesDisabled(async (ctx) => {
        return await fn(fsOf(ctx));
    });
}

/** Admin context THROUGH THE RULES (requires admins/{email} to exist). */
function adminDb(): Firestore {
    return fsOf(env.authenticatedContext('seed-admin', { email: ADMIN_EMAIL, email_verified: true }));
}
function seekerDb(): Firestore {
    return fsOf(env.authenticatedContext(SEEKER));
}
function ownerDb(): Firestore {
    return fsOf(env.authenticatedContext(OWNER));
}
function attackerDb(): Firestore {
    return fsOf(env.authenticatedContext(ATTACKER));
}
function discoverableDb(): Firestore {
    return fsOf(env.authenticatedContext(DISCOVERABLE));
}
function roleFreeMemberDb(): Firestore {
    return fsOf(env.authenticatedContext(ROLE_FREE_MEMBER));
}
function bannedDb(): Firestore {
    return fsOf(env.authenticatedContext('banned-1'));
}

// Preserve the authorization under test while satisfying atomic quota policy.
async function createCountedConnection(database: Firestore, data: Record<string, unknown>) {
    const connection = doc(collection(database, 'connections'));
    const account = doc(database, 'users', data.fromUserId as string);
    await runTransaction(database, async transaction => {
        const current = (await transaction.get(account)).data();
        if (current?.isPremium !== true) {
            transaction.update(account, { connectsUsed: (current?.connectsUsed ?? 0) + 1, lastConnectionId: connection.id });
        }
        transaction.set(connection, data);
        const from = data.fromUserId as string, to = data.toUserId as string;
        const lock = { participants: [from, to], connectionId: connection.id };
        transaction.set(doc(database, 'connectionPairs', `${from}___${to}`), lock);
        transaction.set(doc(database, 'connectionPairs', `${to}___${from}`), lock);
    });
    return connection;
}

async function seed() {
    await seedDisabled(async (db) => {
        // Admin registry entry (email-keyed, per ADMIN_BOOTSTRAP.md)
        await setDoc(doc(db, 'admins', ADMIN_EMAIL), { addedAt: Date.now() });
        // Users
        await setDoc(doc(db, 'users', SEEKER), { name: 'Seeker', role: 'seeker', status: 'active', onboardingComplete: true });
        await setDoc(doc(db, 'users', OWNER), { name: 'Owner', role: 'owner', status: 'active', onboardingComplete: true });
        await setDoc(doc(db, 'users', OTHER_OWNER), { name: 'Other Owner', role: 'owner', status: 'active', onboardingComplete: true });
        await setDoc(doc(db, 'users', ATTACKER), { name: 'Attacker', role: 'seeker', status: 'active', onboardingComplete: true });
        await setDoc(doc(db, 'users', DISCOVERABLE), {
            name: 'Discoverable', role: 'seeker', status: 'active', onboardingComplete: true,
            roommateDiscoveryConsentVersion: 1, roommateDiscoveryEnabled: true,
        });
        await setDoc(doc(db, 'users', 'banned-1'), { name: 'Banned', role: 'owner', status: 'banned', onboardingComplete: true });
        // Listings
        await setDoc(doc(db, 'listings', 'listing-owned-by-owner'), { title: 'Room A', ownerId: OWNER, city: 'Chennai', status: 'active' });
        await setDoc(doc(db, 'listings', 'listing-owned-by-other'), { title: 'Room B', ownerId: OTHER_OWNER, city: 'Chennai', status: 'active' });
        await setDoc(doc(db, 'publicProfiles', DISCOVERABLE), {
            uid: DISCOVERABLE, displayName: 'Discoverable', city: 'Chennai', localities: ['Adyar'],
            roommateDiscoveryEnabled: true, discoverySetupVersion: 1, schemaVersion: 1,
        });
        await setDoc(doc(db, 'listings', 'approved-public-listing'), { ownerId: OWNER, status: 'active' });
        await setDoc(doc(db, 'publicListings', 'approved-public-listing'), {
            title: 'Approved Public Room', city: 'Chennai', locality: 'Adyar',
            flatType: '2 BHK', furnishing: 'Furnished', totalRent: 24000, partnerShare: 12000,
            amenities: [], images: [], status: 'active', ownerVerified: true, schemaVersion: 1,
        });
    });
}

d('Firestore security rules (emulator)', () => {
    beforeAll(async () => {
        const hostAndPort = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
        const [host, portStr] = hostAndPort.split(':');
        const port = Number(portStr || 8080);
        env = await initializeTestEnvironment({
            projectId: PROJECT_ID,
            firestore: {
                host,
                port,
                rules: readFileSync(RULES_PATH, 'utf8'),
            },
        });
        // The emulator can remain running between test commands. Clear its
        // project data so static fixture IDs behave identically on every run.
        await env.clearFirestore();
        await seed();
    }, 30_000);

    afterAll(async () => {
        if (env) {
            await env.cleanup();
        }
    });

    beforeEach(async () => {
        // Each authorization case starts independently; an earlier pending
        // request must not make a later negative case pass for the wrong reason.
        await env.clearFirestore();
        await seed();
    });

    // ── Connections ────────────────────────────────────────────────
    it('UNAUTHENTICATED user CANNOT create a connection', async () => {
        await assertFails(
            addDoc(collection(env.unauthenticatedContext().firestore() as unknown as Firestore, 'connections'), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'pending', createdAt: serverTimestamp(),
            })
        );
    });

    it('legacy direct request creation is denied (no listingId — legacy shape)', async () => {
        await assertFails(
            createCountedConnection(seekerDb(), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'pending', createdAt: serverTimestamp(),
            })
        );
    });

    it('direct listing-context request creation is denied', async () => {
        await assertFails(
            createCountedConnection(seekerDb(), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'pending',
                listingId: 'listing-owned-by-owner', createdAt: serverTimestamp(),
            })
        );
    });

    it('ATTACKER CANNOT claim a listing owned by someone else on a connection', async () => {
        // Attacker sends interest to OWNER but attributes OTHER_OWNER's listing.
        await assertFails(
            createCountedConnection(attackerDb(), {
                fromUserId: ATTACKER, toUserId: OWNER, status: 'pending',
                listingId: 'listing-owned-by-other', createdAt: serverTimestamp(),
            })
        );
    });

    it('connection attributed to a CLOSED listing is REJECTED', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'listings', 'listing-closed'), { title: 'Closed Room', ownerId: OWNER, city: 'Chennai', status: 'closed' });
        });
        await assertFails(
            createCountedConnection(seekerDb(), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'pending',
                listingId: 'listing-closed', createdAt: serverTimestamp(),
            })
        );
    });

    it('connection attributed to a PAUSED listing is REJECTED', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'listings', 'listing-paused'), { title: 'Paused Room', ownerId: OWNER, city: 'Chennai', status: 'paused' });
        });
        await assertFails(
            createCountedConnection(seekerDb(), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'pending',
                listingId: 'listing-paused', createdAt: serverTimestamp(),
            })
        );
    });

    it('connection attributed to a FILLED listing is REJECTED', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'listings', 'listing-filled'), { title: 'Filled Room', ownerId: OWNER, city: 'Chennai', status: 'filled' });
        });
        await assertFails(
            createCountedConnection(seekerDb(), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'pending',
                listingId: 'listing-filled', createdAt: serverTimestamp(),
            })
        );
    });

    it('connection with NONEXISTENT listingId is REJECTED', async () => {
        await assertFails(
            createCountedConnection(seekerDb(), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'pending',
                listingId: 'no-such-listing', createdAt: serverTimestamp(),
            })
        );
    });

    it('room offer decisions and grant projections require the callable', async () => {
        await seedDisabled(async db => {
            await setDoc(doc(db, 'connections', 'offer-review'), {
                fromUserId: OWNER, toUserId: SEEKER, status: 'pending',
                listingId: 'room', purpose: 'room_offer', createdAt: serverTimestamp(),
            });
        });
        await assertFails(updateDoc(doc(seekerDb(), 'connections', 'offer-review'), { status: 'accepted' }));
        await assertFails(setDoc(doc(seekerDb(), 'listingPairs', SEEKER + '_' + OWNER), {
            user1: SEEKER, user2: OWNER, connectionId: 'offer-review', listingId: 'room',
        }));
    });

    it('sender CANNOT self-accept their own pending request', async () => {
        const ref = doc(seekerDb(), 'connections', 'sender-self-accept');
        await seedDisabled(async db => { await setDoc(doc(db, 'connections', ref.id), { fromUserId: SEEKER, toUserId: OWNER, status: 'pending', createdAt: serverTimestamp() }); });
        await assertFails(
            updateDoc(doc(env.authenticatedContext(SEEKER).firestore() as unknown as Firestore, 'connections', ref.id), { status: 'accepted' })
        );
    });

    // ── Server-Side Free Connection Quota (FREE_CONNECT_LIMIT = 5) ──
    it('all five direct client quota writes are denied', async () => {
        const USER_FIVE = 'seeker-limit-5';
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'users', USER_FIVE), {
                name: 'Five Connections Seeker', role: 'seeker', status: 'active',
                onboardingComplete: true, isPremium: false, connectsUsed: 0,
            });
            for (let i = 1; i <= 5; i++) {
                await setDoc(doc(db, 'users', `owner-${i}`), { name: `Owner ${i}`, status: 'active' }, { merge: true });
            }
        });
        const userDb = fsOf(env.authenticatedContext(USER_FIVE));
        for (let i = 1; i <= 5; i++) {
            await assertFails(
                createCountedConnection(userDb, {
                    fromUserId: USER_FIVE, toUserId: `owner-${i}`, status: 'pending', createdAt: serverTimestamp(),
                })
            );
            expect((await getDoc(doc(userDb, 'users', USER_FIVE))).data()?.connectsUsed).toBe(0);
        }
    });

    it('attempting 6th connection via an atomic Firestore write is REJECTED with PERMISSION_DENIED', async () => {
        const USER_EXHAUSTED = 'seeker-exhausted';
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'users', USER_EXHAUSTED), {
                name: 'Exhausted Seeker', role: 'seeker', status: 'active',
                onboardingComplete: true, isPremium: false, connectsUsed: 5,
            });
        });
        const userDb = fsOf(env.authenticatedContext(USER_EXHAUSTED));
        // Direct Firestore bypass attempt, including the otherwise valid quota update.
        await assertFails(
            createCountedConnection(userDb, {
                fromUserId: USER_EXHAUSTED, toUserId: OWNER, status: 'pending', createdAt: serverTimestamp(),
            })
        );
    });

    it('premium direct request writes are denied', async () => {
        const USER_PREMIUM = 'seeker-pro-user';
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'users', USER_PREMIUM), {
                name: 'Pro Seeker', role: 'seeker', status: 'active',
                onboardingComplete: true, isPremium: true, connectsUsed: 10,
            });
        });
        const userDb = fsOf(env.authenticatedContext(USER_PREMIUM));
        await assertFails(
            createCountedConnection(userDb, {
                fromUserId: USER_PREMIUM, toUserId: OWNER, status: 'pending', createdAt: serverTimestamp(),
            })
        );
    });

    it('seeker CANNOT decrement connectsUsed on user document to reset quota', async () => {
        const USER_TAMPER = 'seeker-tamperer';
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'users', USER_TAMPER), {
                name: 'Tamper Seeker', role: 'seeker', status: 'active',
                onboardingComplete: true, isPremium: false, connectsUsed: 5,
            });
        });
        const userDb = fsOf(env.authenticatedContext(USER_TAMPER));
        await assertFails(
            updateDoc(doc(userDb, 'users', USER_TAMPER), {
                connectsUsed: 0,
            })
        );
    });

    // ── Trust fields ───────────────────────────────────────────────
    it('NORMAL USER CANNOT grant themselves isVerified', async () => {
        await assertFails(
            setDoc(doc(seekerDb(), 'users', SEEKER), { isVerified: true }, { merge: true })
        );
    });

    it('ADMIN browser CANNOT set isVerified outside the trusted review command', async () => {
        await assertFails(
            setDoc(doc(adminDb(), 'users', SEEKER), { isVerified: true }, { merge: true })
        );

    });

    // ── Reports ────────────────────────────────────────────────────
    it('user CANNOT spoof another reporter identity', async () => {
        await assertFails(
            addDoc(collection(seekerDb(), 'reports'), {
                reporterId: OWNER, targetId: ATTACKER, reason: 'spam', status: 'pending',
            })
        );
    });

    it('authenticated user CANNOT read reports; ADMIN CAN', async () => {
        await assertFails(getDoc(doc(seekerDb(), 'reports', 'some-report')));
        await assertSucceeds(getDoc(doc(adminDb(), 'reports', 'some-report')));
    }, 30_000);

    it('a formerly hard-coded email is NOT admin without an admins registry document', async () => {
        const unregistered = fsOf(env.authenticatedContext('not-an-admin', { email: 'admin@nestmate.in' }));
        await assertFails(getDoc(doc(unregistered, 'reports', 'some-report')));
    });

    it('user CANNOT write contact PII into their public profile', async () => {
        await assertFails(
            setDoc(doc(seekerDb(), 'users', SEEKER), {
                phone: '+919876543210',
                email: 'private@example.test',
            }, { merge: true })
        );
    });

    it('legacy contact fields cannot prevent an unrelated profile update or become editable', async () => {
        await seedDisabled(async db => { await updateDoc(doc(db, 'users', SEEKER), { email: 'legacy@example.test' }); });
        await assertSucceeds(updateDoc(doc(seekerDb(), 'users', SEEKER), { updatedAt: serverTimestamp() }));
        await assertFails(updateDoc(doc(seekerDb(), 'users', SEEKER), { email: 'changed@example.test' }));
        await assertFails(getDoc(doc(attackerDb(), 'users', SEEKER)));
        await seedDisabled(async db => { await updateDoc(doc(db, 'users', SEEKER), { email: '' }); });
    });

    it('user CAN clear legacy public PII while updating their profile', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'users', SEEKER), {
                phone: '+919876543210', email: 'legacy@example.test',
            }, { merge: true });
        });
        await assertSucceeds(
            setDoc(doc(seekerDb(), 'users', SEEKER), {
                phone: '', email: '', workEmail: '', whatsappNumber: '',
            }, { merge: true })
        );
    });

    // Accepted-pair integrity
    it('participant CANNOT fabricate an acceptedPairs record for a pending connection', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'connections', 'pending-pair-attack'), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'pending', createdAt: serverTimestamp(),
            });
        });
        await assertFails(setDoc(doc(seekerDb(), 'acceptedPairs', `${SEEKER}_${OWNER}`), {
            user1: SEEKER, user2: OWNER, connectionId: 'pending-pair-attack', createdAt: serverTimestamp(),
        }));
    });

    it('recipient CAN atomically accept a connection and create both directional accepted pairs', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'connections', 'atomic-accept'), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'pending', createdAt: serverTimestamp(),
            });
        });
        const db = ownerDb();
        const batch = writeBatch(db);
        batch.update(doc(db, 'connections', 'atomic-accept'), { status: 'accepted' });
        batch.set(doc(db, 'acceptedPairs', `${SEEKER}_${OWNER}`), {
            user1: SEEKER, user2: OWNER, connectionId: 'atomic-accept', createdAt: serverTimestamp(),
        });
        batch.set(doc(db, 'acceptedPairs', `${OWNER}_${SEEKER}`), {
            user1: OWNER, user2: SEEKER, connectionId: 'atomic-accept', createdAt: serverTimestamp(),
        });
        await assertSucceeds(batch.commit());
    });

    // ── Suspended / banned enforcement ─────────────────────────────
    it('BANNED user CANNOT create a listing', async () => {
        await assertFails(
            addDoc(collection(bannedDb(), 'listings'), validListing({
                title: 'Sneaky Room', ownerId: 'banned-1',
            }))
        );
    });

    it('new direct drafts share the trusted ten-photo and twenty-rule limits', async () => {
        const images = Array.from({ length: 10 }, (_, i) => `https://example.test/photo-${i}.webp`);
        const houseRules = Array.from({ length: 20 }, (_, i) => `House rule ${i}`);
        await assertSucceeds(addDoc(collection(ownerDb(), 'listings'), validListing({ images, houseRules })));
        await assertFails(addDoc(collection(ownerDb(), 'listings'), validListing({ images: [...images, 'https://example.test/extra.webp'] })));
        await assertFails(addDoc(collection(ownerDb(), 'listings'), validListing({ houseRules: [...houseRules, 'Extra rule'] })));
    });

    it('UNAUTHENTICATED user CANNOT create a listing', async () => {
        const anonDb = env.unauthenticatedContext().firestore() as unknown as Firestore;
        await assertFails(addDoc(collection(anonDb, 'listings'), validListing()));
    });

    it('role-free member CAN complete shared onboarding and create their own pending listing', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'users', ROLE_FREE_MEMBER), {
                name: 'Unified Member', status: 'active', onboardingComplete: false,
                city: 'Chennai', localities: ['Adyar'],
            });
        });
        await assertSucceeds(setDoc(doc(roleFreeMemberDb(), 'users', ROLE_FREE_MEMBER), {
            onboardingComplete: true,
        }, { merge: true }));
        await assertSucceeds(addDoc(collection(roleFreeMemberDb(), 'listings'), validListing({
            ownerId: ROLE_FREE_MEMBER,
        })));
    });

    it('role-free member CANNOT complete onboarding without a preferred locality', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'users', 'role-free-no-locality'), {
                name: 'Incomplete Member', status: 'active', onboardingComplete: false,
                city: 'Chennai', localities: [],
            });
        });
        const incompleteDb = fsOf(env.authenticatedContext('role-free-no-locality'));
        await assertFails(setDoc(doc(incompleteDb, 'users', 'role-free-no-locality'), {
            onboardingComplete: true,
        }, { merge: true }));
    });

    it('legacy direct preference writer is denied: fresh Google sign-in account CAN save Matching Preferences via updateDoc', async () => {
        const uid = 'google-fresh-seeker';
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'users', uid), {
                uid,
                phone: '',
                name: 'Asha Rao',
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
                avatar: '',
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
            });
        });

        const payload = buildMatchingPreferencesUpdate({
            city: 'Bengaluru',
            areas: ['Koramangala'],
            b: [8000, 18000],
            mv: 'Immediate',
            types: ['Private room'],
            gd: 'Any',
            ug: 'Female',
            diet: 'Veg',
            smoke: 'Non-smoker',
            pets: 'Pet-friendly',
            sleep: 'Flexible',
        }, { name: 'Asha Rao', city: '' });
        expect(payload.onboardingComplete).toBe(true);

        const googleDb = fsOf(env.authenticatedContext(uid));
        await assertFails(updateDoc(doc(googleDb, 'users', uid), {
            ...payload,
            updatedAt: serverTimestamp(),
        }));
    });

    it('legacy direct preference writer is denied: fresh Email sign-up account without a name CAN save Matching Preferences when inline name is provided', async () => {
        const uid = 'email-fresh-seeker';
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'users', uid), {
                uid,
                phone: '',
                name: '',
                email: '',
                workEmail: '',
                role: null,
                city: '',
                localities: [],
                budget: 0,
                onboardingComplete: false,
                isPremium: false,
                connectsUsed: 0,
                connectsLimit: 5,
                verificationLevel: 0,
                isVerified: false,
                workEmailVerified: false,
                blockedUserIds: [],
                quizAnswers: {},
            });
        });

        const payload = buildMatchingPreferencesUpdate({
            name: 'Rohan Mehta',
            city: 'Bengaluru',
            areas: ['Indiranagar'],
            b: [10000, 20000],
            mv: 'This month',
            types: ['Full flat'],
            gd: 'Any',
            sleep: 'Flexible',
        }, { name: '', city: '' });
        expect(payload.onboardingComplete).toBe(true);

        const emailDb = fsOf(env.authenticatedContext(uid));
        await assertFails(updateDoc(doc(emailDb, 'users', uid), {
            ...payload,
            updatedAt: serverTimestamp(),
        }));
    });

    it('authenticated account missing a users/{uid} doc CAN recover via setDoc with safe initial fields', async () => {
        const uid = 'missing-doc-seeker';
        const payload = buildMatchingPreferencesUpdate({
            name: 'Kavya Nair',
            city: 'Bengaluru',
            areas: ['HSR Layout'],
            b: [9000, 16000],
            mv: 'Flexible',
            types: ['Private room'],
            gd: 'Female',
            sleep: 'Early riser',
        });
        expect(payload.onboardingComplete).toBe(true);

        const missingDb = fsOf(env.authenticatedContext(uid));
        await assertSucceeds(setDoc(doc(missingDb, 'users', uid), {
            uid,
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
            avatar: '',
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
            name: 'Kavya Nair',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        }));
    });

    it('denies a legacy direct signup write even with explicit Team Up intent and visibility', async () => {
        const uid = 'active-signup-seeker';
        const payload = buildMatchingPreferencesUpdate({
            name: 'Rohan Mehta',
            city: 'Bengaluru',
            areas: ['Indiranagar'],
            b: [11000, 19000],
            mv: 'Next month',
            types: ['Private room'],
            gd: 'Any',
            teamUpDiscoverable: true,
            joinTeamUp: true,
        });
        expect(payload.roommateDiscoveryEnabled).toBe(true);
        expect(payload.housingPreferences.activeIntents).toEqual(['find_room', 'team_up']);

        const signupDb = fsOf(env.authenticatedContext(uid));
        await assertFails(setDoc(doc(signupDb, 'users', uid), {
            uid,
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
            avatar: '',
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
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        }));
    });

    // ── Chat ───────────────────────────────────────────────────────
    it('non-participant CANNOT read a chat room', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'chatRooms', 'room-x'), { participants: [SEEKER, OWNER] });
        });
        await assertFails(getDoc(doc(attackerDb(), 'chatRooms', 'room-x')));
        await assertSucceeds(getDoc(doc(seekerDb(), 'chatRooms', 'room-x')));
    });

    it('user CANNOT create a chat without an accepted relationship', async () => {
        await assertFails(setDoc(doc(seekerDb(), 'chatRooms', 'unaccepted-room'), {
            participants: [SEEKER, OTHER_OWNER], createdAt: serverTimestamp(),
        }));
    });

    it('accepted participant CAN create a two-person chat', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'connections', 'accepted-chat-connection'), {
                fromUserId: SEEKER, toUserId: OWNER, status: 'accepted', createdAt: serverTimestamp(),
            });
            await setDoc(doc(db, 'acceptedPairs', `${SEEKER}_${OWNER}`), {
                user1: SEEKER, user2: OWNER, connectionId: 'accepted-chat-connection', createdAt: Date.now(),
            });
        });
        const database = seekerDb(), batch = writeBatch(database);
        batch.set(doc(database, 'chatRooms', 'accepted-room'), {
            participants: [SEEKER, OWNER], createdAt: serverTimestamp(), lastMessage: '', lastMessageAt: null,
        });
        for (const key of [`${SEEKER}___${OWNER}`, `${OWNER}___${SEEKER}`]) {
            batch.set(doc(database, 'conversationPairs', key), { participants: [SEEKER, OWNER], roomId: 'accepted-room' });
        }
        await assertSucceeds(batch.commit());
    });

    it('chat participant CANNOT add a third participant', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'chatRooms', 'fixed-membership-room'), {
                participants: [SEEKER, OWNER], createdAt: Date.now(), lastMessage: '',
            });
        });
        await assertFails(updateDoc(doc(seekerDb(), 'chatRooms', 'fixed-membership-room'), {
            participants: [SEEKER, OWNER, ATTACKER],
        }));
    });

    it('chat participant CANNOT spoof another message sender', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'chatRooms', 'message-room'), { participants: [SEEKER, OWNER] });
            await setDoc(doc(db, 'connections', 'message-accepted'), { fromUserId: SEEKER, toUserId: OWNER, status: 'accepted' });
            await setDoc(doc(db, 'acceptedPairs', `${SEEKER}_${OWNER}`), { user1: SEEKER, user2: OWNER, connectionId: 'message-accepted' });
        });
        await assertFails(addDoc(collection(seekerDb(), 'chatRooms', 'message-room', 'messages'), {
            senderId: OWNER, content: 'spoofed', read: false, createdAt: serverTimestamp(),
        }));
        const database = seekerDb(), message = doc(collection(database, 'chatRooms', 'message-room', 'messages'));
        const batch = writeBatch(database);
        batch.set(message, {
            senderId: SEEKER, content: 'authentic', read: false, createdAt: serverTimestamp(),
        });
        batch.update(doc(database, 'chatRooms', 'message-room'), {
            lastMessageId: message.id, lastMessage: 'authentic', lastMessageAt: serverTimestamp(), unreadBy: { [OWNER]: 1 },
        });
        await assertSucceeds(batch.commit());
    });

    it('application-backed listingPairs unlock chat messaging only when application status is selected', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'chatRooms', 'app-room-unlock'), {
                participants: [SEEKER, OWNER],
                listingId: 'listing-owned-by-owner',
                threadType: 'application',
                latestApplicationId: 'app-chat-unlock-1',
                latestApplicationStatus: 'pending',
                unlocked: false,
            });
            await setDoc(doc(db, 'applications', 'app-chat-unlock-1'), {
                listingId: 'listing-owned-by-owner',
                ownerId: OWNER,
                applicantId: SEEKER,
                status: 'pending',
            });
        });

        await assertSucceeds(getDoc(doc(seekerDb(), 'chatRooms', 'app-room-unlock')));
        await assertFails(addDoc(collection(seekerDb(), 'chatRooms', 'app-room-unlock', 'messages'), {
            senderId: SEEKER, content: 'Pre-acceptance message', read: false, createdAt: serverTimestamp(),
        }));
        await assertFails(setDoc(doc(seekerDb(), 'listingPairs', `${SEEKER}_${OWNER}`), {
            user1: SEEKER, user2: OWNER, listingId: 'listing-owned-by-owner', applicationId: 'app-chat-unlock-1', createdAt: Date.now(),
        }));

        await seedDisabled(async (db) => {
            await updateDoc(doc(db, 'applications', 'app-chat-unlock-1'), { status: 'selected' });
            await setDoc(doc(db, 'listingPairs', `${SEEKER}_${OWNER}`), {
                user1: SEEKER, user2: OWNER, listingId: 'listing-owned-by-owner', applicationId: 'app-chat-unlock-1', createdAt: Date.now(),
            });
        });

        const database = seekerDb();
        const unlockedMsg = doc(collection(database, 'chatRooms', 'app-room-unlock', 'messages'));
        const batch = writeBatch(database);
        batch.set(unlockedMsg, {
            senderId: SEEKER, content: 'Unlocked after acceptance!', read: false, createdAt: serverTimestamp(),
        });
        batch.update(doc(database, 'chatRooms', 'app-room-unlock'), {
            lastMessageId: unlockedMsg.id, lastMessage: 'Unlocked after acceptance!', lastMessageAt: serverTimestamp(), unreadBy: { [OWNER]: 1 },
        });
        await assertSucceeds(batch.commit());
    });

    it('non-sender participant CAN confirm a tour_proposal message', async () => {
        const basePayload = {
            type: 'in_person',
            date: '2026-12-20',
            dateFormatted: 'Sun, Dec 20',
            timeSlot: 'Afternoon (2:00 PM - 4:00 PM)',
            note: 'Looking forward to visiting',
            status: 'proposed',
        };
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'chatRooms', 'tour-room'), { participants: [SEEKER, OWNER] });
            await setDoc(doc(db, 'connections', 'tour-accepted'), { fromUserId: SEEKER, toUserId: OWNER, status: 'accepted' });
            await setDoc(doc(db, 'acceptedPairs', `${SEEKER}_${OWNER}`), { user1: SEEKER, user2: OWNER, connectionId: 'tour-accepted' });
            await setDoc(doc(db, 'chatRooms', 'tour-room', 'messages', 'tour-msg-1'), {
                senderId: SEEKER,
                content: 'Proposed a Room Visit',
                kind: 'tour_proposal',
                payload: basePayload,
                read: false,
                createdAt: serverTimestamp(),
            });
        });

        await assertSucceeds(updateDoc(doc(ownerDb(), 'chatRooms', 'tour-room', 'messages', 'tour-msg-1'), {
            payload: {
                ...basePayload,
                status: 'confirmed',
                updatedBy: OWNER,
                updatedAt: Date.now(),
            },
        }));
    });

    it('proposer CANNOT self-confirm their own tour_proposal', async () => {
        const basePayload = {
            type: 'in_person',
            date: '2026-12-20',
            timeSlot: 'Afternoon (2:00 PM - 4:00 PM)',
            status: 'proposed',
        };
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'chatRooms', 'tour-room-self'), { participants: [SEEKER, OWNER] });
            await setDoc(doc(db, 'connections', 'tour-self-accepted'), { fromUserId: SEEKER, toUserId: OWNER, status: 'accepted' });
            await setDoc(doc(db, 'acceptedPairs', `${SEEKER}_${OWNER}`), { user1: SEEKER, user2: OWNER, connectionId: 'tour-self-accepted' });
            await setDoc(doc(db, 'chatRooms', 'tour-room-self', 'messages', 'tour-msg-self'), {
                senderId: SEEKER,
                content: 'Proposed a Room Visit',
                kind: 'tour_proposal',
                payload: basePayload,
                read: false,
                createdAt: serverTimestamp(),
            });
        });

        await assertFails(updateDoc(doc(seekerDb(), 'chatRooms', 'tour-room-self', 'messages', 'tour-msg-self'), {
            payload: {
                ...basePayload,
                status: 'confirmed',
                updatedBy: SEEKER,
                updatedAt: Date.now(),
            },
        }));
    });

    it('participant CANNOT mutate payload on a non-tour_proposal text message', async () => {
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'chatRooms', 'tour-room-text'), { participants: [SEEKER, OWNER] });
            await setDoc(doc(db, 'connections', 'tour-text-accepted'), { fromUserId: SEEKER, toUserId: OWNER, status: 'accepted' });
            await setDoc(doc(db, 'acceptedPairs', `${SEEKER}_${OWNER}`), { user1: SEEKER, user2: OWNER, connectionId: 'tour-text-accepted' });
            await setDoc(doc(db, 'chatRooms', 'tour-room-text', 'messages', 'text-msg-1'), {
                senderId: SEEKER,
                content: 'Hello there',
                kind: 'text',
                read: false,
                createdAt: serverTimestamp(),
            });
        });

        await assertFails(updateDoc(doc(ownerDb(), 'chatRooms', 'tour-room-text', 'messages', 'text-msg-1'), {
            payload: {
                type: 'in_person',
                date: '2026-12-20',
                status: 'confirmed',
                updatedBy: OWNER,
                updatedAt: Date.now(),
            },
        }));
    });

    it('non-participant CANNOT update tour_proposal payload', async () => {
        const basePayload = {
            type: 'in_person',
            date: '2026-12-20',
            timeSlot: 'Afternoon (2:00 PM - 4:00 PM)',
            status: 'proposed',
        };
        await seedDisabled(async (db) => {
            await setDoc(doc(db, 'chatRooms', 'tour-room-nonpart'), { participants: [SEEKER, OWNER] });
            await setDoc(doc(db, 'connections', 'tour-nonpart-accepted'), { fromUserId: SEEKER, toUserId: OWNER, status: 'accepted' });
            await setDoc(doc(db, 'acceptedPairs', `${SEEKER}_${OWNER}`), { user1: SEEKER, user2: OWNER, connectionId: 'tour-nonpart-accepted' });
            await setDoc(doc(db, 'chatRooms', 'tour-room-nonpart', 'messages', 'tour-msg-nonpart'), {
                senderId: SEEKER,
                content: 'Proposed a Room Visit',
                kind: 'tour_proposal',
                payload: basePayload,
                read: false,
                createdAt: serverTimestamp(),
            });
        });

        await assertFails(updateDoc(doc(attackerDb(), 'chatRooms', 'tour-room-nonpart', 'messages', 'tour-msg-nonpart'), {
            payload: {
                ...basePayload,
                status: 'confirmed',
                updatedBy: ATTACKER,
                updatedAt: Date.now(),
            },
        }));
    });

    it('owner and applicant can query their applications; unrelated principals cannot', async () => {
        await seedDisabled(async database => {
            await setDoc(doc(database, 'applications', 'query-fixture'), {
                listingId: 'listing-owned-by-owner', ownerId: OWNER, applicantId: SEEKER, status: 'pending',
            });
        });
        const owner = fsOf(env.authenticatedContext(OWNER));
        const owned = await assertSucceeds(getDocs(query(collection(owner, 'applications'), where('ownerId', '==', OWNER))));
        const applied = await assertSucceeds(getDocs(query(collection(seekerDb(), 'applications'), where('applicantId', '==', SEEKER))));
        expect(owned.docs.map(record => record.id)).toEqual(['query-fixture']);
        expect(applied.docs.map(record => record.id)).toEqual(['query-fixture']);
        await assertFails(getDocs(query(collection(attackerDb(), 'applications'), where('ownerId', '==', OWNER))));
        await assertFails(getDoc(doc(attackerDb(), 'applications', 'query-fixture')));
    });

    it('new accounts can persist private fields before their initial public profile', async () => {
        const uid = 'fresh-private-first';
        const database = fsOf(env.authenticatedContext(uid));
        await assertSucceeds(setDoc(doc(database, 'privateUserData', uid), { email: 'fixture@example.test' }));
        await assertSucceeds(setDoc(doc(database, 'users', uid), { name: 'New member', status: 'active' }));
        await assertSucceeds(getDoc(doc(database, 'privateUserData', uid)));
    });

    // Notification integrity
    it('user CANNOT create an arbitrary notification for an unrelated recipient', async () => {
        await assertFails(addDoc(collection(attackerDb(), 'notifications'), {
            userId: OWNER, actorId: ATTACKER, type: 'system', title: 'Fake admin',
            description: 'Spoofed notice', read: false, createdAt: serverTimestamp(),
        }));
    });

    it('user CAN create a bounded self-notification', async () => {
        await assertSucceeds(addDoc(collection(seekerDb(), 'notifications'), {
            userId: SEEKER, actorId: SEEKER, type: 'verification', title: 'Complete verification',
            description: 'Verify your profile.', read: false, createdAt: serverTimestamp(),
        }));
    });

    it('anonymous and member browser writes cannot bypass trusted support intake', async () => {
        for (const context of [env.unauthenticatedContext(), env.authenticatedContext(SEEKER)]) await assertFails(setDoc(doc(context.firestore() as unknown as Firestore, 'supportTickets', 'browser-bypass'), { userId: SEEKER, topic: 'other', message: 'Help', status: 'open', createdAt: serverTimestamp() }));
    });
    it('own malformed preferences and direct V2 revisions require the validated command', async () => {
        for (const patch of [{ personalLifestyle: { version: 1, answers: { smoking: 'invalid' } } }, { housingPreferences: { budgetMax: -1 } }, { preferencesV2: { schemaVersion: 2, revision: 999, answers: {} } }]) await assertFails(updateDoc(doc(seekerDb(), 'users', SEEKER), patch));
    });
    it('prompt dismissal is owner-only and uses the server clock', async () => {
        const path = ['users', SEEKER, 'preferencePromptState', 'browse'];
        await assertSucceeds(setDoc(doc(seekerDb(), ...path), { schemaVersion: 2, dismissedAt: serverTimestamp() }));
        await assertFails(getDoc(doc(ownerDb(), ...path)));
        await assertFails(setDoc(doc(seekerDb(), ...path), { schemaVersion: 2, dismissedAt: 123 }));
    });

    // ── Owner Verification Security Gate ───────────────────────────
    describe('Owner Verification Security Gate Rules', () => {
        it('Owner CAN submit identity verification (SUBMITTED status)', async () => {
            await assertSucceeds(
                setDoc(doc(ownerDb(), 'ownerVerifications', OWNER), {
                    userId: OWNER,
                    status: 'SUBMITTED',
                    documentType: 'AADHAAR',
                    documentUrl: 'https://storage.googleapis.com/test-bucket/aadhaar.png',
                    declaredName: 'Test Owner',
                    submittedAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                    resubmissionCount: 0,
                })
            );
        });

        it('Owner CANNOT self-approve verification (status=APPROVED)', async () => {
            await assertFails(
                setDoc(doc(ownerDb(), 'ownerVerifications', OWNER), {
                    userId: OWNER,
                    status: 'APPROVED',
                    documentType: 'AADHAAR',
                    documentUrl: 'https://storage.googleapis.com/test-bucket/aadhaar.png',
                    declaredName: 'Test Owner',
                })
            );
        });

        it('Admin browser CANNOT approve identity outside the trusted command', async () => {
            await assertFails(
                setDoc(doc(adminDb(), 'ownerVerifications', OWNER), {
                    status: 'APPROVED',
                    reviewedBy: 'seed-admin',
                    reviewedAt: serverTimestamp(),
                }, { merge: true })
            );
        });

        it('Owner CANNOT create a listing with status=active', async () => {
            await assertFails(
                addDoc(collection(ownerDb(), 'listings'), validListing({ title: 'Bypass Room', status: 'active' }))
            );
        });

        it('Owner CANNOT create a listing with ownerVerified=true', async () => {
            await assertFails(
                addDoc(collection(ownerDb(), 'listings'), validListing({ title: 'Bypass Room 2', ownerVerified: true }))
            );
        });

        it('Owner CAN create a listing with status=pending_verification and ownerVerified=false', async () => {
            await assertSucceeds(
                addDoc(collection(ownerDb(), 'listings'), validListing())
            );
        });

        it('a publisher with a saved name can create a draft without general onboarding', async () => {
            const incompleteUid = 'incomplete-listing-user';
            await seedDisabled(async (db) => {
                await setDoc(doc(db, 'users', incompleteUid), {
                    name: 'Incomplete', status: 'active', onboardingComplete: false,
                });
            });
            const incompleteDb = fsOf(env.authenticatedContext(incompleteUid));
            await assertSucceeds(addDoc(collection(incompleteDb, 'listings'), validListing({ ownerId: incompleteUid })));
        });

        it('a legacy authenticated account without a users profile cannot create a listing', async () => {
            const legacyUid = 'legacy-without-profile';
            const legacyDb = fsOf(env.authenticatedContext(legacyUid));
            await assertFails(addDoc(collection(legacyDb, 'listings'), validListing({ ownerId: legacyUid })));
        });

        it('listing creation rejects incomplete or malformed data', async () => {
            await assertFails(addDoc(collection(ownerDb(), 'listings'), validListing({ title: 'x' })));
            await assertFails(addDoc(collection(ownerDb(), 'listings'), validListing({ flatType: '' })));
            await assertFails(addDoc(collection(ownerDb(), 'listings'), validListing({ totalRent: 0 })));
            await assertFails(addDoc(collection(ownerDb(), 'listings'), validListing({ amenities: Array.from({ length: 31 }, (_, i) => `amenity-${i}`) })));
            await assertFails(addDoc(collection(ownerDb(), 'listings'), validListing({ ownerId: OTHER_OWNER })));
        });

        it('listing views require auth and may only be incremented one at a time', async () => {
            const listingId = 'listing-view-counter';
            await seedDisabled(async (db) => {
                await setDoc(doc(db, 'listings', listingId), {
                    title: 'Counted Room', ownerId: OWNER, city: 'Chennai', status: 'active', views: 0,
                });
            });
            const guestDb = env.unauthenticatedContext().firestore() as unknown as Firestore;
            const authDb = seekerDb();
            await assertFails(updateDoc(doc(guestDb, 'listings', listingId), { views: 1 }));
            await assertSucceeds(updateDoc(doc(authDb, 'listings', listingId), { views: 1 }));
            await assertFails(updateDoc(doc(authDb, 'listings', listingId), { views: 0 }));
            await assertFails(updateDoc(doc(authDb, 'listings', listingId), { views: 3 }));
            await assertFails(updateDoc(doc(authDb, 'listings', listingId), { views: 99 }));
        });

        it('daily listing-view records require auth and are listing-bound and append-only', async () => {
            const date = '2026-10-13';
            const listingId = 'listing-owned-by-owner';
            const viewId = `${listingId}_${date}`;
            const guestDb = env.unauthenticatedContext().firestore() as unknown as Firestore;
            const authDb = seekerDb();

            await assertFails(setDoc(doc(guestDb, 'listingViews', viewId), {
                listingId, ownerId: OWNER, date, count: 1,
            }));
            await assertFails(setDoc(doc(authDb, 'listingViews', `missing-listing_${date}`), {
                listingId: 'missing-listing', ownerId: OWNER, date, count: 1,
            }));
            await assertFails(setDoc(doc(authDb, 'listingViews', `wrong_${date}`), {
                listingId, ownerId: OWNER, date, count: 1,
            }));
            await assertFails(setDoc(doc(authDb, 'listingViews', viewId), {
                listingId, ownerId: OTHER_OWNER, date, count: 1,
            }));
            await assertSucceeds(setDoc(doc(authDb, 'listingViews', viewId), {
                listingId, ownerId: OWNER, date, count: 1,
            }));
            await assertFails(updateDoc(doc(guestDb, 'listingViews', viewId), { count: 2 }));
            await assertFails(updateDoc(doc(authDb, 'listingViews', viewId), { count: 99 }));
            await assertSucceeds(updateDoc(doc(authDb, 'listingViews', viewId), { count: 2 }));
        });

        it('Owner CANNOT activate an unverified listing via updateDoc', async () => {
            const listingId = 'unverified-room-owner-update';
            await seedDisabled(async (db) => {
                await setDoc(doc(db, 'listings', listingId), {
                    title: 'Unverified Room',
                    ownerId: OWNER,
                    city: 'Chennai',
                    status: 'pending_verification',
                    ownerVerified: false,
                });
            });
            await assertFails(
                updateDoc(doc(ownerDb(), 'listings', listingId), {
                    status: 'active',
                })
            );
        });

        it('Admin browser CANNOT activate an unreviewed listing', async () => {
            const listingId = 'unverified-room-admin-update';
            await seedDisabled(async (db) => {
                await setDoc(doc(db, 'listings', listingId), {
                    title: 'Admin Unlocked Room',
                    ownerId: OWNER,
                    city: 'Chennai',
                    status: 'pending_verification',
                    ownerVerified: false,
                });
            });
            await assertFails(
                updateDoc(doc(adminDb(), 'listings', listingId), {
                    status: 'active',
                    ownerVerified: true,
                })
            );
        });

        it('an approved active source listing remains private', async () => {
            const listingId = 'approved-public-listing';
            await seedDisabled(async (db) => {
                await setDoc(doc(db, 'listings', listingId), {
                    title: 'Approved Public Room', ownerId: OWNER, city: 'Chennai',
                    status: 'active', ownerVerified: true,
                });
            });
            const anonDb = env.unauthenticatedContext().firestore() as unknown as Firestore;
            await assertFails(getDoc(doc(anonDb, 'listings', listingId)));
        });

        it('anonymous callers CANNOT read authenticated discovery cards', async () => {
            const anonDb = env.unauthenticatedContext().firestore() as unknown as Firestore;
            await assertFails(getDoc(doc(anonDb, 'publicProfiles', DISCOVERABLE)));
        });

        it('authenticated callers CAN read an explicit active discovery card', async () => {
            await assertSucceeds(getDoc(doc(attackerDb(), 'publicProfiles', DISCOVERABLE)));
        });

        it('owner CAN create only an allowlisted card after explicit opt-in', async () => {
            await assertSucceeds(setDoc(doc(discoverableDb(), 'publicProfiles', DISCOVERABLE), {
                uid: DISCOVERABLE, displayName: 'Discoverable', city: 'Chennai', localities: ['Adyar'],
                roommateDiscoveryEnabled: true, discoverySetupVersion: 1, schemaVersion: 1,
                ageRange: '25-30',
            }));
        });

        it('legacy or opted-out account CANNOT publish a discovery card', async () => {
            await assertFails(setDoc(doc(seekerDb(), 'publicProfiles', SEEKER), {
                uid: SEEKER, displayName: 'Seeker', city: 'Chennai', localities: ['Adyar'],
                roommateDiscoveryEnabled: true, discoverySetupVersion: 1, schemaVersion: 1,
            }));
        });

        it('discovery cards reject contact, raw answers, and unknown fields', async () => {
            await assertFails(setDoc(doc(discoverableDb(), 'publicProfiles', DISCOVERABLE), {
                uid: DISCOVERABLE, displayName: 'Discoverable', city: 'Chennai', localities: ['Adyar'],
                roommateDiscoveryEnabled: true, discoverySetupVersion: 1, schemaVersion: 1,
                phone: '9999999999', quizAnswers: { smoking: 'never' }, socialLinks: { instagram: 'x' },
            }));
        });

        it('legacy visibility needs server-confirmed consent', async () => {
            await seedDisabled(async db => { await updateDoc(doc(db,'users',DISCOVERABLE),{roommateDiscoveryConsentVersion:0}); });
            try {
                await assertFails(getDoc(doc(attackerDb(),'publicProfiles',DISCOVERABLE)));
            } finally {
                await seedDisabled(async db => { await updateDoc(doc(db,'users',DISCOVERABLE),{roommateDiscoveryConsentVersion:1}); });
            }
        });

        it('opt-out makes an existing discovery card unreadable', async () => {
            await seedDisabled(async (db) => {
                await updateDoc(doc(db, 'users', DISCOVERABLE), { roommateDiscoveryEnabled: false });
            });
            await assertFails(getDoc(doc(attackerDb(), 'publicProfiles', DISCOVERABLE)));
            await seedDisabled(async (db) => {
                await updateDoc(doc(db, 'users', DISCOVERABLE), { roommateDiscoveryEnabled: true });
            });
        });

        it('anonymous callers see only the approved listing projection', async () => {
            const anonDb = env.unauthenticatedContext().firestore() as unknown as Firestore;
            const snap = await assertSucceeds(getDoc(doc(anonDb, 'publicListings', 'approved-public-listing')));
            expect(snap.data()).toMatchObject({ title: 'Approved Public Room', status: 'active', ownerVerified: true });
            expect(snap.data()).not.toHaveProperty('ownerQuizAnswers');
            expect(snap.data()).not.toHaveProperty('address');
            await assertFails(setDoc(doc(anonDb, 'publicListings', 'forged'), { title: 'forged' }));
        });
    });
});
