import { reportRenderError } from './errorMonitoring';

const CODE_MESSAGES: Record<string, string> = {
  'auth/wrong-password': 'Incorrect email or password.',
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/invalid-login-credentials': 'Incorrect email or password.',
  'auth/user-not-found': 'No account was found with that email.',
  'auth/email-already-in-use': 'An account with this email already exists.',
  'auth/weak-password': 'Choose a stronger password (at least 6 characters).',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/requires-recent-login': 'Please sign in again to confirm this change.',
  'auth/popup-closed-by-user': 'Sign-in was cancelled.',
  'auth/cancelled-popup-request': 'Sign-in was cancelled.',
  'auth/network-request-failed': 'Network connection issue. Please check your internet and try again.',
  'resource-exhausted': 'Too many attempts. Please wait a moment and try again.',
  'functions/resource-exhausted': 'Too many attempts. Please wait a moment and try again.',
  'unavailable': 'Service is temporarily unavailable. Please try again shortly.',
  'functions/unavailable': 'Service is temporarily unavailable. Please try again shortly.',
  'deadline-exceeded': 'Request timed out. Please try again.',
  'functions/deadline-exceeded': 'Request timed out. Please try again.',
  'unauthenticated': 'Please sign in to continue.',
  'functions/unauthenticated': 'Please sign in to continue.',
  'permission-denied': 'You do not have permission to complete this action.',
  'functions/permission-denied': 'You do not have permission to complete this action.',
  'storage/unauthorized': 'You do not have permission to access this file.',
  'storage/canceled': 'Upload was cancelled.',
  'storage/quota-exceeded': 'Upload limit exceeded. Please try again later.',
  'storage/retry-limit-exceeded': 'Could not complete upload. Please check your connection and try again.',
  'storage/object-not-found': 'The requested file is no longer available.',
  'not-found': 'The requested item is no longer available.',
  'functions/not-found': 'The requested item is no longer available.',
  'already-exists': 'This request was already submitted.',
  'functions/already-exists': 'This request was already submitted.',
  'functions/internal': 'Something went wrong on our end. Please try again.',
  internal: 'Something went wrong on our end. Please try again.',
};

const TECHNICAL_PATTERNS = [
  /firebaseerror/i,
  /^firebase:/i,
  /\((?:auth|functions|firestore|storage)\/[a-z0-9-]+\)/i,
  /\b(?:auth|functions|firestore|storage)\/[a-z0-9-]+/i,
  /\b(?:PERMISSION_DENIED|UNAUTHENTICATED|UNAVAILABLE|DEADLINE_EXCEEDED|RESOURCE_EXHAUSTED)\b/,
  /\bHTTP\s*(?:Error)?\s*[:=]?\s*[45]\d{2}\b/i,
  /\bstatus\s*(?:code)?\s*[:=]?\s*[45]\d{2}\b/i,
  /https?:\/\/\S+/i,
  /\bat\s+\S+\s*\(/,
  /[{}[\]]/,
  /\n/,
  /^Error:\s*/i,
  /Missing or insufficient permissions/i,
  /NullInjectorError|TypeError|ReferenceError|SyntaxError/i,
];

function extractCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string' && code.trim()) return code.trim().toLowerCase();
  const msg = (error as { message?: unknown }).message;
  if (typeof msg === 'string') {
    const match = msg.match(/\(((?:auth|functions|firestore|storage)\/[a-z0-9-]+)\)/i);
    if (match?.[1]) return match[1].toLowerCase();
  }
  return '';
}

function isSafeHumanMessage(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 180) return false;
  return !TECHNICAL_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function logTechnicalError(error: unknown, context?: string): void {
  if (!error) return;
  if (context) {
    console.error(`[${context}]`, error);
  } else {
    console.error(error);
  }
  try {
    const errObj = error instanceof Error ? error : new Error(typeof error === 'string' ? error : (context || 'Application error'));
    reportRenderError(errObj);
  } catch {
    // Ignore monitoring hook failures.
  }
}

/**
 * Map arbitrary thrown errors (including FirebaseError/HTTP/stack errors) to concise
 * user-facing copy while logging the raw technical error for diagnostics.
 */
export function toUserFriendlyError(
  error: unknown,
  fallbackMessage = 'Something went wrong. Please try again.',
  context?: string
): string {
  if (error) {
    logTechnicalError(error, context);
  }

  const code = extractCode(error);
  if (code && CODE_MESSAGES[code]) {
    // Preserve clean NestMate server messages on validation / precondition failures.
    if (
      (code === 'functions/failed-precondition' || code === 'functions/invalid-argument' || code === 'failed-precondition' || code === 'invalid-argument') &&
      error &&
      typeof error === 'object' &&
      typeof (error as { message?: unknown }).message === 'string' &&
      isSafeHumanMessage((error as { message: string }).message)
    ) {
      return (error as { message: string }).message.trim();
    }
    return CODE_MESSAGES[code];
  }

  const rawMessage = typeof error === 'string'
    ? error
    : (error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string')
      ? (error as { message: string }).message
      : '';

  if (code === 'functions/failed-precondition' || code === 'functions/invalid-argument' || code === 'failed-precondition' || code === 'invalid-argument' || !code) {
    if (isSafeHumanMessage(rawMessage)) {
      return rawMessage.trim();
    }
  }

  return fallbackMessage;
}

/**
 * Enforce sanitized plain text if a string passed directly to a toast looks like a raw technical error.
 */
export function sanitizeToastMessage(message: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (typeof message !== 'string') return fallback;
  const trimmed = message.trim();
  if (!trimmed) return fallback;
  if (trimmed.includes('<')) return trimmed;
  if (TECHNICAL_PATTERNS.some((pattern) => pattern.test(trimmed))) {
    logTechnicalError(trimmed, 'toast');
    return fallback;
  }
  return trimmed;
}

