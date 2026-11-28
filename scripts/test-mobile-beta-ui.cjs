// Interaction checks against isolated local fixtures only. No account/data creation.
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path'), crypto = require('node:crypto');
function sourceFingerprint() {
  const hash = crypto.createHash('sha256');
  function walk(dir) { for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a,b)=>a.name.localeCompare(b.name))) { const file=path.join(dir,entry.name); if(entry.isDirectory()&&!['node_modules','.workflow-tests'].includes(entry.name))walk(file);else if(entry.isFile()&&/\.(tsx?|js|css|rules)$/.test(entry.name))hash.update(file).update(fs.readFileSync(file)); } }
  walk('app/src');walk('app/functions');hash.update(fs.readFileSync('app/firestore.rules')).update(fs.readFileSync('app/storage.rules'));return hash.digest('hex');
}
async function main() {
  const sourceHash = sourceFingerprint();
  const origin = 'http://127.0.0.1:3001', browser = await chromium.launch({ headless: true });
  const results = [], errors = [];
  try {
    for (const [width, height] of [[320,568],[360,640],[375,667],[390,740],[414,736],[430,740],[375,430]]) {
      const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      page.on('pageerror', () => errors.push({ width, height, error: 'Unhandled browser exception' }));
      await page.goto(origin + '/');
      const toggle = page.getByRole('button', { name: 'Toggle navigation menu', exact: true }).filter({ visible: true });
      await toggle.click(); await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('main')).toHaveJSProperty('inert', true);
      const dialog = page.getByRole('dialog', { name: 'Navigation menu', exact: true });
      await expect(dialog).toBeVisible();
      const visibleControls = dialog.locator('a[href]:visible,button:visible:not(:disabled),input:visible:not(:disabled),select:visible:not(:disabled)');
      await visibleControls.last().focus(); await page.keyboard.press('Tab'); await expect(visibleControls.first()).toBeFocused();
      await page.keyboard.press('Shift+Tab'); await expect(visibleControls.last()).toBeFocused();
      await page.keyboard.press('Escape'); await expect(toggle).toHaveAttribute('aria-expanded', 'false'); await expect(toggle).toBeFocused();
      await expect(page.locator('main')).toHaveJSProperty('inert', false);
      await toggle.click();
      await page.getByRole('dialog', { name: 'Navigation menu', exact: true }).getByRole('link', { name: 'Sign In', exact: true }).click();
      await expect(page.locator('[data-auth-dialog]')).toBeVisible();
      await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
      expect(await page.locator('[data-auth-dialog]').evaluate(element=>element.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
      await page.getByPlaceholder('City or locality', { exact: true }).filter({ visible: true }).fill('Pune');
      await page.getByRole('button', { name: 'Search', exact: true }).filter({ visible: true }).click();
      await expect(page).toHaveURL(/\/explore\?.*city=Pune/);
      await expect(page.locator('.marketplace')).toBeVisible();
      const search = page.getByRole('button', { name: 'Search', exact: true }); await expect(search).toBeVisible();
      await page.getByRole('textbox', { name: 'Search locality', exact: true }).fill('Baner'); await search.click();
      await expect(page).toHaveURL(/locality=Baner/);
      await page.goto(origin + '/profile');
      await page.getByRole('button', { name: 'Sign in or create account', exact: true }).click();
      await expect(page.getByRole('button', { name: /Continue as (Seeker|Owner)/ })).toHaveCount(0);
      await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
      const google = page.getByRole('button', { name: 'Continue with Google', exact: true });
      await google.scrollIntoViewIfNeeded();
      expect(await google.evaluate(element => { const r=element.getBoundingClientRect(); return r.top>=0&&r.bottom<=innerHeight+1&&element.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); })).toBe(true);
      await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
      await page.goto(origin + '/'); await toggle.click(); await page.setViewportSize({ width: 1280, height: 800 });
      await expect(page.getByRole('dialog', { name: 'Navigation menu', exact: true })).toHaveCount(0);
      await expect(page.locator('main')).toHaveJSProperty('inert', false);
      results.push({ width, height, status: 'Pass', checks: ['menu focus and Escape', 'background isolation', 'menu-to-auth focus and scroll lock', 'location search and explicit submit', 'no demo shortcuts', 'short-screen auth scrolling', 'body scroll restoration', 'desktop resize recovery'] });
      await page.close();
    }
  } catch (error) { results.push({ status: 'Fail', reason: String(error.message).slice(0, 1600) }); process.exitCode = 1; }
  finally {
    await browser.close();
    const unchangedSource = sourceHash === sourceFingerprint();
    const report = { generatedAt: new Date().toISOString(), sourceHash, unchangedSource, environment: 'isolated local emulators', dataWrites: 'None', results, errors, status: unchangedSource && results.length === 7 && results.every(row=>row.status==='Pass') && !errors.length ? 'Pass' : 'Fail', boundary: 'Chromium mobile emulation and reduced viewport height; this does not certify real Android/iOS devices, real virtual keyboards or deployed authentication.' };
    fs.mkdirSync('.artifacts/production-readiness-v2', { recursive: true }); fs.writeFileSync('.artifacts/production-readiness-v2/mobile-beta-interactions.json', JSON.stringify(report,null,2)+'\n'); console.log(JSON.stringify(report,null,2)); if(report.status!=='Pass')process.exitCode=1;
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
