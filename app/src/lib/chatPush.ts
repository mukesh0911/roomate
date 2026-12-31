import type { User } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from './firebase';

const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY?.trim();
const marker = 'nestmate.chatPush';
export function chatPushAvailable() {
  return Boolean(import.meta.env.PROD && vapidKey && typeof window !== 'undefined'
    && window.isSecureContext && 'Notification' in window && 'PushManager' in window
    && 'serviceWorker' in navigator);
}

function device() {
  try {
    const saved = JSON.parse(localStorage.getItem(marker) || 'null');
    if (typeof saved?.uid === 'string' && /^[a-f0-9]{64}$/.test(saved.id)) return saved;
  } catch { /* Site storage is unavailable. */ }
  return null;
}

export function chatPushOn(uid: string) {
  return chatPushAvailable() && Notification.permission === 'granted' && device()?.uid === uid;
}

async function register(data: { subscribe: boolean; token?: string; previousId?: string; id?: string }) {
  const call = httpsCallable<typeof data, { id: string }>(functions, 'configureChatPush', { timeout: 8000 });
  return (await call(data)).data;
}

export async function removeChatPush(member: User) {
  const previous = device();
  if (!previous || previous.uid !== member.uid || auth.currentUser !== member) return;
  await register({ subscribe: false, id: previous.id });
  if (device()?.uid === member.uid && device()?.id === previous.id) localStorage.removeItem(marker);
}

// On logout, also invalidate the local subscription if the callable is offline.
export async function clearPushOnLogout(member: User) {
  if (device()?.uid !== member.uid) return;
  try {
    await removeChatPush(member);
  } catch {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = await registration?.pushManager.getSubscription();
    if (device()?.uid !== member.uid || auth.currentUser !== member) return;
    await subscription?.unsubscribe();
    if (device()?.uid === member.uid) localStorage.removeItem(marker);
  }
}

export async function enableChatPush(member: User, refresh = false) {
  if (!chatPushAvailable() || auth.currentUser !== member) throw new Error('Unavailable');
  if (refresh && !chatPushOn(member.uid)) return;
  if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') {
    throw new Error('Permission required');
  }
  const { getMessaging, getToken, deleteToken, isSupported } = await import('firebase/messaging');
  if (!await isSupported()) throw new Error('Unsupported');
  const serviceWorkerRegistration = await navigator.serviceWorker.register('/sw.js');
  const messaging = getMessaging();
  const previous = device();
  if (auth.currentUser !== member) return;
  if (previous && previous.uid !== member.uid) await deleteToken(messaging);
  const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration });
  if (auth.currentUser !== member || (refresh && !chatPushOn(member.uid))) return;
  const { id } = await register({ subscribe: true, token, ...(previous?.uid === member.uid ? { previousId: previous.id } : {}) });
  if (auth.currentUser !== member || (refresh && !chatPushOn(member.uid))) {
    await deleteToken(messaging);
    return;
  }
  try {
    localStorage.setItem(marker, JSON.stringify({ uid: member.uid, id }));
  } catch (error) {
    await register({ subscribe: false, id });
    throw error;
  }
}
