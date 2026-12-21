/** Features that must never be exposed by a production bundle. */
export const DEMO_MODE_ENABLED =
  import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true';

export const APP_ORIGIN = (import.meta.env.VITE_APP_URL || 'https://nestmate.in').replace(/\/+$/, '');
export const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || 'hello@nestmate.in';
export const GRIEVANCE_EMAIL = import.meta.env.VITE_GRIEVANCE_EMAIL || 'grievance@nestmate.in';
export const GRIEVANCE_OFFICER_NAME =
  import.meta.env.VITE_GRIEVANCE_OFFICER_NAME || 'NestMate Grievance Officer';
export const DPDP_NOTICE_VERSION = '2026-12-v1';
