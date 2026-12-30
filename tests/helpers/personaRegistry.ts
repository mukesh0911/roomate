import { TEST_UNIVERSE as seed } from '../data/seedDataUniverse';

// Browser state belongs to the emulator UID. The in-memory API fixtures use
// separate test_user_* IDs and must never be used as Firebase credentials.
const { BY_KEY } = require('../data/emulator-universe.cjs') as {
  BY_KEY: Record<string, { uid: string; storageStatePath: string }>;
};

export interface TestPersonaDefinition {
  key: string;
  uid: string;
  email: string;
  name: string;
  role: 'seeker' | 'owner' | null;
  status: 'active' | 'suspended' | 'banned';
  onboardingComplete: boolean;
  isVerified: boolean;
  isPremium: boolean;
  emulatorUid: string;
  storageStatePath: string;
  expectedRoute: string;
  expectedPermissions: string[];
  seededRelatedRecords: {
    listings?: string[];
    connections?: string[];
    chatRooms?: string[];
    verifications?: string[];
    reports?: string[];
    notifications?: string[];
  };
}

const accounts = new Map([...seed.seekers, ...seed.owners, ...seed.admins].map(account => [account.uid, account]));

function persona(key: string, uid: string, expectedRoute: string, expectedPermissions: string[], emulatorKey = key): TestPersonaDefinition {
  const user = accounts.get(uid);
  const browser = BY_KEY[emulatorKey];
  if (!user || !browser) throw new Error('Unknown test mapping for ' + key);
  const { name, email, role, status, onboardingComplete, isVerified, isPremium } = user;
  return {
    key, uid, name, email, role, status, onboardingComplete, isVerified, isPremium,
    expectedRoute, expectedPermissions, emulatorUid: browser.uid, storageStatePath: browser.storageStatePath,
    seededRelatedRecords: {
      listings: seed.listings.filter(row => row.ownerId === uid).map(row => row.id),
      connections: seed.connections.filter(row => row.fromUserId === uid || row.toUserId === uid).map(row => row.id),
      chatRooms: seed.chatRooms.filter(row => row.participants.includes(uid)).map(row => row.id),
      verifications: seed.verifications.filter(row => row.userId === uid).map(row => row.id),
      notifications: seed.notifications.filter(row => row.userId === uid).map(row => row.id),
      reports: seed.reports.filter(row => row.reporterId === uid || row.targetId === uid).map(row => row.id),
    },
  };
}

export const PERSONA_REGISTRY: Record<string, TestPersonaDefinition> = {
  SEEKER_A: persona('SEEKER_A', 'test_user_ref', '/explore?tab=rooms', ['browse_listings', 'send_interest', 'edit_own_profile']),
  SEEKER_B: persona('SEEKER_B', 'test_user_perfect_match', '/explore?tab=rooms', ['browse_listings', 'send_interest', 'chat']),
  SEEKER_C: persona('SEEKER_C', 'test_user_night_owl', '/explore?tab=rooms', ['browse_listings', 'send_interest'], 'SEEKER_WEAK'),
  OWNER_A: persona('OWNER_A', 'test_user_owner_01', '/listings', ['create_listing', 'edit_listing', 'manage_applicants', 'chat']),
  OWNER_B: persona('OWNER_B', 'test_user_owner_02', '/listings', ['create_listing', 'submit_verification']),
  OWNER_PENDING_VERIFICATION: persona('OWNER_PENDING_VERIFICATION', 'test_user_owner_03', '/listings', ['create_listing', 'view_verification_status'], 'OWNER_PENDING'),
  OWNER_REJECTED: persona('OWNER_REJECTED', 'test_user_owner_rejected', '/listings', ['view_rejection_reason', 'resubmit_verification']),
  ADMIN: persona('ADMIN', 'test_user_admin', '/admin', [ 'view_all_users', 'view_all_listings', 'approve_verifications', 'resolve_reports', 'manage_marketplace', ]),
  ONBOARDING_PENDING: persona('ONBOARDING_PENDING', 'test_user_onboarding_pending', '/profile', ['select_role', 'complete_onboarding'], 'ONBOARDING_INCOMPLETE'),
  SUSPENDED_USER: persona('SUSPENDED_USER', 'test_user_suspended', '/explore', ['read_public']),
  BANNED_USER: persona('BANNED_USER', 'test_user_banned', '/explore', []),
  PREMIUM_USER: persona('PREMIUM_USER', 'test_user_pro_user', '/explore?tab=rooms', ['unlimited_connects', 'direct_contact_unlock', 'browse_listings']),
  QUOTA_FULL_USER: persona('QUOTA_FULL_USER', 'test_user_quota_full', '/explore?tab=rooms', ['browse_listings'], 'QUOTA_EXHAUSTED'),
};
