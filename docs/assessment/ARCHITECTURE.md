# How NestMate fits together

This is a map of the current branch. The rightmost column in each table defines checks for the proposed product. A code path or a link to a test does not prove every state works.

## Runtime ownership

```mermaid
flowchart TD
  A[React router] --> L[Landing and authentication]
  A --> H[Help and account actions]
  A --> E[ExplorePage]
  A --> S[Staff workspace]
  U[Auth and useStore] --> E
  E -->|syncAuth and syncRoute| D[Imperative Explore renderer]
  D -->|drafts, local lists and actions| B[nestmateBackend]
  B --> G[Callable gateway]
  D --> G
  B --> R[Firestore and Storage rules]
  S --> G
  H --> G
  G --> F[Functions and shared domain logic]
  F --> DB[(Firestore and Storage)]
  R --> DB
  DB -->|snapshots and invalidation signals| B
  B -->|refresh or rollback| D
```

React Router owns paths. ExplorePage mounts a separate imperative renderer with mutable navigation, local profile copies, lists, relationship caches and draft state. Both the React authentication snapshot and the engine can update the displayed member. The URL parser handles tabs, filters, place, person, conversation, application and profile sections. A router entry therefore has many more states than a page count suggests. The renderer escapes generated markup through the existing sanitizer. Preserve delegated action protections (C35).

The callable adapter waits for identity restoration, deduplicates in-flight reads within a member session, retries transient reads once and rejects changed identities. That does not guarantee freshness after a preference update by the same UID. The server has a source-based discovery gateway and a second generation of projection readers. Confirm all callers before retiring either. Generated Functions modules must continue to follow the TypeScript sources.

## Records, actions and state boundaries

| Subject and keys | Writer and state | Consumers and invariant |
|---|---|---|
| Auth UID → users, privateUserData, userContacts | Auth and profile services. Session restoration precedes private reads. | Public views consume limited projections. Signing out must detach listeners and discard private local snapshots. |
| users/{uid} → preferencesV2 and housingPreferences | updatePreferencesV2 validates an expected revision. Older aliases still supply inputs. | Reconcile revisions before re-ranking. Invalidate scores on either participant's relevant changes. Preserve unrelated intentions. |
| listings/{id} → listingRevisions/{id} | Owner draft and submit, reviewer approval. Pending edits and published fields can coexist. | A draft is not public inventory. Active, approved, fresh, eligible records appear in appropriate categories and details. Verify owner exclusions separately. |
| listings → beds and applications | PG inventory operations require actual move-in or release. | Selection alone does not consume inventory. Concurrent final-bed attempts cannot both succeed (C3, C29). |
| users + listings → person and room projections | readDiscovery, readDiscoveryV2 and projection triggers | Public place and private member discovery have different eligibility. Missing personal visibility must not suppress a valid public listing. G01. |
| discoverySignals, privateDiscoverySignals | Invalidation triggers for member, listing, connection and application changes | Refresh active subscriptions, reset invalid cursors and rehydrate saved references by stable IDs. Check slow responses against the latest request version. |
| connections → connectionPairs, acceptedPairs, listingPairs | sendConnectionRequestV2 and decideConnectionRequestV2. Pending → accepted or rejected. | A pair can have more than one listing. A pair-based summary cannot establish which request is authorized. G02. |
| requestAllowances/{uid}/months/{period} | Transactional UTC counter | Used value and distinct recipients must agree after concurrent, reversed or retried operations. |
| conversationPairs → chatRooms → messages | Acceptance links a pair to a room. Message retry and unread ownership are exercised in C5–6. | Check current send authorization independently of retained history and attachments. Never infer permission from history alone. |
| applicationLocks → applications | Applicant submits. Owner can shortlist, select or reject pending applications, select or reject shortlisted applications, reject a selection. Applicant may withdraw or decline a selection. | Preserve independent applications and messaging (C7–8, C14, C17). Invalid transitions refresh current state. |
| notifications → entity and actor | Request transaction creates inbox items. Separate email delivery trigger. | Route by actual entity ID, handle unavailable references and avoid duplicate delivery. C27 checks the message path only. |
| reports, supportTickets, admins, verifications, ownerVerifications | Staff services and guarded participant writes | Staff membership, report review and identity evidence access are independent. C13, C18–19, C34. |
| accountExports, accountDeletionJobs, broadcasts | Server jobs and triggers | Show actual job status, preserve permitted anonymized peer history and enforce download expiry. C20–21, C31, C40. |
| Storage paths | Verification, profile, listing, chat, agreement and export objects have separate rules. | Uploaded draft, published object, withdrawn access and cleanup are distinct checks. C16, C33. |

See [rules](rules.tsv), [call sites](operations.tsv), [Functions exports](exports.tsv) and [configuration key references](environment.tsv). Rule declarations alone do not establish an active consumer. Legacy hooks for maps, reviews, activity and push are absent at the old paths. Ratings, review, agreement, visit and analytics behavior must be checked against reachable controls before removal.

## Screen contracts and proposed acceptance

Every view must separate loading, authorized empty results, unavailable records, permission denial and retryable errors. Preserve entered data on failure. Back, reload and shared links must resolve the same authorized entity. A hidden action must also be rejected at its trusted writer. Keep essential actions reachable by keyboard and at narrow widths.

| Entry and audience | Controls, state change and required outcome | Evidence or pending check |
|---|---|---|
| Landing, public | City, locality, budget, move-in and category produce the corresponding Explore URL. Featured save persists against the real place ID. | C23. Test all input combinations and return after authentication. |
| Login, guest | Email, Google, registration and reset. Resume only permitted local destinations. | Email fixture sign-in exercised. Real provider redirect remains external. |
| Explore, public inventory | All, Rooms and PG use category, rent, city, availability and explicit filters. Retry preserves filters. More results must advance the cursor. | C2, C3, C22, C30. Check sparse pages and mixed inventory. |
| Room or PG detail | Gallery, save, share, inquiry and independent application. Owner manages own inventory. Missing or removed rooms show unavailable. | C24, C25, C28–30, C36–38. Check inquiry on a second listing. |
| Roommates and person detail | Completed, eligible viewer. Person visibility, lifestyle evidence, ranking and contact rights evaluated independently. | G01–03. Include deep links after visibility withdrawal. |
| Saved places and people | Per-member bookmarks resolve by ID even outside the loaded page. Remove unavailable references without exposing a hidden person. | C23 covers one place. Personal and stale records pending. |
| Messages, requests, closed, connections | Connections without requests redirects to the requests inbox. The legacy query retains its own view. Accept or decline the exact subject. | C4–12, C24–27. Resolve G02. Test cancellation and reverse pending. |
| Thread and notification | Open correct peer and context, paginate messages, mark read, handle photos, blocking and reporting. Visit and agreement actions need separate verification. | C6, C11, C16, C27, C40. |
| Listings and applicants | Owner creates draft, edits, submits, pauses, reactivates or records filled/closed. Applicants and comparison are internal views. | C2–3, C7–8, C17, C28–29. Confirm renewal, stale listing and review policy. |
| Profile, edit and preferences | Render current member, retain unsaved draft, acknowledge confirmed saves, remove satisfied prompts and refresh fit evidence. | C33. G03–05. |
| Verification and settings | Member submits private evidence, changes account settings, privacy and notification preferences, manages blocked users and export. | C11, C19, C31–32. Confirm credentials and pending verification flows. |
| Account delete and newsletter | Deliberate confirmation queues account cleanup. Subscription action reports persisted consent and supports withdrawal. | C39–40. Verify expired links. |
| Admin | Restrict staff access by capability. Show queue changes after authorized decisions and handle stale submissions. | C13, C18–19. Staff UI and broadcasts require more coverage. |
| Help, about, safety, trust, how it works, privacy and terms | Public navigation, support submission and accurate disclosure. | C34. Review policy links and text separately. |
| Unmatched path | Show recovery navigation without granting protected content. | Verify guest and signed-in redirects. |

### Proposed mobile interaction sketches

| State | Top of view | Main content | Primary action |
|---|---|---|---|
| Roommate hidden | Profile → Visibility | Explain who can see a room versus a person. Keep preferences visible to their owner. | Explicit visibility toggle with confirmed feedback |
| Room B with A accepted | Room B and owner | Show existing thread separately from Room B request status. | Request for B, then Pending for B |
| Fit incomplete | Listing title and rent | Explain missing evidence without private peer answers. | Complete preferences, return to same listing |
| Save interrupted | Edit preferences | Preserve draft and show which operation still needs confirmation. | Retry or reload current revision |

These sketches guide the review. Detailed visual wireframes and device-level interaction acceptance remain open.
