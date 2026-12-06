/** Server-only rollback switches; absent switches preserve compatible operation. */
async function assertOperation(tx, db, operation, HttpsError) {
  const config = (await tx.get(db.doc('discoveryConfig/v2'))).data();
  if (config?.operations?.[operation] === false) throw new HttpsError('failed-precondition', 'This service is temporarily unavailable. Refresh or try again later.');
}
module.exports = { assertOperation };
