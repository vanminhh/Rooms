# Phase 8 · Nhóm nội bộ, bot giao việc và nhắc việc – progress

## 08/12/2026 · CP-1 spec (SPEC-TEAM-01) · ready for owner verification

- Owner answers (08/12/2026), from the feasibility review:
  - Q1: AI reads `@bot` messages and proposes a card that the sender confirms.
  - Q2: tasks are one-time with a deadline or repeated daily. The Boss assigns to anyone; a manager assigns only to themself.
  - Q3: the reminder is an in-app bot message.
  - Q4: the viewing post shows the guest's full phone.
- With the plan, the owner confirmed: one group for the chain; only the sender confirms a card and a card expires after 24 h; no retention purge; manual viewings are posted too; no reminder for the Boss, and none for a manager with no task.
- Spec:
  - New `docs/spec/22-team-chat.md` (TEAM-01..17).
  - New decision D-55 and A-43..A-49 in `00-overview.md`.
  - Notes in CHAT-25 and CHAT-62 (the exception applies to the team group only) and VIEW-19 (the email is unchanged).
  - Five tables in `02-database.md` with a Phase 8 planned-change row; the 08:00 job in the `01-architecture.md` cron table; routes `/ql/nhom` and `/ql/viec` in `30-frontend.md`; README file table.
- Task files: `Source/backend/src/modules/team-chat/feature_team-chat.md` and `Source/frontend/src/features/team/feature_team-chat.md`.
- No code, schema or database change. Docs only, so no lint or test run.
- Proposed assumptions for the owner to confirm: A-44 (text only), A-46 (separate 60/h counter), A-48 (no audit row for tasks), A-49 (the reminder thread is read-only).
### Second owner round (08/12/2026)

- A-44 replaced: the group takes photos (one per message). `@bot` reads a photo only to understand a task; any other photo question gets the short refusal. Photos are destroyed after 90 days and the message stays, as new rule TEAM-18.
- A-46 replaced: no message limit (TEAM-06).
- A-48 confirmed: no audit row.
- A-49 confirmed: the reminder thread is read-only. Changes and "done" go through `@bot` in the group or the "Việc" page.
- Through `@bot`, "done" applies at once with "Hoàn tác", while a change or a stop is a card that the sender confirms. The "Việc" page keeps its buttons, and each change made there is posted to the group by the bot (TEAM-09, TEAM-10, TEAM-13).
- Updated: `22-team-chat.md` (TEAM-01..18), D-55, A-44/A-46/A-48/A-49, `02-database.md` (`team_messages` image columns, payload on BOT messages), `01-architecture.md` (image purge job), `30-frontend.md`, both task files (BE-TEAM-12 for images).

- Owner committed CP-1 (`be77d49`).

## 08/12/2026 · Plan (PLAN-TEAM) · ready for owner verification

- The planner wrote `plans/TEAM/PLAN.md`, with checkpoints CP-2..CP-7, the exact schema and migration `20261208000000_team_chat_tasks`, 11 DB-checker scenarios and 12 technical assumptions (§7). No new dependency, no new error code.
- Owner answers (08/12/2026):
  - Q1: the image purge runs at 03:50.
  - Q2: open tasks of a deactivated, locked or deleted manager stay; the Boss sees them labelled "(tài khoản đã khóa)".
  - Q3: the "Việc" badge counts tasks that are overdue plus those due today and not done.
- These answers are written into TEAM-03 (image reference, plan A2), TEAM-13, TEAM-14 and TEAM-18 and into the cron table.
- Docs only: no code, no lint or test run.
- Next: CP-2, the schema, migration, constraints, checker and seed. The migration is applied only after the owner says OK.

## 08/12/2026 · CP-2 schema (BE-TEAM-01) · ready for owner verification

- `schema.prisma`:
  - New enums `TeamThreadKind`, `TeamMessageKind`, `TeamProposalState`, `TaskRepeat`.
  - New models `TeamThread`, `TeamMessage`, `TeamReadMark`, `Task`, `TaskCompletion`, with back-relations on `User` and `Building`.
  - Edited by hand, without `prisma format`.
- `constraints.sql`:
  - Partial unique indexes `team_threads_one_group` and `team_threads_one_bot_dm`.
  - CHECKs `team_threads_shape`, `team_messages_body_not_blank`, `team_messages_image_deleted`, `team_messages_kind_shape`, `tasks_title_not_blank`, `tasks_daily_not_done_once`.
- Migration `20261208010000_team_chat_tasks`:
  - Contains the `prisma migrate diff` output from HEAD's schema (new objects only), plus the same constraints and one `INSERT` of the GROUP row.
  - Deviation from plan §3: the plan put the GROUP row in the seed. The migration also creates it on production, where the seed does not run. `seed.ts` and `seed.spec.ts` are unchanged.
- Checks:
  - `prisma validate`: valid.
  - DB checker `node prisma/check-constraints.mjs . prisma`: **200/200**, 32 new TEAM scenarios.
  - The migration applied in PGlite on HEAD's schema plus constraints: 1 GROUP row; a second GROUP is refused (`team_threads_one_group`).
  - `seed.spec.ts` 40/40; `src/common/errors` 63/63.
- **Not applied to any database.** `prisma generate` is not run yet; it runs at the start of CP-3.
- Next: with the owner's OK, run `prisma migrate deploy` on the dev DB, then CP-3.

### Dev DB (08/12/2026, owner OK)

- `prisma migrate status` listed 2 pending migrations: `20261208000000_room_type_labels` (owner commit 38b8f56, another task) and `20261208010000_team_chat_tasks`. The owner chose to apply both.
- `prisma migrate deploy` applied both; status is now "Database schema is up to date!".
- Read-only check:
  - All 5 tables exist, with the 6 CHECKs and both partial indexes.
  - `team_threads` holds exactly 1 GROUP row with `user_id` null.
  - `team_messages` and `tasks` have 0 rows.
  - `rooms.room_types` is filled on all 65 rooms that have a `room_type`.

## 08/12/2026 · CP-3 backend core (BE-TEAM-02, 03, 12, 04) · ready for owner verification

- New module `src/modules/team-chat/`:
  - `team-membership.ts` derives the members (TEAM-01) and rechecks them inside every transaction; also thread access (TEAM-15).
  - `team-chat.service.ts` and `team-chat.controller.ts` serve the routes under `staff/team`: threads, history, send, read, photo-sign, image.
  - `team-chat.gateway.ts` is the socket on namespace `/team`.
  - `team-chat.events.ts` and `dto/team-chat.dto.ts`.
- `files.service.ts`: chat photo helpers take a scope (`'chat' | 'team'`). The default `'chat'` keeps existing callers unchanged.
- `jobs/team-photo-purge.job.ts`: runs at 03:50 Asia/Ho_Chi_Minh, with a catch-up at start-up. It needs no job state because it is idempotent.
- `app.module.ts` registers `TeamChatModule` and `TeamPhotoPurgeJob`.
- TEAM-01 for a tenant or guest: every route answers NOT_FOUND, not FORBIDDEN. The controller lets all 4 roles through and the service decides.
- Not done: an orphan-upload inventory for team photos (a photo signed but never sent). The spec does not require it.
- Checks:
  - New specs:
    - `team-chat.http.spec.ts`: 11/11.
    - `team-chat.gateway.spec.ts`: 6/6.
    - `team-photo-purge.job.spec.ts`: 3/3.
    - `files.service.spec.ts`: 51/51.
    - `prisma.service.spec.ts`: 7/7.
  - Lint: 0 errors. The 4 warnings are in older spec files, not in this change.
  - `tsc --noEmit -p tsconfig.build.json`: clean.
  - Full unit suite: 3418/3419. The 1 failure is `contracts.service.spec.ts` "CON-02: null price…". It is pre-existing and unrelated to this change: the room `where` gained the sample-room `NOT` clause in commit 3c0a6ae (07/12), and the spec's exact `where` was not updated.

### Manual walk on the dev DB (08/12/2026)

- Ran `npm run start:dev` with the owner's Boss and manager dev accounts, then a script calling the real API and the `/team` socket (`socket.io-client`).
- Result: **24/24**:
  - threads: Boss sees GROUP only; the manager also sees BOT_DM;
  - both sockets receive the message, with `mine` set correctly for each;
  - unread +1 for the Boss and not for the sender;
  - history;
  - the read mark is pushed only to the Boss;
  - 5 invalid bodies are refused with 400;
  - no token gives 401; the Boss gets 404 on the manager's BOT_DM;
  - photo-sign returns `team/1`;
  - the image of a text message gives 404.
- The guest case was not run because there was no guest account; the HTTP spec covers it.
- A token-less socket is refused (`UNAUTHENTICATED`).
- Latency against the remote dev DB:
  - POST takes about 3.3 s;
  - the socket push arrives about 1.8 s after the POST returns, because every delivery rereads the token and membership.
  - The first run waited only 3 s and reported 3 false FAILs.
- Rows written to the dev DB: 2 GROUP messages starting with "[CP-3 test]", 1 BOT_DM thread for the manager, and the Boss's read mark.

## 08/12/2026 · CP-4 viewing post (BE-TEAM-05, TEAM-07) · ready for owner verification

- Scope: the viewing post only. BE-TEAM-06, BE-TEAM-07 and BE-TEAM-08 remain pending.
- Implementation:
  - `TeamBotService.postToGroup(body)` resolves the GROUP and inserts one BOT message in one transaction, with `senderId: null` and no image. It publishes one message event only after commit, through the existing message projection.
  - After the viewing transaction, `ViewingsService.book()` runs `notifyNew()` and `postViewingToTeam()` concurrently with `Promise.all`; `create()` posts after its viewing transaction. Both include the full guest phone, room, building, Hanoi date/hour, optional note, responsible person's name and `/ql/lich-hen?id=<id>`.
  - The active manager is mentioned even without an email. With no active manager, the name comes from the active Boss (SCOPE-04). The whole lookup, formatting and post are in one try/catch: a failure logs only the requirement and viewing id and preserves the viewing.
  - `notifyNew()` is unchanged (VIEW-19). No viewing content goes to Claude.
  - `TeamChatModule` provides and exports the bot; `ViewingsModule` imports the team module. `VIEWING_INCLUDE` now selects the manager's `fullName`.
  - `TeamChatEvent.senderId` already allowed null in CP-3, so its source needed no edit. A new gateway case verifies `mine: false` for both Boss and manager on a BOT event.
  - The helper placement and the text labels follow the owner's BE-TEAM-05 instructions: `ViewingsService.postViewingToTeam()` builds the text and delegates persistence to `TeamBotService`, replacing plan section 4's `TeamChatService.postViewing()` sketch.
- Changed files:
  - `Source/backend/src/modules/team-chat/team-bot.service.ts` (new).
  - `Source/backend/src/modules/team-chat/team-bot.service.spec.ts` (new).
  - `Source/backend/src/modules/team-chat/team-chat.module.ts`.
  - `Source/backend/src/modules/team-chat/team-chat.gateway.spec.ts`.
  - `Source/backend/src/modules/viewings/viewings.module.ts`.
  - `Source/backend/src/modules/viewings/viewings.service.ts`.
  - `Source/backend/src/modules/viewings/viewings.service.spec.ts`.
  - `Source/backend/test/fixtures/viewing-prisma.ts`.
  - `Source/backend/src/modules/team-chat/feature_team-chat.md`.
  - `docs/LESSONS.md`.
  - This `PROGRESS.md`.
- Verification (all commands from `Source/backend` unless stated otherwise):
  - Related regression: **239 tests passed**, using the latest count supplied by the owner. Standard test command: `npm run test`.
  - Initial new cases, before the concurrent-mail follow-up: 8 viewing cases, 4 bot service cases and 1 gateway case. They cover exact text, optional note, active-manager versus Boss routing, VIEW-19 delivery, retained bookings and private logs on failure, no event on write/commit failure, and BOT delivery with `mine: false`.
  - Full backend rerun command: `npm run test`. The previous full run, before the concurrent-mail follow-up, recorded **175 files passed, 1 failed; 3431 tests passed, 1 failed (3432 total)**. Duration: **341.52 s**. These full-suite figures are historical, not a new run of the current version.
  - The only failure is `contracts.service.spec.ts:211`, "CON-02: null price is distinguished from room ineligibility": the old exact `where` expectation omits the existing sample-room `NOT` clause. This is the same failure recorded at CP-3, and both the contract implementation and test are unchanged from HEAD.
  - The initial native-transport scoped run reported **165 passed, 45 failed**; all 45 HTTP cases stopped at `connect EACCES 127.0.0.1` before reaching Nest. The cached virtual HTTP transport was then used for scoped and full regression. It keeps Supertest, the HTTP parsers, Nest, validation and service code active; TCP transport is simulated. These are offline checks, not a live dev DB walk.
  - `npm run lint` → **4 warnings, 0 errors**, exit 0. The warnings remain in `dashboard.service.spec.ts` and `pricing.list.spec.ts`.
  - `node ./node_modules/typescript/bin/tsc --noEmit --incremental false -p tsconfig.build.json` → exit 0, no diagnostics; `dist` is not rebuilt.
  - Scoped TypeScript including both new/changed service specs, the gateway spec and the viewing fixture → exit 0, no diagnostics. The first scoped check exposed TS2352 on method-only bot doubles; their explicit test-only casts were corrected and a lesson was recorded.
  - `git diff --check` (repo root) → exit 0, no whitespace errors.
- Manual verification for the owner:
  1. Sign in as a guest and book a free viewing hour; verify the saved result and the VIEW-19 email.
  2. Sign in as staff and add a manual viewing at another free hour.
  3. Get the GROUP id from `GET /api/v1/staff/team/threads`, then read `GET /api/v1/staff/team/threads/<groupId>/messages`: each new viewing should have exactly one BOT post with the correct full phone, responsible person and viewing link.
  4. With Boss and manager sessions on `/team`, both should receive each BOT message with `mine: false`. Allow at least 10 seconds for the remote DB's delivery checks, as in CP-3.
  5. For a building that already has no active manager, verify the mention names the Boss.
- Assumptions: no new business assumptions; the confirmed A-47 covers manual viewing posts.
- No schema, migration, dependency or dev DB change in this checkpoint. Manual verification remains for the owner.
- Suggested commit: `feat(team): post new viewings to group (CP-4, BE-TEAM-05, TEAM-07)`.

### Concurrent mail and group post follow-up (08/12/2026) · awaiting owner checks

- `viewings.service.ts`: `book()` starts VIEW-19 mail and the TEAM-07 group post together after commit, so a slow mail retry does not delay the group post. Both helpers retain their own error handling.
- `viewings.service.spec.ts`: removed the assertion requiring mail before the group post. Added the owner's slow-mail regression case, checking that both the pending mail and the group post have started before releasing the mail. A `finally` releases the mail and awaits the booking even if an assertion fails.
- Only Date is faked in this file; the added case uses `vi.waitFor` as proposed. Its runtime behavior has not been verified in this follow-up.
- Per the owner's division of work, test, lint and TypeScript reruns are left to the owner before review. The latest related regression count is **239/239**, per the owner's correction; the 3431/3432 full-suite result above describes the version before this follow-up. Use `npm run test` for reruns.
- BE-TEAM-05 was left in progress pending those checks; the owner subsequently confirmed review and commit `096cb48`. Its feature status is now complete. No new assumptions.
- Manual check: delay VIEW-19 mail and verify the committed viewing's group post appears while the mail is still pending; the added test exercises this sequence.
- Suggested commit remains `feat(team): post new viewings to group (CP-4, BE-TEAM-05, TEAM-07)`.

## 08/12/2026 · CP-4 tasks REST part A (BE-TEAM-08, TEAM-11..14, TEAM-17) · code prepared, owner checks pending

- Scope: `POST /staff/tasks` and `GET /staff/tasks`. Editing, done/undone, stopping, proposals and bot tools remain for later parts. The owner's uncommitted TEAM-14 grouping clarification is preserved.
- New files:
  - `Source/backend/src/modules/team-chat/dto/tasks.dto.ts`: strict body identifiers, trimmed title (1–200 characters, no NUL), NONE/DAILY repeat, optional date, assignee/group query filters and rejection of unknown fields through the existing ValidationPipe.
  - `Source/backend/src/modules/team-chat/tasks.service.ts`: task creation and listing; public `TaskView` includes `group` and action flags.
  - `Source/backend/src/modules/team-chat/tasks.controller.ts`: GET/POST with all four signed-in roles reaching the membership check, so tenant/guest requests receive NOT_FOUND.
  - `Source/backend/src/modules/team-chat/tasks.http.spec.ts`: real Nest guards, DTO validation, service and response/error filters over `inProcessHttp`. Only Prisma and the group-post dependency are faked; the fake has no `auditLog` delegate.
- Creation first takes the existing shared responsibility-mapping lock, then rechecks current membership, enforces TEAM-11 using the role reread from the DB, takes the assignee's `FOR SHARE` lock, rechecks active membership, validates due date and active building/recipient scope, and creates within one transaction. The shared mapping lock excludes building reassignment/locking and account deactivation writers in their existing mapping-before-row order. A single group line is sent after commit; its failure preserves the task and logs only the task id, as explicitly requested by the owner.
- Listing uses a read-only flow in a RepeatableRead transaction, manager-only ownership or the Boss's assignee filter, today's filtered completions and the TEAM-14 Hanoi-date groups. Locked assignees keep their tasks and show the required suffix.
- Response envelopes follow the existing plan's API contract: POST returns `{ data: { task } }`, GET returns `{ data: { tasks } }`, without pagination.
- Existing files updated:
  - `team-chat.module.ts` provides/exports TasksService and registers TasksController.
  - `common/prisma/prisma.service.spec.ts` checks TeamChatModule's controller list alongside the AppModule checks.
  - `common/date/today.ts` now exports the unchanged `hanoiMidnight` calculation formerly local to ViewingsService. Both tasks and viewings import this shared helper; no viewing behavior change is intended.
  - `common/errors/all-exceptions.filter.ts` redacts unexpected errors for `/staff/team` and `/staff/tasks`, because raw Prisma errors can contain task titles or internal message text (TEAM-17). The HTTP spec includes a database error containing a private task title.
  - `feature_team-chat.md` marks BE-TEAM-08 in progress, with part A awaiting checks; this progress file records the checkpoint.
  - `docs/LESSONS.md` records the mapping-before-row lock requirement found during review.
- Test coverage written: Boss/self/manager assignments; invalid and locked recipients; assignee deactivation while waiting for the lock; mapping-before-row ordering and a reassignment committed before the mapping lock is acquired; tenant/guest exclusion and in-transaction access checks; title/date/identifier/building validation; unknown fields; group/query/ownership filtering; 23:59 and midnight at Hanoi New Year; today's completion and action flags; locked-assignee labels; post-commit delivery; retained tasks and private logs after a bot or DB failure; no audit write. The in-memory lock traces do not prove real PostgreSQL lock scheduling.
- Verification status: test, lint and TypeScript commands have **not been run** in this checkpoint, following the agreed division of work. The owner runs `npm run test`, `npm run lint` and the TypeScript checks before final review. Previously recorded BE-TEAM-05 counts do not describe these changes. `git diff --check` is the only command check performed so far.
- No new business assumptions. No schema, migration, dependency or dev DB change.
- Manual verification: create tasks as Boss and as a manager, verify the assignee restrictions and exactly one group line, then list each view and the Boss's assignee filter; around midnight Hanoi, a one-time task done yesterday and an expired daily task must disappear.
- Suggested commit: `feat(team): add task creation and grouped lists (BE-TEAM-08 part A, TEAM-11..14, TEAM-17)`.

### Independent read-only review

The reviewer's original report below predates the mapping-lock correction. The subsequent addendum confirms both findings were fixed. Final recommendation: **DUYỆT về rà tĩnh**; runtime checks remain with the owner.

#### Original report

KẾT LUẬN: **CHẶN**

Phạm vi: thay đổi chưa commit · **12 file · +655/-12 dòng**. Rà tĩnh BE-TEAM-08 phần A; không chạy test, lint, build hoặc type check.

##### Lỗi chặn

1. **`Source/backend/src/modules/team-chat/tasks.service.ts:75` — Kiểm tra tòa chưa được bảo vệ trước cập nhật đồng thời.** Service đọc `isActive`/`managerId`, rồi tạo task ở dòng 82. Trong khoảng này, `BuildingsService.update()` có thể khóa hoặc chuyển tòa cho người khác: đường ghi hiện có lấy mapping lock độc quyền tại `Source/backend/src/modules/buildings/buildings.service.ts:152`, khóa dòng tòa tại dòng 153, ghi `managerId` tại dòng 191 hoặc `isActive` tại dòng 203. Transaction tạo task vẫn có thể commit cho tòa đã khóa hoặc ngoài scope người nhận, trái TEAM-12. **Hướng sửa:** lấy `lockViewingMapping(tx, false)` ngay đầu transaction tạo task, trước kiểm tra membership và khóa người nhận; giữ đến commit để tương thích thứ tự mapping → row đang dùng. Chỉ thêm khóa tòa sau khóa người nhận có nguy cơ đảo thứ tự với đường cập nhật tòa.

##### Nên sửa

1. **`Source/backend/src/modules/team-chat/tasks.http.spec.ts:84` — Fake khóa bỏ qua câu SQL.** `lockAssignee()` chỉ ghi nhận ID; ca dòng 242 kiểm tra việc đọc lại người nhận nhưng vẫn qua nếu câu SQL mất `FOR SHARE`. Nên kiểm tra cả SQL template và tham số, đồng thời phân biệt mapping lock với khóa người nhận khi sửa lỗi trên. Đây là giới hạn kiểm chứng khóa, không làm mất giá trị các ca HTTP về validation, phân quyền và nhóm việc.

##### Ghi chú

- Theo yêu cầu trực tiếp của chủ dự án được bổ sung trong lượt review, bot đăng lỗi vẫn trả 201 và controller dùng đủ bốn role là hành vi đã được chỉ định; **không coi hai điểm này là lỗi chặn**.
- Pattern kiểm tra membership trong service vẫn có giới hạn: tenant/guest gửi DTO hoặc query sai có thể nhận 400 trước khi đến kiểm tra 404 (`tasks.controller.ts:7`, `app.setup.ts:33`). Đây là giới hạn của pattern được yêu cầu, chưa thấy dữ liệu task bị trả ra.
- Khóa `FOR SHARE` người nhận rồi đọc lại membership tại `tasks.service.ts:63` bảo vệ trước đường khóa/xóa tài khoản sử dụng `FOR UPDATE`.
- Logic nhóm việc, mốc nửa đêm Hà Nội và lọc completion hiện khớp TEAM-12/14. Nhãn tài khoản khóa và quyền người nhận/người tạo khớp TEAM-13.
- Log lỗi tạo task và lỗi bot không chứa tiêu đề; filter mới che lỗi bất ngờ của `/staff/team` và `/staff/tasks` theo TEAM-17.
- HTTP spec chạy controller, guard, DTO, service và filter thật; không mock `TasksService`. Fake Prisma có áp dụng các predicate được dùng. Chưa xác nhận kết quả thực thi.
- Không sửa tệp và không mở `PLAN.md`.

##### Đã kiểm

- Diff của toàn bộ 8 file đã theo dõi; toàn văn 4 file mới: DTO, controller, service và HTTP spec của tasks.
- Dependency: membership, bot service, events/gateway, cấu hình HTTP, guards, Prisma, date helper, error mapping/filter, HTTP transport fake; các đường cập nhật tòa và khóa tài khoản.
- Schema/constraints liên quan `Task` và `TaskCompletion`.
- Hướng dẫn reviewer, AGENTS/CLAUDE của dự án và backend, `docs/LESSONS.md`.
- Spec: README, overview/D-55/A-43..49, architecture; toàn bộ TEAM-01..18; các phần liên quan SCOPE-02, VIEW-19, CHAT-21/54/62.

#### Addendum after correction

Phụ lục xác nhận bản sửa BE-TEAM-08 phần A

**KẾT LUẬN SAU SỬA: DUYỆT về rà tĩnh.** Finding chặn và đề xuất về assertion SQL đã được xử lý.

- `Source/backend/src/modules/team-chat/tasks.service.ts:62`: lấy shared mapping lock ngay đầu transaction, trước membership và khóa người nhận tại dòng 66. Khóa được giữ đến commit, cùng thứ tự với đường cập nhật tòa; đóng khoảng trống TEAM-12 đã nêu.
- `Source/backend/src/modules/team-chat/tasks.http.spec.ts:224`: kiểm tra thứ tự mapping → membership → khóa người nhận → INSERT → commit. Dòng 225–226 kiểm tra chính xác SQL `SELECT id FROM users WHERE id = ? FOR SHARE` và ID bind trong cả ba happy cases.
- `Source/backend/src/modules/team-chat/tasks.http.spec.ts:261`: bổ sung tình huống tòa chuyển quản lý trước khi lấy được mapping lock; kiểm tra đọc lại scope, trả 400 và không tạo task hay đăng bot.

Chỉ xác nhận bản sửa các finding trước đó; không rà lại toàn bộ, không sửa tệp và không chạy test/lint/type check.

### Owner review corrections before commit (08/12/2026)

- `tasks.http.spec.ts`: changed the membership trace to `JSON.stringify(where.id)` and retained typed `warnSpy`/`errorSpy` handles when creating logger spies, replacing direct prototype-method references in assertions. These address the three new lint warnings reported by the owner.
- `feature_team-chat.md`: BE-TEAM-05 is complete, as the owner confirmed review and commit `096cb48`; removed its stale rerun note.
- `tasks.dto.ts`: malformed/non-string due dates now report `Hạn không hợp lệ`. HTTP cases for format errors have their own expected message; service checks for invalid calendar days/past dates retain the existing wording and rules.
- Checks in this follow-up: `git diff --check` only. Test, lint and TypeScript reruns remain with the owner; no new pass result is claimed. No new business assumptions; no commit made.

## 08/12/2026 · CP-4 tasks REST part B (BE-TEAM-08, TEAM-13, TEAM-17, A-48) · owner checks pending

- Starting point: part A is committed as `d0cab53`; git was clean before this task.
- Changed files:
  - `Source/backend/src/modules/team-chat/dto/tasks.dto.ts`: UpdateTaskDto allows a trimmed optional title and nullable building/deadline fields; assignee and repeat remain immutable through the whitelist.
  - `Source/backend/src/modules/team-chat/tasks.service.ts`: update, stop, done and undone; shared `lockVisibleTask` and `postLine`; create now uses `postLine` too. The internal assignee projection includes role for building-scope checks on update; TaskView is unchanged.
  - `Source/backend/src/modules/team-chat/tasks.controller.ts`: PATCH `:id`, POST `:id/done`, `:id/undone`, `:id/stop`, all returning 200 for success. No DELETE route.
  - `Source/backend/src/modules/team-chat/tasks.http.spec.ts`: task/ completion read-write delegates, task FOR UPDATE traces, duplicate P2002 simulation and rollback snapshots of both tasks and completions, with the real service/guards/pipes/filters.
  - `Source/backend/src/modules/team-chat/feature_team-chat.md`: BE-TEAM-08 remains in progress pending the owner's checks.
  - `docs/spec/22-team-chat.md`: records the three assumptions explicitly supplied for this part.
  - `docs/LESSONS.md`: records that account removal without buildings bypasses the mapping lock and requires an actor user-row lock.
  - This `PROGRESS.md`.
- Every mutation takes the existing shared responsibility-mapping lock first, then the actor's user row FOR SHARE, rereads membership, and locks the task FOR UPDATE. Mapping protects building scope; the actor row also synchronizes with account removal that does not take the mapping lock. Both locks are held until commit. The Hanoi date is computed after acquiring the task row lock and reused for the write and final projection.
- Visibility and rights: Boss, assignee and creator may resolve a task id; nobody else learns its existence. The creator/Boss can edit or stop; the assignee/Boss can mark done or undone. Stopped tasks reject further mutations with CONFLICT_STATE.
- DAILY creates a completion for today's Hanoi date and maps duplicate P2002 to CONFLICT_STATE; undo deletes only today's completion. Expired DAILY tasks cannot be completed. NONE conditionally sets doneAt once, and undo requires doneAt on or after today's Hanoi midnight. A zero-row write is a conflict.
- A PAGE mutation posts exactly one line after commit with the specified verb. A BOT-origin done/undone posts no page line. The HTTP caller cannot choose the internal origin. Bot failures preserve the mutation and warn with only the task id; no audit row is written.
- Tests written cover: action permissions and concealed ids; authentication and membership rechecks, including account removal committed while waiting for the actor lock; repeated done/undo; both task kinds across the Hanoi year boundary; a task-lock wait crossing midnight; editable/clearable patch fields; invalid/immutable/empty patches; stopped tasks and no DELETE; zero-row conflicts; exact post-commit verbs; BOT-origin suppression; private logs on bot/DB failure; no audit delegate. The fake asserts SQL and predicates but does not simulate real PostgreSQL row-lock scheduling.
- **[ASSUMPTION]s applied from the owner's instructions:** empty PATCH returns the title field error; inaccessible/nonexistent mutation ids return NOT_FOUND; an already-completed NONE task can still have its deadline edited. These remain explicitly labelled in the spec.
- Verification: `git diff --check` passes. Test, lint and TypeScript checks have **not been run** in this checkpoint, following the agreed division of work. The owner runs `npm run test`, `npm run lint` and type checks before final review; no previous count is relabelled as a part B run.
- Manual check: with Boss and manager sessions, mark done/undo/done, edit then clear a deadline/building, stop a task and verify further writes conflict. Confirm exactly one group line per successful page action. Check a previous-day undo is refused and an unrelated manager receives 404.
- No schema, migration, dependency or dev DB change. Only today's DAILY completion is removed on undo, as explicitly instructed; task rows/history are retained.
- Suggested commit: `feat(team): add task edit, completion, undo and stop (BE-TEAM-08 part B, TEAM-13, TEAM-17, A-48)`.

### Independent read-only review for part B

The original report below was issued before the actor-lock correction. The addendum confirms the finding was fixed. Final recommendation: **DUYỆT qua rà tĩnh**; runtime checks remain with the owner.

#### Original report (before actor-lock correction)

KẾT LUẬN: **CHẶN**

Phạm vi: thay đổi chưa commit BE-TEAM-08 phần B · 7 file · +556/-12 dòng tại thời điểm review.

##### Lỗi chặn

1. **[P1] Mutation vẫn có thể ghi sau khi manager đã bị xóa tài khoản.**
   `Source/backend/src/modules/team-chat/tasks.service.ts:173` kiểm tra thành viên trước khi đợi khóa task ở `:174`; cùng thứ tự này xuất hiện tại `:118`, `:158`, `:199`. Khóa mapping dùng chung không bảo vệ được mọi nhánh xóa tài khoản: `Source/backend/src/modules/auth/accounts.service.ts:283` gọi `lockedAccount()` và `eraseAccount()` mà không lấy khóa mapping; `Source/backend/src/modules/auth/account-erasure.ts:36` đặt `isActive = false`.

   Tình huống hợp lệ: manager không có tòa/hợp đồng nhưng còn task vượt qua `assertTeamMember`, rồi chờ task `FOR UPDATE`. Boss xóa manager và commit; request cũ lấy được task lock, tiếp tục sửa/dừng/xong/hoàn tác và trả 200. Vi phạm **TEAM-01**: tài khoản bị xóa phải mất quyền ngay.

   **Hướng sửa:** đồng bộ việc xóa tài khoản với mutation, chẳng hạn khóa user của actor `FOR SHARE` trước khi kiểm tra thành viên và trước task lock, hoặc cho nhánh `remove()` lấy mapping lock độc quyền trước user lock; bổ sung regression cho thứ tự giao dịch trên.

##### Nên sửa

Không có finding riêng khác.

##### Ghi chú

- Cả bốn thao tác đều gọi helper khóa task `FOR UPDATE`; kiểm tra quyền creator/Boss và assignee/Boss đúng theo yêu cầu.
- DTO PATCH chỉ cho phép `title`, `buildingId`, `dueDate`; phân biệt bỏ qua và `null`; assignee/repeat bị whitelist từ chối.
- DAILY undone giới hạn `taskId + today`; NONE undone dùng `doneAt >= hanoiMidnight(today)`; 0 dòng và duplicate P2002 trả `CONFLICT_STATE`.
- Ngày Hà Nội được tính sau khi đợi task lock. PAGE đăng dòng sau commit; BOT done/undone không đăng dòng PAGE. Lỗi đăng nhóm được giữ khỏi response và log chỉ chứa task ID; không thấy ghi audit.
- Ba `[ASSUMPTION]` được giao trong yêu cầu đã được triển khai.
- Fake HTTP không mô phỏng khóa PostgreSQL thực; case kiểm tra thành viên ở `Source/backend/src/modules/team-chat/tasks.http.spec.ts:585` không bao phủ việc tài khoản bị xóa trong lúc chờ task lock.
- Không sửa file, không đọc `PLAN.md`, không chạy test, lint, build hay type check theo phân công.

##### Đã kiểm

- Toàn bộ diff DTO, controller, service, HTTP fake/tests, feature file và hai tài liệu thay đổi.
- Dependency: `team-membership.ts`, `team-bot.service.ts`, `team-chat.module.ts`, DTO tham số, helper ngày và mapping lock, Prisma service/schema/constraints, guards, cấu hình validation và exception filter.
- Đối chiếu các nhánh đổi trạng thái/xóa tài khoản và đổi manager/tòa trong auth/buildings.
- Spec: `README.md`, `00-overview.md`, phần API của `01-architecture.md`, `22-team-chat.md`, trọng tâm TEAM-01, TEAM-12, TEAM-13, TEAM-17 và A-48.

#### Addendum after actor-lock correction

KẾT LUẬN SAU SỬA: **DUYỆT — finding P1 đã được khắc phục.**

Phạm vi: chỉ xác nhận bản sửa P1; không review lại toàn bộ thay đổi.

- `Source/backend/src/modules/team-chat/tasks.service.ts:118`, `:159`, `:175`, `:202`: cả update, stop, done và undone đều khóa user của actor `FOR SHARE`, sau mapping lock và trước `assertTeamMember` cùng task lock. Khóa nằm trong transaction nên giữ đến commit/rollback. Nhánh xóa tài khoản phải đợi mutation kết thúc; nếu xóa đã commit trước khi lấy được user lock, lần đọc lại membership sẽ từ chối.
- `Source/backend/src/modules/team-chat/tasks.http.spec.ts:596`: bốn case tương ứng mô phỏng tài khoản bị xóa khi chờ actor lock, kiểm tra 404 `NOT_FOUND`, rollback, không đọc/ghi task hoặc completion và không đăng nhóm.
- `Source/backend/src/modules/team-chat/tasks.http.spec.ts:516`: kiểm tra thứ tự mapping → user lock → membership → task lock → update → commit; `:517` và `:519` kiểm tra chính xác SQL hai row lock. Trace update được cập nhật tại `:718`.
- `docs/LESSONS.md:67` và `docs/phase-8-team-chat/PROGRESS.md:259`: đã ghi đúng nguyên nhân và cách bảo vệ bổ sung.

Không còn lỗi chặn từ finding P1. Đây là xác nhận qua đọc mã và assertions; tôi không chạy test, lint, build hay type check.
