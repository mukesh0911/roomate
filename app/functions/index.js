const { observed } = require('./observability');
const { initializeApp } = require('firebase-admin/app');
// Load optional Admin services only for handlers that use them.
const getAuth = () => require('firebase-admin/auth').getAuth();
const { getFirestore, FieldValue, FieldPath } = require('firebase-admin/firestore');
const getStorage = () => require('firebase-admin/storage').getStorage();
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const { teamUpFit } = require('./sharedCompatibilityV3');
const { onDocumentCreated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { createAccountDeletionService } = require('./accountDeletionService');
const { createApplicationChatService } = require('./applicationChatService');

// Cost & concurrency guardrail across all v2 Cloud Functions.
setGlobalOptions({ maxInstances: 10, region: 'us-central1' });

// Functions supplies FIREBASE_CONFIG, including the actual default bucket.
// Deriving an appspot.com bucket from the project ID targets the wrong bucket
// for projects provisioned with a firebasestorage.app bucket.
initializeApp();
const deployment = require('./notificationConfig').deploymentOptions();
const CALLABLE_SECURITY = { enforceAppCheck: deployment.enforceAppCheck };
const abuseService = require('./abuseService').createAbuseService({ getDb: getFirestore, HttpsError, fieldValue: FieldValue });
const withRateLimit = (operation, limit, handler) => async (request) => {
  await abuseService.consume(request, operation, limit);
  return handler(request);
};

// Founder D17 decision: retain shared history and remove account identity.
// Coverage and deployment review remain prerequisites for availability.
const ACCOUNT_DELETION_AVAILABLE = process.env.NESTMATE_ACCOUNT_DELETION_ENABLED === 'true';
const deletionService = createAccountDeletionService({
  available: ACCOUNT_DELETION_AVAILABLE,
  getDb: getFirestore, getAuth, getBucket: () => getStorage().bucket(),
  fieldValue: FieldValue, FieldPath, HttpsError,
});
exports.requestAccountDeletion = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, deletionService.requestDeletion);
exports.processAccountDeletionJob = onDocumentCreated({
  document: 'accountDeletionJobs/{uid}', region: 'us-central1',
  timeoutSeconds: 540, retry: true,
}, observed('account_deletion_worker', event => deletionService.processJob(event.params.uid)));

// Privacy Phase 5.2 prototype: the function reads private accounts with the
// Admin SDK and releases only a reviewed score band plus fixed reason codes.
// It has no public client access to either account's raw quiz answers.
exports.getDiscoveryCompatibility = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to compare discovery profiles.');
  const candidateId = typeof request.data?.candidateId === 'string' ? request.data.candidateId : '';
  if (!candidateId || candidateId.includes('/') || candidateId.length > 128 || candidateId === request.auth.uid) {
    throw new HttpsError('invalid-argument', 'A different candidateId is required.');
  }
  const db = getFirestore();
  const [viewerAccount, candidateAccount, viewerCard, candidateCard] = await Promise.all([
    db.doc(`users/${request.auth.uid}`).get(),
    db.doc(`users/${candidateId}`).get(),
    db.doc(`publicProfiles/${request.auth.uid}`).get(),
    db.doc(`publicProfiles/${candidateId}`).get(),
  ]);
  if (!viewerAccount.exists || !candidateAccount.exists || !viewerCard.exists || !candidateCard.exists) {
    throw new HttpsError('failed-precondition', 'Both users must have active discovery profiles.');
  }
  const viewer = viewerAccount.data();
  const candidate = candidateAccount.data();
  if (viewer?.onboardingComplete !== true || candidate?.onboardingComplete !== true
    || viewer?.roommateDiscoveryEnabled !== true || candidate?.roommateDiscoveryConsentVersion !== 1 || candidate?.roommateDiscoveryEnabled !== true
    || (viewer?.status || 'active') !== 'active' || (candidate?.status || 'active') !== 'active'
    || (viewer.blockedUserIds || []).includes(candidateId) || (candidate.blockedUserIds || []).includes(request.auth.uid)) {
    throw new HttpsError('permission-denied', 'Discovery eligibility is required.');
  }
  return { candidateId, ...teamUpFit(viewer, candidate) };
});

// Trusted read adapter serves existing records through explicit projections.
// No backfill, login migration, private-source client fallback or data rewrite.
const { createDiscoveryGateway } = require('./discoveryGateway');
const discoveryGateway = createDiscoveryGateway({ getDb: getFirestore, HttpsError });
exports.readDiscovery = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, async (request) => {
  const action = typeof request.data?.action === 'string' ? request.data.action : '';
  const bucket = ['listingCompatibility', 'listingApplicantsCompatibility', 'stats'].includes(action) ? 'discovery_compat' : 'discovery';
  await abuseService.consume(request, bucket, 120);
  return discoveryGateway.read(request);
});
const applicationChatService = createApplicationChatService({ getDb: getFirestore, fieldValue: FieldValue, HttpsError });
exports.getInteractionContext = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, discoveryGateway.interaction);
exports.submitRoomApplication = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('application_submit', withRateLimit('application_submit', 20, applicationChatService.submitRoomApplication)));
exports.decideRoomApplication = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('application_decision', applicationChatService.decideRoomApplication));
const { createConnectionService } = require('./connectionService');
const connectionService = createConnectionService({ getDb: getFirestore, fieldValue: FieldValue, HttpsError });
exports.sendConnectionRequestV2 = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('connection_request', connectionService.sendConnectionRequest));
exports.decideConnectionRequestV2 = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('connection_decision', connectionService.decideConnectionRequest));
exports.getRequestAllowance = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('connection_allowance', connectionService.getRequestAllowance));
const { createDiscoveryV2 } = require('./discoveryV2');
const discoveryV2 = createDiscoveryV2({ getDb: getFirestore, HttpsError });
exports.readDiscoveryV2 = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('discovery_read_v2', async request => { await abuseService.consume(request, 'discovery', 120); return discoveryV2.read(request); }));
exports.projectListingV2 = onDocumentWritten({ document: 'listings/{id}', region: 'us-central1', retry: true }, event => discoveryV2.project('listings', event.params.id));
exports.projectPersonV2 = onDocumentWritten({ document: 'users/{uid}', region: 'us-central1', retry: true }, event => discoveryV2.project('users', event.params.uid));
const { createListingService } = require('./listingService');
const listingService = createListingService({ getDb: getFirestore, fieldValue: FieldValue, HttpsError });
exports.manageListingV2 = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('listing_manage', withRateLimit('listing_manage', 30, listingService.manage)));
exports.reviewListingV2 = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('listing_review', listingService.review));
const { createStaffService } = require('./staffService');
const staffService = createStaffService({ getDb: getFirestore, fieldValue: FieldValue, HttpsError });
exports.manageStaffV2 = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('staff_administration', staffService.manageStaff));
exports.updateSupportTicket = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('support_handling', staffService.updateSupport));
const signalChange = require('./discoverySignals').createDiscoverySignals({ getDb: getFirestore, fieldValue: FieldValue });
const invalidateDiscovery = (collection, event) => signalChange(collection, event.params.uid || event.params.id, event.data?.before?.data?.(), event.data?.after?.data?.());
exports.invalidateConnectionDiscovery = onDocumentWritten({ document: 'connections/{id}', region: 'us-central1', retry: true }, event => invalidateDiscovery('connections', event));
exports.invalidateApplicationDiscovery = onDocumentWritten({ document: 'applications/{id}', region: 'us-central1', retry: true }, event => invalidateDiscovery('applications', event));
const COMPATIBILITY_LISTING_FIELDS = ['rentAmount', 'monthlyRent', 'partnerShare', 'totalRent', 'rent', 'city', 'locality', 'preferredGender', 'genderPreference', 'houseRules', 'roomType', 'occupancy', 'occupancyPreference', 'preferredOccupancy', 'ownerQuizAnswers', 'isLiveInRoom', 'householdLifestyle', 'priceUnit', 'title', 'images', 'status'];
const COMPATIBILITY_USER_FIELDS = ['preferencesV2', 'budget', 'budgetMax', 'housingPreferences', 'city', 'localities', 'locality', 'gender', 'preferredRoomTypes', 'occupancyPreference', 'preferredOccupancy', 'quizAnswers', 'householdExpectations', 'personalLifestyle', 'desiredRoommatePreferences', 'occupancyPreference', 'onboardingComplete'];
const compatFieldsChanged = (before, after, keys) => {
  if (!before || !after) return true;
  return keys.some((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null));
};
exports.invalidateListingDiscovery = onDocumentWritten({ document: 'listings/{id}', region: 'us-central1', retry: true }, async (event) => {
  await invalidateDiscovery('listings', event);
  const before = event?.data?.before?.data?.();
  const after = event?.data?.after?.data?.();
  if (after && compatFieldsChanged(before, after, COMPATIBILITY_LISTING_FIELDS) && typeof applicationChatService.syncCompatibilityForEntity === 'function') {
    await observed('listing_compatibility_sync', applicationChatService.syncCompatibilityForEntity)({ listingId: event.params.id });
  }
});
exports.invalidateMemberDiscovery = onDocumentWritten({ document: 'users/{uid}', region: 'us-central1', retry: true }, async (event) => {
  await invalidateDiscovery('users', event);
  const before = event?.data?.before?.data?.();
  const after = event?.data?.after?.data?.();
  if (after && compatFieldsChanged(before, after, COMPATIBILITY_USER_FIELDS) && typeof applicationChatService.syncCompatibilityForEntity === 'function') {
    await observed('profile_compatibility_sync', applicationChatService.syncCompatibilityForEntity)({ userId: event.params.uid });
  }
});

let jobs;
const { onSchedule } = require('firebase-functions/v2/scheduler');
function accountJobs() {
  return jobs ??= require('./accountJobs').createAccountJobs({ getDb: getFirestore, getBucket: () => getStorage().bucket(), HttpsError, fieldValue: FieldValue, documentId: FieldPath.documentId() });
}
exports.requestAccountExport = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, request => accountJobs().exportRequest(request));
exports.queueBroadcast = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, request => accountJobs().broadcastRequest(request));
exports.processAccountExport = onDocumentWritten({ document: 'accountExports/{uid}', region: 'us-central1', timeoutSeconds: 540, retry: true }, event => event.data?.after?.data()?.status === 'queued' ? observed('account_export_worker', () => accountJobs().runExport(event.params.uid))() : null);
exports.deliverBroadcast = onDocumentWritten({ document: 'broadcasts/{id}', region: 'us-central1', timeoutSeconds: 540, retry: true }, event => event.data?.after?.data()?.status === 'queued' ? observed('broadcast_worker', () => accountJobs().runBroadcast(event.params.id))() : null);
exports.cleanupAccountExports = onSchedule({ schedule: 'every 24 hours', region: 'us-central1', timeoutSeconds: 540 }, observed('account_export_cleanup', event => accountJobs().cleanupExports(event)));

const preferenceService = require('./preferenceService').createPreferenceService({ getDb: getFirestore, fieldValue: FieldValue, HttpsError });
exports.updatePreferencesV2 = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('preferences_update', preferenceService.update));

const identityService = require('./identityService').createIdentityService({
  getDb: getFirestore,
  getBucket: () => getStorage().bucket(),
  fieldValue: FieldValue,
  HttpsError,
});
exports.reviewPublisherIdentityV2 = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('identity_review', identityService.review));
exports.propagatePublisherIdentity = onDocumentWritten({ document: 'identityReviewJobs/{uid}', region: 'us-central1', retry: true }, event => identityService.process(event.params.uid));
exports.submitSupportTicketV2 = onCall({ ...CALLABLE_SECURITY, region: 'us-central1' }, observed('support_submit', abuseService.support));
const newsletterService = require('./newsletterService').createNewsletterService({ getDb: getFirestore, fieldValue: FieldValue, HttpsError });
exports.manageNewsletterSubscription = onCall({
  ...CALLABLE_SECURITY,
  region: 'us-central1',
  secrets: [
    ...(process.env.NESTMATE_BREVO_ENABLED === 'true' ? ['BREVO_API_KEY'] : []),
    ...(process.env.NESTMATE_NEWSLETTER_WEBHOOK_SECRET_ENABLED === 'true' ? ['NESTMATE_NEWSLETTER_WEBHOOK_SECRET'] : []),
  ],
}, observed('newsletter_subscription', withRateLimit('newsletter_subscription', 10, newsletterService.manage)));

const maintenanceService = require('./maintenanceService').createMaintenanceService({
  getDb: getFirestore,
  fieldValue: FieldValue,
  documentId: FieldPath.documentId(),
});
exports.cleanupOperationLimits = onSchedule({ schedule: 'every 24 hours', region: 'us-central1', timeoutSeconds: 540 }, observed('operation_limits_cleanup', maintenanceService.cleanupOperationLimits));
exports.processListingFreshness = onSchedule({ schedule: 'every 24 hours', region: 'us-central1', timeoutSeconds: 540 }, observed('listing_freshness_sweep', maintenanceService.processListingFreshness));

exports.queueWelcomeNotification = onDocumentCreated({ document: 'users/{uid}', region: 'us-central1', retry: true }, observed('welcome_notification', async (event) => {
  const uid = event.params.uid;
  const data = event.data?.data?.();
  if (!uid || !data || (data.status || 'active') !== 'active') return;
  await getFirestore().doc(`notifications/welcome_${uid}`).set({
    userId: uid,
    type: 'welcome',
    title: 'Welcome to NestMate',
    description: 'Set your city, budget, and lifestyle preferences to unlock ranked room and roommate matches — zero brokerage.',
    actionUrl: '/explore',
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}));

const emailNotificationService = require('./emailNotificationService').createEmailNotificationService({
  getDb: getFirestore,
  getAuth,
  fieldValue: FieldValue,
});
exports.deliverNotificationEmail = onDocumentCreated(
  {
    document: 'notifications/{id}', region: 'us-central1', retry: true,
    secrets: deployment.secrets,
  },
  observed('notification_email_worker', event => emailNotificationService.deliver(event.params.id, event.data?.data?.()))
);

const chatPush = require('./chatPush').createChatPush({
  getDb: getFirestore, HttpsError,
  enabled: process.env.NESTMATE_CHAT_PUSH_ENABLED === 'true',
  getMessaging: () => require('firebase-admin/messaging').getMessaging(),
});
exports.configureChatPush = onCall(CALLABLE_SECURITY, withRateLimit('chat_push', 12, chatPush.configure));
// Avoid repeating successful notifications on a partial provider failure.
exports.deliverChatPush = onDocumentCreated(
  { document: 'notifications/{id}', region: 'us-central1', retry: false },
  observed('chat_push', event => chatPush.deliver(event.params.id, event.data?.data?.()))
);
