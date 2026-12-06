const logger = require('firebase-functions/logger');
/** Record operational outcomes only: never log request bodies or error messages. */
function observed(operation, handler) {
  return async request => {
    const started = Date.now();
    try {
      const result = await handler(request);
      logger.info('marketplace_operation', { operation, outcome: 'success', durationMs: Date.now() - started,
        ...(Number.isFinite(result?.scanned) ? { scanned: result.scanned, resultCount: result.records?.length || 0 } : {}) });
      return result;
    } catch (error) {
      logger.warn('marketplace_operation', { operation, outcome: 'failure', durationMs: Date.now() - started, code: error.code || 'internal' });
      throw error;
    }
  };
}
module.exports = { observed };
