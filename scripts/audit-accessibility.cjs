// Read-only UI audit of the isolated local preview. Never seeds or deletes data.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { chromium, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const arg = key => process.argv.find(value => value.startsWith('--' + key + '='))?.slice(key.length + 3);
function sourceFingerprint() {
  const hash = crypto.createHash('sha256');
  function walk(dir) { for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const file = path.join(dir, entry.name); if (entry.isDirectory() && !['node_modules', '.workflow-tests'].includes(entry.name)) walk(file); else if (entry.isFile() && /\.(tsx?|js|css|rules)$/.test(entry.name)) hash.update(file).update(fs.readFileSync(file)); } }
  walk('app/src'); walk('app/functions'); hash.update(fs.readFileSync('app/firestore.rules')).update(fs.readFileSync('app/storage.rules')); return hash.digest('hex');
}
async function main() {
  const sourceHash = sourceFingerprint();
  const origin = arg('origin') || 'http://127.0.0.1:3001';
  if (origin !== 'http://127.0.0.1:3001') throw Error('Use the isolated local preview on port 3001.');
  const widths = (arg('widths') || '320,360,375,390,414,430,768,1024,1280,1440,1920').split(',').map(Number);
  if (widths.some(width => !Number.isInteger(width) || width < 320 || width > 1920)) throw Error('Invalid viewport widths.');
  const output = path.resolve(arg('output') || '.artifacts/production-readiness-v2/accessibility.json');
  const browser = await chromium.launch({ headless: true }), samples = [], errors = [], keyboardRoutes = [], landingNavigation = [];
  const routes = new Set([...fs.readFileSync('app/src/App.tsx', 'utf8').matchAll(/<Route path="([^"]+)"/g)].map(match => match[1]));
  let stage = 'Session setup', failure = null;
  const roles = { guest: null, seeker: 'seeker', host: 'host', staff: 'reviewer' };
  const pages = {};
  let scenarios = [
    ['landing', 'guest', '/'],
    ['landing-navigation', 'guest', '/', async page => { if (page.viewportSize().width >= 1024) return false; await page.getByRole('button', { name: 'Toggle navigation menu', exact: true }).filter({ visible: true }).click(); }],
    ['guest-rooms', 'guest', '/explore?city=Pune'],
    ['private-people-gate', 'guest', '/explore?tab=roommates'],
    ['sign-in', 'guest', '/profile', page => page.getByRole('button', { name: 'Sign in or create account', exact: true }).click()],
    ['sign-up', 'guest', '/profile', async page => { await page.getByRole('button', { name: 'Sign in or create account', exact: true }).click(); await page.getByRole('button', { name: 'Create an account', exact: true }).click(); }],
    ['password-reset', 'guest', '/profile', async page => { await page.getByRole('button', { name: 'Sign in or create account', exact: true }).click(); await page.getByRole('button', { name: 'Forgot password?', exact: true }).click(); }],
    ['room', 'seeker', '/explore?room=preview-room'],
    ['room-gallery', 'seeker', '/explore?room=preview-room', page => page.getByRole('button', { name: 'Show all photos (1)', exact: true }).click()],
    ['room-request', 'seeker', '/explore?room=preview-room', page => page.getByRole('button', { name: 'Request to chat', exact: true }).click()],
    ['room-application', 'seeker', '/explore?room=preview-room', page => page.getByRole('button', { name: 'Apply for this room', exact: true }).click()],
    ['filters', 'seeker', '/explore?city=Pune', page => page.getByRole('button', { name: 'Filters', exact: true }).click()],
    ['people', 'seeker', '/explore?tab=roommates&city=Pune'],
    ['person', 'seeker', '/explore?tab=roommates&person=preview_host'],
    ['saved', 'seeker', '/saved'],
    ['inbox', 'seeker', '/messages'],
    ['requests', 'seeker', '/messages?box=requests'],
    ['applications', 'seeker', '/messages?box=applications'],
    ['application-fit', 'seeker', '/messages?box=applications', async page => {
      await page.getByRole('button', { name: 'Check current room fit', exact: true }).click();
      await page.getByRole('button', { name: /% room fit|Not enough match information/ }).click();
    }],
    ['notifications', 'seeker', '/notifications'],
    ...['profile', 'edit', 'prefs', 'visibility', 'verify', 'settings'].map(section => ['profile-' + section, 'seeker', '/profile?section=' + section]),
    ['profile-preview', 'seeker', '/profile', page => page.getByRole('button', { name: 'Preview profile', exact: true }).click()],
    ['publisher-identity', 'seeker', '/profile?section=verify', page => page.getByRole('button', { name: 'Submit publisher ID', exact: true }).click()],
    ['account-security', 'seeker', '/profile?section=verify', page => page.getByRole('button', { name: 'Account security', exact: true }).click()],
    ['help', 'seeker', '/help'],
    ['hosting', 'host', '/listings'],
    ['host-applicants', 'host', '/listings', async page => {
      await page.getByText('Applicants (1)', { exact: true }).click(); return false;
    }],
    ['host-application-fit', 'host', '/listings', async page => {
      await page.getByText('Applicants (1)', { exact: true }).click();
      await page.getByRole('button', { name: 'Check current room fit', exact: true }).click();
      await page.getByRole('button', { name: /% room fit|Not enough match information/ }).click();
    }],
    ['listing-draft', 'host', '/listings?new=1'],
    ['staff-content', 'staff', '/admin'],
    ['staff-identity', 'staff', '/admin', async page => { await expect(page.getByText('Your trusted role:', { exact: false })).toBeVisible(); const menu = page.getByRole('button', { name: 'Review navigation', exact: true }); if (await menu.isVisible()) await menu.click(); await page.getByRole('button', { name: 'Identity review', exact: true }).click(); }],
  ];
  if (arg('scenarios')) {
    const names = arg('scenarios').split(',');
    if (names.some(name => !scenarios.some(s => s[0] === name))) throw Error('Unknown audit scenario.');
    scenarios = scenarios.filter(s => names.includes(s[0]));
  }
  const accessibilityWidths = widths.filter(width => [320, 390, 768, 1440].includes(width));
  if (!accessibilityWidths.length) accessibilityWidths.push(widths[0]);
  try {
    for (const [role, email] of Object.entries(roles)) {
      console.log('Checking ' + role + ' session');
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
      const page = await context.newPage(); pages[role] = page;
      page.on('pageerror', () => errors.push({ role, type: 'unhandled-browser-error' }));
      if (email) {
        await page.goto(origin + '/profile');
        await page.getByRole('button', { name: 'Sign in or create account', exact: true }).click();
        await page.getByLabel('Email', { exact: true }).fill(email + '@nestmate.local');
        await page.getByLabel('Password', { exact: true }).fill('NestMateLocal123!');
        await page.getByRole('button', { name: 'Sign in with email', exact: true }).click();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Your profile & preferences' })).toBeVisible();
      }
    }
    for (const width of widths) for (const [name, role, route, open] of scenarios) {
      stage = name + ' at ' + width + 'px';
      const page = pages[role];
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(origin + route);
      await expect(name === 'landing' ? page.locator('h1:visible') : page.locator('main')).toBeVisible();
      await expect.poll(() => page.locator('main [role="status"]').filter({ hasText: /^Loading…$/ }).evaluateAll(nodes => nodes.filter(node => node.getClientRects().length > 0).length), { timeout: 30000 }).toBe(0);
      await page.evaluate(() => document.fonts.ready);
      if (name === 'landing') {
        const hrefs = await page.locator('a[href]').evaluateAll(nodes => [...new Set(nodes.map(node => node.getAttribute('href')))]);
        for (const href of hrefs) {
          if (!href || href === '#') throw Error('Landing contains an empty navigation destination.');
          const url = new URL(href, origin);
          if (url.origin === origin && !routes.has(url.pathname)) throw Error('Landing destination has no registered route: ' + url.pathname);
          if (url.origin === origin && url.pathname === '/' && url.hash && !await page.locator('[id]').evaluateAll((nodes, id) => nodes.some(node => node.id === id), decodeURIComponent(url.hash.slice(1)))) throw Error('Landing anchor has no destination.');
        }
        landingNavigation.push({ width, destinations: hrefs.length, result: 'Pass' });
      }
      if (name === 'help') await expect(page.getByRole('button', { name: 'Send request', exact: true })).toBeEnabled({ timeout: 30000 });
      if (!await page.locator('dialog,[role="dialog"]').count() && !keyboardRoutes.some(sample => sample.role === role && sample.route === route)) {
        await page.keyboard.press('Tab');
        await expect(page.getByRole('link', { name: 'Skip to main content', exact: true })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('main#main-content')).toBeFocused();
        keyboardRoutes.push({ role, route, width, result: 'Pass' });
      }
      if (open) { const opened = await open(page); if (opened !== false && !name.startsWith('staff-')) await expect(page.getByRole('dialog')).toBeVisible(); }
      const accessibilityChecked = accessibilityWidths.includes(width);
      const result = accessibilityChecked ? await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze() : { violations: [], incomplete: [] };
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      const mobileControls = width <= 900 ? await page.evaluate(() => [...document.querySelectorAll('button:not(:disabled),input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]),select,textarea')]
        .filter(element => element.getClientRects().length && getComputedStyle(element).visibility !== 'hidden' && !element.closest('[inert]'))
        .flatMap(element => { const rect = element.getBoundingClientRect(), font = parseFloat(getComputedStyle(element).fontSize), editable = element.matches('input,select,textarea');
          const issues = [rect.height < 43.5 ? 'touch-height' : '', element.matches('button,select') && rect.width < 43.5 ? 'touch-width' : '', editable && font < 16 ? 'input-zoom' : ''].filter(Boolean);
          return issues.length ? [{ name: element.getAttribute('aria-label') || element.getAttribute('name') || element.textContent.trim().slice(0, 70) || element.tagName, issues, width: rect.width, height: rect.height, font }] : [];
        })) : [];
      samples.push({ name, role, width, overflow, mobileControls, accessibilityChecked, violations: result.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, nodes: v.nodes.map(n => ({ target: n.target, failureSummary: n.failureSummary })) })), incomplete: result.incomplete.map(v => ({ id: v.id, nodes: v.nodes.length })) });
      console.log((overflow || result.violations.length || mobileControls.length ? 'FAIL ' : 'PASS ') + name + ' at ' + width + 'px: ' + (accessibilityChecked ? result.violations.length + ' accessibility rules failed' : 'overflow check') + '; ' + mobileControls.length + ' mobile control issues');
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.writeFileSync(output + '.progress.json', JSON.stringify({ sourceHash, status: 'In progress', completed: samples.length, expected: widths.length * scenarios.length, failures: samples.filter(s => s.overflow || s.violations.length || s.mobileControls.length) }, null, 2) + '\n');
    }
  } catch (error) {
    failure = { stage, summary: String(error.message).replaceAll('NestMateLocal123!', '[redacted local fixture password]').slice(0, 1800) };
    console.error('FAIL Accessibility audit interrupted: ' + stage);
  } finally {
    await browser.close();
    const unchangedSource = sourceHash === sourceFingerprint();
    const report = { generatedAt: new Date().toISOString(), sourceHash, unchangedSource, environment: 'local-emulator-preview', writes: 'None; existing demo accounts used for sign-in only', widths, accessibilityWidths, scenarioNames: scenarios.map(s => s[0]), keyboardRoutes, landingNavigation, samples, errors, failure, status: !failure && unchangedSource && samples.length === widths.length * scenarios.length && !samples.some(s => s.overflow || s.violations.length || s.mobileControls.length) && !errors.length ? 'Pass' : 'Fail', boundary: 'Document overflow at every reported width; automated axe WCAG A/AA only at accessibilityWidths. At mobile widths, visible enabled buttons/selects require 44px targets and editable controls require 16px text. Global skip-link focus is checked once per sampled role/route; landing hrefs must resolve to registered routes or existing landing anchors. Incomplete checks, full keyboard sequences, screen readers, touch use, virtual keyboards and physical devices require manual acceptance.' };
    fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
    if (report.status !== 'Pass') process.exitCode = 1;
  }
}
main().catch(error => { console.error(String(error.message).slice(0, 1800)); process.exitCode = 1; });
