# Security Audit

> Audit checkpoint — generated 2026-11-25T16:48:02.561400+00:00.
> HEAD `3a50e3e69ac22d37899be7e8266c488ab89aa3eb` plus the preserved working tree; application/Functions/rules fingerprint `48e65de97b59225c4d8d98f57f2e0fa6d4105364027eef2aa9ae4c9b4c064541`.
> Implementation was approved by the user on 2026-11-26. This document retains the audit-time snapshot; see [completed fixes](18-completed-fixes.md), [remaining work](19-remaining-issues.md) and the [current readiness report](20-readiness-report.md) for remediation status.

## Actual principal probes

The loaded local demo rules were exercised with synthetic member/admin/anonymous principals. Probe-owned source/object fixtures were cleaned up. Production rules/IAM/data were not modified or certified.

| Probe | Actual outcome | Interpretation |
|---|---|---|
| SEC-private-peer | DENIED | permission-denied |
| SEC-trust | DENIED | permission-denied |
| SEC-preferences | ALLOWED | Own invalid enum, numeric habit and malformed search preferences persisted |
| SEC-listing-object | ALLOWED | Non-owner created a public object under another listing prefix using own metadata |
| SEC-admin-publication | ALLOWED | Admin browser wrote publication approval without listingRevisions/audit command |
| SEC-anonymous-support | ALLOWED | Unauthenticated ticket created without server timestamp or per-user rate gate |

The ALLOWED outcomes above are intentionally reproduced audit findings, not passing security assertions. Existing rules-suite passes prove only their included scenarios; the new probes expand coverage beyond those suites.

## Open security/privacy work

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| [NM-001](01-codebase-audit.md#nm-001) | High | Non-owner listing-object creation trusts client metadata | Reproduced: security-probes SEC-listing-object |
| [NM-002](01-codebase-audit.md#nm-002) | High | Preference writes accept malformed data that canonical readers assume is typed | Reproduced: security-probes SEC-preferences |
| [NM-003](01-codebase-audit.md#nm-003) | High | Administrator browser can bypass publication review provenance | Reproduced: security-probes SEC-admin-publication |
| [NM-033](01-codebase-audit.md#nm-033) | High | Abuse protection is incomplete at exposed write/read boundaries | Reproduced: SEC-anonymous-support; callable-source inspection |
| [NM-034](01-codebase-audit.md#nm-034) | Medium | Staged uploads have no demonstrated orphan lifecycle | Verified source |

## Preserved controls

- Peer private source reads and self-verification writes deny in fresh probes. V2 discovery DTOs use allowlists, and private identity/chat bytes use authenticated paths rather than newly minted public bearer links.
- Staff registry derives from verified token email and trusted records; user role does not grant staff access. Content/support and identity/staff administration have distinct command checks.
- Pair request quota/duplicate locks are trusted; conversation writes check current consent and block/revocation. New preferences must receive equally authoritative validation.
- React text rendering replaces the former imperative renderer for active screens. Dormant HTML helpers require separate reachability review; their mere presence is not an active XSS exploit.

## Remaining verification boundaries

Review deployed rules/indexes/IAM, service account scope, actual App Check/rate configuration, bucket CORS/lifecycle, historical identity/chat bearer tokens, backup/restore and retention decisions. Do not infer exposure or cleanup success from source alone. Retention/token cleanup needs reviewed inventory and recovery; never blanket-delete legacy data.

Add negative tests for owner/member/guest/admin/moderator/blocked/restricted/stale-session principals across every command and Storage path. Validate enums, lengths, allowed keys, ownership, document references, retry identifiers and timestamp/state provenance server-side. Logs contain operation, duration, counts and error codes only; no raw contacts, private answers, identity bytes, tokens or payloads.

## High-volume identity boundary: avoid a historical-limit assumption

NM-029 is an exposed workflow guard/fallback gap, not a demonstrated 501-write runtime failure. The source refuses 498+ listings and offers no matching server-review path. Provider documentation differs by layer: [Cloud Firestore release notes](https://docs.cloud.google.com/firestore/docs/release-notes#March_29_2023) describe removal of the old service write-count limit, while the [JavaScript transaction API reference](https://firebase.google.com/docs/reference/js/firestore#runtransaction) still documents a client transaction bound. Validate the installed SDK, request size, time, rules access and real staging behavior; do not infer a service-wide failure from the number alone. This audit did not execute the 497/498-listing transaction remotely.
