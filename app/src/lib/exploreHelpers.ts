/**
 * Pure formatting & display helpers extracted from exploreEngine.js
 * to keep the imperative engine smaller and cleanly modularized.
 */

export function formatHumanMoveIn(val: unknown): string {
  if (!val || val === 'Not provided') return 'Flexible';
  const s = String(val).trim();
  if (/^(now|immediately|immediate|asap)$/i.test(s)) return 'Move in now';
  if (/^flexible/i.test(s)) return 'Flexible';
  if (/^(within|next|this|in|by)\s/i.test(s)) return s;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    const dt = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (!Number.isNaN(dt.getTime())) {
      return 'From ' + dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    }
  }
  return s.toLowerCase().startsWith('from ') ? s : 'From ' + s;
}

export function resolveRoommateRoleLabel(hasRoom: boolean, isTeamUp: boolean): string {
  if (hasRoom) return 'Live-in host';
  if (isTeamUp) return 'Team up · Seeker';
  return 'Room seeker';
}
