/**
 * NestMate API Test Foundation
 * Provides reusable authenticated API contexts, identities, and deterministic IDs
 * for API/backend testing, sharing the exact same test universe as UI tests.
 */
import { APIRequestContext, request as playwrightRequest } from '@playwright/test';
import { TEST_UNIVERSE } from '../data/seedDataUniverse';
import { PERSONA_REGISTRY } from './personaRegistry';

export interface ApiTestHeaders {
  [key: string]: string;
}

export interface ApiUserIdentity {
  uid: string;
  email: string;
  role: string | null;
  name: string;
  isPremium?: boolean;
  status?: string;
  connectsUsed?: number;
  connectsLimit?: number;
}

function apiIdentity(key: string): ApiUserIdentity {
  const { uid, email, role, name, status, isPremium } = PERSONA_REGISTRY[key];
  const profile = TEST_UNIVERSE.seekers.find(row => row.uid === uid);
  return {
    uid, email, role, name, status, isPremium,
    ...(profile ? { connectsUsed: profile.connectsUsed, connectsLimit: profile.connectsLimit } : {}),
  };
}

export class ApiTestContext {
  static readonly BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';

  static readonly IDENTITIES: Record<string, ApiUserIdentity> = {
    SEEKER_A: apiIdentity('SEEKER_A'),
    SEEKER_B: apiIdentity('SEEKER_B'),
    OWNER_A: apiIdentity('OWNER_A'),
    OWNER_B: apiIdentity('OWNER_B'),
    ADMIN: apiIdentity('ADMIN'),
    ONBOARDING_PENDING: apiIdentity('ONBOARDING_PENDING'),
    SUSPENDED_USER: apiIdentity('SUSPENDED_USER'),
    BANNED_USER: apiIdentity('BANNED_USER'),
    OWNER_PENDING_VERIF: apiIdentity('OWNER_PENDING_VERIFICATION'),
    OWNER_REJECTED: apiIdentity('OWNER_REJECTED'),
    PREMIUM_USER: apiIdentity('PREMIUM_USER'),
    UNAUTHENTICATED: {
      uid: '',
      email: '',
      role: null,
      name: 'Anonymous Visitor',
    },
  };

  /**
   * Generates authorization headers for a given test identity.
   */
  static getAuthHeaders(identity: ApiUserIdentity): ApiTestHeaders {
    if (!identity.uid) {
      return {
        'Content-Type': 'application/json',
      };
    }
    return {
      'Content-Type': 'application/json',
      'X-Test-User-Id': identity.uid,
      'X-Test-User-Email': identity.email,
      'X-Test-User-Role': identity.role || 'anonymous',
      'X-Test-User-Status': identity.status || 'active',
      ...(identity.isPremium ? { 'X-Test-User-Premium': 'true' } : {}),
    };
  }

  /**
   * Create an unauthenticated APIRequestContext.
   */
  static async createUnauthenticatedContext(): Promise<APIRequestContext> {
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * Create an authenticated APIRequestContext for Seeker A.
   */
  static async createSeekerContext(extraHeaders: ApiTestHeaders = {}): Promise<APIRequestContext> {
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        ...this.getAuthHeaders(this.IDENTITIES.SEEKER_A),
        ...extraHeaders,
      },
    });
  }

  /**
   * Create an authenticated APIRequestContext for Seeker B.
   */
  static async createSeekerBContext(extraHeaders: ApiTestHeaders = {}): Promise<APIRequestContext> {
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        ...this.getAuthHeaders(this.IDENTITIES.SEEKER_B),
        ...extraHeaders,
      },
    });
  }

  /**
   * Create an authenticated APIRequestContext for Owner A.
   */
  static async createOwnerContext(extraHeaders: ApiTestHeaders = {}): Promise<APIRequestContext> {
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        ...this.getAuthHeaders(this.IDENTITIES.OWNER_A),
        ...extraHeaders,
      },
    });
  }

  /**
   * Create an authenticated APIRequestContext for Owner B.
   */
  static async createOwnerBContext(extraHeaders: ApiTestHeaders = {}): Promise<APIRequestContext> {
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        ...this.getAuthHeaders(this.IDENTITIES.OWNER_B),
        ...extraHeaders,
      },
    });
  }

  /**
   * Create an authenticated APIRequestContext for Platform Admin.
   */
  static async createAdminContext(extraHeaders: ApiTestHeaders = {}): Promise<APIRequestContext> {
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        ...this.getAuthHeaders(this.IDENTITIES.ADMIN),
        ...extraHeaders,
      },
    });
  }

  /**
   * Create an APIRequestContext for Suspended User.
   */
  static async createSuspendedContext(extraHeaders: ApiTestHeaders = {}): Promise<APIRequestContext> {
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        ...this.getAuthHeaders(this.IDENTITIES.SUSPENDED_USER),
        ...extraHeaders,
      },
    });
  }

  /**
   * Create an APIRequestContext for Banned User.
   */
  static async createBannedContext(extraHeaders: ApiTestHeaders = {}): Promise<APIRequestContext> {
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        ...this.getAuthHeaders(this.IDENTITIES.BANNED_USER),
        ...extraHeaders,
      },
    });
  }

  /**
   * Create an APIRequestContext for Premium / Pro User.
   */
  static async createPremiumContext(extraHeaders: ApiTestHeaders = {}): Promise<APIRequestContext> {
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        ...this.getAuthHeaders(this.IDENTITIES.PREMIUM_USER),
        ...extraHeaders,
      },
    });
  }

  /**
   * Generic context creator for any identity key.
   */
  static async createContextForIdentity(identityKey: keyof typeof ApiTestContext.IDENTITIES, extraHeaders: ApiTestHeaders = {}): Promise<APIRequestContext> {
    const identity = this.IDENTITIES[identityKey];
    if (!identity) throw new Error(`Unknown test identity: ${identityKey}`);
    return playwrightRequest.newContext({
      baseURL: this.BASE_URL,
      extraHTTPHeaders: {
        ...this.getAuthHeaders(identity),
        ...extraHeaders,
      },
    });
  }

  /**
   * Deterministic entity IDs shared across UI and API test domains.
   */
  static getUniverseIds() {
    return {
      seekerA: 'test_user_ref',
      seekerB: 'test_user_perfect_match',
      seekerNightOwl: 'test_user_night_owl',
      seekerChennai: 'test_user_diff_city',
      seekerSmoker: 'test_user_dealbreaker',
      seekerQuotaFull: 'test_user_quota_full',
      seekerPro: 'test_user_pro_user',
      suspendedUser: 'test_user_suspended',
      bannedUser: 'test_user_banned',
      onboardingPending: 'test_user_onboarding_pending',
      ownerA: 'test_user_owner_01',
      ownerB: 'test_user_owner_02',
      ownerPending: 'test_user_owner_03',
      ownerPortfolio: 'test_user_owner_04',
      ownerRejected: 'test_user_owner_rejected',
      admin: 'test_user_admin',
      activeListing: 'test_listing_live_01',
      pendingListing: 'test_listing_pend_01',
      draftListing: 'test_listing_draft_01',
      pausedListing: 'test_listing_pause_01',
      filledListing: 'test_listing_fill_01',
      closedListing: 'test_listing_close_01',
      expiredListing: 'test_listing_exp_01',
      pendingConnection: 'test_conn_p01',
      acceptedConnection: 'test_conn_a01',
      rejectedConnection: 'test_conn_r01',
      blockedConnection: 'test_conn_b01',
      chatRoom: 'test_chat_crm_01',
      message1: 'test_msg_m01',
      message2: 'test_msg_m02',
      message3: 'test_msg_m03',
      notification1: 'test_notif_01',
      notification2: 'test_notif_02',
      notification3: 'test_notif_03',
      report1: 'test_report_rep_01',
      report2: 'test_report_rep_02',
      verification1: 'test_verif_owner_01',
      verification2: 'test_verif_owner_02',
      verification3: 'test_verif_owner_03',
      verification4: 'test_verif_owner_04',
      verification5: 'test_verif_owner_rejected',
    };
  }
}
