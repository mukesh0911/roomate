import type { Browser, BrowserContext, Page } from '@playwright/test';
import path from 'node:path';
import type { HumanEyeAuditor } from './humanEyeAuditor';

export const AUDIT_PASSWORD = process.env.NESTMATE_E2E_PASSWORD || 'Nestmate-Emulator-Only-123!';

export interface AuditPersona {
  key: string;
  uid: string;
  email: string;
  name: string;
  role: 'seeker' | 'owner' | null;
  staffRole?: 'superadmin' | 'admin' | 'moderator';
  status: 'active' | 'suspended' | 'banned';
  verified: boolean;
  city: string;
  storageStatePath: string;
}

const DEF: Array<[string, string, string, string, 'seeker' | 'owner' | null, 'active' | 'suspended' | 'banned', boolean, string, ('superadmin' | 'admin' | 'moderator')?]> = [
  ['FRESH_SEEKER', 'audit_fresh_seeker', 'fresh.seeker@nestmate.test', 'Riya Fresh', 'seeker', 'active', false, 'Bengaluru'],
  ['SEEKER_A', 'qa_seeker_a', 'seeker.a@nestmate.test', 'Aditi Sharma', 'seeker', 'active', true, 'Bengaluru'],
  ['SEEKER_B', 'qa_seeker_b', 'seeker.b@nestmate.test', 'Pooja Iyer', 'seeker', 'active', true, 'Bengaluru'],
  ['SEEKER_SPARSE', 'qa_seeker_sparse', 'seeker.sparse@nestmate.test', 'Kabir Joshi', 'seeker', 'active', false, 'Bengaluru'],
  ['SEEKER_OTHER_CITY', 'qa_seeker_other_city', 'seeker.chennai@nestmate.test', 'Meera Nair', 'seeker', 'active', true, 'Chennai'],
  ['OWNER_A', 'qa_owner_a', 'owner.a@nestmate.test', 'Ramesh Gupta', 'owner', 'active', true, 'Bengaluru'],
  ['OWNER_LIVEIN', 'qa_owner_livein', 'owner.livein@nestmate.test', 'Meera Krishnan', 'owner', 'active', true, 'Bengaluru'],
  ['OWNER_PG', 'audit_owner_pg', 'owner.pg@nestmate.test', 'Sonia Coliving', 'owner', 'active', true, 'Bengaluru'],
  ['OWNER_PENDING', 'qa_owner_pending', 'owner.pending@nestmate.test', 'Anjali Deshmukh', 'owner', 'active', false, 'Bengaluru'],
  ['OWNER_REJECTED', 'qa_owner_rejected', 'owner.rejected@nestmate.test', 'Kavita Reddy', 'owner', 'active', false, 'Bengaluru'],
  ['QUOTA_EXHAUSTED', 'qa_quota', 'quota@nestmate.test', 'Suresh Raina', 'seeker', 'active', true, 'Bengaluru'],
  ['SUSPENDED_USER', 'qa_suspended', 'suspended@nestmate.test', 'Suspended Seeker', 'seeker', 'suspended', false, 'Bengaluru'],
  ['BANNED_USER', 'qa_banned', 'banned@nestmate.test', 'Banned Seeker', 'seeker', 'banned', false, 'Bengaluru'],
  ['UNRELATED_USER', 'qa_third_party', 'third.party@nestmate.test', 'Unaffiliated User', 'seeker', 'active', true, 'Bengaluru'],
  ['ADMIN', 'qa_admin', 'admin.qa@nestmate.test', 'NestMate QA Admin', 'seeker', 'active', true, 'Bengaluru', 'admin'],
  ['SUPERADMIN', 'audit_superadmin', 'superadmin.qa@nestmate.test', 'NestMate Superadmin', 'seeker', 'active', true, 'Bengaluru', 'superadmin'],
  ['MODERATOR', 'audit_moderator', 'moderator.qa@nestmate.test', 'NestMate Moderator', 'seeker', 'active', true, 'Bengaluru', 'moderator'],
  ['DISPOSABLE_USER', 'qa_delete_me', 'delete.me@nestmate.test', 'Disposable User', 'owner', 'active', true, 'Bengaluru'],
];

export const AUDIT_PERSONAS: AuditPersona[] = DEF.map(([key, uid, email, name, role, status, verified, city, staffRole]) => ({
  key,
  uid,
  email,
  name,
  role,
  status,
  verified,
  city,
  staffRole,
  storageStatePath: `tests/.auth/audit-${key.toLowerCase()}.json`,
}));

export const AP = Object.fromEntries(AUDIT_PERSONAS.map(p => [p.key, p])) as Record<string, AuditPersona>;

export const AUDIT_IDS = Object.freeze({
  LISTING_ACTIVE: 'qa_listing_active',
  LISTING_SHARED: 'qa_listing_shared',
  LISTING_PG: 'qa_listing_pg',
  LISTING_LIVEIN: 'qa_listing_livein',
  LISTING_FILLED: 'qa_listing_filled',
  LISTING_PAUSED: 'qa_listing_paused',
  LISTING_PENDING_UNVERIFIED_OWNER: 'qa_listing_pending_unverified',
  LISTING_PENDING_VERIFIED_OWNER: 'qa_listing_pending_verified',
  LISTING_DELETE: 'qa_listing_delete',
  CHAT_DELETE: 'qa_chat_delete',
  CONN_DELETE: 'qa_conn_delete',
  TICKET_OPEN: 'qa_ticket_open',
  REPORT_PENDING: 'qa_report_pending',
  APP_PG_SELECTED: 'qa_app_pg_selected',
});

export interface PersonaSession {
  persona: AuditPersona | null;
  context: BrowserContext;
  page: Page;
  close: () => Promise<void>;
}

export async function openGuestSession(browser: Browser, baseURL: string, auditor?: HumanEyeAuditor, viewport?: { width: number; height: number; isMobile?: boolean; hasTouch?: boolean }): Promise<PersonaSession> {
  const context = await browser.newContext({
    baseURL,
    ...(viewport ? { viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.isMobile, hasTouch: viewport.hasTouch } : {}),
  });
  const page = await context.newPage();
  auditor?.attach(page, 'guest');
  return {
    persona: null,
    context,
    page,
    close: () => context.close(),
  };
}

export async function openPersonaSession(browser: Browser, persona: AuditPersona, baseURL: string, auditor?: HumanEyeAuditor, viewport?: { width: number; height: number; isMobile?: boolean; hasTouch?: boolean }): Promise<PersonaSession> {
  const context = await browser.newContext({
    baseURL,
    storageState: path.resolve(persona.storageStatePath),
    ...(viewport ? { viewport: { width: viewport.width, height: viewport.height }, isMobile: viewport.isMobile, hasTouch: viewport.hasTouch } : {}),
  });
  const page = await context.newPage();
  auditor?.attach(page, persona.key);
  return {
    persona,
    context,
    page,
    close: () => context.close(),
  };
}

export function viewportFromTestInfo(testInfo: { project: { use: { viewport?: { width: number; height: number } | null; isMobile?: boolean; hasTouch?: boolean } } }) {
  const use = testInfo.project.use;
  if (!use.viewport) return undefined;
  return {
    width: use.viewport.width,
    height: use.viewport.height,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
  };
}
