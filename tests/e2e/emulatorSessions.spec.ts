import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
// The E2E project runs global-setup.ts against the seeded emulator before this check.
const authDir = path.resolve(__dirname, '../.auth');
test('GATEWAY-09: each persisted browser session belongs to its emulator persona', async ({ browser }) => {
  const { BY_KEY } = require('../data/emulator-universe.cjs');
  for (const key of ['SEEKER_A', 'SEEKER_B', 'OWNER_A', 'OWNER_B', 'ADMIN']) {
    const persona = BY_KEY[key];
    const filePath = path.join(authDir, path.basename(persona.storageStatePath));
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const origin = data.origins.find((item: { origin: string }) =>
      /^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/.test(item.origin))?.origin;
    expect(origin).toBeTruthy();
    // Rehydrate the actual Playwright IndexedDB format without contacting a server.
    const context = await browser.newContext({ storageState: filePath, serviceWorkers: 'block' });
    try {
      await context.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<title>Local session</title>' }));
      const page = await context.newPage();
      await page.goto(origin);
      const identities = await page.evaluate(async () => {
        const rows = await new Promise<any[]>((resolve, reject) => {
          const open = indexedDB.open('firebaseLocalStorageDb');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            if (!db.objectStoreNames.contains('firebaseLocalStorage')) {
              db.close();
              return resolve([]);
            }
            const request = db.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
            db.close();
          };
        });
        return rows.map(row => typeof row.value === 'string' ? JSON.parse(row.value) : row.value)
          .filter(value => value?.uid && value.stsTokenManager?.accessToken).map(value => value.uid);
      });
      expect(identities).toEqual([persona.uid]);
    } finally {
      await context.close();
    }
  }
});
