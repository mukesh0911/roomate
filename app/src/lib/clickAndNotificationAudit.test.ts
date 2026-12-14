import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Click handlers, keyboard accessibility, and notification email contracts', () => {
  const engine = readFileSync(resolve(__dirname, 'exploreEngine.js'), 'utf8');
  const explorePage = readFileSync(resolve(__dirname, '../pages/ExplorePage.tsx'), 'utf8');
  const adminPage = readFileSync(resolve(__dirname, '../pages/AdminPage.tsx'), 'utf8');

  it('handles PG listing buttons (data-g) inside button click delegation and guards data-n="signin"', () => {
    expect(engine).toContain('if (d.g !== undefined)');
    expect(engine).toContain('if (b.dataset.n === "signin") return;');
  });

  it('wires data-chat-report in header more menu and disconnect+block flow across listing and person chats', () => {
    expect(engine).toContain('data-chat-report="\' + esc(c.p)');
    expect(engine).toContain('[data-chat-report]');
    expect(engine).toContain('cfm("Disconnect & Block?"');
    expect(engine).toContain('blockUserBackend(targetUid)');
  });

  it('removes dev-only restricted preview toggle from Profile UI and keeps Explore filter reset (data-rs)', () => {
    expect(engine).not.toContain('data-preview-rs');
    expect(engine).not.toContain('d.previewRs');
    expect(engine).toContain('data-rs="1"');
    expect(engine).toContain('const isEmailVerified = Boolean(authUser?.emailVerified);');
  });

  it('preserves pr-name on city change and keeps Applicant comparison reachable via data-aptop and data-apsel', () => {
    expect(engine).toContain('else if (id == "pr-name")');
    expect(engine).toContain('syncDraftInputs();');
    expect(engine).toContain('data-aptop="1"');
    expect(engine).toContain('data-apsel="\' + i');
  });

  it('persists email alert opt-in across Settings Notifications and notification banner', () => {
    expect(engine).toContain("swt('emailAlerts'");
    expect(engine).toContain("'notificationPreferences.emailAlerts'");
    expect(engine).toContain('nm_eb_dismissed_');
  });

  it('provides id="nm-explore-root" on ExplorePage and keyboard-accessible Admin rows', () => {
    expect(explorePage).toContain('id="nm-explore-root"');
    expect(adminPage).toContain('role="button"');
    expect(adminPage).toContain("adminRole === 'Moderator'");
  });
});
