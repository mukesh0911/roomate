const { assertOperation } = require('./releasePolicy');
function createStaffService({ getDb, fieldValue, HttpsError }) {
  const fail = (code, message) => { throw new HttpsError(code, message); };
  async function updateSupport(request) {
    const uid = request.auth?.uid, token = request.auth?.token || {}, data = request.data || {};
    if (!uid || !token.email || token.email_verified !== true) fail('permission-denied', 'Verified staff access required.');
    if (typeof data.ticketId !== 'string' || !/^[^/\s]{1,128}$/.test(data.ticketId) || !['open', 'in_review', 'resolved'].includes(data.status)) fail('invalid-argument', 'Choose a ticket and valid status.');
    const note = String(data.note || '').trim();
    if (!note || note.length > 2000) fail('invalid-argument', 'Record a handling note (up to 2,000 characters).');
    const db = getDb();
    return db.runTransaction(async tx => {
      await assertOperation(tx, db, 'support', HttpsError);
      const [staff, ticket] = await Promise.all([tx.get(db.doc(`admins/${token.email.toLowerCase()}`)), tx.get(db.doc(`supportTickets/${data.ticketId}`))]);
      const grant = staff.data(), record = ticket.data();
      if (!grant || grant.active === false || grant.enabled === false || !['admin', 'superadmin', 'moderator'].includes((grant.role || 'admin').toLowerCase())) fail('permission-denied', 'Support capability required.');
      const revision = record?.revision || 0;
      if (!record || record.status !== data.expectedStatus || (data.expectedRevision ?? 0) !== revision) fail('failed-precondition', 'This ticket changed. Close the form and check the latest ticket before updating.');
      const audit = db.collection('supportAudit').doc();
      tx.set(audit, { ticketId: ticket.id, actorId: uid, previousStatus: record.status, status: data.status, note, createdAt: fieldValue.serverTimestamp() });
      tx.update(ticket.ref, { status: data.status, revision: revision + 1, lastHandlingNote: note, handledBy: uid, updatedAt: fieldValue.serverTimestamp() });
      if (record.userId) {
        tx.set(db.doc(`notifications/support_${ticket.id}_r${revision + 1}`), {
          userId: record.userId,
          actorId: uid,
          type: 'support_reply',
          title: `Support ticket ${data.status === 'resolved' ? 'resolved' : 'updated'}`,
          description: note.slice(0, 240),
          actionUrl: '/help#support',
          read: false,
          createdAt: fieldValue.serverTimestamp(),
        });
      }
      return { status: data.status };
    });
  }
  async function manageStaff(request) {
    const uid = request.auth?.uid, token = request.auth?.token || {}, data = request.data || {};
    if (!uid || token.email_verified !== true || !token.email) fail('permission-denied', 'Verified staff administration required.');
    const email = String(data.email || '').trim().toLowerCase(), note = String(data.note || '').trim();
    if (!/^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/.test(email) || !['admin','moderator'].includes(data.role) || typeof data.active !== 'boolean' || !note || note.length > 2000) fail('invalid-argument', 'Provide a staff email, role, access state and reason.');
    if (email === token.email.toLowerCase()) fail('failed-precondition', 'Self access cannot be changed here.');
    const db = getDb();
    return db.runTransaction(async tx => {
      await assertOperation(tx, db, 'staffAdministration', HttpsError);
      const targetRef = db.doc(`admins/${email}`);
      const [actor, target] = await Promise.all([tx.get(db.doc(`admins/${token.email.toLowerCase()}`)), tx.get(targetRef)]);
      const grant = actor.data(), previous = target.data();
      if (!grant || grant.active === false || grant.enabled === false || grant.role !== 'superadmin') fail('permission-denied', 'Staff administration requires the separate superadmin capability.');
      if (previous?.role === 'superadmin') fail('permission-denied', 'Bootstrap administrators are managed through the reviewed operations process.');
      const revision = previous?.revision || 0;
      if (data.expectedRevision !== revision) fail('failed-precondition', 'This staff entry changed. Refresh before updating.');
      tx.set(targetRef, { role: data.role, active: data.active, enabled: data.active, revision: revision + 1, updatedAt: fieldValue.serverTimestamp(), updatedBy: uid }, { merge: true });
      tx.set(db.collection('staffAudit').doc(), { actorId: uid, targetEmail: email, previousRole: previous?.role || null, previousActive: previous?.active ?? null, role: data.role, active: data.active, revision: revision + 1, note, createdAt: fieldValue.serverTimestamp() });
      return { revision: revision + 1 };
    });
  }
  return { updateSupport, manageStaff };
}
module.exports = { createStaffService };
