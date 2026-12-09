# PLAN — Team group, bot tasks and reminders (D-55, TEAM-01..19)

Đặc tả hiện hành là `docs/spec/22-team-chat.md` (D-55, TEAM-01..19) và hai dòng `/ql/nhom`, `/ql/viec` trong `docs/spec/30-frontend.md`. CP-2 đến CP-5 ghi lại thiết kế backend ban đầu. CP-6 và CP-7 bên dưới dùng hợp đồng HTTP, socket đã triển khai và lời hướng dẫn của hai trang trong `Source/backend/src/modules/chatbot/page-guides.ts` (CHAT-40).

## 1. Goal and scope

**In scope**

- One internal GROUP for the Boss and the active managers the Boss has added. All active team accounts retain access to their own tasks and BOT_DM (TEAM-01, TEAM-19).
- Storage `team_threads` / `team_messages` / `team_read_marks` / `tasks` / `task_completions` (TEAM-02, TEAM-12).
- REST send/history/read + socket.io namespace `/team` for push only (TEAM-03..05), no message limit (TEAM-06).
- One private photo per message, signed view URL, 90-day destroy job (TEAM-18).
- Bot viewing posts (TEAM-07), `@bot` commands, page guides and group requests (TEAM-08), role-scoped tools (TEAM-09) and proposal cards (TEAM-10, TEAM-15).
- Tasks: rights (TEAM-11), fields and kinds (TEAM-12), changes + one bot line per page change (TEAM-13).
- Pages `/ql/nhom` and `/ql/viec`, with a thread unread count and a count of the caller's unfinished work respectively (TEAM-05, TEAM-14).
- Private text conversation with the bot for the Boss and each active manager, including a group-post draft for the Boss (TEAM-15). The 08:00 reminder goes to managers with open tasks (TEAM-16).
- Privacy: no logging of text/images/titles, no `audit_logs` row (TEAM-17, A-48).
- Page guides for the two new pages (BE-TEAM-11, CHAT-40).

**Out of scope**

- No retention purge of team text (A-45); only images expire.
- No email anywhere in this feature (D-55); VIEW-19's email stays exactly as it is.
- No message edit/delete, no reactions, no typing indicator, no manager→manager DM, no task delete (G-05).
- No new error code (keep the count test in `src/app.setup.spec.ts` untouched).
- No change to CHAT-02/25/62 for the other bots; the Claude exception is the team group only.

## 2. Architecture

```mermaid
flowchart LR
  subgraph FE["Source/frontend"]
    N["/ql/nhom\nTeamGroupPage (2 tabs)"] -->|REST| C
    V["/ql/viec\nTasksPage"] -->|REST| C
    N <-->|"socket.io /team"| G
    C["features/team/team-api.ts\nuse-team-socket.ts"]
  end
  subgraph BE["Source/backend/src/modules/team-chat"]
    C -->|HTTP| CT["team-chat.controller\ntasks.controller"]
    CT --> S["team-chat.service"]
    CT --> T["tasks.service"]
    G["team-chat.gateway\n(/team, push only)"] --> M["team-membership.ts"]
    S --> M
    T --> M
    S -->|"after commit, @bot only"| B["team-bot.service\n+ team-bot-tools"]
    B --> AI["ChatbotService.ask\nclaude-haiku-5-5"]
    B --> T
    S --> E["team-chat.events (rxjs)"]
    T --> E
    B --> E
    E --> G
    S --> F["files.service\nsignChatPhoto/verifyChatPhoto/\nsignedContractAssetUrl/destroyAuthenticatedAsset"]
    DB[("team_threads, team_messages,\nteam_read_marks, tasks, task_completions")]
    S --> DB
    T --> DB
    B --> DB
  end
  VS["viewings.service.book()/create()"] -->|after commit| S
  J["jobs/team.job.ts\n08:00 reminders · night image purge"] --> DB
  J --> F
```

Laziness principle, copied from CHAT-50: **sending and every write go through REST/services; the socket only pushes after commit**. The gateway has no business logic, so TEAM-01 lives in exactly one file (`team-membership.ts`) and the app still works fully when the socket is down (15 s refetch).

### Code reused (verified)

| Reused | File:symbol | How |
|---|---|---|
| Socket gateway shape, engine `no-store`, per-delivery recheck, ordered delivery queue | `chatbot/manager-chat.gateway.ts:ManagerChatGateway` | see the implemented `/team` events below |
| rxjs event bus | `chatbot/manager-chat.events.ts:ManagerChatEvents` | new `TeamChatEvents` with the same `Subject`/`publish` shape |
| Access recheck helper | `chatbot/manager-chat.visibility.ts:staffChatWhere` | pattern only; team membership is simpler (role + `is_active`) |
| Advisory locks | `chatbot/manager-chat-locks.ts:lockChatAccount` | `lockTeamTask(tx, taskId)`, `lockTeamProposal(tx, messageId)` with `pg_advisory_xact_lock(hashtext('rooms.team-task'), id)` |
| Private Cloudinary photos (CHAT-55) | `files/files.service.ts:signChatPhoto`, `verifyChatPhoto`, `listChatPhotoAssets`, `signedContractAssetUrl`, `destroyAuthenticatedAsset`; caller `chatbot/manager-chat.service.ts:307,204,326` | add a `scope: 'chat' \| 'team' = 'chat'` argument to the first three (folder `team/<threadId>`, tag `rooms-team-<threadId>`); no other caller changes |
| Purge job shape + bootstrap catch-up | `jobs/chat-purge.job.ts:ChatPurgeJob` (`@Cron`, `onApplicationBootstrap`, warn-only logs) | `jobs/team.job.ts` |
| Daily idempotence | `jobs/job-state.ts:claimDailyRun` + `DailyJob` union | add `'task_reminders'` and `'team_photo_purge'` |
| Claude loop, limits, timeout, provider-failure mapping | `chatbot/chatbot.service.ts:ChatbotService.ask` (`CHAT_MODEL = 'claude-haiku-5-5'`, `toolRunner`, `AbortSignal.timeout`), `chatbot/anthropic.provider.ts:ANTHROPIC_CLIENT` | `team-bot.service.ts` calls `ask({ maxIterations: 6, timeoutMs: 25_000 })` (TEAM-08 = CHAT-21) and catches `CHAT_UNAVAILABLE` to post the fallback line |
| Tool definitions with BE validation | `chatbot/staff-chat-tools.ts:staffChatTools` (`betaTool`, `guarded`, `InvalidFilter`, DTO re-validation of `list_invoices`) | same shape in `team-bot-tools.ts` |
| Model image block | `chatbot/chatbot.service.ts:modelMessages` (CHAT-11 base64 block) | one `@bot` message, image first then text |
| Post-commit side effect that may never fail the write | `viewings/viewings.service.ts:notifyNew()` (try/catch + `logger.warn`, no content) and `jobs/chat-purge.job.ts:afterChatTenancyChange` | the viewing post and every task bot line |
| Responsible staff (SCOPE-04) | `notifications/notify.ts:responsibleStaffIds` | `@<tên>` of the viewing post; Boss when no active manager |
| Manager/active recheck under a row lock | `buildings/manager-assignment.ts:assertAssignableManager` (`SELECT … FOR UPDATE` then role/`is_active`) | pattern for `lockTeamMember(tx, userId)` (the 2-building cap must **not** be reused) |
| Page guides | `chatbot/page-guides.ts:PAGE_GUIDES`, `GUIDE_AREAS` (`staff`, `boss`) | two rows: `/ql/nhom`, `/ql/viec` |
| FE socket hook + chat panel + inbox layout | `frontend/src/features/public/use-manager-chat-socket.ts:useManagerChatSocket` (5 s connect timeout, offline → refetch), `ManagerChatPanel.tsx`, `pages/staff/StaffChatInboxPage.tsx`, `features/public/staff-chat.ts:STAFF_CHAT_ROUTE` | `use-team-socket.ts`, `TeamThreadPanel.tsx`, `TeamGroupPage.tsx` |
| Menu badges | `layouts/StaffLayout.tsx` | use the two independent counts in FE-TEAM-07 |

### Files

| Path | Purpose |
|---|---|
| `Source/backend/prisma/schema.prisma` | 5 models + 4 enums + relations on `User`, `Building`, `Viewing` (none on `Viewing`: link ids live in `payload`) |
| `Source/backend/prisma/migrations/20261208000000_team_chat_tasks/migration.sql` | hand-written (no `prisma format`) |
| `Source/backend/prisma/constraints.sql` | CHECKs + partial unique indexes (§3) |
| `Source/backend/prisma/check-constraints.mjs` | new scenarios (§3) |
| `Source/backend/prisma/seed.ts` + `seed.spec.ts` | seed the single GROUP thread; `EXPECTED_COUNTS.teamThread = 1` |
| `src/modules/team-chat/team-chat.module.ts` | module (also registered in `app.module.ts`) |
| `…/team-membership.ts` | `teamMemberIds`, `assertTeamMember`, `assertThreadAccess`, `lockTeamMember` (TEAM-01, TEAM-15) |
| `…/team-chat.service.ts` | threads, history, send, read mark, photo-sign, image URL, viewing post |
| `…/team-chat.controller.ts` | `/staff/team/*` |
| `…/team-chat.events.ts` | rxjs `TeamChatEvents` |
| `…/team-chat.gateway.ts` | namespace `/team` |
| `…/team-locks.ts` | `lockTeamTask`, `lockTeamProposal` |
| `…/team-bot.service.ts` | `@bot` loop, proposal confirm/cancel/expire, bot lines |
| `…/team-bot-tools.ts` | 5 `betaTool`s + BE validation |
| `…/team-bot-prompt.ts` | system prompt (tasks only, photo only to understand a task) |
| `…/team-text.ts` | every Vietnamese string of the bot (viewing post, cards, lines) |
| `…/tasks.service.ts`, `…/tasks.controller.ts` | `/staff/tasks*` (TEAM-11..13) |
| `…/dto/team-chat.dto.ts`, `…/dto/tasks.dto.ts` | DTOs below |
| `…/*.spec.ts` | see CP test lists |
| `src/jobs/team.job.ts` (+ `team.job.spec.ts`) | `TeamJobs`: reminders 08:00 + night image purge |
| `src/jobs/job-state.ts` | `DailyJob` += `'task_reminders' \| 'team_photo_purge'` |
| `src/modules/files/files.service.ts` (+ spec) | `scope` argument on the three chat-photo helpers |
| `src/modules/viewings/viewings.service.ts` (+ spec) | post to the group after `book()` and `create()` commit |
| `src/modules/chatbot/chatbot.service.ts` | widen the `ask({ tools })` parameter type (signature only) |
| `src/modules/chatbot/page-guides.ts` (+ spec) | `/ql/nhom`, `/ql/viec` |
| `src/common/prisma/prisma.service.spec.ts` | module + controller list (LESSONS BE-P2-10, GL-04) |
| `Source/frontend/src/features/team/team-api.ts`, `use-team-socket.ts`, `team-vi.ts`, `TeamThreadPanel.tsx`, `TeamMessageCard.tsx`, `TaskForm.tsx` | FE feature |
| `Source/frontend/src/pages/staff/TeamGroupPage.tsx`, `TasksPage.tsx` | the two pages |
| `Source/frontend/src/app/routes.tsx`, `src/layouts/StaffLayout.tsx` | routes `nhom`, `viec` + menu items with badges |
| `Source/frontend/tests/team/*.test.mjs` | FE tests (`npm run test:components`) |
| `docs/phase-8-team-chat/PROGRESS.md`, both `feature_team-chat.md` | status per CP |

## 3. Schema (CP-2, owner OK before applying)

Enums (names fixed by `docs/spec/02-database.md` line 77):

```prisma
enum TeamThreadKind { GROUP BOT_DM }
enum TeamMessageKind { TEXT BOT TASK_PROPOSAL }
enum TeamProposalState { PENDING CONFIRMED CANCELLED EXPIRED }
enum TaskRepeat { NONE DAILY }
```

**`team_threads`** (`model TeamThread`)

| Column | Type | Notes |
|---|---|---|
| `id` | Int PK autoincrement | DB-01 |
| `kind` | `TeamThreadKind` | |
| `user_id` | Int? → `users.id` **ON DELETE RESTRICT** | owner of a BOT_DM, null for the GROUP |
| `created_at`, `updated_at` | Timestamptz | |

`@@index([userId])`. Uniqueness in `constraints.sql` (partial indexes, so Prisma keeps no compound key — LESSONS QA-P3-02: the seed uses `findFirst` + `create`, never `upsert`):

```sql
CREATE UNIQUE INDEX IF NOT EXISTS "team_threads_one_group" ON "team_threads" ("kind") WHERE "kind" = 'GROUP';
CREATE UNIQUE INDEX IF NOT EXISTS "team_threads_one_bot_dm" ON "team_threads" ("user_id") WHERE "kind" = 'BOT_DM';
ALTER TABLE team_threads ADD CONSTRAINT team_threads_shape CHECK (
  (kind = 'GROUP' AND user_id IS NULL) OR (kind = 'BOT_DM' AND user_id IS NOT NULL));
```

**`team_messages`** (`model TeamMessage`)

| Column | Type | Notes |
|---|---|---|
| `id` | Int PK | |
| `thread_id` | Int → `team_threads.id` **ON DELETE CASCADE** | pure child data (DB-03); threads are never deleted |
| `kind` | `TeamMessageKind` | |
| `sender_id` | Int? → `users.id` **RESTRICT** | null ⇔ BOT or TASK_PROPOSAL |
| `body` | VarChar(2000)? | 1–2000 after trim for TEXT (TEAM-03) |
| `image_asset_id` | VarChar(64)? `@unique` | private Cloudinary asset |
| `image_deleted_at` | Timestamptz? | set by the purge job (TEAM-18) |
| `payload` | Json? | bot/card data and link ids (viewing, task, completion) |
| `proposal_state` | `TeamProposalState`? | TASK_PROPOSAL only |
| `created_at` | Timestamptz | |

`@@index([threadId, id])`, `@@index([createdAt])` (purge scan).

```sql
ALTER TABLE team_messages
  ADD CONSTRAINT team_messages_body_not_blank CHECK (body IS NULL OR length(btrim(body)) > 0),
  ADD CONSTRAINT team_messages_image_deleted CHECK (image_deleted_at IS NULL OR image_asset_id IS NOT NULL),
  ADD CONSTRAINT team_messages_kind_shape CHECK (
    (kind = 'TEXT' AND sender_id IS NOT NULL AND proposal_state IS NULL
       AND (body IS NOT NULL OR image_asset_id IS NOT NULL))
    OR (kind = 'BOT' AND sender_id IS NULL AND image_asset_id IS NULL
       AND proposal_state IS NULL AND body IS NOT NULL)
    OR (kind = 'TASK_PROPOSAL' AND sender_id IS NULL AND image_asset_id IS NULL
       AND proposal_state IS NOT NULL AND payload IS NOT NULL)
  );
```

**`team_read_marks`** (`model TeamReadMark`): `thread_id` → `team_threads` **CASCADE**, `user_id` → `users` **CASCADE**, `last_read_at` Timestamptz NOT NULL, `@@id([threadId, userId])` (Prisma compound key `threadId_userId`).

**`tasks`** (`model Task`)

| Column | Type | Notes |
|---|---|---|
| `id` | Int PK | |
| `title` | VarChar(200) | 1–200 after trim |
| `assignee_id` | Int → `users` **RESTRICT** | |
| `building_id` | Int? → `buildings` **RESTRICT** | |
| `created_by_id` | Int → `users` **RESTRICT** | |
| `repeat` | `TaskRepeat` | |
| `due_date` | Date? | Hà Nội business date |
| `done_at` | Timestamptz? | one-time only |
| `is_active` | Boolean default true | "Dừng" = false (G-05) |
| `source_message_id` | Int? `@unique` → `team_messages` **RESTRICT** | one task per card (TEAM-10) |
| `created_at`, `updated_at` | Timestamptz | |

`@@index([assigneeId, isActive, dueDate])`, `@@index([buildingId])`.

```sql
ALTER TABLE tasks
  ADD CONSTRAINT tasks_title_not_blank CHECK (length(btrim(title)) > 0),
  ADD CONSTRAINT tasks_daily_not_done_once CHECK (repeat <> 'DAILY' OR done_at IS NULL);
```

**`task_completions`** (`model TaskCompletion`): `task_id` → `tasks` **CASCADE**, `on_date` Date, `created_at`, `@@id([taskId, onDate])` (compound key `taskId_onDate`). No `done_by_id` (see A4).

**Migration** `prisma/migrations/20261208000000_team_chat_tasks/migration.sql`, hand-written: 4 `CREATE TYPE`, 5 `CREATE TABLE`, FKs, indexes. Checked offline with
`npx prisma migrate diff --from-schema-datamodel <old copy> --to-schema-datamodel prisma/schema.prisma` (never the dev DB as shadow — LESSONS BE-EX-01). Do **not** run `prisma format` (LESSONS BE-GG-03).

**Seed** (`prisma/seed.ts`): `const group = await db.teamThread.findFirst({ where: { kind: 'GROUP' } }) ?? await db.teamThread.create({ data: { kind: 'GROUP' } })`. No BOT_DM, no task seeded. `seed.spec.ts`: `EXPECTED_COUNTS` gains `teamThread: 1`; the fake Prisma gets the `teamThread` table (no new compound key needed, the seed never touches read marks or completions).

**New DB-checker scenarios** (`prisma/check-constraints.mjs`; insert dollar-quoted SQL literally / with a function replacer — LESSONS ROOM-10, BE-EX-01):

1. TEAM-02 happy: GROUP thread + TEXT message with sender and body → inserted.
2. TEAM-02: second GROUP row → unique violation (`team_threads_one_group`).
3. TEAM-02: second BOT_DM for the same user → unique violation; `kind='GROUP'` with `user_id` and `kind='BOT_DM'` without → `team_threads_shape`.
4. TEAM-02: TEXT without body and without image → rejected; TEXT with `proposal_state` → rejected.
5. TEAM-02: BOT with `sender_id`, or with an image, or without body → rejected.
6. TEAM-02: TASK_PROPOSAL without `payload` or without `proposal_state` → rejected; with a sender → rejected.
7. TEAM-18: `image_deleted_at` without `image_asset_id` → rejected; the same `image_asset_id` twice → unique violation.
8. TEAM-05: two read marks for the same (thread, user) → PK violation.
9. TEAM-12: blank title → rejected; `repeat='DAILY'` with `done_at` → rejected.
10. TEAM-10: two tasks with the same `source_message_id` → unique violation.
11. TEAM-12: two completions for the same (task, date) → PK violation; `DELETE` a task → completions cascade, `users`/`buildings` untouched; deleting a referenced user/building → RESTRICT.

`app.setup.spec.ts` error-code count stays unchanged (no new code). Report the real scenario count the checker prints.

### HTTP contracts

All under `/api/v1`, roles BOSS + MANAGER plus TEAM-01, `{ data }` envelope, `Cache-Control: no-store` on every handler (LESSONS BE-P5-04). Non-member or unknown thread/message/task id → `NOT_FOUND` (never 403, so nothing is revealed).

| Route | Body / Query | Returns | Errors |
|---|---|---|---|
| `GET /staff/team/threads` | — | `{ threads: TeamThreadView[] }` | `NOT_FOUND` (non-member) |
| `GET /staff/team/threads/:id/messages` | `beforeId?: int` | `{ messages: TeamMessageView[]; hasMore: boolean }` (≤ 50, newest first) | `NOT_FOUND` |
| `POST /staff/team/messages` | `{ body?: string; image?: TeamPhotoRef }` | `{ message: TeamMessageView }` | `VALIDATION_FAILED`, `NOT_FOUND` |
| `POST /staff/team/threads/:id/messages` | `{ body: string }` (own BOT_DM) | `{ message: TeamMessageView }` | `VALIDATION_FAILED`, `NOT_FOUND` (GROUP or another user's DM) |
| `POST /staff/team/threads/:id/read` | — | `{ ok: true }` | `NOT_FOUND` |
| `GET /staff/team/members` | — | `{ members, candidates? }` (each row has `userId`, `fullName`, `role`; only the Boss receives `candidates`) | `NOT_FOUND` (outside GROUP) |
| `POST /staff/team/members/:userId`, `POST /staff/team/members/:userId/remove` | — | `{ ok: true }` | `FORBIDDEN` (manager), `CONFLICT_STATE`, `VALIDATION_FAILED` |
| `POST /staff/team/photo-sign` | — | `SignedTeamPhotoUpload` | `NOT_FOUND`, `UPLOAD_NOT_CONFIGURED` |
| `GET /staff/team/messages/:id/image` | — | `{ url: string; expiresAt: string }` (≤ 5 min) | `NOT_FOUND` (also after `image_deleted_at`) |
| `POST /staff/team/proposals/:id/confirm` | — | `{ message: TeamMessageView }` | `NOT_FOUND` (other user), `CONFLICT_STATE`, `FORBIDDEN` (TEAM-11 at confirm time), `VALIDATION_FAILED` |
| `POST /staff/team/proposals/:id/cancel` | — | `{ message: TeamMessageView }` | `NOT_FOUND`, `CONFLICT_STATE` |
| `GET /staff/tasks` | `assigneeId?: int`, `view?: 'today' \| 'overdue' \| 'upcoming'` | `{ tasks: TaskView[] }` | `NOT_FOUND`, `VALIDATION_FAILED` |
| `POST /staff/tasks` | `CreateTaskDto` | `{ task: TaskView }` | `VALIDATION_FAILED`, `FORBIDDEN` |
| `PATCH /staff/tasks/:id` | `UpdateTaskDto` | `{ task: TaskView }` | `VALIDATION_FAILED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT_STATE` |
| `POST /staff/tasks/:id/done` | — | `{ task: TaskView }` | `FORBIDDEN`, `NOT_FOUND`, `CONFLICT_STATE` |
| `POST /staff/tasks/:id/undone` | — | `{ task: TaskView }` | as above (`CONFLICT_STATE` on another Hà Nội day) |
| `POST /staff/tasks/:id/stop` | — | `{ task: TaskView }` | `FORBIDDEN`, `NOT_FOUND`, `CONFLICT_STATE` |

`GET /staff/tasks` is **not** a paginated list: the FE must build the URL with `URLSearchParams`, not `listPath` (LESSONS CON-23).

Kiểu dữ liệu CP-6 dùng trực tiếp từ `Source/backend/src/modules/team-chat/`:

| Dữ liệu | Nguồn và trường cần dùng |
|---|---|
| Thread | `team-chat.service.ts` trả `id`, `kind`, `title`, `unread`, `lastMessageAt` cho từng thread mà tài khoản còn quyền xem. |
| Tin nhắn | `team-chat.events.ts` và `team-message-view.ts` định nghĩa `TeamMessageView`. Ngày gửi ở `createdAt`, trạng thái thẻ ở `proposalState`, ảnh ở `hasImage` / `imageExpired`. Lịch hẹn và nhắc việc có đường dẫn trong `body`, kể cả khi `payload` trống. |
| Thẻ và thông báo hoàn tất | `team-text.ts` định nghĩa `TaskProposalPayload`, `GroupPostPayload`, `TaskDonePayload`. Người gửi lệnh ở `payload.senderId`, người báo xong ở `payload.reportedById`. Tin BOT đã đăng lên GROUP mang `{ type: 'group_post', proposalId }` và hiển thị như tin thường. |
| Việc | `tasks.service.ts` trả `TaskView`, gồm `assigneeId`, `group`, `doneToday`, `canDone`, `canEdit`. Tạo và sửa theo `dto/tasks.dto.ts`. |
| Ảnh | `dto/team-chat.dto.ts` dùng `ManagerChatPhotoDto` gồm `assetId`, `publicId`, `version`, `format`. |

### Membership and access (TEAM-01, TEAM-15, TEAM-19)

`team-membership.ts` kiểm tra tài khoản trong giao dịch và trước từng push. Boss và quản lý đang hoạt động có trang Việc và được ghi chữ trong BOT_DM của mình (TEAM-15 thay A-49). GROUP và danh sách thành viên dành cho Boss và các quản lý Boss đã thêm. Khi quyền GROUP bị thu hồi, backend trả `NOT_FOUND` và dừng gửi push của nhóm đến tài khoản đó. Chỉ Boss thay đổi thành viên.

### Socket `/team` (TEAM-04)

`@WebSocketGateway({ namespace: '/team', path: '/socket.io', serveClient: false, maxHttpBufferSize: 4096, allowRequest/cors as in manager-chat.gateway })`, engine `headers` → `Cache-Control: no-store` (LESSONS CHAT-52/54). Handshake `auth: { token }` via `loadAccessActor`; role must be BOSS or MANAGER and `mustChangePassword` false.

| Dir | Event | Payload |
|---|---|---|
| S→C | `message` | `TeamMessageView` with `threadId` and `mine` computed per recipient |
| S→C | `proposal` | Updated `TeamMessageView` with the same message `id` and the new `proposalState` |
| S→C | `read` | `{ threadId }`, delivered to the reader's sessions |

`team-chat.gateway.ts` xếp thứ tự các sự kiện sau khi ghi và kiểm tra quyền trước mỗi lần gửi. Client chỉ lắng nghe ba sự kiện trên. Mọi thao tác gửi tin, cập nhật trạng thái và đánh dấu đã đọc dùng REST. Mất kết nối thì tải lại mỗi 15 giây và tự kết nối lại (TEAM-04).

### Bot in the group (original CP-4 design)

**Viewing post (TEAM-07).** `team-chat.service.postViewing(viewingId)`, called from `viewings.service.ts` after the transaction: `book()` right after the existing `await this.notifyNew(row)` call, and `create()` after its `$transaction` (today `create()` sends no notification at all; the VIEW-19 email stays untouched). Wrapped in try/catch with `logger.warn('TEAM-07: group post failed for viewing <id>; booking retained')` — no content in the log. The whole body is built by the BE from the viewing row + `responsibleStaffIds`; nothing about a viewing ever reaches Claude. Vietnamese body:

```
Lịch hẹn mới
Khách: <guestName> · <guestPhone>
Phòng: <roomCode> · <buildingName>
Thời gian: <HH:mm dd/MM/yyyy>
Ghi chú: <note>                  (line omitted when empty)
Phụ trách: @<tên người phụ trách>
/ql/lich-hen?id=<viewingId>
```

The implemented TEAM-07 post includes the link and the responsible person's name in `body` (see FE-TEAM-03).

**`@bot` (TEAM-08).** In `team-chat.service.send()`, after the commit and after publishing the human message: `if (/^@bot\b/i.test(body.trim())) this.bot.answerLater(row)`, which is `void this.answer(row).catch(() => logger.warn('TEAM-08: bot reply failed'))`. `answer()` itself never throws: a missing key or a provider failure (`CHAT_UNAVAILABLE` from `ask`) posts

> `Trợ lý đang bận, vui lòng thử lại hoặc làm ở trang Việc.`

TEAM-08 hiện cho phép hỏi tiếp trong tối đa 10 lượt của chính người hỏi trong 60 phút, chỉ ảnh của tin hiện tại được gửi để hiểu việc. Trong GROUP, bot xử lý việc, hướng dẫn dùng trang, nhắn chung hoặc đọc tin nhóm khi thành viên yêu cầu. Số liệu tòa nhà được hỏi trong DM riêng theo quyền (TEAM-08/15/17).

**Tools (TEAM-09), validated by the BE, never by the model.** Same shape as `staffChatTools`: `betaTool` + a `guarded` wrapper that maps `Forbidden`/`NotFound` to a neutral Vietnamese sentence and logs only an error name.

| Tool | Input | BE validation and effect |
|---|---|---|
| `find_assignee` | `{ text: string }` | matches active managers + Boss by name, or by `buildings.code` / `buildings.name` / `buildings.district`; a building with no active manager yields the Boss (SCOPE-04). Returns only `{ userId, name, role, buildings: [{ code, name, district }] }` — no phone, no email (CHAT-23 style allow-list) |
| `find_task` | `{ text: string }` | Boss → every open task; manager → `assigneeId = actor.id`. Returns `{ id, title, assigneeName, buildingCode, repeat, dueDate }` only |
| `propose_task` | `{ assigneeId, buildingId?, title, repeat, dueDate? }` | re-validates through `CreateTaskDto` (`plainToInstance` + `validate({ whitelist, forbidNonWhitelisted })`, like `list_invoices`), checks TEAM-11 rights of the sender, assignee membership, building active + in the assignee's scope, `dueDate ≥ today` (TEAM-12). Writes **one** TASK_PROPOSAL message, nothing else |
| `propose_task_change` | `{ taskId, title?, buildingId?, dueDate?, stop? }` | task must be visible to the sender and `is_active`; sender must be creator or Boss (TEAM-13); same field validation. Writes one TASK_PROPOSAL message |
| `mark_task_done` | `{ taskId }` | calls the very same `tasksService.markDone(actor, taskId, 'BOT')` as the REST route, so rights, locks and conditional updates exist once. Then posts a BOT message `Đã xong: <việc> (@<tên>)` with `payload.type = 'task_done'` → the FE shows "Hoàn tác" |

Ambiguity (several or no match) → the bot asks which one and writes nothing; invalid arguments return a Vietnamese error string to the model instead of throwing.

**Card → confirm / cancel / expire (TEAM-10).** One transaction:

1. `lockTeamProposal(tx, messageId)`.
2. Lazy expiry: `updateMany({ where: { id, proposalState: 'PENDING', createdAt: { lt: now - 24h } }, data: { proposalState: 'EXPIRED' } })` — also run on every history read, so a stale card is shown as EXPIRED without a cron.
3. Conditional confirm: `updateMany({ where: { id, proposalState: 'PENDING', createdAt: { gte: now - 24h } }, data: { proposalState: 'CONFIRMED' } })`; 0 rows → `CONFLICT_STATE`.
4. Sender check: `payload.senderId !== actor.id` → `NOT_FOUND` (A-43). Only the sender sees “Xác nhận” and “Hủy”.
5. Re-check TEAM-11 / TEAM-13 rights **now** (membership, assignee still active, building still active and in scope) → `FORBIDDEN`.
6. Apply in the same transaction: create the task with `sourceMessageId = messageId` (unique; Prisma `P2002` → `CONFLICT_STATE`), or apply the change/stop to the task **as it is now** with a conditional `updateMany({ where: { id, isActive: true } })`.
7. After commit: post the BOT line `Đã giao: <việc> cho @<tên>` or `Đã cập nhật: <việc>` (or `Đã dừng: <việc>`), and publish `proposal` + `message`.

**Page changes post one bot line (TEAM-13).** `tasks.service.ts` ends every successful write with `postLine(text, payload, origin)` after the commit, in try/catch (a failed post never fails the task write). Wording from `team-text.ts`, `origin = 'PAGE'`:

`<tên> đã giao: <việc>` · `… đã sửa: <việc>` · `… đã dừng: <việc>` · `… đã xong: <việc>` · `… đã hoàn tác: <việc>`

Writes that come from the group use the TEAM-09/TEAM-10 wording instead (`origin = 'BOT'`), so a confirmed card produces exactly one line.

**“Hoàn tác”.** The button under a `task_done` notice calls `POST /staff/tasks/:id/undone`. TEAM-10 makes it visible to the reporter (`reportedById`) and the Boss on the same Hà Nội day. Task-page controls use `TaskView` (TEAM-13).

### Reminder job (TEAM-16) and image purge (TEAM-18)

One file `src/jobs/team.job.ts`, class `TeamJobs`, two crons, both `timeZone: 'Asia/Ho_Chi_Minh'`, both with a bootstrap catch-up in `onApplicationBootstrap` (skipped when `NODE_ENV === 'test'`) and both guarded by `claimDailyRun` (new `DailyJob` values `'task_reminders'`, `'team_photo_purge'`), called first inside the write transaction.

- `@Cron('0 8 * * *', { name: 'task-reminders' })`: for each active manager with at least one open task, create or reuse the BOT_DM thread and write **one** BOT message listing, in this order: today's DAILY tasks; DAILY tasks with no completion for yesterday under `Hôm qua chưa xong`; one-time tasks not done, `Quá hạn` first, then due today, then the rest; last line `/ql/viec`. A manager with no open task gets nothing; missed days are not resent; the Boss gets nothing (TEAM-15).
- `@Cron('<Q1> * * *', { name: 'team-photo-purge' })`: messages with `image_asset_id IS NOT NULL AND image_deleted_at IS NULL AND created_at < now - 90 days` → `destroyAuthenticatedAsset(assetId)` then `update { imageDeletedAt: now }`; a failure only logs and waits for the next run. Once per run it also inventories tag `rooms-team-<groupThreadId>` (`listChatPhotoAssets(threadId, 'team')`) for orphan uploads older than 90 days that no message references, but only if a signature has ever been issued (a `settings` marker, LESSONS BE-CHAT-59).

## 4. Concurrency

| Case | Guard |
|---|---|
| Double confirm of a card | `lockTeamProposal` + conditional `updateMany` on `proposalState: 'PENDING'`; 0 rows → `CONFLICT_STATE`; `tasks.source_message_id` unique as the second net (`P2002` → `CONFLICT_STATE`) |
| Confirm racing the 24 h expiry | the confirm predicate also requires `createdAt >= now - 24h`; whoever loses gets `CONFLICT_STATE`, and the row can never be both CONFIRMED and EXPIRED |
| Done twice the same day (DAILY) | `lockTeamTask` + `task_completions` PK `(task_id, on_date)`; `P2002` → `CONFLICT_STATE` |
| Done twice (one-time) | `updateMany({ where: { id, doneAt: null, isActive: true } })`; 0 rows → `CONFLICT_STATE` |
| Undone after midnight | DAILY: `deleteMany({ taskId, onDate: todayHanoi })`; one-time: `updateMany({ where: { id, doneAt: { gte: hanoiMidnight(today) } } })`; 0 rows → `CONFLICT_STATE` |
| Done racing undone | both take `lockTeamTask(tx, taskId)` first, so they serialise |
| Edit / stop racing a stop | `updateMany({ where: { id, isActive: true } })`; 0 rows → `CONFLICT_STATE` |
| Assignee deactivated mid-flight | `lockTeamMember(tx, assigneeId)` (`FOR SHARE` + role/`is_active` recheck) inside the create/confirm transaction (LESSONS BE-CHAT-54..57) |
| Building reassigned mid-flight | the assignee-scope check reads `buildings` in the same transaction as the write |
| Read mark moving backwards (stale tab) | upsert with predicate `lastReadAt < :now`; the fixture must enforce the predicate, not derive it from the update data (LESSONS BE-CHAT-54..57) |
| Two 08:00 runs / restart | `claimDailyRun('task_reminders')` as the first statement of the job transaction |
| Socket pushes out of order | per-thread `pending` promise chain in the gateway |
| Bot answering while the sender loses access | `answer()` re-checks membership of the sender before posting; a non-member's `@bot` never reaches Claude |

## 5. Checkpoints

### CP-2 — Schema, migration, constraints, seed

Tasks: `BE-TEAM-01`. Files: `schema.prisma`, `migrations/20261208000000_team_chat_tasks/migration.sql`, `constraints.sql`, `check-constraints.mjs`, `seed.ts`, `seed.spec.ts`, `PROGRESS.md`. Needs **Q1 answered? no** — needs the owner's **OK before applying the migration to any database**.

**Done when**: `npx prisma validate` OK; `npx prisma migrate diff --from-schema-datamodel <old> --to-schema-datamodel <new>` matches the hand-written SQL; `node prisma/check-constraints.mjs . prisma` green with the real printed count; `npm run test -- seed` green.

**Tests**: the 11 DB-checker scenarios of §3 plus `seed.spec.ts` (`EXPECTED_COUNTS` with `teamThread: 1`, idempotent second run, same snapshot).

### CP-3 — BE core: membership, REST, images, socket

Tasks: `BE-TEAM-02`, `BE-TEAM-03`, `BE-TEAM-12`, `BE-TEAM-04`. Files: `team-membership.ts`, `team-chat.service.ts`, `team-chat.controller.ts`, `team-chat.events.ts`, `team-chat.gateway.ts`, `team-locks.ts`, `dto/team-chat.dto.ts`, `team-chat.module.ts`, `files.service.ts` (`scope` argument), `app.module.ts` + `prisma.service.spec.ts`, `jobs/team.job.ts` (purge part), specs.

**Done when**: `npm run test -- team-chat files team.job` green; `npm run lint`; `npx tsc --noEmit -p tsconfig.build.json` (not `npm run build`, LESSONS ACC-11).

**Tests** — `team-membership.spec.ts`, `team-chat.service.spec.ts`, `team-chat.http.spec.ts`, `team-chat.gateway.spec.ts`, `team.job.spec.ts`:

- TEAM-01 happy: BOSS and an active MANAGER both read the GROUP and send.
- TEAM-01 permission: TENANT, GUEST, a manager with `isActive = false`, a locked and a deleted account → `NOT_FOUND` on **every** team route; no token → `UNAUTHENTICATED`; `mustChangePassword` → `PASSWORD_CHANGE_REQUIRED`.
- TEAM-01 mid-flight: the account is deactivated after the token was issued → the in-transaction recheck still returns `NOT_FOUND`.
- TEAM-03 validation: empty body, whitespace only, 2001 characters, a NUL character, neither body nor image, an unknown field → `VALIDATION_FAILED` with `fields`; 1 character and 2000 characters → accepted.
- TEAM-03 history: 60 messages, default page → the 50 newest + `hasMore: true`; `beforeId` returns the previous page; grouping by Hà Nội day is checked on a message at 23:30 and one at 00:10 (different days).
- TEAM-06: 100 sends in a row all succeed (no limit; CHAT-59 must not apply).
- TEAM-05: the mark only moves forward (a stale request with an older instant leaves it unchanged); unread excludes my own messages; `GET /threads` counts match.
- TEAM-15 initially tested a read-only BOT_DM for managers. The owner replaced A-49. FE-TEAM-05 and CP-7 cover the private conversations now available to all team accounts.
- TEAM-18 image: `photo-sign` returns `type: 'authenticated'`, folder `team/<threadId>`, tag `rooms-team-<threadId>`; a `publicId` outside the folder → `VALIDATION_FAILED`; reusing an `image_asset_id` → `VALIDATION_FAILED`; `GET …/image` expires in ≤ 300 s; no `CLOUDINARY_URL` → `UPLOAD_NOT_CONFIGURED`; a non-member → `NOT_FOUND`.
- TEAM-18 purge: an image 91 days old → `destroyAuthenticatedAsset` called once, `image_deleted_at` set, message and body kept, the view shows `imageExpired: true` and `GET …/image` → `NOT_FOUND`; exactly 90 days (00:00 and 23:59 Hà Nội) → **not** destroyed; a Cloudinary failure → `image_deleted_at` stays null, no crash, log without content; a second run destroys nothing again (`claimDailyRun`).
- TEAM-04 socket: verify the authenticated handshake, `message`, `proposal` and `read` after commit, access rechecks, reconnection without duplicate listeners, and Engine.IO `Cache-Control: no-store`. The implemented event payloads are listed under Socket `/team`.
- Every new route answers `Cache-Control: no-store`.
- TEAM-17: a logger spy sees no message body, no image id and no task title.

### CP-4 — Bot: `@bot`, tools, cards, tasks REST, viewing post

Tasks: `BE-TEAM-05`, `BE-TEAM-06`, `BE-TEAM-07`, `BE-TEAM-08`. Files: `team-bot.service.ts`, `team-bot-tools.ts`, `team-bot-prompt.ts`, `team-text.ts`, `tasks.service.ts`, `tasks.controller.ts`, `dto/tasks.dto.ts`, `chatbot.service.ts` (tools type), `viewings.service.ts`, specs.

**Done when**: `npm run test -- team-bot tasks viewings` green; `npm run lint`; `tsc --noEmit`.

**Tests** — `team-bot.service.spec.ts` (fake Anthropic client, real tools and services), `tasks.service.spec.ts`, `tasks.http.spec.ts`, `viewings.service.spec.ts`:

- TEAM-07 happy: `POST /me/viewings` (VIEW-01) and `POST /viewings` (VIEW-03) each add exactly one BOT message with "Lịch hẹn mới", the full phone, room code, building name, the hour, the note, `@<tên người phụ trách>` and `/ql/lich-hen?id=<id>`; a building with no active manager mentions the Boss (SCOPE-04).
- TEAM-07 failure: the group post throws → the viewing is still saved and returned, one warn line without content; the VIEW-19 email is sent exactly as before (unchanged assertion).
- TEAM-08 scope: only the `@bot` message and its image reach the fake client — assert the exact `messages` array (one user message), no earlier message, no viewing/tenant/guest data; `@BOT`, `  @bot …` (leading spaces) and `@bot` alone are all recognised; a body that merely contains `@bot` in the middle is not.
- TEAM-08 non-task: "@bot ảnh này là gì?" with a photo → the short capability line, no task, no tool write.
- TEAM-08 unavailable: no `ANTHROPIC_API_KEY` and a provider error → the BOT message `Trợ lý đang bận, vui lòng thử lại hoặc làm ở trang Việc.`; the human message is kept and the request that sent it still returned 201.
- TEAM-08 limits: 6 model calls and a 25 s timeout are passed to `ask`.
- TEAM-09 `find_assignee`: by name, by building code `CG01`, by building name, by district `Cầu Giấy`; result carries no phone and no email; a building with no active manager returns the Boss; two matches → the bot asks and writes nothing.
- TEAM-09 `find_task`: a manager sees only their own open tasks; the Boss sees everyone's; a stopped task is not returned.
- TEAM-09 `propose_task`: writes exactly one TASK_PROPOSAL and **no** task row; invalid arguments (title 201 chars, `dueDate` yesterday, inactive building, a building outside the assignee's scope, an unknown `assigneeId`, an extra field) write nothing and return a Vietnamese error to the model.
- TEAM-09 `mark_task_done`: a manager writing "@bot xong việc liên hệ khách" ticks **today's** completion at once and the bot posts `Đã xong: <việc> (@<tên>)` with a "Hoàn tác" payload; a task of another manager → nothing changed.
- TEAM-10 card: the Boss's card for the Cầu Giấy manager shows "Giao cho", "Tòa", "Việc", "Lặp lại" = `Hằng ngày`, "Hạn"; a change card shows old and new values, a stop card shows "Dừng việc".
- TEAM-10 confirm: "Xác nhận" creates exactly **one** task and posts `Đã giao: <việc> cho @<tên>`; confirming twice → `CONFLICT_STATE`; two parallel confirms → one task, one `CONFLICT_STATE`; another user confirming → `NOT_FOUND`; "Hủy" → CANCELLED and no task; CONFIRMED/CANCELLED/EXPIRED again → `CONFLICT_STATE`.
- TEAM-10 expiry: a PENDING card 24 h + 1 min old becomes EXPIRED when read and cannot be confirmed; at 23 h 59 it can.
- TEAM-11: a MANAGER card for another member → confirm gives `FORBIDDEN` and no task; a MANAGER assigning to themself works; the Boss assigns to anyone including the Boss; `POST /staff/tasks` follows the same rule.
- TEAM-11 mid-flight: the assignee is deactivated between the card and the confirm → `FORBIDDEN`, no task.
- TEAM-12: `title` 0 / 201 chars → `VALIDATION_FAILED`; 1 and 200 accepted; `dueDate` = yesterday → rejected, today accepted; an inactive building and a building outside the assignee's scope → rejected; a one-time task past its `due_date` is `overdue: true` until done; a DAILY task appears from its creation date and ends after its `due_date`; month-end dates (30/11, 31/12) and `Asia/Ho_Chi_Minh` midnight are checked.
- TEAM-13 done/undone: the assignee and the Boss may tick; the creator who is neither → `FORBIDDEN`; DAILY done twice the same day → `CONFLICT_STATE`; undone the same day works, the next Hà Nội day → `CONFLICT_STATE`; one-time done then undone works once.
- TEAM-13 edit/stop: the creator and the Boss may edit `title`, `due_date`, `building_id` and stop; a stopped task edited again → `CONFLICT_STATE`; `assignee_id` in the body → `VALIDATION_FAILED`; no delete route exists.
- TEAM-13 line: each page change posts exactly one BOT line with the right verb; a confirmed card posts only the TEAM-10 line; a failing post does not fail the task write (one warn, no title in the log).
- TEAM-13 views: `view=today|overdue|upcoming` match the spec's grouping for a manager and for the Boss; `assigneeId` of another person is ignored for a manager (own tasks only) and applied for the Boss; an unknown query field → `VALIDATION_FAILED`.
- A-48: no `audit_logs` row is written by any task route (count before/after).

### CP-5 — Jobs: 08:00 reminder (+ the night purge finished in CP-3)

Tasks: `BE-TEAM-09`, `BE-TEAM-11`, `BE-TEAM-10`. Files: `jobs/team.job.ts`, `jobs/job-state.ts`, `app.module.ts`, `chatbot/page-guides.ts` (+ spec), `prisma.service.spec.ts`, `team.job.spec.ts`. Needs **Q1** (purge time) and **Q2** (deactivated manager's tasks).

**Done when**: `npm run test` (whole backend) green with the real count; `npm run lint`; `npx tsc --noEmit -p tsconfig.build.json`; `node prisma/check-constraints.mjs . prisma` still green.

**Tests**:

- TEAM-16 happy: two managers with open tasks → one BOT message each in their own BOT_DM, created on first use; the message lists today's DAILY tasks, then `Hôm qua chưa xong`, then `Quá hạn`, then due today, then the rest, and ends with `/ql/viec`.
- TEAM-16 empty: a manager with no open task gets nothing; an inactive manager gets nothing; the Boss gets nothing.
- TEAM-16 idempotence: two runs the same day → one message (`claimDailyRun`); a restart in the same day → nothing new; a day skipped (server off) is **not** resent the next day.
- TEAM-16 boundaries: a DAILY task created today appears; one whose `due_date` was yesterday does not; a one-time task due today is in "due today", one due yesterday in `Quá hạn`; computed at `Asia/Ho_Chi_Minh` 08:00 across a month end.
- Cron registration: `'0 8 * * *'` and the Q1 purge expression, both with `timeZone: 'Asia/Ho_Chi_Minh'`; `ScheduleModule` still off when `NODE_ENV = 'test'`; the bootstrap catch-up runs at most once.
- BE-TEAM-11: `page-guides.spec.ts` lists `/ql/nhom` and `/ql/viec` in area `staff`; the Vietnamese wording is shown to the owner at the checkpoint.
- `prisma.service.spec.ts`: the AppModule module and controller lists include `TeamChatModule`, `TeamChatController` and `TasksController` (LESSONS BE-P2-10, GL-04).

### CP-6 — Frontend `/ql/nhom` và `/ql/viec`

`FE-TEAM-01..08` dùng `Source/frontend/src/features/team/`, hai trang staff, router, menu staff và bộ test frontend. Dùng UI kit hiện có. Đặc tả 22 ghi tiếng Việt cho tính năng này, còn LOC-01/UI-01 quy định tiếng Việt và tiếng Anh cho khu staff. Giữ lựa chọn ngôn ngữ của khung staff và đối chiếu các nhãn tiếng Việt “Thành viên”, “Giao việc”, “Xong”, “Hoàn tác”, “Dừng” với CHAT-40. Dialog hỗ trợ Escape và trả focus về nút mở (KIT-05).

| Task | Triển khai và kiểm thử |
|---|---|
| FE-TEAM-01 · TEAM-03/05/10/13/15/19 | Kiểm tra method, URL, body và kết quả cho GROUP, BOT_DM, ảnh, đọc, đề xuất, thành viên và việc theo bảng HTTP. `GET /staff/tasks` chỉ nhận các bộ lọc `assigneeId`, `view`. Cache theo tài khoản và thread. |
| FE-TEAM-02 · TEAM-04/05 | Nhận `message`, `proposal`, `read` trên `/team`. Tin REST và push cùng `id` hiện một lần. Khi mất socket, vẫn gửi qua REST, tải lại sau mỗi 15 giây và đồng bộ khi kết nối lại. Chỉ đánh dấu thread đang xem. |
| FE-TEAM-03 · TEAM-01/03/07/18/19 | Chỉ hiện tab “Nhóm Rooms” khi `GET /threads` trả GROUP. Ghép các trang `beforeId` theo thứ tự cũ đến mới và theo ngày Hà Nội. Cho gửi chữ (1–2000 ký tự sau trim, không NUL), một ảnh hoặc cả hai. Kiểm tra JPG/PNG/WebP ≤ 5 MB, cạnh dài ≤ 1568 px, URL ảnh riêng và “Ảnh đã hết hạn”. Tin lịch hẹn hiển thị nguyên số điện thoại, người phụ trách và liên kết `/ql/lich-hen?id=<id>` từ `body`. |
| FE-TEAM-03 · TEAM-19 | Mọi thành viên GROUP mở danh sách bằng “Thành viên”. Chỉ Boss thấy nút biểu tượng người có dấu cộng cạnh đó để thêm quản lý từ `candidates` hoặc gỡ quản lý trong `members`. Boss luôn trong nhóm. Sau thay đổi, tải lại danh sách và các thread. Quản lý bị gỡ mất tab và lịch sử GROUP trên màn hình, vẫn dùng DM và Việc. Khi được thêm lại, quản lý đọc được cả lịch sử cũ. |
| FE-TEAM-04 · TEAM-09/10/13 | Thẻ giao hiện người nhận, tòa nếu có, việc, lặp lại và hạn. Thẻ sửa hiện giá trị cũ/mới, thẻ dừng hiện “Dừng việc”. Chỉ người có `payload.senderId` trùng tài khoản và thẻ `PENDING` thấy “Xác nhận”/“Hủy”. Hiển thị trạng thái xác nhận, hủy hoặc hết hạn sau 24 giờ. Thông báo `task_done` chỉ có “Hoàn tác” cho `reportedById` hoặc Boss trong cùng ngày Hà Nội. Kiểm tra `CONFLICT_STATE` và tải lại trạng thái (UI-05). |
| FE-TEAM-05 · TEAM-08/15/16 | “Bot nhắc việc” cho cả Boss và mọi quản lý còn hoạt động, kể cả ngoài GROUP. Gửi `{ body }` vào DM riêng, chỉ chữ 1–2000 ký tự sau trim, không NUL và không cần `@bot`. Bot trả lời về số liệu theo quyền, cách dùng trang và tra việc. Thay đổi việc thực hiện ở GROUP hoặc trang Việc. Nhắc 08:00 và link `/ql/viec` dành cho quản lý có việc mở. |
| FE-TEAM-05 · TEAM-10/15 | Trong DM Boss, thẻ `TASK_PROPOSAL` có `payload.type = 'group_post'` hiển thị `payload.text` và nút cho chính Boss. Xác nhận đăng đúng một tin BOT lên GROUP với hậu tố ` (Boss nhờ)`. Hủy hoặc hết hạn 24 giờ chỉ đổi trạng thái thẻ. Quản lý có thể nhờ `@bot` nhắn chung ngay trong GROUP. |
| FE-TEAM-06 · TEAM-11..14 | Hiển thị `group` do BE trả về dưới “Hôm nay”, “Quá hạn”, “Sắp tới”. Kiểm tra việc hằng ngày, việc một lần không hạn, ngày hoàn tất và ranh giới nửa đêm Hà Nội. Dùng `canDone`, `canEdit`, `doneToday` cho nút xong/hoàn tác, sửa, dừng. Boss lọc theo người và giao cho mình hoặc bất kỳ quản lý đang hoạt động (kể cả ngoài GROUP). Quản lý chỉ xem và tự giao việc. Giữ nhãn tài khoản đã khóa, một dòng bot cho mỗi thay đổi từ trang, và lỗi/xung đột do BE trả về. |
| FE-TEAM-07 · TEAM-05/14 | Gắn hai route vào khu staff, kiểm tra điều hướng của Boss/quản lý và chặn khách/người thuê. “Nhóm” cộng `unread` của tất cả thread được trả về. “Việc” đếm việc **của chính tài khoản** thuộc `overdue` cộng `today` chưa `doneToday`. Kiểm tra bộ lọc người của Boss, đánh dấu đã đọc, xong/hoàn tác và số về 0. |
| FE-TEAM-08 | Từ `Source/frontend` chạy `npm run test:components`, `npm run lint` và `npm run build`. Đưa test CP-6 vào danh sách thực sự được `test:components` chạy và cập nhật các test menu/router hiện có. |

### CP-7 — QA và nghiệm thu trên trình duyệt

`QA-TEAM-01` kiểm tra luồng với backend thật. `QA-TEAM-02` kiểm tra hai phiên Boss và quản lý trên desktop và 360 px. Ghi kết quả quan sát vào `docs/phase-8-team-chat/p8-qa-checklist.md`, cập nhật tiến độ và các task tương ứng.

| Kịch bản | Kết quả để nghiệm thu |
|---|---|
| Thành viên (TEAM-01/05/19) | Boss thêm, gỡ rồi thêm lại quản lý bằng nút dấu cộng. Cả hai thấy danh sách khi cùng ở GROUP và thấy một dòng bot cho mỗi thay đổi mà họ có quyền đọc. Lúc ở ngoài, quản lý vẫn dùng được DM và Việc, không xem hoặc nhận push GROUP. Khi quay lại đọc được lịch sử. Tài khoản bị khóa mất toàn bộ quyền. |
| Nhóm và Việc (TEAM-07..14/18) | Kiểm tra lịch hẹn khách đặt và nhân viên đặt, đường dẫn và số điện thoại. Dùng ảnh sửa vòi để giao việc hằng ngày, xác nhận đúng một lần, kiểm tra xác nhận lặp, hủy/hết hạn và phạm vi tự giao của quản lý. Kiểm tra ảnh hết hạn và câu hỏi ngoài phạm vi ảnh. Báo xong và hoàn tác cùng ngày. Một thay đổi từ trang Việc hiện đúng một dòng trong nhóm và cập nhật badge của người nhận. |
| Hội thoại riêng (TEAM-08/15/16) | Mỗi phiên chỉ xem và gửi chữ vào DM của mình. So sánh câu hỏi số liệu trong GROUP và DM theo quyền người hỏi. Boss xác nhận một bản nháp, thấy hậu tố “(Boss nhờ)” đúng một lần trong GROUP. Hủy hoặc quá hạn giữ bản nháp khỏi GROUP. Đối chiếu nhắc 08:00 cho quản lý có việc, quản lý không có việc và lần khởi động lại trong ngày. |
| Hiển thị và đồng bộ (TEAM-04/05/14, KIT-05) | Đối chiếu hai badge giữa các phiên, gồm khi Boss lọc việc người khác. Ngắt socket, gửi bằng REST và kiểm tra đồng bộ lại. Ở 360 px kiểm tra tab, ô nhập, thẻ, biểu tượng quản lý và hộp thoại thành viên bằng bàn phím. |

Chạy bộ kiểm tra từ đúng thư mục ứng dụng và ghi số thực tế cho `npm run test` (BE), `npm run test:components` (FE), lint hai app, build FE, `npx tsc --noEmit -p tsconfig.build.json` (BE) và DB checker trong đợt QA. Ghi riêng ngoại lệ nền CON-02 chủ dự án đã chấp nhận ở BE-TEAM-10 nếu vẫn gặp. Kèm toàn văn nhận xét reviewer và kết quả đi thử với Anthropic/Cloudinary thật, phân biệt phần tự động với những bước chủ dự án đã thực hiện.

## 6. Quyết định chủ dự án đã chốt ngày 08/12/2026

- Q1 (TEAM-18). Job xóa ảnh đã quá hạn chạy lúc 03:50 giờ Hà Nội.
- Q2 (TEAM-13). Giữ việc của quản lý bị khóa. Boss thấy tên kèm “(tài khoản đã khóa)” và có thể dừng hoặc giao lại thành việc mới.
- Q3 (TEAM-14). Badge “Việc” tính việc quá hạn cộng việc hôm nay chưa xong của chính tài khoản đang đăng nhập. Hai số đếm ở menu được kiểm thử riêng trong FE-TEAM-07.

## 7. `[ASSUMPTION]`s from the original backend design

- **A1** An account that is locked or deleted has `users.is_active = false`, so membership (TEAM-01) is `role ∈ {BOSS, MANAGER} AND is_active`, rechecked inside every transaction and on every socket delivery.
- **A2** `POST /staff/team/messages` takes `{ body?, image?: TeamPhotoRef }` (`assetId`, `publicId`, `version`, `format`) instead of the bare `imageAssetId` of TEAM-03's shorthand, so the BE can verify the asset against Cloudinary metadata as CHAT-55 does (LESSONS BE-P3-04). Only the asset id is stored.
- **A3** The link ids of a BOT / TASK_PROPOSAL message (viewing, task, completion) live in `team_messages.payload`; the only new FK of that kind is `tasks.source_message_id`.
- **A4** `task_completions` has no `done_by_id`. On the task page TEAM-13 uses the assignee or Boss. On the group notice TEAM-10 uses `payload.reportedById` or Boss.
- **A5** The `@bot` photo is downloaded by the BE through its own 5-minute signed URL (5 s timeout, ≤ 5 MB) and sent to Claude as a base64 block like CHAT-11; the media type comes from the response `content-type`, and a failed download means the bot answers from the text alone.
- **A6** A read mark is `now()` at request time with a forward-only predicate; unread = messages after the mark that are not mine.
- **A7** `ChatbotService.ask`'s `tools` parameter is widened to the SDK's runnable-tool type so the team tools can be passed; no behaviour change for the other three bots.
- **A8** A card's 24 h expiry is applied lazily by a conditional `updateMany` on every history read and confirm attempt (A-43), with no cron.
- **A9** Both jobs live in one `TeamJobs` class, and `DailyJob` gains `'task_reminders'` and `'team_photo_purge'`.
- **A10** Team photos use folder `team/<groupThreadId>` and tag `rooms-team-<groupThreadId>`, added through a `scope: 'chat' | 'team' = 'chat'` argument on `signChatPhoto` / `verifyChatPhoto` / `listChatPhotoAssets`; no existing caller or spec changes.
- **A11** CP-6 uses the published REST types listed under HTTP contracts (UI-06).
- **A12** `GET /staff/team/threads` returns at most 2 rows (the GROUP and the caller's BOT_DM), so no pagination.

## 8. Dependencies

None new. `socket.io`, `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io-client`, `@anthropic-ai/sdk`, `@nestjs/schedule` are all already installed for Phase 6/7.
