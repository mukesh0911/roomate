import { describe, expect, it } from 'vitest';
import {
  EMPTY_CONNECTIONS_SVG,
  EMPTY_LISTINGS_SVG,
  EMPTY_MESSAGES_SVG,
  EMPTY_NOTIFICATIONS_SVG,
  EMPTY_SAVED_SVG,
  EMPTY_SEARCH_SVG,
} from './emptyStateSvgs';

describe('emptyStateSvgs architectural contracts', () => {
  it('defines valid monoline SVG spot illustrations with unique gradient IDs', () => {
    const svgs = [
      EMPTY_MESSAGES_SVG,
      EMPTY_SAVED_SVG,
      EMPTY_NOTIFICATIONS_SVG,
      EMPTY_LISTINGS_SVG,
      EMPTY_CONNECTIONS_SVG,
      EMPTY_SEARCH_SVG,
    ];
    const seenGradientIds = new Set<string>();

    for (const svg of svgs) {
      expect(svg).toContain('<svg');
      expect(svg).toContain('viewBox="0 0 220 140"');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).toContain('stroke="#14171F"');
      expect(svg).toContain('<linearGradient');
      expect(svg).not.toMatch(/<script|on\w+=/i);

      const ids = [...svg.matchAll(/<linearGradient[^>]*id="([^"]+)"/g)].map(m => m[1]);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        expect(seenGradientIds.has(id)).toBe(false);
        seenGradientIds.add(id);
      }
    }
  });
});
