import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldPath, increment } from 'firebase/firestore';

const fake = vi.hoisted(() => ({
  getDocs: vi.fn(), getDoc: vi.fn(), addDoc: vi.fn(), updateDoc: vi.fn(),
  deleteDoc: vi.fn(), transaction: vi.fn(), batch: vi.fn(),
  upload: vi.fn(), getMetadata: vi.fn(), getDownloadURL: vi.fn(), getBlob: vi.fn(),
  onSnapshot: vi.fn(), context: vi.fn(), gatewayPage: vi.fn(),
  sendRequest: vi.fn(), decideRequest: vi.fn(), manageListing: vi.fn(),
  reviewListing: vi.fn(), reviewIdentity: vi.fn(), updatePrefs: vi.fn(),
  auth: { currentUser: { uid: 'me', displayName: 'Me' } },
}));
vi.mock('./discoveryGateway', async original => ({
  ...await original<typeof import('./discoveryGateway')>(),
  gatewayPage: fake.gatewayPage, getInteractionContext: fake.context,
  sendConnectionRequestCallable: fake.sendRequest,
  decideConnectionRequestCallable: fake.decideRequest,
  manageListingV2: fake.manageListing,
  reviewListingV2: fake.reviewListing,
  reviewPublisherIdentityV2: fake.reviewIdentity,
  updatePreferencesV2: fake.updatePrefs,
}));
vi.mock('./firebase', () => ({ db: {}, storage: {}, auth: fake.auth }));
vi.mock('firebase/storage', () => ({
  ref: (_storage: unknown, path: string) => ({ fullPath: path }),
  uploadBytesResumable: fake.upload, getDownloadURL: fake.getDownloadURL, getBlob: fake.getBlob, getMetadata: fake.getMetadata,
}));
vi.mock('firebase/firestore', async (original) => ({
  ...await original<typeof import('firebase/firestore')>(),
  collection: (...args: unknown[]) => args.slice(1).join('/'),
  doc: (...args: unknown[]) => args.length === 1 ? { id: 'new', path: `${args[0]}/new` } : args.slice(1).join('/'),
  query: (source: unknown, ...constraints: unknown[]) => ({ source, constraints }),
  where: (...args: unknown[]) => ({ where: args }), orderBy: vi.fn(),
  startAfter: (cursor: unknown) => ({ cursor }), limit: (count: number) => ({ limit: count }),
  getDocs: fake.getDocs, getDocFromServer: fake.getDoc, getDoc: fake.getDoc, addDoc: fake.addDoc,
  updateDoc: fake.updateDoc, deleteDoc: fake.deleteDoc,
  runTransaction: (_db: unknown, callback: unknown) => fake.transaction(callback),
  writeBatch: fake.batch, serverTimestamp: () => 'server-time',
  onSnapshot: fake.onSnapshot,
}));
import {
  notificationRoomAvailable, loadOlderMessagesBackend, subscribeFeedChanges, fetchBoundedExploreListings, fetchBoundedExploreRoommates, markConversationReadBackend, mapFirestoreListing,
  mapFirestorePG, mapFirestoreUser, sendConnectionRequestBackend, sendMessageBackend,
  verifyUserGovernmentIdBackend, updateListingBackend,
  adminApproveVerificationBackend, adminRejectVerificationBackend, adminVerifyListingBackend, createNewListingBackend,
  submitManualKycBackend, getVerificationDocumentBlobBackend, subscribeUserKycStatus,
  ChatAttachments, uploadChatAttachmentBackend, stageListingPhotosBackend, uploadProfileAvatarBackend,
  getOrCreateChatRoomBackend, subscribeLiveUserChats, subscribeActiveChatMessages, subscribeLiveNotifications,
  normalizeListingFilterType, normalizeReportReason, submitReportBackend,
} from './nestmateBackend';

const person = (id: string, intent = 'team_up') => ({
  id, data: () => ({ roommateDiscoveryConsentVersion:1, roommateDiscoveryEnabled:true, name: id, housingIntent: intent, status: 'active', role: 'seeker' }),
});
const page = (docs: unknown[]) => ({ docs, empty: docs.length === 0 });

beforeEach(() => {
  vi.clearAllMocks();
  fake.getDoc.mockResolvedValue({ exists: () => false, data: () => ({}) });
  fake.manageListing.mockImplementation(async ({ action }) => ({ listingId: 'new', version: 'revision-1', status: action === 'submit' ? 'pending' : 'draft' }));
  fake.reviewIdentity.mockResolvedValue({ reviewId: 'review-1' });
  fake.reviewListing.mockResolvedValue({ approved: true });
  fake.updatePrefs.mockResolvedValue({ revision: 1 });
  fake.context.mockResolvedValue({ active: true, blocked: false, accepted: true, identity: { uid: 'peer', name: 'Peer' } });
  fake.gatewayPage.mockImplementation(async (_action, _cursor, size) => { const result = await fake.getDocs({ constraints: [{ limit: size }] }); return { ...result, scanned: result.docs.length, cursor: result.docs.at(-1)?.id, hasMore: result.docs.length >= size }; });
  fake.batch.mockReturnValue({ set: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) });
});

describe('production readiness backend behavior', () => {
  it('keeps a newly arrived unseen message unread when an older thread was rendered', async () => {
    const update = vi.fn();
    const tx = { get: async () => ({ exists: () => true, data: () => ({ participants: ['me', 'peer'], lastMessageId: 'newer', unreadBy: { me: 2 } }) }), update };
    fake.transaction.mockImplementationOnce(callback => callback(tx));
    expect(await markConversationReadBackend('room', 'older')).toBe(false);
    expect(update).not.toHaveBeenCalled();
    fake.transaction.mockImplementationOnce(callback => callback(tx));
    expect(await markConversationReadBackend('room', 'newer')).toBe(true);
    expect(update).toHaveBeenCalledWith('chatRooms/room', new FieldPath('unreadBy', 'me'), 0);
  });

  it('keeps the last notifications available when the live listener fails', () => {
    let emit!: (snapshot: ReturnType<typeof page>) => void;
    let fail!: (error: unknown) => void;
    fake.onSnapshot.mockImplementationOnce((_query, update, onError) => {
      emit = update;
      fail = onError;
      return vi.fn();
    });
    const update = vi.fn(), error = vi.fn();
    const close = subscribeLiveNotifications('me', update, error);
    emit(page([{ id: 'notice', data: () => ({ type: 'listing', title: 'Listing reviewed' }) }]));
    const unavailable = new Error('unavailable');
    fail(unavailable);
    expect(update).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ id: 'notice' })]);
    expect(error).toHaveBeenCalledExactlyOnceWith(unavailable);
    close();
  });

  it('reports a live chat subscription failure without replacing known conversations with an empty list', () => {
    let fail!: (error: unknown) => void;
    fake.onSnapshot.mockImplementation((_query, _callback, onError) => { fail = onError; return vi.fn(); });
    const update = vi.fn(), error = vi.fn();
    const stop = subscribeLiveUserChats('me', update, error);
    const denied = new Error('permission-denied'); fail(denied);
    expect(error).toHaveBeenCalledWith(denied); expect(update).not.toHaveBeenCalled(); stop();
  });

  it('renders 20 room previews without fetching inactive histories or attachments', async () => {
    let emit!: (snapshot: ReturnType<typeof page>) => Promise<void>;
    fake.onSnapshot.mockImplementation((_query, callback) => { emit = callback; return vi.fn(); });
    const update = vi.fn();
    const stop = subscribeLiveUserChats('me', update, undefined, undefined, 'active-only');
    const rooms = Array.from({ length: 20 }, (_, i) => ({
      id: 'room' + i, data: () => ({ participants: ['me', 'peer' + i], lastMessage: 'Preview ' + i, unreadBy: { me: 2 } }),
    }));
    await emit(page(rooms));
    expect(update.mock.calls[0][0]).toHaveLength(20);
    expect(update.mock.calls[0][0][0]).toMatchObject({ lastMessageText: 'Preview 0', historyDeferred: true, un: 2, m: [] });
    expect(fake.getDocs).not.toHaveBeenCalled();
    expect(fake.getBlob).not.toHaveBeenCalled();
    stop();
  });

  it('flags unavailable message history instead of treating it as an empty successful conversation', async () => {
    let emit!: (snapshot: ReturnType<typeof page>) => Promise<void>;
    fake.onSnapshot.mockImplementation((_query, callback) => { emit = callback; return vi.fn(); });
    fake.getDocs.mockRejectedValueOnce(new Error('offline'));
    const update = vi.fn(), stop = subscribeLiveUserChats('me', update);
    await emit(page([{ id: 'room', data: () => ({ participants: ['me', 'peer'], unreadBy: { me: 3 } }) }]));
    const room = update.mock.calls[0][0][0];
    expect(room.historyError).toBe(true); expect(room.un).toBe(3); stop();
  });

  it('releases a closed thread without creating URLs from late attachment downloads', async () => {
    let emit!: (snapshot: ReturnType<typeof page>) => Promise<void>;
    let finish!: (blob: Blob) => void;
    fake.onSnapshot.mockImplementationOnce((_query, callback) => { emit = callback; return vi.fn(); });
    fake.getBlob.mockReturnValueOnce(new Promise<Blob>(resolve => { finish = resolve; }));
    const createUrl = vi.spyOn(URL, 'createObjectURL');
    try {
      const update = vi.fn();
      const close = subscribeActiveChatMessages('room', 'me', update);
      const loading = emit(page([{ id: 'photo', data: () => ({ imagePath: 'attachment' }) }]));
      close();
      finish(new Blob([], { type: 'image/png' }));
      await loading;
      expect(update).not.toHaveBeenCalled();
      expect(createUrl).not.toHaveBeenCalled();
    } finally {
      createUrl.mockRestore();
    }
  });

  it('hydrates several conversations concurrently with bounded requests and stable order', async () => {
    let emit!: (snapshot: ReturnType<typeof page>) => Promise<void>;
    fake.onSnapshot.mockImplementation((_query, callback) => { emit = callback; return vi.fn(); });
    const waiting = new Map<string, (value: unknown) => void>();
    fake.context.mockImplementation(peer => new Promise(resolve => waiting.set(peer, resolve)));
    fake.getDocs.mockResolvedValue(page([]));
    const update = vi.fn(), stop = subscribeLiveUserChats('me', update);
    const loading = emit(page(Array.from({ length: 5 }, (_, i) => ({ id: 'room' + i, data: () => ({ participants: ['me', 'peer' + i] }) }))));
    expect(waiting.size).toBe(4);
    for (const [id, resolve] of waiting) resolve({ active: true, accepted: true, blocked: false, identity: { uid: id } });
    await vi.waitFor(() => expect(waiting.size).toBe(5));
    waiting.get('peer4')!({ active: true, accepted: true, blocked: false, identity: { uid: 'peer4' } });
    await loading;
    expect(update.mock.calls[0][0].map((room: { id: string }) => room.id)).toEqual(['room0', 'room1', 'room2', 'room3', 'room4']);
    stop(); fake.context.mockResolvedValue({ active: true, blocked: false, accepted: true, identity: { uid: 'peer', name: 'Peer' } });
  });

  it('uses one current peer context for identity and communication permission', async () => {
    let emit!: (snapshot: ReturnType<typeof page>) => Promise<void>;
    fake.onSnapshot.mockImplementation((_query, callback) => { emit = callback; return vi.fn(); });
    fake.getDocs.mockResolvedValue(page([]));
    const update = vi.fn(), stop = subscribeLiveUserChats('me', update);
    await emit(page([{ id: 'room', data: () => ({ participants: ['me', 'peer'] }) }]));
    expect(fake.context).toHaveBeenCalledTimes(1);
    expect(fake.context).toHaveBeenCalledWith('peer', undefined, 'room');
    expect(update.mock.calls[0][0][0].authorized).toBe(true); stop();
  });

  it('ignores an older chat hydration that finishes after a newer snapshot', async () => {
    let emit!: (snapshot: ReturnType<typeof page>) => Promise<void>;
    fake.onSnapshot.mockImplementation((_query, callback) => { emit = callback; return vi.fn(); });
    let resume!: (value: unknown) => void;
    fake.context.mockImplementationOnce(() => new Promise(resolve => { resume = resolve; }))
      .mockResolvedValue({ identity: { uid: 'peer', name: 'Peer' } });
    fake.getDocs.mockResolvedValue(page([]));
    const update = vi.fn();
    const stop = subscribeLiveUserChats('me', update);
    const room = (id: string) => ({ id, data: () => ({ participants: ['me', 'peer'] }) });
    const older = emit(page([room('old')]));
    await emit(page([room('new')]));
    expect(update.mock.calls[0][0][0].id).toBe('new');
    resume({ identity: { uid: 'peer', name: 'Peer' } });
    await older;
    expect(update).toHaveBeenCalledTimes(1);
    stop();
  });

  it('does not deliver async chat hydration after unsubscribe', async () => {
    let emit!: (snapshot: ReturnType<typeof page>) => Promise<void>;
    const unsubscribe = vi.fn();
    fake.onSnapshot.mockImplementation((_query, callback) => { emit = callback; return unsubscribe; });
    let resume!: (value: unknown) => void;
    fake.context.mockImplementationOnce(() => new Promise(resolve => { resume = resolve; }));
    fake.getDocs.mockResolvedValue(page([]));
    const update = vi.fn();
    const stop = subscribeLiveUserChats('me', update);
    const pending = emit(page([{ id: 'room', data: () => ({ participants: ['me', 'peer'] }) }]));
    stop();
    resume({ identity: { uid: 'peer', name: 'Peer' } });
    await pending;
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(update).not.toHaveBeenCalled();
  });

  it('continues after the last consumed user when a later batch fills the page early', async () => {
    const first = person('a'); const excluded = { id: 'b', data: () => ({ name: 'b', status: 'banned', role: 'seeker' }) };
    const second = person('c'); const remainder = person('d');
    fake.getDocs.mockResolvedValueOnce(page([first, excluded])).mockResolvedValueOnce(page([second, remainder]));
    const result = await fetchBoundedExploreRoommates({ currentUid: 'me', pageSize: 2, maxReadBudget: 8 });
    expect(result.roommates.map((p) => p.uid)).toEqual(['a', 'c']);
    expect(result.cursorDoc).toBe(second);
    expect(result.hasMore).toBe(true);
    fake.getDocs.mockResolvedValueOnce(page([remainder]));
    const continuation = await fetchBoundedExploreRoommates({ currentUid: 'me', pageSize: 2, cursorDoc: result.cursorDoc });
    expect(continuation.roommates.map((p) => p.uid)).toEqual(['d']);
    expect(continuation.hasMore).toBe(false);
  });

  it('read budget limits scan size and exhaustion preserves continuation', async () => {
    const excluded1 = { id: 'a', data: () => ({ name: 'a', status: 'banned', role: 'seeker' }) };
    const excluded2 = { id: 'b', data: () => ({ name: 'b', status: 'banned', role: 'seeker' }) };
    fake.getDocs.mockResolvedValueOnce(page([excluded1, excluded2]));
    const result = await fetchBoundedExploreRoommates({ currentUid: 'me', pageSize: 12, maxReadBudget: 2 });
    expect(fake.getDocs.mock.calls[0][0].constraints).toContainEqual({ limit: 2 });
    expect(result.totalDocsRead).toBe(2);
    expect(result.hasMore).toBe(true);
  });

  it('hydrates a canonical have-room candidate even when role is seeker and legacy intent is absent', async () => {
    const host = { id: 'host', data: () => ({ name: 'Host', role: 'seeker', status: 'active', serverResolvedIntent: { isDiscoveryEligible: true, isLiveInHost: true }, housingPreferences: { activeIntents: ['have_room'], associatedListingId: 'room' } }) };
    fake.getDocs.mockResolvedValueOnce(page([host]));
    const result = await fetchBoundedExploreRoommates({ currentUid: 'me', pageSize: 2 });
    expect(result.roommates.map((p) => p.uid)).toEqual(['host']);
    expect(result.roommates[0].resolvedIntent?.isLiveInHost).toBe(true);
  });

  it('continues past a server page containing only hidden records', async () => {
    const visible = person('visible');
    fake.gatewayPage.mockResolvedValueOnce({ docs: [], empty: false, scanned: 2, cursor: 'hidden', hasMore: true })
      .mockResolvedValueOnce({ docs: [visible], empty: false, scanned: 1, cursor: 'visible', hasMore: false });
    const result = await fetchBoundedExploreRoommates({ currentUid: 'me', pageSize: 2 });
    expect(result.roommates.map(person => person.uid)).toEqual(['visible']);
    expect(result.totalDocsRead).toBe(3); expect(result.hasMore).toBe(false);
    expect(fake.gatewayPage).toHaveBeenNthCalledWith(2, 'people', { id: 'hidden' }, 2);
  });

  it('applies category and city text predicates before collecting the page', async () => {
    const records = [
      { id: 'private', data: () => ({ title: 'Room', city: 'Pune', roomType: 'Private room', monthlyRent: 12000 }) },
      { id: 'shared', data: () => ({ title: 'Room', city: 'Pune', roomType: 'Shared room', monthlyRent: 10000 }) },
      { id: 'coliving', data: () => ({ title: 'Stay', city: 'Pune', flatType: 'Coliving', monthlyRent: 8000 }) },
      { id: 'hostel', data: () => ({ title: 'Stay', city: 'Pune', flatType: 'Hostel', monthlyRent: 7000 }) },
    ];
    fake.getDocs.mockResolvedValue(page(records));
    const rooms = await fetchBoundedExploreListings({ category: 'rooms', filters: { q: 'Pune', types: ['Private room'] } });
    expect(rooms.rooms.map(room => room.id)).toEqual(['private']);
    const coliving = await fetchBoundedExploreListings({ category: 'pg', filters: { propertyType: 'coliving' } });
    expect(coliving.pgs.map(place => place.id)).toEqual(['coliving']);
    const managed = await fetchBoundedExploreListings({ category: 'pg' });
    expect(managed.pgs.map(place => place.id)).toEqual(['coliving', 'hostel']);
  });

  it('a failed discovery query rejects instead of reporting an empty final page', async () => {
    fake.getDocs.mockRejectedValue(new Error('permission-denied'));
    await expect(fetchBoundedExploreListings({})).rejects.toThrow('permission-denied');
    await expect(fetchBoundedExploreRoommates({ currentUid: 'me', })).rejects.toThrow('permission-denied');
  });

  it('does not fabricate visitor compatibility, budget uplift, location or availability', () => {
    const user = mapFirestoreUser({ id: 'p', name: 'P', budget: 10000 });
    expect(user.matchPct).toBeNull();
    expect(user.budgetStr).toContain('10,000');
    expect(user.budgetStr).not.toContain('13');
    expect(user.city).toBe('');
    expect(user.moveInStr).toBe('Not provided');
    expect(mapFirestoreListing({ id: 'r' }).matchPct).toBeNull();
    expect(mapFirestorePG({ id: 'g' }).matchPct).toBeNull();
    expect(mapFirestoreUser({ name: 'P', householdExpectations: { dietPref: 'non-veg' } }).tags).not.toContain('Vegetarian');
  });

  it('preserves stored room type and permits removing the last image via manageListingV2', async () => {
    expect(mapFirestoreListing({ flatType: '2BHK', roomType: 'Shared room' }).roomType).toBe('Shared room');
    fake.getDoc.mockResolvedValueOnce({ exists: () => true, data: () => ({ version: 'rev-0' }) });
    await updateListingBackend('r', { ph: [] });
    expect(fake.manageListing).toHaveBeenCalledWith(expect.objectContaining({
      listingId: 'r',
      action: 'save',
      expectedVersion: 'rev-0',
      fields: expect.objectContaining({ images: [] }),
    }));
    expect(fake.updateDoc).not.toHaveBeenCalled();
  });

  it('delegates request creation to sendConnectionRequestV2 without local quota writes', async () => {
    fake.sendRequest.mockResolvedValueOnce({ connectionId: 'new', reused: false });
    await expect(sendConnectionRequestBackend('other', 'room', { note: 'Hello from me' })).resolves.toBe('new');
    expect(fake.sendRequest).toHaveBeenCalledWith({ toUserId: 'other', listingId: 'room', note: 'Hello from me' });
    fake.sendRequest.mockResolvedValueOnce({ connectionId: 'quick-1', reused: false });
    await expect(sendConnectionRequestBackend('other')).resolves.toBe('quick-1');
    expect(fake.sendRequest).toHaveBeenLastCalledWith(expect.objectContaining({ toUserId: 'other', note: expect.stringMatching(/.{2,}/) }));
    expect(fake.transaction).not.toHaveBeenCalled();
    expect(fake.updateDoc).not.toHaveBeenCalled();
  });

  it('reuses server-decided connection results for competing requests without local quota writes', async () => {
    fake.sendRequest.mockResolvedValueOnce({ connectionId: 'reverse-winner', reused: true });
    await expect(sendConnectionRequestBackend('other', undefined, { note: 'Hello' })).resolves.toBe('reverse-winner');
    expect(fake.transaction).not.toHaveBeenCalled();
  });

  it('commits a message, unread summary and deterministic recipient event together', async () => {
    const transaction = { get: vi.fn(async (ref: string) => ref === 'chatRooms/chat' ? { exists: () => true, data: () => ({ participants: ['me', 'other'], unreadBy: { other: 2 } }) } : { exists: () => false }), set: vi.fn(), update: vi.fn() };
    fake.transaction.mockImplementation(callback => callback(transaction));
    await sendMessageBackend('chat', 'Hello', '', 'message-1');
    expect(transaction.set).toHaveBeenCalledWith('chatRooms/chat/messages/message-1', expect.objectContaining({ senderId: 'me', content: 'Hello' }));
    expect(transaction.update).toHaveBeenCalledWith('chatRooms/chat',
      'lastMessage', 'Hello', 'lastMessageId', 'message-1', 'lastMessageAt', 'server-time',
      new FieldPath('unreadBy', 'other'), increment(1));
    expect(transaction.set).toHaveBeenCalledWith('notifications/chat_message-1', expect.objectContaining({ userId: 'other' }));
    await expect(sendMessageBackend('chat', '  ')).rejects.toThrow('Enter a message');
    await expect(sendMessageBackend('chat', '', 'data:image/png;base64,bypass')).rejects.toThrow('Upload an authorized attachment');
  });

  it('cannot self grant identity verification through deprecated helper', async () => {
    await expect(verifyUserGovernmentIdBackend()).rejects.toThrow('manual administrator review');
    expect(fake.updateDoc).not.toHaveBeenCalled();
  });

  it('creates a trusted draft via manageListingV2 without mutating personal quiz preferences', async () => {
    const result = await createNewListingBackend({
      draftId: 'stable-draft', status: 'draft', title: 'Room', rent: 10000, loc: 'Central', city: 'Pune', furn: 'Furnished', isLiveInRoom: true, lf: ['Non-smoker'],
    }, fake.auth.currentUser);
    expect(fake.manageListing).toHaveBeenCalledWith(expect.objectContaining({
      action: 'create',
      listingId: 'stable-draft',
      authority: true,
      fields: expect.objectContaining({ monthlyRent: 10000, isLiveInRoom: true, houseRules: ['Non-smoker'] }),
    }));
    expect(result.status).toBe('draft');
    expect(fake.batch).not.toHaveBeenCalled();
    expect(fake.updateDoc).not.toHaveBeenCalled();
  });

  it('delegates identity review to reviewPublisherIdentityV2 without browser writes', async () => {
    await adminApproveVerificationBackend('p', 'admin@example.invalid', 'Reviewed', 'verificationDocs/p/version.jpg');
    expect(fake.reviewIdentity).toHaveBeenLastCalledWith({ userId: 'p', approve: true, note: 'Reviewed', documentPath: 'verificationDocs/p/version.jpg' });
    await adminRejectVerificationBackend('p', 'admin@example.invalid', 'Unreadable', 'verificationDocs/p/version.jpg');
    expect(fake.reviewIdentity).toHaveBeenLastCalledWith(expect.objectContaining({ approve: false, note: 'Unreadable' }));
    expect(fake.transaction).not.toHaveBeenCalled();
    expect(fake.updateDoc).not.toHaveBeenCalled();
  });

  it('propagates server rejection from reviewPublisherIdentityV2 and validates listing review via reviewListingV2', async () => {
    fake.reviewIdentity.mockRejectedValueOnce(new Error('This submission changed.'));
    await expect(adminApproveVerificationBackend('p', 'admin@example.invalid', 'Review', 'verificationDocs/p/old.jpg')).rejects.toThrow('changed');
    await expect(adminApproveVerificationBackend('p', 'admin@example.invalid')).rejects.toThrow('Open the current');
    fake.getDoc.mockResolvedValueOnce({ exists: () => true, data: () => ({ status: 'pending', version: 'rev-42' }) });
    await adminVerifyListingBackend('listing-42', true, 'Looks clean');
    expect(fake.reviewListing).toHaveBeenCalledWith({ listingId: 'listing-42', version: 'rev-42', approve: true, note: 'Looks clean' });
    expect(fake.transaction).not.toHaveBeenCalled();
    expect(fake.updateDoc).not.toHaveBeenCalled();
  });

  it('resubmits rejected identity privately and commits both submission mirrors together', async () => {
    fake.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ status: 'REJECTED', resubmissionCount: 1 }) });
    fake.upload.mockResolvedValue(undefined);
    const batch = { set: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
    fake.batch.mockReturnValue(batch);
    await submitManualKycBackend(new File(['%PDF-1.7'], 'id.pdf', { type: 'application/pdf' }), 'passport', 'Example Person', true);
    expect(batch.set).toHaveBeenCalledWith('verifications/me', expect.objectContaining({
      documentPath: expect.stringMatching(/^verificationDocs\/me\//), status: 'PENDING', resubmissionCount: 2,
    }), { merge: true });
    expect(batch.set).toHaveBeenCalledTimes(2);
    expect(batch.commit).toHaveBeenCalledOnce();
    expect(fake.getDownloadURL).not.toHaveBeenCalled();
  });

  it('rejects mislabeled documents before upload and before private review', async () => {
    const file = new File(['not a PDF'], 'scan.pdf', { type: 'application/pdf' });
    await expect(submitManualKycBackend(file, 'passport', 'Member', true)).rejects.toThrow('valid PDF');
    expect(fake.upload).not.toHaveBeenCalled();
    fake.getBlob.mockResolvedValueOnce(file.slice());
    await expect(getVerificationDocumentBlobBackend('verificationDocs/me/scan.pdf')).rejects.toThrow('valid PDF');
  });

  it('accepts a bounded ID preview at the exact limit and rejects truncated documents', async () => {
    const limit = 5 * 1024 * 1024;
    const bytes = new Blob(['%PDF-', new Uint8Array(limit - 4)]);
    fake.getBlob.mockResolvedValueOnce(bytes.slice(0, limit)).mockResolvedValueOnce(bytes);
    const path = 'verificationDocs/me/scan.pdf';
    await expect(getVerificationDocumentBlobBackend(path)).resolves.toMatchObject({ size: limit, type: 'application/pdf' });
    await expect(getVerificationDocumentBlobBackend(path)).rejects.toThrow('5MB');
  });

  it('pending identity cannot be overwritten, and previews fetch authenticated bytes only', async () => {
    fake.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ status: 'PENDING' }) });
    await expect(submitManualKycBackend(new File(['%PDF-1.7'], 'id.pdf', { type: 'application/pdf' }), 'passport', 'Example Person', true)).rejects.toThrow('awaiting review');
    expect(fake.upload).not.toHaveBeenCalled();
    fake.getBlob.mockResolvedValue(new Blob(['%PDF-1.7'], { type: 'application/pdf' }));
    await getVerificationDocumentBlobBackend('verificationDocs/me/id.pdf');
    expect(fake.getBlob).toHaveBeenCalledWith({ fullPath: 'verificationDocs/me/id.pdf' }, 5 * 1024 * 1024 + 1);
    await expect(getVerificationDocumentBlobBackend('https://public.example/doc')).rejects.toThrow('private document path');
    fake.getBlob.mockResolvedValue(new Blob(['<script>unsafe</script>'], { type: 'text/html' }));
    await expect(getVerificationDocumentBlobBackend('verificationDocs/me/legacy.html')).rejects.toThrow('Unsupported identity document format');
    expect(fake.getDownloadURL).not.toHaveBeenCalled();
  });

  const permittedUser = async (ref: string) => ref.startsWith('users/') ? { exists: () => true, data: () => ({ status: 'active' }) } : ref.startsWith('acceptedPairs/') ? { exists: () => true, data: () => ({ connectionId: 'consent' }) } : ref.startsWith('connections/') ? { exists: () => true, data: () => ({ status: 'accepted', fromUserId: 'me', toUserId: 'other' }) } : { exists: () => false };
  it('serializes new room identity and keeps concurrent metadata intact', async () => {
    fake.getDoc.mockImplementation(permittedUser); fake.getDocs.mockResolvedValue(page([]));
    const tx = { get: vi.fn().mockResolvedValue({ exists: () => false }), set: vi.fn(), update: vi.fn() };
    fake.transaction.mockImplementation(callback => callback(tx));
    await expect(getOrCreateChatRoomBackend('other')).resolves.toBe('me___other');
    expect(tx.set).toHaveBeenCalledWith('chatRooms/me___other', expect.objectContaining({ participants: ['me', 'other'] }));
    expect(tx.set).toHaveBeenCalledWith('conversationPairs/me___other', expect.objectContaining({ roomId: 'me___other' }));
    tx.set.mockClear(); tx.get.mockImplementation(async (ref: string) => ref.startsWith('conversationPairs/') ? { exists: () => true, data: () => ({ roomId: 'me___other' }) } : { exists: () => true, data: () => ({ participants: ['me', 'other'], lastMessage: 'existing' }) });
    await expect(getOrCreateChatRoomBackend('other')).resolves.toBe('me___other'); expect(tx.set).not.toHaveBeenCalled();
  });
  it('indexes an authorized legacy room without rewriting its history or identity', async () => {
    fake.getDoc.mockImplementation(permittedUser); fake.getDocs.mockResolvedValue(page([{ id: 'legacy-random', data: () => ({ participants: ['me', 'other'] }) }]));
    const tx = { get: vi.fn(async (ref: string) => ref.startsWith('conversationPairs/') ? { exists: () => false } : { exists: () => true, data: () => ({ participants: ['me', 'other'] }) }), set: vi.fn(), update: vi.fn() };
    fake.transaction.mockImplementation(callback => callback(tx));
    await expect(getOrCreateChatRoomBackend('other')).resolves.toBe('legacy-random');
    expect(tx.set).toHaveBeenCalledTimes(2); expect(tx.set).toHaveBeenCalledWith('conversationPairs/me___other', expect.objectContaining({ roomId: 'legacy-random' }));
    expect(tx.update).not.toHaveBeenCalled();
  });

  it('reserves an owned draft before photos upload, normalizes Full flat & Now, and submits real URLs', async () => {
    fake.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ ownerId: 'me' }) });
    fake.upload.mockImplementation(async reference => ({ ref: reference }));
    fake.getDownloadURL.mockImplementation(async reference => `https://storage.example/${reference.fullPath}`);
    const result = await createNewListingBackend({
      title: 'Room', rent: '10000', loc: 'Central', city: 'Pune', type: 'Full flat', av: 'Now', ph: ['data:image/png;base64,iVBORw0KGgo='],
    }, fake.auth.currentUser);
    expect(fake.manageListing).toHaveBeenCalledWith(expect.objectContaining({
      action: 'create',
      fields: expect.objectContaining({ roomType: 'Entire flat', priceUnit: 'property', monthlyRent: 10000, availableFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), images: [] }),
    }));
    expect(fake.upload.mock.calls[0][0].fullPath).toMatch(/^listings\/new\//);
    expect(fake.manageListing).toHaveBeenLastCalledWith(expect.objectContaining({
      listingId: 'new',
      action: 'submit',
      expectedVersion: 'revision-1',
      fields: expect.objectContaining({ images: [expect.stringMatching(/^https:\/\/storage.example\/listings\/new\//)] }),
    }));
    expect(result).toMatchObject({ id: 'new', status: 'pending_verification', revisionVersion: 'revision-1' });
    expect(fake.updateDoc).not.toHaveBeenCalled();
  });

  it('keeps the original review rejection and reuses uploaded photos on retry', async () => {
    const cause = Object.assign(new Error('Check room occupancy.'), { code: 'functions/invalid-argument' });
    fake.manageListing.mockResolvedValueOnce({ version: 'v1', status: 'draft' }).mockRejectedValueOnce(cause);
    fake.upload.mockImplementation(async ref => ({ ref }));
    fake.getDownloadURL.mockResolvedValue('https://storage.example/room.png');
    const data = { title: 'Garden Room', rent: 12000, ph: ['data:image/png;base64,iVBORw0KGgo='] };
    const failure = await createNewListingBackend(data, fake.auth.currentUser).catch(error => error);
    expect(failure).toMatchObject({ cause, draftListingId: 'new', revisionVersion: 'v1', stagedImages: ['https://storage.example/room.png'] });
    fake.getDoc.mockResolvedValueOnce({ data: () => ({ version: 'v1' }) });
    await updateListingBackend(failure.draftListingId, { ...data, ph: failure.stagedImages, revisionVersion: 'v1', submitForReview: true });
    expect(fake.upload).toHaveBeenCalledOnce();
    expect(fake.manageListing.mock.calls.map(([input]) => input.action)).toEqual(['create', 'submit', 'submit']);
  });

  it('does not show review success when the server only saved a draft', async () => {
    fake.manageListing.mockResolvedValue({ version: 'v1', status: 'draft' });
    await expect(createNewListingBackend({ rent: 12000, ph: ['https://storage.example/room.png'] }, fake.auth.currentUser))
      .rejects.toMatchObject({ draftListingId: 'new', cause: expect.objectContaining({ message: expect.stringContaining('not confirmed') }) });
    fake.getDoc.mockResolvedValue({ data: () => ({ version: 'v1' }) });
    await expect(updateListingBackend('new', { submitForReview: true })).rejects.toThrow('not confirmed');
  });

  it('failed photo upload leaves a recoverable draft and never confirms submission', async () => {
    fake.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ ownerId: 'me' }) });
    fake.upload.mockRejectedValue(new Error('storage unavailable'));
    await expect(createNewListingBackend({ title: 'Room', rent: 10000, loc: 'Central', city: 'Pune', ph: ['data:image/png;base64,iVBORw0KGgo='] }, fake.auth.currentUser)).rejects.toMatchObject({ draftListingId: 'new', revisionVersion: 'revision-1' });
    expect(fake.manageListing).toHaveBeenCalledTimes(1);
    expect(fake.updateDoc).not.toHaveBeenCalled();
  });

  it('editing listing photos uploads data URLs and saves via manageListingV2 without updating user quizAnswers', async () => {
    fake.getDoc.mockResolvedValueOnce({ exists: () => true, data: () => ({ version: 'rev-1' }) });
    fake.upload.mockImplementation(async reference => ({ ref: reference }));
    fake.getDownloadURL.mockResolvedValue('https://storage.example/replacement.png');
    await updateListingBackend('owned-listing', { ph: ['https://storage.example/kept.png', 'data:image/png;base64,iVBORw0KGgo='] });
    expect(fake.manageListing).toHaveBeenCalledWith(expect.objectContaining({
      listingId: 'owned-listing',
      action: 'save',
      expectedVersion: 'rev-1',
      fields: expect.objectContaining({ images: ['https://storage.example/kept.png', 'https://storage.example/replacement.png'] }),
    }));

    fake.manageListing.mockClear();
    fake.getDoc.mockResolvedValueOnce({ exists: () => true, data: () => ({ version: 'rev-2' }) });
    await updateListingBackend('owned-listing', { lf: ['Non-smoker', 'Night owl'], gd: 'Female' });
    expect(fake.manageListing).toHaveBeenCalledWith(expect.objectContaining({
      listingId: 'owned-listing',
      fields: expect.objectContaining({ houseRules: ['Non-smoker', 'Night owl'], preferredGender: 'Female' }),
    }));
    expect(fake.updateDoc.mock.calls.some(call => call[0] === 'users/me')).toBe(false);
  });

  it('surfaces chat-first application thread metadata and special message kinds in subscribeLiveUserChats', async () => {
    let roomCb: ((snap: any) => Promise<void> | void) | null = null;
    fake.onSnapshot.mockImplementation((_q: unknown, cb: (snap: any) => Promise<void> | void) => {
      roomCb = cb;
      return vi.fn();
    });
    fake.getDocs.mockResolvedValue({
      docs: [
        {
          id: 'sys_app_1_selected',
          data: () => ({
            senderId: 'system',
            kind: 'system_event',
            content: 'Application accepted! You can now chat directly.',
            payload: { applicationId: 'app_1', status: 'selected', text: 'Application accepted! You can now chat directly.' },
            createdAt: { toMillis: () => 2000, toDate: () => new Date(2000) },
          }),
        },
        {
          id: 'app_app_1_card',
          data: () => ({
            senderId: 'me',
            kind: 'application_card',
            content: 'Applied for Sunny 2BHK',
            payload: { applicationId: 'app_1', status: 'selected', moveIn: 'Immediate', answers: { Smoking: 'No' } },
            createdAt: { toMillis: () => 1000, toDate: () => new Date(1000) },
          }),
        },
      ],
    });
    const updates: any[][] = [];
    const unsub = subscribeLiveUserChats('me', (rooms) => updates.push(rooms));
    await roomCb!({
      docs: [
        {
          id: 'me___peer',
          data: () => ({
            participants: ['me', 'peer'],
            listingId: 'room_1',
            threadType: 'application',
            latestApplicationId: 'app_1',
            latestApplicationStatus: 'selected',
            listingSnapshot: { id: 'room_1', title: 'Sunny 2BHK', rent: 16000, ownerId: 'peer' },
            applicantId: 'me',
            ownerId: 'peer',
            unlocked: true,
            inboxBucketByUser: { me: 'chats', peer: 'chats' },
            unreadBy: { me: 1 },
          }),
        },
      ],
    });
    await vi.waitFor(() => expect(updates.length).toBe(1));
    expect(updates[0][0]).toMatchObject({
      id: 'me___peer',
      threadType: 'application',
      latestApplicationId: 'app_1',
      latestApplicationStatus: 'selected',
      unlocked: true,
      inboxBucketByUser: { me: 'chats', peer: 'chats' },
      listingSnapshot: { id: 'room_1', title: 'Sunny 2BHK', rent: 16000, ownerId: 'peer' },
    });
    expect(updates[0][0].m).toHaveLength(2);
    expect(updates[0][0].m[0][7]).toBe('application_card');
    expect(updates[0][0].m[0][8]).toMatchObject({ applicationId: 'app_1', status: 'selected' });
    expect(updates[0][0].m[1][0]).toBe('sys');
    expect(updates[0][0].m[1][7]).toBe('system_event');
    unsub();
  });

  it('normalizes Entire flat / Full flat room filter variants uniformly', () => {
    expect(normalizeListingFilterType('Entire flat')).toBe('full flat');
    expect(normalizeListingFilterType('Full flat')).toBe('full flat');
    expect(normalizeListingFilterType('  Private room  ')).toBe('private room');
  });

  it('normalizes report reasons to canonical enums when submitting reports', async () => {
    fake.addDoc.mockResolvedValue({ id: 'rep_1' });
    const id = await submitReportBackend('user', 'peer_2', 'Suspected scam / advance payment', '  asked for booking deposit  ');
    expect(id).toBe('rep_1');
    expect(fake.addDoc).toHaveBeenCalledWith('reports', expect.objectContaining({
      reporterId: 'me',
      targetType: 'user',
      targetId: 'peer_2',
      reason: 'spam_or_scam',
      description: 'asked for booking deposit',
      status: 'pending',
    }));
    expect(normalizeReportReason('Fake identity document')).toBe('fake_profile');
    expect(normalizeReportReason('Unrecognized note')).toBe('other');
  });
});

it('coalesces public and private revisions, polls after ten minutes and disposes listeners', async () => {
  vi.useFakeTimers();
  const stopListening = vi.fn(), invalidate = vi.fn();
  fake.onSnapshot.mockReturnValue(stopListening);
  const stop = subscribeFeedChanges('me', invalidate);
  try {
    const signals = fake.onSnapshot.mock.calls.map(([, next]) => next);
    expect(signals).toHaveLength(3);
    signals.forEach(next => next());
    expect(fake.gatewayPage).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(invalidate).not.toHaveBeenCalled();
    signals[1]();
    await vi.advanceTimersByTimeAsync(150);
    expect(invalidate).toHaveBeenLastCalledWith(false);
    signals.forEach(next => next());
    await vi.advanceTimersByTimeAsync(150);
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenLastCalledWith(true);
    await vi.advanceTimersByTimeAsync(600000);
    expect(invalidate).toHaveBeenCalledTimes(3);
    signals[0]();
    stop();
    await vi.advanceTimersByTimeAsync(600000);
    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(stopListening).toHaveBeenCalledTimes(3);
  } finally {
    fake.onSnapshot.mockReset();
    vi.useRealTimers();
  }
});

describe('upload ownership and file validation', () => {
  const image = () => new File([new Uint8Array([137,80,78,71,13,10,26,10])], 'pic.png', {type:'image/png'});

  it('rejects empty or mislabelled images before upload', async () => {
    const invalid = new File(['broken'], 'photo.jpg', {type:'image/jpeg'});
    await expect(uploadProfileAvatarBackend(invalid)).rejects.toThrow('valid');
    await expect(stageListingPhotosBackend('listing', [invalid], {skipOwnershipCheck:true})).rejects.toThrow('valid');
    await expect(uploadChatAttachmentBackend('room', invalid)).rejects.toThrow('valid');
    await expect(uploadChatAttachmentBackend('room', new File([], 'doc.pdf', {type:'application/pdf'}))).rejects.toThrow('non-empty');
    expect(fake.upload).not.toHaveBeenCalled();
  });

  it('preserves actual avatar format and keeps private chat paths token-free', async () => {
    fake.upload.mockImplementation(async ref => ({ref}));
    fake.getDownloadURL.mockResolvedValue('https://storage.example/avatar.png');
    await uploadProfileAvatarBackend(image());
    expect(fake.upload.mock.calls[0][0].fullPath).toMatch(/^profiles[/]me[/]avatar_.+[.]png$/);
    expect(fake.upload.mock.calls[0][2]).toEqual({contentType:'image/png'});
    const result = await uploadChatAttachmentBackend('room', image());
    expect(result.path).toMatch(/^chats[/]room[/]me[/][a-zA-Z0-9-]+$/);
    expect(fake.getDownloadURL).toHaveBeenCalledOnce();
  });

  it('stops before submission when the user changes during draft reservation', async () => {
    const member = fake.auth.currentUser;
    try {
      fake.manageListing.mockImplementationOnce(async () => {
        fake.auth.currentUser = {uid:'other',displayName:'Other'};
        return {version:'reserved'};
      });
      await expect(createNewListingBackend({ title:'Room', rent:12000, ph:[image()] }, member))
        .rejects.toMatchObject({draftListingId:'new',revisionVersion:'reserved'});
      expect(fake.upload).not.toHaveBeenCalled();
      expect(fake.manageListing).toHaveBeenCalledOnce();
    } finally { fake.auth.currentUser = member; }
  });

  it('never returns a private file path or publishes a document after sign-out and re-login', async () => {
    const member = fake.auth.currentUser;
    fake.upload.mockImplementation(async ref => {
      fake.auth.currentUser = {...member};
      return {ref};
    });
    try {
      await expect(uploadChatAttachmentBackend('room', image())).rejects.toThrow('Account changed');
      await expect(uploadProfileAvatarBackend(image())).rejects.toThrow('Account changed');
      await expect(submitManualKycBackend(image(),'passport','Member',true)).rejects.toThrow('Account changed');
      expect(fake.batch).not.toHaveBeenCalled();
      expect(fake.getDownloadURL).not.toHaveBeenCalled();
    } finally { fake.auth.currentUser = member; }
  });
});

describe('bounded private chat downloads', () => {
  it('restores an empty MIME from authenticated metadata and shares concurrent reads', async () => {
    const files = new ChatAttachments();
    const blob = new Blob(['hello'],{type:'text/plain'}).slice(0, 1024);
    expect(blob.type).toBe('');
    fake.getBlob.mockResolvedValueOnce(blob);
    fake.getMetadata.mockResolvedValueOnce({size:5,contentType:'text/plain; charset=utf-8'});
    const [a,b] = await Promise.all([files.load('chats/room/me/file'),files.load('chats/room/me/file')]);
    expect(a).toMatchObject({type:'text/plain',isImage:false});
    expect(a).toBe(b);
    expect(fake.getMetadata).toHaveBeenCalledOnce();
    expect(fake.getBlob).toHaveBeenCalledOnce();
    expect(fake.getDownloadURL).not.toHaveBeenCalled();
    files.close();
  });
  it('rejects unsafe content types, missing metadata and changed files', async () => {
    const files = new ChatAttachments();
    fake.getBlob.mockResolvedValue(new Blob(['hello']));
    fake.getMetadata.mockResolvedValueOnce({size:5,contentType:'text/html'})
      .mockRejectedValueOnce(new Error('permission denied'))
      .mockResolvedValueOnce({size:6,contentType:'image/png'});
    for (let attempt=0;attempt<3;attempt++) expect(await files.load('chats/test/me/f')).toBeNull();
    expect(files.urls.size).toBe(0);
    files.close();
  });
});

it('waits for a confirmed ID submission before replacing the upload form', () => {
  const update = vi.fn();
  fake.onSnapshot.mockImplementationOnce((_ref, options, emit) => {
    expect(options.includeMetadataChanges).toBe(true);
    const snapshot = { id: 'me', exists: () => true, data: () => ({ status: 'PENDING' }) };
    emit({ ...snapshot, metadata: { hasPendingWrites: true } });
    expect(update).not.toHaveBeenCalled();
    emit({ ...snapshot, metadata: { hasPendingWrites: false } });
    return vi.fn();
  });
  subscribeUserKycStatus('me', update)();
  expect(update).toHaveBeenCalledWith({ id: 'me', status: 'PENDING' });
});

it('only opens existing notification threads belonging to the signed-in member', async () => {
  expect(await notificationRoomAvailable('bad/id', 'me')).toBe(false);
  expect(await notificationRoomAvailable('room', 'me')).toBe(false);
  for (const participants of [['other'],['me','peer']]) {
    fake.getDoc.mockResolvedValueOnce({exists:()=>true,data:()=>({participants})});
    expect(await notificationRoomAvailable('room', 'me')).toBe(participants.includes('me'));
  }
});

it('discards late message history after a session switch', async () => {
  const member = fake.auth.currentUser;
  try {
    fake.getDocs.mockImplementationOnce(async () => {
      fake.auth.currentUser = {...member};
      return page([]);
    });
    await expect(loadOlderMessagesBackend('thread', {} as never)).rejects.toThrow('Account changed');
  } finally { fake.auth.currentUser = member; }
});
