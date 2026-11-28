# Synthetic launch validation

`node scripts/benchmark-nestmate.cjs --project=nestmate-staging-20261126` is a no-write dry run. The runner refuses production, reserves the `load_v2_` namespace, uses only synthetic `.invalid` accounts and exposes no tokens or personal answers in its measurement artifact. No cleanup/deletion command is included.

After staging Auth/Functions/indexes/Storage and credentials are ready, set `NESTMATE_LOAD_APPROVED_PROJECT=nestmate-staging-20261126`, provide that project's web API key in `FIREBASE_WEB_API_KEY`, and use `--seed` to create 10,000 Auth/source accounts and 5,000 active source/projection listing fixtures. Reruns use deterministic synthetic IDs; do not reseed while a measurement is running. Review the seed manifest/counts before `--run`.

`--run` exchanges custom tokens through actual Auth, then sends HTTP callable requests as 100 independent authenticated members. It records the first discovery call separately, warm discovery/preference mutation p50/p95, errors and measurement scope. Targets: discovery p95 ≤2,000ms, the measured preference command p95 ≤1,500ms and unexpected errors <1%. All other core mutation types remain separate performance gates. App Check enforcement requires a staging-approved test token in `FIREBASE_APPCHECK_TOKEN`; the runner does not bypass attestation.

A demo project can be used only with loopback Auth/Firestore emulators and an isolated callable dispatcher. Emulator numbers must be labelled local and cannot pass cloud cold-start/index/capacity gates.

Only the dry run has been executed so far. No performance target has passed from this tooling. Representative mobile LCP ≤2.5s, CLS ≤0.1, physical devices, OAuth/email and deployed worker/scheduler measurements remain required.
