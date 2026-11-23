/**
 * Deterministic Scenario Clock for NestMate Master Test System (CommonJS)
 */
const SCENARIO_CLOCK_ISO = '2026-10-01T06:00:00.000Z';
const SCENARIO_CLOCK_MS = Date.parse(SCENARIO_CLOCK_ISO);
const SCENARIO_CLOCK_DATE = new Date(SCENARIO_CLOCK_MS);

function getScenarioTimestamp() {
  return SCENARIO_CLOCK_ISO;
}

module.exports = {
  SCENARIO_CLOCK_ISO,
  SCENARIO_CLOCK_MS,
  SCENARIO_CLOCK_DATE,
  getScenarioTimestamp,
};
