# Service callback inquiries

## 2026-12-01 - planning checkpoint

- Owner requested that at-home service inquiries reach the building manager inside Rooms for telephone follow-up, with no email delivery.
- Inspected the existing request model and REQ-01/06/09. Existing requests require a contract and creator; INCIDENT also carries repair-specific cost, confirmation and review rules.
- Prepared `plans/service-callback/PLAN.md` with SVC-01..05, an independent service inquiry model, scoped staff inbox and frontend integration checkpoints.
- Awaiting the owner's batched decisions on sender eligibility and schema/migration approval. No implementation or database changes at this checkpoint.
- Checks: source/spec inspection only. No tests run because application code has not changed for this callback request.

## 2026-12-01 - implementation checkpoint

### Owner decisions and scope

- The owner approved the dedicated table, public phone/room matching, and proceeding while retaining the unrelated contract/settings changes. Both the signer and a registered current roommate qualify.
- Implemented SVC-01..06, UI-21 and SCOPE-02. No configured database migration was applied. No dependency was installed, no files were deleted, no commit/push was made, and the owner's existing backend process was not restarted or rebuilt.

### Files changed for this checkpoint

- Backend `prisma/schema.prisma`, `constraints.sql`, `check-constraints.mjs`, additive `migrations/20261201000000_service_inquiries/migration.sql`, and `service-inquiries-migration-check.mjs`.
- Backend `src/modules/requests/service-inquiries.{dto,service,controller,spec,http.spec}.ts`, the existing requests module registration, error code and English error mapping. Added `test/fixtures/in-process-http.ts` for real Nest/Express boundary tests without loopback sockets.
- Frontend `features/public/ServiceInquiryDialog.tsx` and `pages/public/PublicServicesPage.tsx` replace the service mail draft with required resident verification and stored acknowledgements. The existing public service styling receives fieldset styling.
- Frontend `features/requests/service-inquiries-api.ts`, `ServiceInquiriesPanel.tsx`, staff `RequestsPage.tsx`/`requests.css`, VI/EN dictionaries and `tests/p5/service-inquiries.test.mjs` provide the scoped callback inbox and regression coverage.
- Updated this change folder and specs 18/30. The earlier public home email consultation flow, entry screen, and unrelated contract/settings changes are retained.

### Actual verification

- Backend focused requests regression, `node node_modules/vitest/vitest.mjs run src/modules/requests/service-inquiries.spec.ts src/modules/requests/service-inquiries.http.spec.ts src/modules/requests/request.spec.ts`: **3 files passed, 42 tests passed**, 20.83 seconds. This includes **25** service unit cases, **6** real in-process HTTP boundary cases and **11** existing request cases.
- Frontend focused regression, `node --test --test-concurrency=1 tests/p5/service-inquiries.test.mjs tests/p5/requests.test.mjs tests/p2/header-navigation-state.test.mjs`: **21 passed, 0 failed**. Four cases cover the service popup/inbox.
- `node prisma/check-constraints.mjs . prisma`: **138/138** scenarios passed against disposable embedded PostgreSQL, including six new service constraints.
- `node prisma/service-inquiries-migration-check.mjs`: replayed **16 existing migrations plus the new migration**, preserved existing contract/room/user rows and successfully inserted a service inquiry.
- Backend `npm run lint`: **0 errors, 4 pre-existing warnings** (sort comparator warnings in notification/pricing tests). Backend `tsc --noEmit -p tsconfig.build.json`: exit **0**, with no `dist` deletion.
- Frontend `npm run lint -- --ignore-pattern artifact_FE/**`: exit **0**. Frontend `npm run build`: exit **0**, **1407 modules**, build 22.43 seconds, existing bundle-size warning remains.
- `git diff --check`: exit **0**. Prisma Client generation succeeded with v6.19.3.
- Initial socket-based HTTP checks failed with EACCES on loopback. Replaced only the test transport with an in-process request/response stream, retaining real Nest/Express routes, guards, validation and response handling. All six HTTP cases then passed. No failing test was skipped.
- Read-only configured database probe failed with `PrismaClientInitializationError`; sanitized diagnostics confirm a configured URL and network denial, not missing configuration. No credentials or raw connection strings were printed. External DB migration and live browser/API verification remain unperformed.
- The full app-wide test suites were not rerun; the owner previously said they would perform functional testing. The counts above describe only the commands actually run.

### Assumptions

- SVC-06 reuses the existing single-instance public attempt limit of five attempts per 15 minutes per IP. The current service price label remains contact-for-quote. No service fee or invoice is generated.
- Occupants qualify starting on their Hanoi move-in date and stop qualifying on their move-out date. ACTIVE contracts and active buildings/rooms are required, consistent with the existing request eligibility rule.

### Reviewer report (full)

Initial recommendation: **CHẶN — 1 lỗi cần sửa trước checkpoint**.

**P2 · Khớp số điện thoại/phòng có thể hết hiệu lực trước khi lưu.** `src/modules/requests/service-inquiries.service.ts`, original lines 33–47. `findFirst` checked ACTIVE contract/current occupant and `create` then stored under READ COMMITTED without locking the contract. A concurrent contract ending or roommate update could invalidate the match between the two operations. The reviewer requested mapping → room → contract locks, a full recheck and a regression ensuring no create after a failed recheck.

Other reviewed areas were acceptable: additive migration and composite FK preserve the contract building; the public API requires complete data, gives a uniform mismatch and returns no resident/contract details; manager scope is resolved again on the backend and Boss sees all; status writes are conditional and record actor/timestamps/audit; the popup preserves failed input and acknowledges only after the API; no mailer or email navigation is invoked.

Follow-up recommendation: **DUYỆT — finding P2 đã được xử lý.** `create` now locks mapping → room → contract and rereads the complete matching predicate plus contract ID before storing. A failed recheck returns the mismatch and does not create an inquiry. The added test checks lock order, second read and absence of create on concurrent invalidation. The reviewer verified this by source inspection, did not rerun tests and did not expand scope. The final passing test counts above were run by the main session.

### How to finish deployment and verify

- Apply the reviewed migration on the intended database once it is reachable. From `D:\Rooms\Source\backend`, run `npx prisma migrate deploy` under the owner's approved database configuration, then restart the backend if needed to load the generated Prisma Client.
- Follow the manual checklist in `README.md`. In particular, verify signer and current-roommate submissions, mismatch handling, the staff group `/ql/yeu-cau?group=services`, callback links, sequential status changes and another manager's scope.
- Suggested commit: `feat(services): add verified resident callback requests (SVC-01..06, SCOPE-02, UI-21)`.

## 2026-12-02 - owner reported migration success

- The owner confirmed migration deployment succeeded after switching to `D:\Rooms\Source\backend` and running `node .\node_modules\prisma\build\index.js migrate deploy` with the project's installed Prisma 6 CLI.
- An earlier command from the repository root fetched Prisma 8 through npx and failed. Use the installed backend CLI for this project.
- Updated this record and `README.md`. No application code changed and no tests were rerun for this documentation-only update.
- This records the owner's reported result. No new agent database/API/browser verification or functional acceptance is claimed.
- Manual acceptance is pending: submit a verified signer/current-roommate request at `/dich-vu`, then inspect it as the building manager at `/ql/yeu-cau?group=services`; also verify the mismatch response.

## 2026-12-07 - Service card illustrations (UI-21)

- Replaced the five service-card placeholders with the owner's selected AI-generated illustrations for room cleaning, drain clearance, curtain cleaning, mattress cleaning and cabinet repair. The illustration labels remain visible.
- Frontend lint and production build passed. The focused service-inquiries test file passed 4/4. The full frontend suite exited 1, including failures in the public footer text assertion and tenant contract translation; its final output was truncated, so no complete pass/fail count is claimed. The footer assertion also failed when run alone.
- All five WebP files are present in the production build. Manual check: open `/dich-vu`, inspect the five cards and their filters on desktop and mobile. Browser rendering was not checked in this run.
