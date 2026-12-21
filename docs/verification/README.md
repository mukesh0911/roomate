# NestMate implementation and release evidence

**Latest update** · [18 December qualification and outstanding release gates](dec18/README.md) · [User acceptance checklist](UAT.md). The results below preserve the 17 December checkpoint.

Phase 17 and the five corrections were approved by the product owner. This log supersedes the implementation status of the [frozen assessment](../assessment/DECISIONS.md). All evidence here concerns synthetic accounts in isolated local services. No production migration, project switch, push, merge or deployment is part of this work.

## Local qualification · 17 December 2026

Implementation commits `8cbee61` and `78ded6b` on `feat/nestmate-architecture-audit` address the register below. Type checks, lint and the production build passed. Vite warned that some minified chunks exceed 500 kB. Production release remains on hold.

| Evidence | Scope |
|---|---|
| [Frontend and rules](tests.json) | 684 frontend tests, 71 Firestore tests and 16 Storage tests passed. The release bundle check excludes both demo sign-in labels and the unconditional guest promise. |
| [Backend and security](backend.txt) | 65 Node tests and 38 emulator security tests passed. Some scenarios exercise related rules. Counts are per suite. |
| [Integrated workflows](integrated.json) | 40 passing results with source fingerprints, including two-sided messaging, applications, account export and deletion. |
| [Mobile](mobile-2.jpg) and [desktop](desktop-2.jpg) | 34 routes at both 390 and 1440 pixels. 151 captures across four runs including dialogs, drafts, [identity review](edges-mobile-0.jpg), restrictions and staff tools. |

The baseline was recaptured after the tab layout fix. The three supplementary trials predate that CSS change. The guest banner in the baseline predates the final wording correction, which is checked in the build. No sampled page had horizontal overflow or a selected tab outside the viewport. The small-target heuristic flagged at least one element on each mobile sample. It includes inline links and visually hidden elements with layout boxes. Target spacing, input alternatives and effective hit areas still require device review. These captures establish neither complete accessibility nor exhaustive screen coverage.

## Product behavior

| Where | What a member can do | What changes elsewhere |
|---|---|---|
| Explore | Browse published, available accommodation. Use the active category and filters to narrow the results. Guests can browse places. Personal discovery needs sign-in. | A filter changes a view. It does not update the member's budget or housing goals. |
| Rooms and PG | Inspect a place and its availability, save it, request contact with the publisher or apply with screening answers. An owner manages their own place. | Publishing a place does not opt anyone into personal discovery. The listing can remain public when the owner hides their profile. A full PG cannot accept new inquiries. |
| Roommates | Signed-in members can discover other opted-in members who have Team Up active or offer a room in an eligible active home they live in. A search-only goal or a nonresident rental alone does not qualify. | A historical true flag alone is insufficient. Confirm visibility in Account → Settings → Privacy. Hidden profiles can still supply minimal identity in existing interactions. |
| Team Up | Express a goal of searching together. A member can also search for a room and offer one. | Hiding preserves the goal and answers. A personal invitation cannot unlock a separate property request. |
| Room match | View an evidence-based percentage when there is enough information. Inspect the reasons. Use **Fits my requirements** to remove incomplete or conflicting candidates. | A score never authorizes contact. An unscored place can remain in ordinary results. Changing an answer or listing invalidates dependent comparisons. |
| My Listings | Edit, submit for review, manage availability and review applications. | A pause or resume succeeds only after confirmation. Approval is required for reactivation. Selection and actual PG move-in are distinct. |
| Connections | Accept, decline or withdraw a request for one subject. | Repeated requests for the same open subject reuse it. Different subjects require separate consent. Five distinct outbound recipients are counted per UTC month. Previously used units remain charged. |
| Messages | Continue an accepted conversation, including follow-up after a place closes. | Shared history does not authorize a new subject. Blocking, revocation and account restrictions take priority. A listing inquiry is distinct from an application. |
| Account and staff | Save a draft, change preferences and visibility, submit verification, or review authorized queues. | Failed saves keep editable input. The staff market ratio uses active supply. Zero supply is displayed separately. |

## Matching interpretation

Room factors retain weights of 25 for budget, 20 for location, 20 for eligibility, 20 for household and 15 for type and occupancy. For an explicitly nonresident listing the household component is excluded and the remaining 80 points are normalized. Household restrictions still apply. Team Up compares city and area (25), budgets (25), lifestyle (30), room type (10) and occupancy (10). The weights are scoring parameters, not measured probabilities of a successful tenancy.

Five comparable habits are required for Team Up and live-in households. Missing mandatory evidence yields no percentage. A known conflict can have a valid numeric score and still fail the requirements filter. The [42 cases](fit.json) demonstrate why 70% was unreliable. Seven unsuitable examples would still pass that numeric cutoff. The inbox's optional 85% view is a separate control.

## Local evidence by finding

| Findings | Local implementation and checks |
|---|---|
| G01, G05 | Server-confirmed consent, no automatic listing opt-in, independent goals. [Visibility matrix](visibility.csv), [legacy and explicit controls](observations.json), privacy rules and onboarding tests. |
| G02 | Subject-specific requests and decisions, monthly recipient accounting, closure and pending acceptance checks. [Two-listing exercise](observations.json) and integrated request tests. |
| G03, G06–G08 | Mandatory factors, nullable score adapters, removal of the 34 exception and percentage cutoff. [Scenario output](fit.json), canonical compatibility tests and two-sided inquiry checks. |
| G04 | Confirm saves after the write. [Recovery](recovery.json) and [draft retention](requests.json) record an interrupted request. |
| G09 | Use declared bounds in comparison and profile views. Keep filters, listing rent and saved budget separate. |
| G10 | Acknowledge listing status before success. The owner exercise checks missing approval, then uses a locally approved fixture to verify resume. |
| G11, G14 | Invalidate listing and inquiry scores by revision, release pending keys on failure, prefer the bulk applicant response. Retry and inquiry invalidation tests cover the two paths. |
| G12 | A pending contact is labeled a listing inquiry. The integrated application exercise separately checks persistence of screening answers. |
| G13, G15 | Contextual copy, fewer simultaneous prompts, current tab visibility, card wrapping, mobile focus and touch targets, one moderator reports destination. [Mobile samples](browser.json) and [additional states](follow-up.json). |
| G16 | Active supply only. No ratio for zero listings. [Staff screens](follow-up.json) document the local sample. |
| G17 | Leave uncertain parties and missing terms blank. Preserve a zero deposit and require explicit confirmation before preview, copy or print. [Thread and staff exercises](edges.json). |

The [assessment feature crosswalk](../assessment/features.tsv) and [43 historical rows](../assessment/review/historical.tsv) distinguish source-only, replaced and legacy behavior. A passing route capture or unit test does not establish every conditional interaction. The assessment's original failing observations are intentionally preserved.

## Reading the measurements

| Action | UI observation (ms) | Confirmation (ms) |
|---|---:|---:|
| Connect | 409 | 550 |
| Accept | 285 | 417 |
| Message | 122 | 123 |
| Send | 220 | 790 |
| Recipient delivery, separate trial | 105 | 1065 |
| Save profile | 633 | 353 |
| Preferences | 149 | 286 |
| Apply | 1079 | 686 |
| Pause | 662 | 507 |
| Resume | 1190 | 645 |

The slowest UI confirmations were Resume and Apply. Delivery exceeded a second in the second browser. Each row is one sample. Polling the emulator every 100 ms and browser scheduling add observation delay. Connect has no first-frame observation. A blank network list does not establish zero requests. Score reads now use the affected inquiry or application revision, so message timestamps alone no longer invalidate a score. Heavy trigger fan-out and latency under concurrency remain unqualified.

[Browser actions](browser.json), [delivery](recovery.json), [availability](follow-up.json) and [first DOM frames](latency.json) are separate local samples. Feedback is Playwright's observation of the UI. Confirmation is the database observation, recipient display or composer readiness for that action. The observers run concurrently and either may complete first. A DOM mutation can be incidental. Network traces include only responses observed inside each sampling window. These are not hosted percentiles or evidence of guaranteed speedups.

## Release decision

Hosted staging is blocked by the [single-project lock](../../app/AGENTS.md) and unavailable authorization for a hosted release. Beta and production remain unqualified. Hosted provider callbacks, actual email and push delivery, real-device keyboard and assistive-technology checks, representative network and load measurements, deployed trigger behavior and product-owner UAT remain outstanding. No local test grants authority to modify production data or deploy.

Verify the captured evidence with `node docs/verification/verify.cjs`. For a fresh local run use `./docs/verification/replay.ps1` from the repository root in PowerShell with the existing dependencies, Firebase CLI, Java and Chromium installed. This wrapper collects the commands used individually for qualification. It refreshes the JSON, CSV and contact sheets, runs browser modes sequentially, and restores the three historical reports. Text summaries and timings above describe this run only. Screenshots use the temporary directory `nestmate-qualification`. The browser harness requires loopback Auth, Firestore, Storage and callable endpoints. Never substitute a hosted project.
