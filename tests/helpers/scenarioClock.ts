/**
 * Deterministic Scenario Clock for NestMate Master Test System
 * Fixed scenario time across all seed generators, Vitest unit tests, and Playwright suites.
 */
export const SCENARIO_CLOCK_ISO = '2026-10-01T06:00:00.000Z';
export const SCENARIO_CLOCK_MS = Date.parse(SCENARIO_CLOCK_ISO);
export const SCENARIO_CLOCK_DATE = new Date(SCENARIO_CLOCK_MS);

export function getScenarioTimestamp(): string {
  return SCENARIO_CLOCK_ISO;
}
