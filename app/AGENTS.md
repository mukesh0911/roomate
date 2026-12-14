# Project Rules & Deployment Guardrails (NestMate)

## 1. Firebase & CI/CD Lock (STRICT — DO NOT MODIFY)
- **Single Active Firebase Project:** Always use `nestmate-eb562` (Web App ID: `1:647447840013:web:7b3952e07060ab3f5d5c44`).
- **No Staging Projects:** Never create, reference, or switch to `nestmate-staging-20261126` or any other staging Firebase project.
- **Protected Infrastructure Files:** Do NOT edit, rename, or delete:
  - `.github/workflows/*` (including `deploy-beta.yml`)
  - `app/.firebaserc`
  - `app/firebase.json`
  - `app/.env`
- **Protected GitHub Settings:** Never modify GitHub Environments, Repository/Environment Secrets (`FIREBASE_RELEASE_SERVICE_ACCOUNT`), or branch protection rules via CLI or API.

## 2. Git & Branching Workflow
- Never commit or push directly to `main`.
- Always work on a feature or fix sub-branch (e.g., `feat/*` or `fix/*`).
- Never merge Pull Requests into `main` unless explicitly instructed by the user.

## 3. Codebase Scope
- Keep all feature implementations and bug fixes strictly inside `app/src/` and `app/functions/`, unless explicitly asked to update Firestore/Storage rules or tests.
- Before finishing a task, verify the app builds cleanly without changing deployment configurations.