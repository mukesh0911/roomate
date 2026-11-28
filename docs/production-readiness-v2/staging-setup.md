# Isolated staging setup

Project: `nestmate-staging-20261126`. Web app: `1:446422834032:web:c6b9a3c22afb9ddf258db5`. Default Firestore: `asia-south1`, Standard edition. Created using the existing authenticated Firebase CLI; no production records were copied. Firestore and Identity Toolkit APIs were enabled. The SDK's declared Storage bucket name is not evidence that a bucket has been provisioned.

The user said they will enable Blaze. Last observed billing state: disabled. Never treat that intention as confirmation. Recheck Cloud Billing before deployment. [Firebase requires Blaze for deployed Functions](https://firebase.google.com/docs/functions/get-started).

On 2026-11-26 the explicit staging Firestore rules deployment succeeded. A read-only inspection confirmed the released rule content matches the local file after newline normalization. All 32 expected composite indexes were created and reached `READY`. The combined deployment failed when enabling `operationLimits.expiresAt` TTL with an explicit billing-disabled 403; TTL is not enabled. This partial foundation does not establish Auth, Functions, Storage or deployed user acceptance. No production rules or user records were changed.

Run `npm run staging:inspect` to refresh the sanitized metadata receipt at `.artifacts/production-readiness-v2/staging-foundation.json`. It uses the installed Firebase CLI login, is pinned to this staging project, reads only billing/rules/index/Auth configuration metadata and never reads or writes account/listing/chat records. Metadata-read permissions are required; unavailable metadata remains unverified.

Auth configuration GET returned `CONFIGURATION_NOT_FOUND`. Initialize Firebase Auth for this project, enable email/password, add only staging/localhost authorized domains, and configure staging Google OAuth credentials/consent. Verify actual sign-in, cancellation, expired-session recovery and password-email delivery. The local test dispatcher is not evidence for these gates.

`app/.env.staging.local` contains this project's public web configuration and is ignored by Git. `npm --prefix app run dev:staging` selects it. Cloud service-account credentials must remain in environment-specific CI secrets/temporary runner storage. Configure separate GitHub `staging` and protected `production` environments; never reuse a production service account for staging.

After backend review and local gates pass, deploy only the explicit staging project: compatible Functions, restrictive Firestore/Storage rules and indexes, followed by the staging build/Hosting. The workflow's staging bootstrap does not require a readiness marker. Wait for indexes to finish; execute actual callable and independent-user acceptance, jobs/schedulers, Storage denial/retry and rollback rehearsals. Only reviewed deployed evidence may establish a readiness marker. `staging-smoke.cjs` checks unauthenticated routing/guards only and never marks readiness.

Production promotion still requires a distinct evidence/package review. No production deployment has been performed in this remediation session.
