import { describe, expect, it, vi } from 'vitest';
import { sanitizeToastMessage, toUserFriendlyError } from './errorMessage';

describe('errorMessage sanitization', () => {
  it('maps Firebase error codes to human-friendly messages without leaking raw details', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(toUserFriendlyError({ code: 'auth/invalid-credential', message: 'Firebase: Error (auth/invalid-credential).' }, 'Fallback'))
      .toBe('Incorrect email or password.');
    expect(toUserFriendlyError({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }, 'Fallback'))
      .toBe('You do not have permission to complete this action.');
    expect(toUserFriendlyError({ code: 'functions/resource-exhausted', message: 'Too many requests' }, 'Fallback'))
      .toBe('Too many attempts. Please wait a moment and try again.');
    spy.mockRestore();
  });

  it('strips stack traces, HTTP dumps, and raw FirebaseError strings to fallback', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(toUserFriendlyError(new Error('FirebaseError: HTTP Error: 500 at https://example.com/api'), 'Could not save.'))
      .toBe('Could not save.');
    expect(toUserFriendlyError(new Error('TypeError: Cannot read properties of undefined\n  at foo (file.js:12:4)'), 'Could not load.'))
      .toBe('Could not load.');
    expect(sanitizeToastMessage('Firebase: Error (auth/network-request-failed).', 'Network issue.'))
      .toBe('Network issue.');
    spy.mockRestore();
  });

  it('preserves clean single-sentence validation messages', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(toUserFriendlyError({ code: 'functions/failed-precondition', message: 'Add your name, city and locality before sending an introduction.' }, 'Fallback'))
      .toBe('Add your name, city and locality before sending an introduction.');
    expect(sanitizeToastMessage('Saved to your list')).toBe('Saved to your list');
    spy.mockRestore();
  });
});

