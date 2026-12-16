# NestMate assessment • 16 December 2026

**Architecture review is open.** Application baseline `3cf6d82`. Tests and inventory only. The source under app, protected deployment configuration and live data are unchanged.

## Start here

1. [How NestMate works](ARCHITECTURE.md) maps runtime ownership, screen behavior and data flow.
2. [Five gaps and proposed corrections](DECISIONS.md) separates approved requirements, evidence and policy questions.
3. [Feature crosswalk](features.tsv) links historical features to [workflow checks](workflows.tsv). An entry indicates related evidence only.
4. [Visibility cases](visibility.csv) and [request and scoring observations](observations.json) describe locally reproduced behavior.
5. [Remaining feature review](reconciliation.tsv) documents source, browser or [unit evidence](unit.tsv) and open acceptance checks for all 43 rows without a directly mapped workflow. Unit IDs are local to this frozen run.

### Why the passing tests are insufficient

| Action | Observed result | Release implication |
|---|---|---|
| Hide a resident host or omit visibility | The profile still appears in eight of the 48 false or missing cases. Each involved have_room and a linked active resident listing. | Publishing a room must not silently opt someone into personal discovery. |
| Contact one host about A and B | Only A persists. Asking about B after accepting A returns accepted with A's ID. | A shared thread cannot prove B has permission. |
| Compare incomplete inputs | Shared engine produces 53 for a room without budget and 58 for people without lifestyle evidence. | Decide mandatory factors and test actual display paths before changing scoring. |
| Save ordinary profile edits | Source announces success before persistence and restores old values on failure. | Reproduce failed and partial writes before changing recovery behavior. |

The visibility matrix varies all eight intent combinations, three states of listing A and three visibility states. B remains an active nonresident listing. The viewer is one signed-in, onboarded seeker. These are observations of the real gateway against an isolated Firestore emulator. They do not measure exposure among real accounts. The probe calls service handlers directly. It does not establish callable transport behavior or a permission leak in production.

## Execution evidence

| Check | Fresh result |
|---|---|
| TypeScript, ESLint, Vite, Functions syntax and generated shared files | Passed. Vendor Firebase bundle 553.54 kB minified, 166.69 kB gzip. The size warning needs measurement before changing bundling. |
| Frontend unit tests | 679 passed |
| Functions Node tests | 63 passed, including one policy conflict documented in G01 |
| Firestore and Storage rules | 70 and 16 passed |
| Two additional local security suites | 38 passed |
| [Workflow run](workflow-run.json) | 21 backend and 19 Chromium checks passed with no reported page errors. This run preceded the optional surface inventory harness change. |
| [Viewport observations](surfaces.tsv) | 34 requested view states × 7 widths. No document-level horizontal overflow. [Control labels](controls.json) at 390 and 1440 px. |
| Evidence integrity | Structural check passes. The business review check intentionally returns nonzero. |

The route samples use one authenticated member, Chromium, height 900 and loopback-only network access. They capture visible DOM declarations at a point in time. They include the ordinary member's 403 view on /admin, redirects and the unmatched path. These samples cannot prove interaction success, inside-card clipping, physical touch usability, modal behavior, real provider authentication or staff acceptance. External fonts and assets may be unavailable.

### Inventory and confidence limits

[Files](files.tsv), [routes](routes.tsv), [JSX](jsx.tsv), [Explore HTML](html.tsv), [data attributes](bindings.tsv), [imports](imports.tsv), [named functions](functions.tsv), [backend exports](exports.tsv), [operations](operations.tsv), [rules](rules.tsv), [environment keys](environment.tsv) and [test declarations](tests.tsv) are source indexes. Line numbers refer to the current checkout. HTML scanning uses string patterns and nearest preceding function names. Dynamic markup, aliases and shared handlers require manual confirmation. Rule entries are declaration starts, not complete authorization conditions. Test declarations include suites and dynamic definitions, so their count is not a test total.

The November catalogue has 81 rows. Four old paths are absent, 75 feature rows reference files with different byte hashes and two have matching hashes. File hashes can differ due to line endings. The current workflow crosswalk associates 38 features with relevant checks. The other 43 need corroboration from additional suites or new scenarios. They are not automatically missing features or untested code. The separate new-landing folder is untracked reference material. The active landing entry is in app/src.

## Reproduce

Run from the repository root with installed dependencies, Java 21, Node 22, Firebase CLI and Chromium. Use fresh demo emulators serially. The existing workflow runner rewrites its own result files. Preserve previous results before rerunning. The inventory commands regenerate local assessment artifacts.

```powershell
npm.cmd --prefix app run check
npm.cmd --prefix app run lint
npm.cmd --prefix app test -- src --maxWorkers=1
npm.cmd --prefix app run build
npm.cmd --prefix app/functions run check
node --test (Get-ChildItem app/functions/*.node-test.cjs).FullName
node scripts/run-workflow-emulators.cjs
node scripts/run-workflow-emulators.cjs --regressions
firebase.cmd emulators:exec --config app/firebase.workflow.json --only firestore --project demo-nestmate-audit "node tests/integration/architecture-observations.cjs"
firebase.cmd emulators:exec --config app/firebase.workflow.json --only auth,firestore,storage --project demo-nestmate-workflows "node scripts/test-workflow-browser-only.cjs --surface-only"
node docs/assessment/inventory.cjs
node docs/assessment/trace.cjs
node docs/assessment/check.cjs
node docs/assessment/check.cjs --gate
```

The trace command reads the frozen workflow-run.json. Replace it only with a reviewed fresh run. Run the additional suites in a separate shell from app.

```powershell
$env:RUN_PRODUCTION_READINESS_RULES='1'
$env:RUN_SECURITY_ATTACK_TESTS='1'
firebase.cmd emulators:exec --config firebase.e2e.json --only firestore,storage --project demo-nestmate "node node_modules/vitest/vitest.mjs run productionReadiness.security.test.ts security.attacks.test.ts --maxWorkers=1"
```

## What remains before sign-off

- Validate the 43 unmapped historical feature rows, conditional controls, administrative screens and legacy behavior. Finish the end-to-end requirement links, detailed screen specifications and visual wireframes.
- Resolve historical consent provenance, Team Up intent while hidden, inactive-listing communication, score prerequisites and monthly allowance reconciliation. Confirm these decisions before changing the underlying model.
- Complete the approved corrections in dependency order. Add target assertions alongside characterization evidence and repeat dependent workflows after each change.
- Measure performance and mobile interactions, complete hosted provider, storage and trigger validation, UAT and release planning. Local workflows use an HTTP callable host and local job dispatcher.
- Development checks passed. Emulator business acceptance remains open. Hosted staging is blocked by the project lock. Beta and production are unqualified. The local evidence checker does not authorize release.
