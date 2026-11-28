// Read-only production-build smoke check. Never signs up or modifies cloud data.
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
async function main() {
  const origin = 'http://127.0.0.1:3002', browser = await chromium.launch({ headless: true });
  const report = { checkedAt: new Date().toISOString(), environment: 'Local production build connected to staging', writes: 'None', ui: 'Not verified', backend: 'Not verified', loopbackApiRequests: [], stagingApiOrigins: [], fakeContent: [], boundary: 'This is not a deployed or independent real-user beta acceptance.' };
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 740 } });
    page.on('request', request => {
      const url = new URL(request.url());
      if (['localhost','127.0.0.1'].includes(url.hostname) && ['19080','18180','19180','19501'].includes(url.port)) report.loopbackApiRequests.push(url.origin);
      if (url.hostname.endsWith('.googleapis.com') || url.hostname.endsWith('.cloudfunctions.net')) report.stagingApiOrigins.push(url.origin);
    });
    await page.goto(origin + '/'); await expect(page.locator('.nm-landing')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Find people you can feel at home with.', exact: true })).toBeVisible();
    const unavailable = page.getByRole('alert').filter({ hasText: 'Featured places could not refresh.' });
    await expect.poll(async () => await unavailable.isVisible() || await page.getByText('No featured places are available right now.', { exact: false }).isVisible() || await page.locator('button[aria-label^="Save "]').count() > 0, { timeout: 60000 }).toBe(true);
    const backendUnavailable = await unavailable.isVisible();
    const text = await page.locator('#community').innerText();
    report.fakeContent = ['Riya S.', 'Arjun K.', 'Sneha M.', 'Illustrative roommate stories'].filter(value=>text.includes(value));
    await page.goto(origin + '/profile'); await page.getByRole('button', { name: 'Sign in or create account', exact: true }).click();
    await expect(page.getByRole('button', { name: /Continue as (Seeker|Owner)/ })).toHaveCount(0);
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with Google', exact: true })).toBeVisible();
    report.stagingApiOrigins = [...new Set(report.stagingApiOrigins)];
    if (report.loopbackApiRequests.length || report.fakeContent.length || !report.stagingApiOrigins.some(value=>value.includes('nestmate-staging-20261126'))) throw Error('Build is not an isolated, data-truthful staging preview.');
    await page.screenshot({ path: '.artifacts/production-readiness-v2/real-cloud-auth-mobile.png' });
    report.ui = 'Pass'; report.backend = backendUnavailable ? 'Fail: callable services unavailable; real-user beta blocked' : 'Public discovery responds; complete deployed acceptance Not verified';
  } catch (error) { report.ui = 'Fail'; report.failure = String(error.message).slice(0, 1600); process.exitCode = 1; }
  finally { await browser.close(); fs.mkdirSync('.artifacts/production-readiness-v2',{recursive:true}); fs.writeFileSync('.artifacts/production-readiness-v2/staging-beta-ui.json',JSON.stringify(report,null,2)+'\n'); console.log(JSON.stringify(report,null,2)); }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
