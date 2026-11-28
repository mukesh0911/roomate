const { assertOperation } = require('./releasePolicy');
const crypto = require('node:crypto');
const {isCalendarDay}=require('./sharedPreferenceSchema');
const MATERIAL_FIELDS = ['title', 'description', 'city', 'locality', 'roomType', 'flatType', 'furnishing', 'monthlyRent', 'partnerShare', 'totalRent', 'deposit', 'availableFrom', 'preferredGender', 'genderPreference', 'houseRules', 'amenities', 'images', 'screeningQuestions', 'isLiveInRoom', 'householdLifestyle', 'priceUnit'];
function createListingService({ getDb, fieldValue, HttpsError }) {
  const fail = (code, message) => { throw new HttpsError(code, message); };
  const id = value => { if (typeof value !== 'string' || !/^[^/\s]{1,128}$/.test(value) || value === '.' || value === '..') fail('invalid-argument', 'Invalid listing ID.'); return value; };
  // Only previously published inventory may retain a gallery above today's cap.
  // An unapproved draft mirror cannot manufacture a legacy allowance.
  const approvedGallery = p => p && p.ownerVerified !== false && ['active','paused','filled','closed'].includes(p.status) && (p.publicationVersion !== 2 || !!p.contentApprovedVersion) ? p.images : [];
  function clean(source, submit = true, existingImages = []) {
    const value = {};
    for (const k of MATERIAL_FIELDS) if (source[k] !== undefined) value[k] = source[k];
    for (const k of ['title','description','city','locality','roomType','flatType','furnishing','availableFrom','preferredGender','priceUnit']) {
      if (value[k] === undefined || value[k] === null) value[k] = '';
      if (typeof value[k] !== 'string' || value[k].length > ({description:10000,title:160,city:64,locality:128}[k] || 128)) fail('invalid-argument','Check the listing facts.');
      value[k]=value[k].trim();
    }
    for (const k of ['monthlyRent','deposit']) {
      if (value[k] === undefined || value[k] === '') value[k]=null;
      if (value[k] !== null && (typeof value[k] !== 'number' || !Number.isFinite(value[k]) || value[k]<0 || k==='monthlyRent'&&value[k]===0)) fail('invalid-argument','Enter a valid rent and deposit.');
    }
    value.partnerShare=value.monthlyRent;value.totalRent=value.monthlyRent;
    for (const key of ['images','amenities','houseRules','screeningQuestions']) {
      value[key] ??= [];
      const preservedPhotos=key==='images'&&Array.isArray(existingImages)&&existingImages.length>10&&Array.isArray(value[key])&&value[key].length<=existingImages.length&&value[key].every(url=>existingImages.includes(url));
      if(!Array.isArray(value[key])||(!preservedPhotos&&value[key].length>(key==='images'||key==='screeningQuestions'?10:key==='houseRules'?20:30))||value[key].some(v=>typeof v!=='string'||v.length>(key==='images'?4096:2000)))fail('invalid-argument','Check photos, amenities, rules and questions.');
    }
    if(value.roomType&&!['Private room','Shared room','Entire flat'].includes(value.roomType)||/pg|coliving|hostel/i.test(value.flatType))fail('invalid-argument','Only rooms and whole homes can be submitted.');
    if(value.preferredGender&&!['Any','Female','Male'].includes(value.preferredGender))fail('invalid-argument','Check declared eligibility.');
    if(value.isLiveInRoom!==null&&value.isLiveInRoom!==undefined&&typeof value.isLiveInRoom!=='boolean')fail('invalid-argument','Check the residence declaration.');
    value.isLiveInRoom ??= null;
    if(value.availableFrom&&!isCalendarDay(value.availableFrom))fail('invalid-argument','Choose a real availability date.');
    if(value.images.some(url=>!/^https?:\/\//i.test(url)))fail('invalid-argument','Upload real listing photos.');
    const household=value.householdLifestyle?.answers||{},answers={};
    for(const [key,allowed]of Object.entries({sleep:['early','late','flexible'],cleanliness:['high','regular','relaxed'],guests:['often','sometimes','rarely']}))if(household[key]){if(!allowed.includes(household[key]))fail('invalid-argument','Check household routines.');answers[key]=household[key];}
    value.householdLifestyle={answers};
    if(value.priceUnit&&!['room','property'].includes(value.priceUnit))fail('invalid-argument','New bed/PG allocation is outside this release.');
    if(submit && (value.title.length<3||!value.description||!value.city||!value.locality||!value.roomType||!value.furnishing||!value.monthlyRent||value.deposit===null||!value.availableFrom||!value.preferredGender||typeof value.isLiveInRoom!=='boolean'||!value.priceUnit||!value.images.length))fail('failed-precondition','Add the actual listing facts, explicit deposit, residence declaration, eligibility, availability and at least one photo before submitting.');
    return value;
  }
  async function manage(request) {
    const uid = request.auth?.uid;
    if (!uid) fail('unauthenticated', 'Sign in to manage a listing.');
    const data = request.data || {}, db = getDb(), listingId = id(data.listingId), source = db.doc(`listings/${listingId}`), revision = db.doc(`listingRevisions/${listingId}`);
    return db.runTransaction(async tx => {
      await assertOperation(tx, db, 'listings', HttpsError);
      const [snap, me, rev] = await Promise.all([tx.get(source), tx.get(db.doc(`users/${uid}`)), tx.get(revision)]);
      const p = snap.data(), account = me.data();
      if(data.action==='create') {
        if(!account||(account.status||'active')!=='active'||!account.name?.trim()||data.authority!==true)fail('permission-denied','Add your publisher name and confirm authority.');
        if(p) {if(p.ownerId!==uid)fail('permission-denied','Draft unavailable.');return {listingId,version:rev.data()?.version||'',status:'draft'};}
        const changes=clean(data.fields||{},false),version=crypto.createHash('sha256').update(JSON.stringify(changes)).digest('hex');
        tx.set(source,{...changes,ownerId:uid,status:'draft',publicationVersion:2,ownerVerified:false,isOwnerVerified:false,createdAt:fieldValue.serverTimestamp(),updatedAt:fieldValue.serverTimestamp()});
        tx.set(revision,{listingId,ownerId:uid,fields:changes,version,status:'draft',authorization:{declaredBy:uid,declaredAt:fieldValue.serverTimestamp()},updatedAt:fieldValue.serverTimestamp()});
        if(changes.isLiveInRoom===true) {const h=account.housingPreferences||{};tx.update(me.ref,{housingPreferences:{...h,activeIntents:[...new Set([...(h.activeIntents||[]),'have_room'])],associatedListingId:h.associatedListingId||listingId},...(account.preferencesV2?{preferencesV2:{...account.preferencesV2,revision:account.preferencesV2.revision+1}}:{}),updatedAt:fieldValue.serverTimestamp()});}
        return {listingId,version,status:'draft'};
      }
      if (!p || p.ownerId !== uid || (account?.status || 'active') !== 'active') fail('permission-denied', 'You cannot manage this listing.');
      if (p.isDeleted && data.action !== 'remove') fail('failed-precondition', 'This listing was removed.');
      if (data.action === 'save' || data.action === 'submit') {
        if (/pg|coliving|hostel/i.test(`${p.flatType || ''} ${p.propertyType || ''}`)) fail('failed-precondition', 'Existing PG records are retained. Only availability management is supported in this release.');
        if (data.authority !== true) fail('failed-precondition', 'Confirm you are authorised to advertise this accommodation.');
        if ((data.expectedVersion || '') !== (rev.data()?.version || '')) fail('failed-precondition', 'This draft changed in another session. Reopen it before saving.');
        const changes = clean({ ...p, ...(rev.exists ? rev.data().fields : {}), ...(data.fields || {}) }, data.action==='submit', approvedGallery(p));
        if (data.action === 'submit' && (!changes.images.length || !changes.availableFrom)) fail('failed-precondition', 'Add at least one real photo and availability before submitting.');
        const version = crypto.createHash('sha256').update(JSON.stringify(changes)).digest('hex');
        tx.set(revision, { listingId, ownerId: uid, authorization: { declaredBy: uid, declaredAt: fieldValue.serverTimestamp() }, fields: changes, version, status: data.action === 'submit' ? 'pending' : 'draft', updatedAt: fieldValue.serverTimestamp() });
        if (p.status === 'draft' || p.status === 'pending_verification') tx.update(source, { ...changes, status: data.action === 'submit' ? 'pending_verification' : 'draft', publicationVersion: 2, updatedAt: fieldValue.serverTimestamp() });
        return { version, status: data.action === 'submit' ? 'pending' : 'draft' };
      }
      if (data.action === 'status') {
        if (!['paused', 'filled', 'closed', 'active'].includes(data.status)) fail('invalid-argument', 'Unsupported availability.');
        if (data.status === 'active' && (p.ownerVerified !== true || p.publicationVersion === 2 && (!p.contentApprovedVersion || account.isVerified !== true))) fail('failed-precondition', 'Identity and content approval are required before publication.');
        tx.update(source, { status: data.status, lastConfirmedAt: data.status === 'active' ? fieldValue.serverTimestamp() : p.lastConfirmedAt || p.updatedAt || p.createdAt || fieldValue.serverTimestamp(), updatedAt: fieldValue.serverTimestamp() });
        return { status: data.status };
      }
      if (data.action === 'reconfirm') {
        if (p.status !== 'active') fail('failed-precondition', 'Only published rooms can be reconfirmed.');
        tx.update(source, { lastConfirmedAt: fieldValue.serverTimestamp() }); return { status: 'active' };
      }
      if (data.action === 'remove') { tx.update(source, { status: 'closed', isDeleted: true, updatedAt: fieldValue.serverTimestamp() }); return { status: 'closed' }; }
      fail('invalid-argument', 'Unsupported listing action.');
    });
  }
  async function review(request) {
    const uid = request.auth?.uid, token = request.auth?.token || {};
    if (!uid || token.email_verified !== true || !token.email) fail('permission-denied', 'Verified staff access required.');
    const data = request.data || {}, db = getDb(), listingId = id(data.listingId);
    return db.runTransaction(async tx => {
      await assertOperation(tx, db, 'contentReview', HttpsError);
      const [staff, source, revision] = await Promise.all([tx.get(db.doc(`admins/${token.email.toLowerCase()}`)), tx.get(db.doc(`listings/${listingId}`)), tx.get(db.doc(`listingRevisions/${listingId}`))]);
      const grant = staff.data(), p = source.data(), r = revision.data();
      if (!grant || grant.active === false || grant.enabled === false || !['admin', 'superadmin', 'moderator'].includes((grant.role || 'admin').toLowerCase())) fail('permission-denied', 'Content review capability required.');
      if (!p || !r || r.status !== 'pending' || data.version !== r.version) fail('failed-precondition', 'This submission changed. Refresh before reviewing.');
      const [identity, owner] = await Promise.all([tx.get(db.doc(`verifications/${p.ownerId}`)), tx.get(db.doc(`users/${p.ownerId}`))]);
      if (data.approve !== true && !String(data.note || '').trim()) fail('invalid-argument', 'Explain what the publisher needs to change.');
      if (data.approve === true && (identity.data()?.status !== 'APPROVED' || owner.data()?.isVerified !== true || (owner.data()?.status || 'active') !== 'active')) fail('failed-precondition', 'Publisher identity must be approved separately first.');
      const audit = { listingId, version: r.version, actorId: uid, approve: data.approve === true, note: String(data.note || '').slice(0, 2000), reviewedAt: fieldValue.serverTimestamp() };
      tx.update(revision.ref, { status: data.approve === true ? 'approved' : 'rejected', ...audit });
      tx.set(db.doc(`listingReviewAudit/${listingId}_${r.version}`), audit);
      if (data.approve === true) tx.update(source.ref, { ...clean(r.fields, true, approvedGallery(p)), contentApprovedVersion: r.version, publicationVersion: 2, ownerVerified: true, isOwnerVerified: true,
        status: ['paused', 'filled', 'closed'].includes(p.status) ? p.status : 'active', lastConfirmedAt: p.lastConfirmedAt || p.updatedAt || p.createdAt || fieldValue.serverTimestamp(), updatedAt: fieldValue.serverTimestamp() });
      tx.set(db.doc(`notifications/${listingId}_${r.version}_review`), { userId: p.ownerId, type: 'listing', title: data.approve ? 'Listing content approved' : 'Listing needs changes', description: audit.note, listingId, read: false, createdAt: fieldValue.serverTimestamp() });
      return { approved: data.approve === true };
    });
  }
  return { manage, review };
}
module.exports = { createListingService, MATERIAL_FIELDS };
