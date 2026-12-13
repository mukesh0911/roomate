# Release process

The Firebase release workflow validates each revision and deploys the staging environment on pushes to `main`. Dispatch the workflow for production after the same revision passes staging acceptance. Create GitHub environments named `staging` and `production`, and set `FIREBASE_RELEASE_SERVICE_ACCOUNT` separately in each environment. Give the CI principal access to the corresponding Firebase project, Functions deployment service accounts, Firestore rules and indexes, Hosting, and the configured Storage bucket. Keep production credentials scoped to the production environment.

The workflow reads the target Web App configuration directly from Firebase, sets Storage CORS for the Hosting origins and configured custom origins, deploys indexes, Functions, Firestore and Storage rules, then deploys Hosting. The Functions deployment retains container artifacts for 14 days in `us-central1`. The public smoke checks verify the Hosting page and callable preflight. Use the staging checks below for authenticated and background workflows. [Firebase Functions deployment and artifact retention](https://firebase.google.com/docs/functions/manage-functions)

## Environment settings

| Environment variable | Use |
| --- | --- |
| `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_APP_ID` | Override the project's Web App when deploying to a different Firebase project. |
| `NESTMATE_APP_URL`, `FIREBASE_STORAGE_CORS_ORIGINS` | Primary HTTPS app origin and optional comma-separated additional HTTPS origins. |
| `NESTMATE_ACCOUNT_DELETION_ENABLED` | Enables the deletion callable and worker in managed releases. Use disposable accounts in staging before promoting the release. Set to `false` to pause new deletion requests and workers. |
| `VITE_ACCOUNT_EXPORT_ENABLED`, `VITE_BROADCASTS_ENABLED` | Enables the export and broadcast controls in managed release bundles. Set to `false` to hide the respective control in a subsequent build. |
| `VITE_FIREBASE_APP_CHECK_SITE_KEY`, `VITE_FIREBASE_APP_CHECK_PROVIDER` | Public reCAPTCHA site key registered to this Firebase Web App and its authorized domains. Managed releases default to `enterprise`. Set provider to `v3` for an existing v3 registration. |
| `NESTMATE_ENFORCE_APP_CHECK` | Enables callable App Check enforcement after browsers successfully obtain tokens. Enable Firestore and Storage enforcement separately in the Firebase console after observing their client metrics. [App Check rollout](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider) |
| `NESTMATE_RESEND_ENABLED`, `NESTMATE_EMAIL_FROM` | Enables the Resend adapter with a verified sender. Load `RESEND_API_KEY` into Secret Manager using `firebase functions:secrets:set RESEND_API_KEY --project <project-id>` before deploying. |
| `NESTMATE_EMAIL_WEBHOOK_URL`, `NESTMATE_EMAIL_WEBHOOK_SECRET_ENABLED` | Alternative mail relay. Set `NESTMATE_EMAIL_WEBHOOK_SECRET` in Secret Manager when the relay authenticates requests. The relay should deduplicate the `Idempotency-Key` header. |
| `NESTMATE_MAIL_COLLECTION_ENABLED` | Alternative mail outbox. Enable when the Firestore Trigger Email extension is connected to a working SMTP provider. |
| `VITE_SENTRY_DSN` | Enables release-tagged browser error reports with application asset filenames and line numbers. Reports exclude error messages, request bodies, URLs with query strings, and user fields. |

### Staging acceptance

1. Use disposable, verified staging accounts for a member, a host, and a moderator. Verify notification links, support updates, separate applicant selection and bed allocation, and the exact number of beds available after a move-out.
2. Download an account export from the hosted browser and verify the cloud job and cleanup schedule. Queue a broadcast to a staging audience and verify delivery and opt-out. Confirm that deletion removes the disposable account and owned files and retains anonymized peer history.
3. Deliver a notification email to a controlled verified address and verify opt-out, deep links, and retry deduplication. Test an App Check token in the hosted app, then verify rejection without a token after enabling callable enforcement.
4. Verify Firestore composite indexes are ready and confirm browser Storage access from each configured origin. Verify each Cloud Functions trigger, the Scheduler job, and the public smoke checks in the release workflow.

### Operations and rollback

The release owner verifies staging, reads the aggregate [legacy inventory](../../scripts/audit-firebase-legacy.cjs), and signs off on the exact commit. Run `node scripts/audit-firebase-legacy.cjs <project-id> [default-bucket]` with Firebase CLI 15.15.0 and a Firebase login that can read the project. The report contains collection counts, field presence, backup and artifact cleanup counts, and optional Storage inventory by path prefix. It excludes record values and identifiers. Review unexpected projection fields, missing listing ownership or approval, PG inventory without capacity, and legacy connection/application provenance before any data changes. Reconcile only records with a verified source. Keep legacy PG listings visible with unknown capacity until the host supplies verified inventory and the revision passes review.

The operations owner monitors `marketplace_operation` events in Cloud Logging and browser error volume in Sentry. Route errors with `severity>=ERROR AND jsonPayload.message="marketplace_operation"` to the project's existing incident notification channel. Monitor deletion, export, broadcast, and notification email failures alongside Hosting availability. Confirm a test alert reaches the on-call owner before launch. [Cloud Logging alerts](https://cloud.google.com/logging/docs/alerting/log-based-alerts)

The data owner verifies a scheduled Firestore backup and a recovery copy for the configured Storage bucket, records retention and restore objectives, and rehearses restoration against an isolated project. Use a restored copy to compare aggregate counts and check that private data remains protected. Roll back the web and Functions revisions to the prior accepted commit while preserving current private-source access restrictions and database compatibility. [Firestore backup and restore](https://docs.cloud.google.com/firestore/native/docs/backups)

## Historical release checklist

Local verification is not deployment authorization. Production migrations, live inventory and deployment require separately reviewed scope.

1. Run frontend type/lint/source/build, Functions checks, independent-user workflow/browser acceptance and Firestore/Storage negative-access suites. Use the commands in the [testing guide](../testing/README.md).
2. Resolve or explicitly defer the remaining work in [acceptance status](../workflow-correction/ACCEPTANCE_STATUS.md). Keep unavailable controls honest and gated.
3. Stage trusted endpoints/shared modules, indexes, readers and invalidation/job triggers in a compatible order before restrictive production rules. Old-client support must not reopen private source reads.
4. Verify independent principals, real configured buckets/CORS, background/scheduled delivery, retries, telemetry and rollback behavior in staging. Local loopback dispatchers do not establish deployed event delivery.
5. Review any legacy migration separately with read-only inventory, reconciliation, backup and rollback. Do not migrate on login or invent new consent/allowance/publication policy.
6. Confirm accountable release/monitoring ownership and the actual remote CI result. A rollback must retain the privacy boundary.

Hosting CI calls `.github/workflows/rules-tests.yml`; inspect the workflow for the current gates. No production deployment, deletion activation or data reset is part of repository cleanup.

## Discovery endpoint repair - 8 November 2026

The current client calls `readDiscovery` and `getInteractionContext` in `us-central1`. An unauthenticated OPTIONS request with origin `http://localhost:3000` returned HTTP 404 for both configured project URLs on 8 November 2026. Those missing responses have no CORS headers, so the browser reports CORS/internal errors. This is not evidence that Firestore records were deleted. A region/project mismatch or absent deployment must be resolved before live discovery can work.

The existing callable source passes Functions syntax/shared-module checks and seven focused gateway/privacy tests. The user subsequently approved this exact deployment scope:

```powershell
cd app
firebase deploy --only "functions:readDiscovery,functions:getInteractionContext" --project nestmate-eb562
```

This scope updates the two discovery/context endpoints. Do not include rules, storage, hosting, other jobs or data migrations in this repair. Function inventory could not be listed through the current CLI session, so project access and deployment prerequisites still need confirmation during the approved operation. After deployment, verify OPTIONS responses include the localhost CORS origin and verify actual landing/Rooms/Roommates reads. Do not restore broad raw-profile/listing reads as a workaround.

Repair outcome: both functions deployed and are reachable. OPTIONS now returns 204 with `Access-Control-Allow-Origin: http://localhost:3000`; anonymous places returns HTTP 200 with listing data; anonymous member/context reads return 401. Firebase CLI returned exit 1 solely because regional artifact cleanup policy setup was not completed, after reporting successful function deployment. That separate maintenance policy was left unchanged. See [live deployment evidence](../maintenance/discovery-deployment-2026-11-08.json). Reload the local application to retry requests.
