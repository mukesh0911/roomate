import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  auth: { currentUser: null as any },
  listener: null as any,
  snapshot: null as any,
  snapshotError: null as any,
  getDoc: vi.fn(), hydrate: vi.fn(), transaction: vi.fn(), write: vi.fn(),
}));
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
  useCallback: (callback: unknown) => callback,
}));
vi.mock('@/lib/firebase', () => ({ auth: fake.auth, db: {} }));
vi.mock('firebase/auth', async original => ({
  ...await original<typeof import('firebase/auth')>(),
  onAuthStateChanged: (_auth: unknown, listener: unknown) => { fake.listener = listener; return () => {}; },
}));
vi.mock('firebase/firestore', async original => ({
  ...await original<typeof import('firebase/firestore')>(),
  doc: (_db: unknown, ...segments: string[]) => segments.join('/'),
  getDoc: fake.getDoc,
  runTransaction: (_db: unknown, callback: unknown) => fake.transaction(callback),
  onSnapshot: (_ref: unknown, callback: unknown, error: unknown) => {
    fake.snapshot = callback; fake.snapshotError = error; return () => {};
  },
}));
vi.mock('@/lib/privateUserData', () => ({ hydrateOwnProfile: fake.hydrate, savePrivateUserData: vi.fn() }));

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const existing = (uid: string) => ({ exists: () => true, data: () => ({ uid, name: uid }) });

describe('authentication session isolation', () => {
  let useAuth: typeof import('./useAuth').useAuth;
  beforeEach(async () => {
    vi.resetModules(); vi.clearAllMocks();
    fake.auth.currentUser = null; fake.listener = fake.snapshot = fake.snapshotError = null;
    fake.hydrate.mockImplementation(async value => value);
    fake.getDoc.mockResolvedValue(existing('a'));
    fake.transaction.mockImplementation(async callback => callback({ get: async () => ({ exists: () => false }), set: fake.write }));
    ({ useAuth } = await import('./useAuth'));
    vi.useFakeTimers();
  }, 30000);
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it('ignores a previous account read failure after another account has loaded', async () => {
    useAuth();
    const read = deferred<any>(); fake.getDoc.mockReturnValueOnce(read.promise).mockResolvedValueOnce(existing('b'));
    fake.auth.currentUser = { uid: 'a' }; const loadingA = fake.listener(fake.auth.currentUser);
    fake.auth.currentUser = { uid: 'b' }; await fake.listener(fake.auth.currentUser);
    read.reject(new Error('network interrupted')); await loadingA;
    expect(useAuth().user?.uid).toBe('b'); expect(useAuth().profile?.uid).toBe('b'); expect(useAuth().error).toBeNull();
  });
  it('does not restore a signed-out account when recovery hydration finishes late', async () => {
    useAuth();
    const hydration = deferred<any>(); fake.hydrate.mockReturnValueOnce(hydration.promise);
    fake.getDoc.mockResolvedValue({ exists: () => false });
    fake.auth.currentUser = { uid: 'a' }; const loading = fake.listener(fake.auth.currentUser);
    await vi.waitFor(() => expect(fake.hydrate).toHaveBeenCalled());
    fake.auth.currentUser = null; await fake.listener(null);
    hydration.resolve({ uid: 'a', email: 'private@example.test' }); await loading;
    expect(useAuth().user).toBeNull(); expect(useAuth().profile).toBeNull();
  });
  it('does not overwrite a profile another session created during recovery', async () => {
    useAuth();
    fake.getDoc.mockResolvedValue({ exists: () => false });
    fake.transaction.mockImplementation(async callback => callback({ get: async () => existing('a'), set: fake.write }));
    fake.auth.currentUser = { uid: 'a' }; await fake.listener(fake.auth.currentUser);
    expect(fake.transaction).toHaveBeenCalled(); expect(fake.write).not.toHaveBeenCalled();
  });
  it('clears a removed profile or revoked access instead of retaining private cached fields', async () => {
    useAuth();
    fake.auth.currentUser = { uid: 'a' }; await fake.listener(fake.auth.currentUser);
    await fake.snapshot({ exists: () => false });
    expect(useAuth().profile).toBeNull(); expect(useAuth().error).toContain('unavailable');
    await fake.snapshot(existing('a')); expect(useAuth().profile?.uid).toBe('a');
    fake.snapshotError({ code: 'permission-denied' }); expect(useAuth().profile).toBeNull();
  });
  it('retains the authenticated UID when private hydration exceeds its initial deadline', async () => {
    useAuth();
    fake.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ name: 'Legacy profile without UID' }) });
    fake.hydrate.mockReturnValue(new Promise(() => {}));
    fake.auth.currentUser = { uid: 'a' }; const loading = fake.listener(fake.auth.currentUser);
    await vi.advanceTimersByTimeAsync(2000); await loading;
    expect(useAuth().profile?.uid).toBe('a');
  });
});
