import type { RoomMatchBreakdown } from './matching';

// A partial comparison must never become a final score in an application or filter.
export function roomScore(fit?: Pick<RoomMatchBreakdown, 'calibrated' | 'score' | 'knownWeight' | 'partialScore'> | null) {
  if (!fit) return null;
  const partial = !fit.calibrated;
  if (partial && !(Number.isFinite(fit.knownWeight) && Number(fit.knownWeight) >= 50)) return null;
  const raw = partial ? fit.partialScore : fit.score;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 100) return null;
  const value = Math.round(raw);
  return { value, partial, label: (partial ? '≈ ' : '') + value + '% match' };
}

type Factor = { key: string; known: boolean; points: number; weight: number; evidenceWeight?: number };

// Compare only applicable factors. Non-resident properties have no household row.
export function roomFactorRows(factors: Factor[]) {
  const keys = { budget:'budget', location:'location', gender:'eligibility', rules:'household', pref:'preferences' };
  return Object.entries(keys).map(([id,key]) => {
    const factor = factors.find(f => f.key === key);
    const max = factor?.evidenceWeight ?? factor?.weight ?? 0;
    const known = factor?.known && Number.isFinite(factor.points) && max > 0;
    return {
      id, visible: !!factor,
      text: known ? Math.round(factor.points * 10) / 10 + ' / ' + max + ' pts' : 'Not specified',
      percent: known ? Math.max(0, Math.min(100, Math.round(100 * factor.points / max))) : 0
    };
  });
}
