import { afterEach, expect, it, vi } from 'vitest';

vi.mock('./firebase', () => { throw new Error('A disabled service must not initialize network access.'); });
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
// Module transformation is test setup, not the operation being timed. The
// assertions below still fail if a disabled action initializes Firebase.
vi.stubEnv('VITE_ACCOUNT_EXPORT_ENABLED', 'false');
vi.stubEnv('VITE_BROADCASTS_ENABLED', 'false');
const jobs = await import('./accountJobs');

it('rejects unavailable export/broadcast actions before making a backend request', async () => {
  await expect(jobs.prepareAccountExportBackend()).rejects.toThrow('temporarily unavailable');
  await expect(jobs.queueBroadcastBackend({ action: 'create' })).rejects.toThrow('temporarily unavailable');
});
