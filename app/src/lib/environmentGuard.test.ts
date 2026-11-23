import { describe, it, expect, beforeEach, afterEach } from 'vitest';
// Inline or import environmentGuard logic
import { assertTestEnvironment, assertNotProtectedAccount, FORBIDDEN_PROJECTS, PROTECTED_ACCOUNTS } from '../../../tests/helpers/environmentGuard';

describe('Environment Guard Production Protection (Fail-Closed Gateways)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('SEC-01: Fails closed when NODE_ENV is production', () => {
    process.env.NODE_ENV = 'production';
    expect(() => assertTestEnvironment('test-context')).toThrow(
      /\[CRITICAL SECURITY VIOLATION\].*NODE_ENV is 'production'/
    );
  });

  it('SEC-02: Fails closed when NEST_ENV is production', () => {
    process.env.NEST_ENV = 'production';
    expect(() => assertTestEnvironment('test-context')).toThrow(
      /\[CRITICAL SECURITY VIOLATION\].*NEST_ENV is 'production'/
    );
  });

  it('SEC-03: Fails closed on any forbidden production project ID', () => {
    for (const forbidden of FORBIDDEN_PROJECTS) {
      process.env.GCLOUD_PROJECT = forbidden;
      expect(() => assertTestEnvironment('test-context')).toThrow(
        new RegExp(`\\[CRITICAL SECURITY VIOLATION\\].*Detected production Firebase project '${forbidden}'`)
      );
    }
  });

  it('SEC-04: Fails closed on any zero-touch protected production account', () => {
    for (const protectedEmail of PROTECTED_ACCOUNTS) {
      expect(() => assertNotProtectedAccount(protectedEmail, 'test-mutation')).toThrow(
        new RegExp(`\\[CRITICAL SECURITY VIOLATION\\].*Target account '${protectedEmail}' is a protected production account`)
      );
      // Case insensitivity check
      expect(() => assertNotProtectedAccount(protectedEmail.toUpperCase(), 'test-mutation')).toThrow(
        /\[CRITICAL SECURITY VIOLATION\].*protected production account/
      );
    }
  });

  it('SEC-05: Passes cleanly when in isolated test environment targeting demo-nestmate', () => {
    delete process.env.NODE_ENV;
    delete process.env.NEST_ENV;
    process.env.GCLOUD_PROJECT = 'demo-nestmate';
    
    const result = assertTestEnvironment('safe-context');
    expect(result.isolated).toBe(true);
    expect(result.project).toBe('demo-nestmate');
  });
});
