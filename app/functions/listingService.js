const { publishedFor, expiredDeadline } = require('./listingEligibility');
const { assertOperation } = require('./releasePolicy');
const crypto = require('node:crypto');
const {isCalendarDay}=require('./sharedPreferenceSchema');
const { isPgListing, pgOccupants } = require('./pgInventory');
const MATERIAL_FIELDS = ['title', 'description', 'city', 'locality', 'roomType', 'flatType', 'furnishing', 'monthlyRent', 'partnerShare', 'totalRent', 'deposit', 'availableFrom', 'preferredGender', 'genderPreference', 'houseRules', 'amenities', 'images', 'screeningQuestions', 'isLiveInRoom', 'householdLifestyle', 'priceUnit', 'occupancy', 'partnersNeeded', 'bedCapacity', 'mealsIncluded'];
const BROKER_SPAM_PATTERN = /\b(brokerage\s*(fee|charge|applicable)|half\s*month\s*brokerage|one\s*month\s*brokerage|commission\s*applicable|agent\s*fee|contact\s*broker)\b/i;
const MULTI_PHONE_PATTERN = /(?:\+?\d[\d\s-]{8,}\d.*){3,}/;

function detectBrokerOrSpam(changes) {
  const combined = [changes.title, changes.description, ...(changes.houseRules || [])].filter(Boolean).join(' ');
  if (BROKER_SPAM_PATTERN.test(combined)) {
    return 'Zero-brokerage listings cannot include brokerage fees or agent commissions.';
  }
  if (MULTI_PHONE_PATTERN.test(changes.description || '')) {
    return 'Please remove repeated phone numbers from the listing description.';
  }
  if (typeof changes.title === 'string' && /(.)\1{6,}/.test(changes.title)) {
    return 'Please enter a clear, descriptive listing title.';
  }
  return '';
}

function createListingService({ getDb, fieldValue, HttpsError }) {
  const fail = (code, message) => { throw new HttpsError(code, message); };
  const id = value => { if (typeof value !== 'string' || !/^[^/\s]{1,128}$/.test(value) || value === '.' || value === '..') fail('invalid-argument', 'Invalid listing ID.'); return value; };
  // Only previously published inventory may retain a gallery above today's cap.
  // An unapproved draft mirror cannot manufacture a legacy allowance.
  const approvedGallery = p => p && p.ownerVerified !== false && ['active','paused','filled','closed'].includes(p.status) && (p.publicationVersion !== 2 || !!p.contentApprovedVersion) ? p.images : [];
  function clean(source, submit = true, existingImages = []) {
    const value = {};
    for (const k of MATERIAL_FIELDS) if (source[k] !== undefined) value[k] = source[k];
    for (const k of ['title','description','city','locality','roomType','flatType','furnishing','availableFrom','preferredGender','priceUnit','occupancy']) {
      if (value[k] === undefined || value[k] === null) value[k] = '';
      if (typeof value[k] !== 'string' || value[k].length > ({description:10000,title:160,city:64,locality:128}[k] || 128)) fail('invalid-argument','Check the listing facts.');
      value[k]=value[k].trim();
    }
    if (value.occupancy && !['single','shared'].includes(value.occupancy.toLowerCase())) fail('invalid-argument','Check room occupancy.');
    if (value.occupancy) value.occupancy = value.occupancy.toLowerCase();
    if (value.partnersNeeded !== undefined && value.partnersNeeded !== null && value.partnersNeeded !== '') {
      if (typeof value.partnersNeeded !== 'number' || !Number.isInteger(value.partnersNeeded) || value.partnersNeeded < 1 || value.partnersNeeded > 10) fail('invalid-argument','Check roommates wanted.');
    } else if (value.partnersNeeded === '') delete value.partnersNeeded;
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
    const pg = value.roomType === 'PG / Coliving';
    if (value.roomType && !['Private room', 'Shared room', 'Entire flat', 'PG / Coliving'].includes(value.roomType) || !pg && isPgListing(value)) fail('invalid-argument', 'Choose a supported listing type.');
    if (pg) {
      if (!['PG', 'Coliving', 'Hostel'].includes(value.flatType)) value.flatType = 'PG / Coliving';
      if (value.mealsIncluded != null && typeof value.mealsIncluded !== 'boolean') fail('invalid-argument', 'Check meal inclusion.');
      value.priceUnit = 'bed';
      delete value.partnersNeeded;
      value.bedCapacity ??= null;
      if ((submit || value.bedCapacity !== null) && (!Number.isInteger(value.bedCapacity) || value.bedCapacity < 1 || value.bedCapacity > 500)) {
        fail('invalid-argument', 'Enter 1 to 500 beds for this PG listing.');
      }
    } else {
      value.bedCapacity = null;
      if (value.mealsIncluded !== undefined) value.mealsIncluded = null;
      if (value.priceUnit && !['room', 'property'].includes(value.priceUnit)) fail('invalid-argument', 'Choose rent per room or property.');
    }
    if(value.preferredGender&&!['Any','Female','Male'].includes(value.preferredGender))fail('invalid-argument','Check declared eligibility.');
    if(value.isLiveInRoom!==null&&value.isLiveInRoom!==undefined&&typeof value.isLiveInRoom!=='boolean')fail('invalid-argument','Check the residence declaration.');
    value.isLiveInRoom ??= null;
    if(value.availableFrom&&!isCalendarDay(value.availableFrom))fail('invalid-argument','Choose a real availability date.');
    if(value.images.some(url=>!/^https?:\/\//i.test(url)))fail('invalid-argument','Upload real listing photos.');
    const household=value.householdLifestyle?.answers||{},answers={};
    for(const [key,allowed]of Object.entries({diet:['veg','non_veg','egg','flexible'],smoking:['never','outside','regular'],sleep:['early','late','flexible'],cleanliness:['high','regular','relaxed'],guests:['often','sometimes','rarely'],pets:['none','has_pets','no_pets','pet_friendly']}))if(household[key]){if(!allowed.includes(household[key]))fail('invalid-argument','Check household routines.');answers[key]=household[key];}
    if (submit && !value.occupancy) fail('failed-precondition','Choose single or shared occupancy before submitting.');
    if (submit && value.isLiveInRoom && ['diet','smoking','sleep','guests','cleanliness'].some(key => !answers[key])) {
      fail('failed-precondition','Complete the five household habits before submitting a live-in listing.');
    }
    value.householdLifestyle={answers: value.isLiveInRoom === false ? {} : answers};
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
        if(changes.isLiveInRoom===true) {
          const h=account.housingPreferences||{};
          const syncedCity = !account.city?.trim() && changes.city ? { city: changes.city } : {};
          const syncedLocs = !account.localities?.length && changes.locality ? { localities: [changes.locality] } : {};
          const readyComplete = Boolean(account.name?.trim() && (syncedCity.city || account.city?.trim()) && (syncedLocs.localities?.length || account.localities?.length));
          tx.update(me.ref,{...syncedCity,...syncedLocs,...(readyComplete && account.onboardingComplete!==true?{onboardingComplete:true}:{}),housingPreferences:{...h,activeIntents:[...new Set([...(h.activeIntents||[]),'have_room'])],associatedListingId:h.associatedListingId||listingId},...(account.preferencesV2?{preferencesV2:{...account.preferencesV2,revision:account.preferencesV2.revision+1}}:{}),updatedAt:fieldValue.serverTimestamp()});
        }
        return {listingId,version,status:'draft'};
      }
      if (!p || p.ownerId !== uid || !account || (account.status || 'active') !== 'active') fail('permission-denied', 'You cannot manage this listing.');
      if (p.isDeleted && data.action !== 'remove') fail('failed-precondition', 'This listing was removed.');
      if (data.action === 'allocateBed' || data.action === 'releaseBed') {
        if (!isPgListing(p) || !Number.isInteger(p.bedCapacity) || !p.contentApprovedVersion) fail('failed-precondition', 'Approved PG bed inventory is required.');
        const application = await tx.get(db.doc(`applications/${id(data.applicationId)}`));
        const app = application.data();
        if (!app || app.listingId !== listingId || app.ownerId !== uid) fail('permission-denied', 'This application is not for your listing.');
        const occupantId = id(app.applicantId);
        const occupants = pgOccupants(p);
        const allocated = occupants.includes(occupantId);
        if (data.action === 'allocateBed') {
          if (allocated) return { allocated: true, occupied: occupants.length };
          const applicant = (await tx.get(db.doc(`users/${occupantId}`))).data();
          if (p.status !== 'active' || p.ownerVerified !== true || app.status !== 'selected' || !applicant || (applicant.status || 'active') !== 'active') {
            fail('failed-precondition', 'An active listing and selected applicant are required to record a move-in.');
          }
          if ((account.blockedUserIds || []).includes(occupantId) || (applicant.blockedUserIds || []).includes(uid)) fail('permission-denied', 'This applicant is unavailable.');
          if (occupants.length >= p.bedCapacity) fail('failed-precondition', 'All beds are occupied.');
          if (!publishedFor(p, account)) fail('failed-precondition', 'Check publication and confirm availability before recording a move-in.');
          tx.update(source, { pgOccupants: [...occupants, occupantId], updatedAt: fieldValue.serverTimestamp() });
          return { allocated: true, occupied: occupants.length + 1 };
        }
        if (allocated) tx.update(source, { pgOccupants: occupants.filter(value => value !== occupantId), updatedAt: fieldValue.serverTimestamp() });
        return { allocated: false, occupied: occupants.length - Number(allocated) };
      }
      if (data.action === 'save' || data.action === 'submit') {
        if (data.authority !== true) fail('failed-precondition', 'Confirm you are authorised to advertise this accommodation.');
        if ((data.expectedVersion || '') !== (rev.data()?.version || '')) fail('failed-precondition', 'This draft changed in another session. Reopen it before saving.');
        const changes = clean({ ...p, ...(rev.exists ? rev.data().fields : {}), ...(data.fields || {}) }, data.action==='submit', approvedGallery(p));
        if (pgOccupants(p).length > (changes.bedCapacity || 0)) fail('failed-precondition', 'Capacity must cover the recorded occupants.');
        if (data.action === 'submit' && (!changes.images.length || !changes.availableFrom)) fail('failed-precondition', 'Add at least one real photo and availability before submitting.');
        if (data.action === 'submit') {
          const spamReason = detectBrokerOrSpam(changes);
          if (spamReason) fail('invalid-argument', spamReason);
        }
        const version = crypto.createHash('sha256').update(JSON.stringify(changes)).digest('hex');
        tx.set(revision, { listingId, ownerId: uid, authorization: { declaredBy: uid, declaredAt: fieldValue.serverTimestamp() }, fields: changes, version, status: data.action === 'submit' ? 'pending' : 'draft', updatedAt: fieldValue.serverTimestamp() });
        if (['draft', 'pending_verification', 'rejected'].includes(p.status)) tx.update(source, { ...changes, status: data.action === 'submit' ? 'pending_verification' : 'draft', publicationVersion: 2, updatedAt: fieldValue.serverTimestamp() });
        if (data.action === 'submit') {
          const h = account.housingPreferences || {};
          const nextIntents = [...new Set([...(h.activeIntents || []), 'have_room'])];
          const assocUpdate = changes.isLiveInRoom === true ? { associatedListingId: h.associatedListingId || listingId } : {};
          const syncedCity = !account.city?.trim() && changes.city ? { city: changes.city } : {};
          const syncedLocs = !account.localities?.length && changes.locality ? { localities: [changes.locality] } : {};
          const readyComplete = Boolean(account.name?.trim() && (syncedCity.city || account.city?.trim()) && (syncedLocs.localities?.length || account.localities?.length));
          if (!Array.isArray(h.activeIntents) || !h.activeIntents.includes('have_room') || (assocUpdate.associatedListingId && h.associatedListingId !== assocUpdate.associatedListingId) || Object.keys(syncedCity).length || Object.keys(syncedLocs).length || (readyComplete && account.onboardingComplete !== true)) {
            tx.update(me.ref, { ...syncedCity, ...syncedLocs, ...(readyComplete && account.onboardingComplete !== true ? { onboardingComplete: true } : {}), housingPreferences: { ...h, activeIntents: nextIntents, ...assocUpdate }, ...(account.preferencesV2 ? { preferencesV2: { ...account.preferencesV2, revision: account.preferencesV2.revision + 1 } } : {}), updatedAt: fieldValue.serverTimestamp() });
          }
        }
        return { version, status: data.action === 'submit' ? 'pending' : 'draft' };
      }
      if (data.action === 'reconfirm' || (data.action === 'status' && data.status === 'active')) {
        if (expiredDeadline(p)) fail('failed-precondition', 'This listing has expired. Review its expiry before publishing.');
        if (p.ownerVerified === false || (data.action === 'status' && p.ownerVerified !== true) || (p.publicationVersion === 2 && (!p.contentApprovedVersion || account.isVerified !== true))) {
          fail('failed-precondition', 'Identity and content approval are required before publication.');
        }
      }
      if (data.action === 'status') {
        if (!['paused', 'filled', 'closed', 'active'].includes(data.status)) fail('invalid-argument', 'Unsupported availability.');
        tx.update(source, { status: data.status, ...(data.status === 'active' ? { pausedReason: null, autoPausedAt: null } : {}), lastConfirmedAt: data.status === 'active' ? fieldValue.serverTimestamp() : p.lastConfirmedAt || p.updatedAt || p.createdAt || fieldValue.serverTimestamp(), updatedAt: fieldValue.serverTimestamp() });
        if (data.status === 'active') {
          const h = account.housingPreferences || {};
          const nextIntents = [...new Set([...(h.activeIntents || []), 'have_room'])];
          const assocUpdate = p.isLiveInRoom === true ? { associatedListingId: h.associatedListingId || listingId } : {};
          if (!Array.isArray(h.activeIntents) || !h.activeIntents.includes('have_room') || (assocUpdate.associatedListingId && h.associatedListingId !== assocUpdate.associatedListingId)) {
            tx.update(me.ref, { housingPreferences: { ...h, activeIntents: nextIntents, ...assocUpdate }, ...(account.preferencesV2 ? { preferencesV2: { ...account.preferencesV2, revision: account.preferencesV2.revision + 1 } } : {}), updatedAt: fieldValue.serverTimestamp() });
          }
        }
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
      const changes = data.approve === true ? clean(r.fields, true, approvedGallery(p)) : null;
      if (changes && pgOccupants(p).length > (changes.bedCapacity || 0)) fail('failed-precondition', 'Capacity must cover the recorded occupants.');
      if (changes) tx.update(source.ref, { ...changes, contentApprovedVersion: r.version, publicationVersion: 2, ownerVerified: true, isOwnerVerified: true,
        status: ['paused', 'filled', 'closed'].includes(p.status) ? p.status : 'active', lastConfirmedAt: p.lastConfirmedAt || fieldValue.serverTimestamp(), updatedAt: fieldValue.serverTimestamp() });
      else if (p.status === 'pending_verification') tx.update(source.ref, { status: 'rejected', updatedAt: fieldValue.serverTimestamp() });
      tx.set(db.doc(`notifications/${listingId}_${r.version}_review`), { userId: p.ownerId, type: data.approve ? 'listing_approved' : 'listing_rejected', title: data.approve ? 'Listing content approved' : 'Listing needs changes', description: audit.note, listingId, read: false, createdAt: fieldValue.serverTimestamp() });
      return { approved: data.approve === true };
    });
  }
  return { manage, review };
}
module.exports = { createListingService, MATERIAL_FIELDS };
