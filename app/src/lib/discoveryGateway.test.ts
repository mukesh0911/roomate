import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  auth: { currentUser: null as { uid: string } | null, authStateReady: vi.fn() },
  invoke: vi.fn(), listen: vi.fn(),
}));
vi.mock('./firebase', () => ({ functions: {}, db: {}, auth: fake.auth }));
vi.mock('firebase/functions', () => ({ httpsCallable: () => fake.invoke }));
vi.mock('firebase/firestore', async original => ({
  ...await original<typeof import('firebase/firestore')>(),
  doc: () => 'discoverySignals/global', onSnapshot: fake.listen,
}));
import { readDiscovery, getInteractionContext, gatewayPage, subscribeDiscovery, sendConnectionRequestCallable } from './discoveryGateway';

beforeEach(() => { vi.clearAllMocks(); fake.auth.currentUser = null; fake.auth.authStateReady.mockResolvedValue(undefined); });
afterEach(() => vi.useRealTimers());

describe('discovery request isolation and recovery', () => {
  it('does not reuse a pre-write read after a successful mutation', async () => {
    fake.auth.currentUser = { uid: 'a' };
    let complete!: (response: unknown) => void;
    fake.invoke.mockReturnValueOnce(new Promise(resolve => { complete = resolve; }))
      .mockResolvedValueOnce({ data: { status: 'pending' } })
      .mockResolvedValueOnce({ data: { pending: true } });
    const read = () => readDiscovery({ action: 'person', id: 'b' });
    const old = read();
    await vi.waitFor(() => expect(fake.invoke).toHaveBeenCalledTimes(1));
    await sendConnectionRequestCallable({ toUserId: 'b', note: 'Hello' });
    const newer = read();
    await vi.waitFor(() => expect(fake.invoke).toHaveBeenCalledTimes(3));
    complete({ data: { pending: false } });
    await expect(old).resolves.toEqual({ pending: false });
    await expect(newer).resolves.toEqual({ pending: true });
  });
  it('waits for a restored session before capturing the reader account', async () => {
    let ready!: () => void;
    fake.auth.authStateReady.mockReturnValueOnce(new Promise<void>(resolve => { ready = resolve; }));
    fake.invoke.mockResolvedValueOnce({ data: { records: ['restored member result'] } });
    const request = readDiscovery({ action: 'places' });
    await vi.waitFor(() => expect(fake.auth.authStateReady).toHaveBeenCalled());
    expect(fake.invoke).not.toHaveBeenCalled();
    fake.auth.currentUser = { uid: 'restored' }; ready();
    expect(await request).toEqual({ records: ['restored member result'] });
  });

  it('waits for session restoration before requiring sign-in for a mutation', async () => {
    let ready!: () => void;
    fake.auth.authStateReady.mockReturnValueOnce(new Promise<void>(resolve => { ready = resolve; }));
    fake.invoke.mockResolvedValueOnce({ data: { requestId: 'request' } });
    const request = sendConnectionRequestCallable({ toUserId: 'peer' });
    await vi.waitFor(() => expect(fake.auth.authStateReady).toHaveBeenCalled());
    expect(fake.invoke).not.toHaveBeenCalled();
    fake.auth.currentUser = { uid: 'restored' }; ready();
    expect(await request).toEqual({ requestId: 'request' });
  });

  it('does not invoke a callable when session initialization fails', async () => {
    fake.auth.authStateReady.mockRejectedValueOnce(new Error('Session storage unavailable'));
    await expect(readDiscovery({ action: 'places' })).rejects.toThrow('Session storage unavailable');
    expect(fake.invoke).not.toHaveBeenCalled();
  });

  it('shares concurrent identical reads but fetches fresh data afterwards', async () => {
    let finish!: (value: unknown) => void;
    fake.invoke.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const first = readDiscovery({ action: 'places', limit: 12 });
    const second = readDiscovery({ limit: 12, action: 'places' });
    await vi.waitFor(() => expect(fake.invoke).toHaveBeenCalledTimes(1));
    finish({ data: { records: [] } });
    expect(await first).toEqual(await second);
    fake.invoke.mockResolvedValueOnce({ data: { records: ['fresh'] } });
    expect(await readDiscovery({ action: 'places', limit: 12 })).toEqual({ records: ['fresh'] });
    expect(fake.invoke).toHaveBeenCalledTimes(2);
  });

  it('never shares a private request or response across account changes', async () => {
    let finish!: (value: unknown) => void;
    fake.auth.currentUser = { uid: 'first' };
    fake.invoke.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const first = getInteractionContext('peer');
    const rejected = expect(first).rejects.toMatchObject({ code: 'functions/cancelled' });
    await vi.waitFor(() => expect(fake.invoke).toHaveBeenCalledTimes(1));
    fake.auth.currentUser = { uid: 'second' };
    fake.invoke.mockResolvedValueOnce({ data: { identity: { name: 'Second member context' } } });
    expect(await getInteractionContext('peer')).toEqual({ identity: { name: 'Second member context' } });
    finish({ data: { identity: { name: 'First member private context' } } });
    await rejected;
    expect(fake.invoke).toHaveBeenCalledTimes(2);
  });

  it('retries a transient read once and does not retry permission denials', async () => {
    fake.invoke.mockRejectedValueOnce({ code: 'functions/unavailable' }).mockResolvedValueOnce({ data: 'recovered' });
    expect(await readDiscovery({ action: 'places' })).toBe('recovered');
    expect(fake.invoke).toHaveBeenCalledTimes(2);
    fake.invoke.mockRejectedValueOnce({ code: 'functions/permission-denied' });
    await expect(readDiscovery({ action: 'people' })).rejects.toMatchObject({ code: 'functions/permission-denied' });
    expect(fake.invoke).toHaveBeenCalledTimes(3);
  });

  it('rejects malformed pagination instead of looping or declaring a false empty feed', async () => {
    fake.invoke.mockResolvedValueOnce({ data: { records: [], scanned: 12, hasMore: true, cursor: null } });
    await expect(gatewayPage('places', null, 12)).rejects.toThrow('incomplete response');
  });

  it('preserves host_listing records when scanned user count is 0', async () => {
    fake.invoke.mockResolvedValueOnce({
      data: { records: [{ uid: 'host_1', name: 'Host User' }], scanned: 0, hasMore: false, cursor: null },
    });
    const page = await gatewayPage('people', null, 12, 'Chennai');
    expect(page.empty).toBe(false);
    expect(page.docs.length).toBe(1);
    expect(page.docs[0].id).toBe('host_1');
  });

  it('treats the signal listener as optional and preserves normal polling', async () => {
    vi.useFakeTimers();
    let changed!: () => void, denied!: (error: unknown) => void;
    const unlisten = vi.fn();
    fake.listen.mockImplementation((_ref, update, error) => { changed = update; denied = error; return unlisten; });
    const read = vi.fn().mockResolvedValue(['listing']);
    const update = vi.fn(), fail = vi.fn();
    const stop = subscribeDiscovery(read, update, fail, ['rooms_pune']);
    await vi.waitFor(() => expect(fake.listen).toHaveBeenCalledTimes(1));
    changed(); // Initial snapshot is not a second fetch.
    denied({ code: 'permission-denied' });
    expect(read).toHaveBeenCalledTimes(1);
    expect(fail).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith(['listing']);
    stop(); expect(unlisten).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('recovers from a temporary callable internal error on the next poll', async () => {
    vi.useFakeTimers();
    const temporaryError = Object.assign(new Error('Temporary Firestore error'), { code: 'functions/internal' });
    const read = vi.fn().mockRejectedValueOnce(temporaryError).mockResolvedValue(['current']);
    const update = vi.fn(), fail = vi.fn();
    const stop = subscribeDiscovery(read, update, fail);
    try {
      await vi.advanceTimersByTimeAsync(60000);
      expect(fail).toHaveBeenCalledExactlyOnceWith(temporaryError);
      expect(update).toHaveBeenCalledWith(['current']);
    } finally {
      stop();
    }
  });

  it('does not publish a read that finishes after the view is disposed', async () => {
    let finish!: (value: unknown) => void;
    fake.listen.mockReturnValue(vi.fn());
    const read = () => new Promise(resolve => { finish = resolve; });
    const update = vi.fn(), fail = vi.fn();
    const stop = subscribeDiscovery(read, update, fail);
    stop(); finish(['late']);
    await Promise.resolve(); await Promise.resolve();
    expect(update).not.toHaveBeenCalled(); expect(fail).not.toHaveBeenCalled();
  });
});
