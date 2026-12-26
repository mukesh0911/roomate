import { describe, it, expect } from 'vitest';
import { formatHumanMoveIn, resolveRoommateRoleLabel } from './exploreHelpers';
import { DEFAULT_MAX_UPLOAD_BYTES, dataURLtoBlob } from './imageCompressor';

describe('Phase 2 extracted helpers & WebP compression target', () => {
  it('formats ISO, immediate, and flexible move-in values cleanly', () => {
    expect(formatHumanMoveIn('Immediately')).toBe('Move in now');
    expect(formatHumanMoveIn('Now')).toBe('Move in now');
    expect(formatHumanMoveIn('Flexible')).toBe('Flexible');
    expect(formatHumanMoveIn('')).toBe('Flexible');
    expect(formatHumanMoveIn('Not provided')).toBe('Flexible');
    expect(formatHumanMoveIn('2026-12-14')).toBe('From 14 Dec');
    expect(formatHumanMoveIn('Next month')).toBe('Next month');
    expect(formatHumanMoveIn('Within 2 weeks')).toBe('Within 2 weeks');
  });

  it('resolves roommate role labels consistently', () => {
    expect(resolveRoommateRoleLabel(true, false)).toBe('Live-in host');
    expect(resolveRoommateRoleLabel(true, true)).toBe('Live-in host');
    expect(resolveRoommateRoleLabel(false, true)).toBe('Team up · Seeker');
    expect(resolveRoommateRoleLabel(false, false)).toBe('Room seeker');
  });

  it('targets <200 KB uploads and decodes data URLs safely', () => {
    expect(DEFAULT_MAX_UPLOAD_BYTES).toBe(200 * 1024);
    const blob = dataURLtoBlob('data:image/webp;base64,UklGRg==');
    expect(blob.type).toBe('image/webp');
    expect(blob.size).toBeGreaterThan(0);
  });
});
