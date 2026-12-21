const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createConnectionService, reconcileLedger, monthWindow, PENDING_RELEASE_MS } = require('./connectionService');
const { createMaintenanceService } = require('./maintenanceService');
const { createNewsletterService } = require('./newsletterService');
const { createIdentityService } = require('./identityService');

describe('Phase 1 readiness unit checks', () => {
  it('reconciles 48-hour unanswered pending slots without affecting accepted/declined slots', () => {
    const now = Date.UTC(2026, 11, 21, 12, 0, 0);
    const window = monthWindow(now);
    const r = reconcileLedger({
      used: 4,
      recipients: ['u1', 'u2', 'u3', 'u4'],
      pendingEntries: [
        { connectionId: 'c1', recipientId: 'u1', createdAtMs: now - PENDING_RELEASE_MS - 1000 }, // expired -> refund
        { connectionId: 'c2', recipientId: 'u2', createdAtMs: now - 3600000 }, // fresh -> counted
      ],
      dailyRecipients: { [window.dayKey]: ['u1', 'u2', 'u3'] },
    }, window, now);
    assert.equal(r.effectiveUsed, 3);
    assert.equal(r.releasedRecipients.has('u1'), true);
    assert.equal(r.activePending.length, 1);
    assert.equal(r.activeDailySet.size, 2);
  });

  it('refunds a shared monthly slot only when all introductions have expired', () => {
    const now = Date.UTC(2026, 11, 21);
    const ledger = { used: 1, recipients: ['host'], pendingEntries: [
      { connectionId: 'a', recipientId: 'host', createdAtMs: now - PENDING_RELEASE_MS },
      { connectionId: 'b', recipientId: 'host', createdAtMs: now - 1000 },
    ] };
    const current = reconcileLedger(ledger, monthWindow(now), now);
    assert.equal(current.effectiveUsed, 1);
    assert.equal(current.releasedRecipients.size, 0);
    assert.equal(reconcileLedger(ledger, monthWindow(now), now + PENDING_RELEASE_MS).effectiveUsed, 0);
  });

  it('settles sibling entries on a decision and leaves unrelated recipients alone', async () => {
    const pendingEntries = ['host', 'host', 'other'].map((recipientId, i) => ({ recipientId, connectionId: String(i) }));
    const docs = { 'connections/0': { fromUserId: 'sender', toUserId: 'host', status: 'pending' },
      'users/sender': {}, 'users/host': {}, 'requestAllowances/sender/months/2026-12': { pendingEntries } };
    const db = {
      doc: path => path,
      runTransaction: fn => fn({
        get: path => ({ exists: !!docs[path], data: () => docs[path] }),
        update: (path, patch) => Object.assign(docs[path], patch),
        set: (path, data) => { docs[path] = data; },
      }),
    };
    const svc = createConnectionService({ getDb: () => db, fieldValue: { serverTimestamp: () => 1 }, now: () => Date.UTC(2026, 11, 21) });
    const req = { auth: { uid: 'host' }, data: { connectionId: '0', status: 'rejected' } };
    await svc.decideConnectionRequest(req);
    assert.equal((await svc.decideConnectionRequest(req)).reused, true);
    assert.deepEqual(docs['requestAllowances/sender/months/2026-12'].pendingEntries, [pendingEntries[2]]);
  });

  it('returns daily limit and 48h release info from getRequestAllowance', async () => {
    const now = Date.UTC(2026, 11, 21, 12, 0, 0);
    const window = monthWindow(now);
    const db = {
      doc(p) {
        return {
          async get() {
            if (p === 'users/u1') return { exists: true, data: () => ({ status: 'active' }) };
            if (p.includes(window.period)) {
              return {
                exists: true,
                data: () => ({
                  used: 5,
                  recipients: ['a', 'b', 'c', 'd', 'e'],
                  dailyRecipients: { [window.dayKey]: ['a', 'b'] },
                  pendingEntries: [{ connectionId: 'old', recipientId: 'a', createdAtMs: now - PENDING_RELEASE_MS - 5000 }],
                }),
              };
            }
            return { exists: false, data: () => ({}) };
          },
        };
      },
    };
    const svc = createConnectionService({
      getDb: () => db,
      fieldValue: { serverTimestamp: () => 'ts' },
      HttpsError: class extends Error { constructor(code, msg) { super(msg); this.code = code; } },
      now: () => now,
    });
    const allowance = await svc.getRequestAllowance({ auth: { uid: 'u1' } });
    assert.equal(allowance.limit, 15);
    assert.equal(allowance.dailyLimit, 3);
    assert.equal(allowance.used, 4);
    assert.equal(allowance.remaining, 11);
    assert.equal(allowance.dailyRemaining, 2);
    assert.equal(allowance.releasedCount, 1);
    assert.equal(allowance.pendingReleaseHours, 48);
  });

  it('deletes uploaded ID files from Storage immediately inside identityService.process', async () => {
    const deletedPaths = [];
    const writes = [];
    const docs = new Map([
      ['identityReviewJobs/u1', { reviewId: 'r1', approved: true, documentPath: 'verificationDocs/u1/id.png', documentDeleted: false, status: 'queued', cursor: null }],
      ['verifications/u1', { reviewId: 'r1', status: 'APPROVED' }],
    ]);
    const db = {
      doc(p) {
        return {
          path: p,
          async get() { return { exists: docs.has(p), data: () => docs.get(p) }; },
        };
      },
      collection() {
        return {
          where() { return this; },
          orderBy() { return this; },
          limit() { return this; },
        };
      },
      batch() {
        const ops = [];
        return {
          update(ref, data) { ops.push(['update', ref.path, data]); },
          set(ref, data) { ops.push(['set', ref.path, data]); },
          async commit() {
            for (const [, p, data] of ops) {
              writes.push({ p, data });
              docs.set(p, { ...(docs.get(p) || {}), ...data });
            }
          },
        };
      },
      async runTransaction(fn) {
        return fn({
          async get(target) {
            if (typeof target.get === 'function') return target.get();
            return { docs: [], size: 0 };
          },
          update(ref, data) {
            docs.set(ref.path, { ...(docs.get(ref.path) || {}), ...data });
          },
        });
      },
    };
    const svc = createIdentityService({
      getDb: () => db,
      getBucket: () => ({
        file(p) {
          return {
            async delete(opts) {
              assert.equal(opts.ignoreNotFound, true);
              deletedPaths.push(p);
            },
          };
        },
      }),
      fieldValue: { serverTimestamp: () => 'ts' },
      HttpsError: class extends Error { constructor(code, msg) { super(msg); this.code = code; } },
    });
    await svc.process('u1');
    assert.deepEqual(deletedPaths, ['verificationDocs/u1/id.png']);
    assert.equal(docs.get('verifications/u1').documentDeleted, true);
    assert.equal(docs.get('verifications/u1').documentPath, '');
    assert.equal(docs.get('identityReviewJobs/u1').status, 'complete');
  });

  it('syncs newsletter subscriptions via Brevo API without bulk sending', async () => {
    const calls = [];
    const db = {
      doc(p) {
        return {
          path: p,
          async get() {
            if (p === 'users/u1') return { exists: true, data: () => ({ status: 'active' }) };
            return { exists: false, data: () => ({}) };
          },
        };
      },
      async runTransaction(fn) {
        return fn({
          async get(ref) { return ref.get(); },
          set() {},
          delete() {},
        });
      },
    };
    const svc = createNewsletterService({
      getDb: () => db,
      fieldValue: { serverTimestamp: () => 'ts' },
      HttpsError: class extends Error { constructor(code, msg) { super(msg); this.code = code; } },
      fetchImpl: async (url, opts) => {
        calls.push({ url, method: opts.method, body: JSON.parse(opts.body) });
        return { ok: true, status: 201 };
      },
      env: { BREVO_API_KEY: 'xkeysib_test', BREVO_LIST_ID: '7' },
      logger: {},
    });
    const res = await svc.manage({
      auth: { uid: 'u1', token: { email: 'Riya@Example.com', email_verified: true } },
      data: { subscribed: true },
    });
    assert.equal(res.subscribed, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.brevo.com/v3/contacts');
    assert.equal(calls[0].body.email, 'riya@example.com');
    assert.deepEqual(calls[0].body.listIds, [7]);
  });

  it('sweeps expired operationLimits and stale rooms/PGs via maintenanceService', async () => {
    const now = Date.UTC(2026, 11, 21, 12, 0, 0);
    const DAY = 86400000;
    const deleted = [];
    const updated = [];
    const notifs = [];
    const db = {
      doc(p) { return { path: p }; },
      batch() {
        const ops = [];
        return {
          delete(ref) { ops.push(['del', ref]); },
          update(ref, data) { ops.push(['upd', ref, data]); },
          set(ref, data) { ops.push(['set', ref, data]); },
          async commit() {
            for (const [k, ref, data] of ops) {
              if (k === 'del') deleted.push(ref.path);
              if (k === 'upd') updated.push({ path: ref.path, data });
              if (k === 'set') notifs.push({ path: ref.path, data });
            }
          },
        };
      },
      collection(name) {
        return {
          where() { return this; },
          orderBy() { return this; },
          limit() { return this; },
          startAfter() { return this; },
          async get() {
            if (name === 'operationLimits') {
              return { docs: [{ ref: { path: 'operationLimits/expired1' } }] };
            }
            if (name === 'listings') {
              return {
                docs: [
                  { id: 'room_remind', ref: { path: 'listings/room_remind' }, data: () => ({ ownerId: 'h1', title: 'Sunny Room', status: 'active', lastConfirmedAt: { toMillis: () => now - 11 * DAY } }) },
                  { id: 'room_stale', ref: { path: 'listings/room_stale' }, data: () => ({ ownerId: 'h2', title: 'Old Flat', status: 'active', lastConfirmedAt: { toMillis: () => now - 15 * DAY } }) },
                  { id: 'pg_fresh', ref: { path: 'listings/pg_fresh' }, data: () => ({ ownerId: 'h3', title: 'Calm PG', roomType: 'PG / Coliving', status: 'active', lastConfirmedAt: { toMillis: () => now - 20 * DAY } }) },
                ],
              };
            }
            if (name === 'connections') {
              return { docs: [{ ref: { path: 'connections/p_old' } }] };
            }
            return { docs: [] };
          },
        };
      },
    };
    const svc = createMaintenanceService({
      getDb: () => db,
      fieldValue: { serverTimestamp: () => 'ts' },
      documentId: '__name__',
      now: () => now,
      logger: {},
    });
    const clean = await svc.cleanupOperationLimits();
    assert.equal(clean.deleted, 1);
    assert.deepEqual(deleted, ['operationLimits/expired1']);

    const sweep = await svc.processListingFreshness();
    assert.equal(sweep.reminded, 1);
    assert.equal(sweep.paused, 1);
    assert.equal(sweep.expiredRequests, 1);
    assert.equal(updated.some(u => u.path === 'listings/room_stale' && u.data.status === 'paused'), true);
    assert.equal(updated.some(u => u.path === 'connections/p_old' && u.data.status === 'expired'), true);
    assert.equal(notifs.some(n => n.path.includes('freshness_remind_room_remind')), true);
  });
});
