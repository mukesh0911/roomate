function createNewsletterService({ getDb, fieldValue, HttpsError }) {
  async function manage({ auth, data }) {
    if (!auth) throw new HttpsError('unauthenticated', 'Sign in to manage your subscription.');
    const subscribed = data?.subscribed;
    if (subscribed !== undefined && typeof subscribed !== 'boolean') {
      throw new HttpsError('invalid-argument', 'Choose subscribe or unsubscribe.');
    }
    const db = getDb();
    const subscription = db.doc(`newsletterSubscriptions/${auth.uid}`);
    return db.runTransaction(async transaction => {
      if (subscribed === false) {
        transaction.delete(subscription);
        return { subscribed: false };
      }
      if (subscribed === undefined) {
        return { subscribed: (await transaction.get(subscription)).exists };
      }
      if (auth.token.email_verified !== true || typeof auth.token.email !== 'string') {
        throw new HttpsError('failed-precondition', 'Verify your account email before subscribing.');
      }
      const [account, existing] = await Promise.all([
        transaction.get(db.doc(`users/${auth.uid}`)),
        transaction.get(subscription),
      ]);
      if (!account.exists || (account.data().status || 'active') !== 'active') {
        throw new HttpsError('failed-precondition', 'An active NestMate account is required.');
      }
      const email = auth.token.email.toLowerCase();
      if (existing.data()?.email !== email) {
        transaction.set(subscription, { email, consentVersion: 1, subscribedAt: fieldValue.serverTimestamp() });
      }
      return { subscribed: true };
    });
  }
  return { manage };
}

module.exports = { createNewsletterService };
