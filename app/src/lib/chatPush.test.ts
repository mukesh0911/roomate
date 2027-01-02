import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';

const { auth, call, token, revoke } = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'me' } as User }, call: vi.fn(), token: vi.fn(), revoke: vi.fn(),
}));
vi.mock('./firebase', () => ({ auth, functions: {} }));
vi.mock('firebase/functions', () => ({ httpsCallable: () => call }));
vi.mock('firebase/messaging', () => ({
  getMessaging: () => ({}), getToken: token, deleteToken: revoke, isSupported: async () => true,
}));
const storage = new Map<string,string>();
const unsubscribe = vi.fn();
beforeEach(() => {
  vi.stubEnv('PROD', true);
  vi.stubEnv('VITE_FIREBASE_VAPID_KEY', 'test-key');
  vi.stubGlobal('window', { isSecureContext: true, Notification: {}, PushManager: {} });
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('navigator', { serviceWorker: { register: async () => ({}),
    getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ unsubscribe }) } }),
  } });
  vi.stubGlobal('localStorage', { setItem: (k:string,v:string)=>storage.set(k,v), getItem:(k:string)=>storage.get(k), removeItem:(k:string)=>storage.delete(k) });
  call.mockResolvedValue({ data: { id: 'a'.repeat(64) } });
  token.mockResolvedValue('private-device-token');
});
afterEach(() => {
  storage.clear();
  auth.currentUser = {uid:'me'} as User;
  vi.resetModules(); vi.resetAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
});

it('shows no switch without a public messaging key', async () => {
  vi.stubEnv('VITE_FIREBASE_VAPID_KEY', '');
  expect((await import('./chatPush')).chatPushAvailable()).toBe(false);
});

it('requires consent and never asks for permission on startup', async () => {
  const requestPermission = vi.fn().mockResolvedValue('denied');
  vi.stubGlobal('Notification', { permission:'default', requestPermission });
  const push = await import('./chatPush');
  await push.enableChatPush(auth.currentUser,true);
  expect(requestPermission).not.toHaveBeenCalled();
  await expect(push.enableChatPush(auth.currentUser)).rejects.toThrow('Permission');
  expect(call).not.toHaveBeenCalled();
});

it('registers only this user and removes the device on sign out', async () => {
  const push = await import('./chatPush');
  await push.enableChatPush(auth.currentUser);
  expect(push.chatPushOn('me')).toBe(true);
  expect(push.chatPushOn('other')).toBe(false);
  expect([...storage.values()].join()).not.toContain('private-device-token');
  await push.clearPushOnLogout(auth.currentUser);
  expect(call).toHaveBeenLastCalledWith({subscribe:false,id:'a'.repeat(64)});
  expect(push.chatPushOn('me')).toBe(false);
});

it('revokes the browser subscription on offline logout', async () => {
  const push = await import('./chatPush');
  await push.enableChatPush(auth.currentUser);
  call.mockRejectedValueOnce(new Error('offline'));
  await push.clearPushOnLogout(auth.currentUser);
  expect(unsubscribe).toHaveBeenCalledOnce();
  expect(push.chatPushOn('me')).toBe(false);
});

it('does not register a token for a switched account', async () => {
  const push = await import('./chatPush');
  token.mockImplementationOnce(async () => { auth.currentUser = { uid:'other' } as User; return 'old'; });
  await push.enableChatPush(auth.currentUser);
  expect(call).not.toHaveBeenCalled();
  expect(storage.size).toBe(0);
});

it('preserves a new account subscription if the previous logout fails offline', async () => {
  const push = await import('./chatPush');
  await push.enableChatPush(auth.currentUser);
  call.mockImplementationOnce(async () => {
    auth.currentUser = {uid:'other'} as User;
    storage.set('nestmate.chatPush', JSON.stringify({uid:'other',id:'b'.repeat(64)}));
    throw new Error('offline');
  });
  await push.clearPushOnLogout(auth.currentUser);
  expect(unsubscribe).not.toHaveBeenCalled();
  expect(push.chatPushOn('other')).toBe(true);
});
