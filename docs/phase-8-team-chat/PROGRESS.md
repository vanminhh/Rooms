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
  - Related regression: `npm run test -- --config node_modules/.cache/rooms-vitest-p32/vitest.virtual.config.mjs team-bot team-chat viewings prisma.service.spec --maxWorkers=2` → **15 files passed, 236 tests passed**.
  - New cases: 8 viewing cases, 4 bot service cases and 1 gateway case. They cover exact text, optional note, active-manager versus Boss routing, VIEW-19 delivery, retained bookings and private logs on failure, no event on write/commit failure, and BOT delivery with `mine: false`.
  - Full backend: `npm run test -- --config node_modules/.cache/rooms-vitest-p32/vitest.virtual.config.mjs --maxWorkers=2 --reporter=dot --reporter=json --outputFile=node_modules/.cache/rooms-team-05-full.json` → **175 files passed, 1 failed; 3431 tests passed, 1 failed (3432 total)**. Duration: **341.52 s**. The JSON report confirms all 236 related tests pass in this full run too.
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
- Per the owner's division of work, test, lint and TypeScript reruns are left to the owner before review. The 236/236 and 3431/3432 results above describe the version before this follow-up.
- BE-TEAM-05 is marked in progress until those checks complete. No new assumptions.
- Manual check: delay VIEW-19 mail and verify the committed viewing's group post appears while the mail is still pending; the added test exercises this sequence.
- Suggested commit remains `feat(team): post new viewings to group (CP-4, BE-TEAM-05, TEAM-07)`.
