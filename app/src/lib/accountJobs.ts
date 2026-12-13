async function jobCall(name: string, data: Record<string, unknown>): Promise<any> {
  const [{ functions }, { httpsCallable }] = await Promise.all([import('./firebase'), import('firebase/functions')]);
  return (await httpsCallable(functions, name)(data)).data;
}
export const queueBroadcastBackend = (data: Record<string, unknown>) => BROADCAST_DELIVERY_AVAILABLE
  ? jobCall('queueBroadcast', data) : Promise.reject(new Error('Broadcast delivery is temporarily unavailable.'));
export async function prepareAccountExportBackend(): Promise<{ blob: Blob; fileName: string }> {
  if (!ACCOUNT_EXPORT_AVAILABLE) throw new Error('Data exports are temporarily unavailable.');
  let state = await jobCall('requestAccountExport', { action: 'start' });
  const until = Date.now() + 120000;
  while (['queued', 'processing'].includes(state.status) && Date.now() < until) {
    await new Promise(resolve => setTimeout(resolve, 1500));
    state = await jobCall('requestAccountExport', { action: 'status' });
  }
  if (state.status !== 'complete') throw new Error(state.status === 'failed'
    ? 'Export preparation failed. Request again to retry.' : 'Export is still preparing or cleaning up. Request again to check progress.');
  const ready = await jobCall('requestAccountExport', { action: 'download' });
  const [{ storage }, { ref, getBlob }] = await Promise.all([import('./firebase'), import('firebase/storage')]);
  return { blob: await getBlob(ref(storage, ready.objectPath), 100 * 1024 * 1024), fileName: ready.fileName };
}
// Enable a control only after its callable AND worker/storage lifecycle have
// been deployed and accepted in the target environment.
const useEmulators = import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true';
const available = (flag: string | undefined) => flag === 'true' || (flag === undefined && useEmulators);
export const ACCOUNT_EXPORT_AVAILABLE = available(import.meta.env.VITE_ACCOUNT_EXPORT_ENABLED);
export const BROADCAST_DELIVERY_AVAILABLE = available(import.meta.env.VITE_BROADCASTS_ENABLED);

export async function accountDeletionAvailable(): Promise<boolean> {
  return (await jobCall('requestAccountDeletion', { action: 'capabilities' })).available === true;
}

export async function requestAccountDeletion(confirmation: string, expectedAccountId: string): Promise<void> {
  const result = await jobCall('requestAccountDeletion', { confirmation, expectedAccountId });
  if (!['queued', 'processing', 'failed', 'complete'].includes(result.status)) {
    throw new Error('Could not confirm your deletion request. Try again.');
  }
}

export async function setNewsletterSubscription(subscribed?: boolean): Promise<boolean> {
  const state = await jobCall('manageNewsletterSubscription', subscribed === undefined ? {} : { subscribed });
  return state.subscribed === true;
}
