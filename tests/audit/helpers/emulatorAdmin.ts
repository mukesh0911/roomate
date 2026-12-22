import { initializeApp, getApps, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

export const AUDIT_PROJECT_ID = 'demo-nestmate';
export const AUDIT_BUCKET = `${AUDIT_PROJECT_ID}.appspot.com`;
export const FUNCTIONS_BASE = `http://127.0.0.1:15001/${AUDIT_PROJECT_ID}/us-central1`;

export function assertLocalEmulators(): void {
  const env = process.env;
  for (const name of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
    const val = env[name] || '';
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(val)) {
      throw new Error(`${name} must point to a local emulator (got "${val || '<unset>'}")`);
    }
  }
  const project = env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT;
  if (project !== AUDIT_PROJECT_ID) {
    throw new Error(`Refusing to run against project "${project || '<unset>'}"; only "${AUDIT_PROJECT_ID}" is allowed.`);
  }
}

export function getAdminApp(): App {
  assertLocalEmulators();
  const existing = getApps().find(a => a.name === 'audit-admin');
  if (existing) return existing;
  return initializeApp({ projectId: AUDIT_PROJECT_ID, storageBucket: AUDIT_BUCKET }, 'audit-admin');
}

export function adminDb() {
  return getFirestore(getAdminApp());
}

export function adminAuth() {
  return getAuth(getAdminApp());
}

export function adminBucket() {
  return getStorage(getAdminApp()).bucket(AUDIT_BUCKET);
}

export { Timestamp };

export async function signInRestToken(email: string, password: string): Promise<string> {
  assertLocalEmulators();
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const res = await fetch(`http://${host}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = (await res.json()) as { idToken?: string };
  if (!res.ok || !body.idToken) {
    throw new Error(`REST sign-in failed for ${email}: ${res.status} ${JSON.stringify(body)}`);
  }
  return body.idToken;
}

export async function callFunction(name: string, data: Record<string, unknown>, idToken?: string): Promise<{ status: number; body: any }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (idToken) headers.authorization = `Bearer ${idToken}`;
  const res = await fetch(`${FUNCTIONS_BASE}/${name}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ data }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

export async function waitForCondition(fn: () => Promise<boolean>, timeoutMs = 45_000, intervalMs = 750, label = 'condition'): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await new Promise(r => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms`);
}
