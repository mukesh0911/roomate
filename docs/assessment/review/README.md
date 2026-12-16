# NestMate · Phase 17 architecture review

**Decision requested · 16 December 2026**

Branch `feat/nestmate-architecture-audit` · Assessment baseline `b37b860` · Product code unchanged

A room and a person are different search results. A member can privately look for housing, offer a room and seek a co-renter at the same time. A request grants contact for a particular purpose. Applying, accepting communication, selecting an applicant and recording a move-in must remain separate actions.

[What each section does](CONTRACTS.md) · [Current architecture](../ARCHITECTURE.md) · [Gap register](../DECISIONS.md) · [Scoring evidence](MATCHING.md) · [Screenshot review and timings](UX.md) · [Historical feature audit](historical.tsv)

## Decisions for approval

| Decision | Recommended target | Tradeoff |
|---|---|---|
| M1 • High match | Replace the automatic 70% rule with the explicit “Fits my requirements” filter. Keep Best match as an ordering choice. Retain numeric filtering only as an explicit user selection over valid scores. | Fewer unexplained badges. People can still browse eligible unscored rooms and profiles. |
| M2 • Compatibility | Use a single authoritative result for each exact pair or seeker/listing revision. Use current factor weights provisionally for comparison. Apply missing-evidence and explicit conflict rules first. | A smoke-free conflict scored 96 and missing pet ownership reached 100. Raising the threshold cannot substitute for validation. Weights have no outcome calibration. |
| C1 • Permission model | Use context-specific grants, one pair thread, and transactionally counted monthly recipient markers. Archive undecided inquiries when a place closes. Preserve known accepted follow-up. For an unprovable legacy subject preserve history and require fresh consent to send. | Safe legacy reads without automatic escalation. Some members will need a new introduction. |
| D1 • Consistency | Adopt the data and state contracts in [CONTRACTS](CONTRACTS.md), including explicit consent evidence, revision-aware invalidation and confirmed writes before success. | Additional pending, retry and reconfirmation states protect private profiles and unsaved edits. |
| U1 • Interface | Adopt the [mobile wireframes](UX.md) and consolidate prompts. Give messages a visible subject. Require confirmed party roles and actual terms before agreement preview. Keep the existing desktop visual identity. | Removes ambiguous controls while preserving working entry points. |

Previously approved multiple intent, opt-in, historical confirmation, follow-up, five-recipient allowance, transition accounting and mandatory evidence rules carry forward. These do not need another vote. Approval here would authorize local corrective implementation against the contracts. It would not authorize deployment, a production migration, changed billing, a Firebase project switch or a merge to main.

## Findings that change the architecture

- **Visibility.** Eight of 48 false or missing visibility cases exposed a linked resident. Listing operations can set visibility without confirmation. Require provenance in the write path and consistent visibility decisions on every read.
- **Consent.** Requests for a second room reused the first room's ID even after acceptance. Ensure the scope is checked before reuse.
- **Scoring.** A seeker saw 45% and the host saw 65% for the same introduction. The controlled null-input case independently reproduced null becoming 45. Both sides need the same comparison revision. A stale numerical value is not a safe substitute.
- **Persistence.** A deliberately failed save discarded a member's draft after announcing success. A denied reactivation also displayed success. The UI must distinguish pending, acknowledged and rejected writes.
- **Follow-up.** Visit and agreement tools exist in the live thread surface. With an unresolved role, the host screen placed the applicant in the host field. Never infer the parties or invent monetary terms.

## Deliverable index

| Phase 17 items | Artifacts and limits |
|---|---|
| D01–04 · Existing system, inventory, database and gaps | [Inventory index](../README.md), [AS-IS](../ARCHITECTURE.md), [17 issues](../DECISIONS.md). Source declarations and runtime samples have different confidence. |
| D05–10 · Product, decisions, domain, capabilities, permissions | [Product research and policy authority](../DECISIONS.md), [record owners](../ARCHITECTURE.md), [intent and permission rules](CONTRACTS.md). |
| D11–15 · Journeys, decisions, states and dependencies | [Transition diagram and journey checks](CONTRACTS.md), [visibility matrix](../visibility.csv), [current 40 workflows](../workflows.tsv). |
| D16–18 · Fit, synchronization, infrastructure | [42 fit cases](fit.json), [threshold analysis](MATCHING.md), [write contracts](CONTRACTS.md), [operations](../operations.tsv), [environment keys](../environment.tsv) and [rule declarations](../rules.tsv). |
| D19–21 · Screen specifications, interaction design and visual changes | [Screen contracts](../ARCHITECTURE.md), [controls](../controls.json), [wireframes and 143 screenshot samples](UX.md). Includes failed steps and recovery captures. |
| D22–26 · Target, gap analysis, traceability, delivery dependencies and acceptance | [Target contracts](CONTRACTS.md), [trace matrix](trace.tsv), [historical evidence](historical.tsv), [approved dependency order and open gaps](../DECISIONS.md), [unit cases](../unit.tsv). |

## What is verified and what remains open

All 43 historical rows without a direct C-series workflow have an individual assessment and a remaining verification condition. Seven have a verified path, write or desktop behavior. Eleven have observed states, eight have partial evidence, seven are source-only, eight have legacy status, one has a replacement and one needs an external provider. This classification does not claim complete behavioral coverage. No historical feature was silently deleted.

The separate review captures cover all 34 baseline route/query entries at mobile and desktop widths plus conditional states. Individual screenshots cannot establish complete journey or accessibility acceptance. Missing cases include full verification upload and resubmission, all multi-applicant races, actual external email, Google and push callbacks, every nested dialog and real-device assistive technology. Hosted staging is blocked by the single-project lock in [repository rules](../../../app/AGENTS.md). Beta, UAT and production remain unqualified.

After approval, preserve the baseline and add failing target cases before correcting shared rules. Resolve privacy and intent before projections, acknowledged saves before ranking, permissions and allowance before messaging, and availability before application and occupancy presentation. Follow the existing Version 2.0 waves, verifying affected journeys and recording reversible commits. Any live operation remains outside this approval.

## Reproduce the new evidence

Use the repository root, the local tools in the [assessment prerequisites](../README.md) and fresh serial emulator runs. Only the isolated workflow project and loopback services are used. The probes write local evidence. Preserve the historical run before regenerating it. An exit code of zero from the harness alone does not indicate business acceptance. Inspect errors, unconfirmed operations, samples and observed outcomes.

```powershell
node tests/integration/fit-review.cjs
foreach ($mode in 'baseline','follow-up','recovery','edges') {
  $flag = if ($mode -eq 'baseline') { '' } else { " --$mode" }
  firebase.cmd emulators:exec --config app/firebase.workflow.json --only auth,firestore,storage --project demo-nestmate-workflows "node scripts/test-workflow-browser-only.cjs --surface-only --phase17$flag"
  if ($LASTEXITCODE) { throw "Emulator run failed for $mode" }
  if ($mode -eq 'baseline') { & ./tests/integration/review-sheets.ps1 } else { & ./tests/integration/review-sheets.ps1 $mode }
}
node docs/assessment/review/verify.cjs
node docs/assessment/check.cjs --gate
```

The original acceptance gate deliberately stays red while baseline business failures and unmapped direct workflows remain. The review verifier checks reference consistency only. Later fixes require fresh target tests, never removal of historical observations to obtain a green dashboard.
