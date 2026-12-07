# Account directory

## 08/12/2026 · ACC-17 · CP-1

Owner confirmed manual verification by Boss for tenants and managers, and by managers for tenants with an active contract in their assigned building. A replacement address defaults to unverified and the Boss may verify it during the same edit. See the [implementation plan](plans/ACC-email-verification/PLAN.md).

The account service, controller and DTO now support these changes. Manager reads and writes are scoped to active buildings and return only the email and its verification status. No database migration is required. The account edit drawer and manager-facing control belong to CP-2.

**Review — DUYỆT.** The reviewer inspected the controller, DTO, service, two test files and the specification against ACC-01/04/17 and SCOPE-02. The original manager scope check omitted the active-building flag. The fix checks it under the same transaction locks as manager assignment and the active contract. The reviewer requested the two manager routes and both Boss request fields in the API table. The table and ACC-04 now include these changes. Review covered source and specification, without a live database walk.

Checks: backend build passed, lint reported four existing warnings and zero errors. Final account-update suite passed 25/25. Five direct Nest request-validation checks passed. The full backend run during implementation reported 2,052 passing and 1,330 failing, including blocked localhost HTTP connections and a missing Windows Prisma query engine. The separate account HTTP run also hit localhost EACCES. Live DB verification remains outstanding.

## 08/12/2026 · ACC-17, UI-13 · CP-2

Administration forms use the room editor's right-side dialog for account details, building assignments, password resets, manager creation and all four editable settings cards. Reports and audit logs have filters and read-only entries. Managers open email verification from an active contract. Boss edits verification in the account drawer.

Review: DUYỆT. A background refresh could previously replace the expected address while preserving the old draft. The account editor now captures its initial record and regression coverage refreshes the detail cache during editing. The manager sends only the displayed email and verification flag. The fallback error message uses an existing bilingual string. Review and checks used source and rendered DOM tests; no authenticated live browser walk.
Checks: frontend lint and build passed. Accounts, managers and settings tests passed 52/52. Full frontend suite: 1,134 passed, 132 failed out of 1,266, including import.meta errors in the login test loader, a navigation font-size assertion and tenant-page heading checks.

## UI-13 / ACC-02 · Administration detail drawers

The owner clarified that the first click on Details must open the right-hand panel. Account and personnel rows now open the same account drawer, including loading, retry and nested editing. Audit rows show before/after snapshots in a drawer. Reports open building figures and twelve-month history in separate drawers. Settings cards open their existing editor directly, and the webhook has a read-only drawer. Closing returns to the mounted list. No API or schema changes.
Verification: frontend lint and production build passed. The four targeted suites passed 58/58. Full frontend run: 1,135 passed and 132 failed of 1,267. No authenticated visual walkthrough or deployment.

## UI-13 / KIT-16 · White administration surfaces

Scoped the white page, cards, inputs, table heads and detail/edit drawers to the five administration tabs. Frontend lint and production build passed, and the four administration suites passed 58/58. No live visual walkthrough.

## UI-13 · Restore report, audit and settings interactions

Restored the three pages to their behavior at 1b4875f. Report history and audit snapshots expand inline, and settings use the Edit button. The white theme and the account and personnel detail drawers remain. Frontend lint and build passed; all 58 targeted tests passed.

## ACC-02 / ACC-13 / UI-13 · Account and staff profile layouts

The white detail drawer now separates identity and status, account facts, role-specific contract or building information, permitted actions and change history. Managers can change assignments from the public contact card. Deletion remains available after history when authorized. Added English labels and updated the assignment interaction test. Frontend build and lint passed. Account, administration and personnel tests passed 53/53. No live browser visual comparison.
