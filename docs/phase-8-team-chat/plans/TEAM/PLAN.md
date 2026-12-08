# PLAN — Team group, bot tasks and reminders (D-55, TEAM-01..18)

Phase 8. Spec: `docs/spec/22-team-chat.md` (owner-approved, commit `be77d49`), D-55 + A-43..A-49 in `docs/spec/00-overview.md`.
CP-1 (`SPEC-TEAM-01`) is already done. This plan covers CP-2..CP-7; one CP = one session, the owner verifies and commits.

Language: plan in English, every user-visible string in Vietnamese exactly as in the spec (staff app, LOC-01, no English).

## 1. Goal and scope

**In scope**

- One internal group (Boss + active managers), derived membership, never stored (TEAM-01).
- Storage `team_threads` / `team_messages` / `team_read_marks` / `tasks` / `task_completions` (TEAM-02, TEAM-12).
- REST send/history/read + socket.io namespace `/team` for push only (TEAM-03..05), no message limit (TEAM-06).
- One private photo per message, signed view URL, 90-day destroy job (TEAM-18).
- Bot: viewing post (TEAM-07), `@bot` command with optional photo (TEAM-08), 5 tools (TEAM-09), cards with confirm/cancel/expire (TEAM-10).
- Tasks: rights (TEAM-11), fields and kinds (TEAM-12), changes + one bot line per page change (TEAM-13).
- Pages `/ql/nhom` and `/ql/viec` with unread badges (TEAM-14).
- BOT_DM read-only thread (TEAM-15) and the 08:00 reminder job (TEAM-16).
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
| Socket gateway shape, engine `no-store`, per-delivery recheck, ordered delivery queue | `chatbot/manager-chat.gateway.ts:ManagerChatGateway` (`afterInit`, `authenticate`, `currentActor`, `push`) | copy structure, namespace `/team`, rooms `team:<threadId>` |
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
| Menu badge | `layouts/StaffLayout.tsx:40,73` (`useStaffChat` → `unread`, `badge`) | `useTeamUnread` → badges on "Nhóm" and "Việc" |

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
| `user_id` | Int? → `users.id` **ON DELETE RESTRICT** | manager of a BOT_DM, null for the GROUP |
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
| `POST /staff/team/threads/:id/read` | — | `{ ok: true }` | `NOT_FOUND` |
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

Types (signatures only):

```ts
interface TeamThreadView { id: number; kind: 'GROUP' | 'BOT_DM'; title: string; unread: number; lastMessageAt: string | null }
interface TeamMessageView {
  id: number; kind: 'TEXT' | 'BOT' | 'TASK_PROPOSAL'; mine: boolean; senderName: string | null;
  body: string | null; hasImage: boolean; imageExpired: boolean; createdAt: string;
  payload: TeamPayload | null; proposalState: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED' | null;
  canConfirm: boolean; canUndo: boolean; mentions: string[];
}
type TeamPayload =
  | { type: 'viewing'; viewingId: number; link: string }
  | { type: 'proposal'; action: 'CREATE' | 'CHANGE'; assigneeName: string; assigneeId: number; title: string;
      repeat: 'NONE' | 'DAILY'; buildingCode?: string; dueDate?: string | null; taskId?: number;
      stop?: true; before?: { title?: string; buildingCode?: string | null; dueDate?: string | null } }
  | { type: 'task_done'; taskId: number; title: string; assigneeName: string; onDate: string | null }
  | { type: 'task_change'; taskId: number; action: 'CREATED' | 'UPDATED' | 'STOPPED' | 'DONE' | 'UNDONE'; title: string };
interface TeamPhotoRef { assetId: string; publicId: string; version: number; format: string }
interface TaskView {
  id: number; title: string; assigneeId: number; assigneeName: string; buildingId: number | null; buildingCode: string | null;
  repeat: 'NONE' | 'DAILY'; dueDate: string | null; doneAt: string | null; doneToday: boolean;
  isActive: boolean; overdue: boolean; canDone: boolean; canEdit: boolean;
}
class CreateTaskDto { assigneeId: number; buildingId?: number; title: string; repeat: 'NONE' | 'DAILY'; dueDate?: string }
class UpdateTaskDto { title?: string; buildingId?: number | null; dueDate?: string | null }
class SendTeamMessageDto { body?: string; image?: TeamPhotoRef }
```

### Membership and access (TEAM-01, TEAM-15)

`team-membership.ts`, the single place:

```ts
function teamMemberWhere(): Prisma.UserWhereInput            // { isActive: true, OR: [{ role: 'BOSS' }, { role: 'MANAGER' }] }
async function assertTeamMember(tx, actor): Promise<void>     // re-reads the row; not a member → NotFoundException
async function assertThreadAccess(tx, actor, threadId)        // GROUP → member; BOT_DM → member AND userId === actor.id
async function lockTeamMember(tx, userId)                     // SELECT … FOR SHARE, then role/isActive recheck
```

- **Per request**: every controller handler calls the service, which opens its transaction and calls `assertTeamMember` / `assertThreadAccess` **inside** it before reading or writing. The JWT guard can run before a deactivation commits (LESSONS BE-CHAT-54..57), so the role/`is_active` recheck is never taken from the token.
- **Per socket delivery**: the gateway copies `ManagerChatGateway.currentActor` (re-verify the access JWT on every push) and then calls `assertThreadAccess`; `NotFoundException` → `socket.leave(room)`, `UnauthorizedException` → `disconnect(true)`. Room membership is only a candidate list.
- Writing in a BOT_DM → `FORBIDDEN` (A-49); `POST /staff/team/messages` always targets the single GROUP thread, so there is no thread id to abuse.

### Socket `/team` (TEAM-04)

`@WebSocketGateway({ namespace: '/team', path: '/socket.io', serveClient: false, maxHttpBufferSize: 4096, allowRequest/cors as in manager-chat.gateway })`, engine `headers` → `Cache-Control: no-store` (LESSONS CHAT-52/54). Handshake `auth: { token }` via `loadAccessActor`; role must be BOSS or MANAGER and `mustChangePassword` false.

| Dir | Event | Payload |
|---|---|---|
| C→S | `join` / `leave` | `{ threadId: number }` → `ack { ok: true } \| { error: 'NOT_FOUND' \| 'VALIDATION_FAILED' \| 'UNAUTHENTICATED' }` |
| S→C | `message` | `TeamMessageView & { threadId }` (`mine` and `canConfirm`/`canUndo` recomputed per recipient) |
| S→C | `proposal` | `{ threadId, messageId, proposalState }` |
| S→C | `read` | `{ threadId, userId, lastReadAt }` |
| S→C | `thread` | `TeamThreadView` (badge refresh, sent to every connected member) |

Deliveries are serialised per thread with the `pending` map of `manager-chat.gateway.ts` so read marks cannot arrive before their message. Events are published **only after** the transaction commits. FE: no connection within 5 s or a disconnect → `refetchInterval: 15_000` + reconnect, exactly as `useManagerChatSocket`.

### Bot in the group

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

`payload = { type: 'viewing', viewingId, link }`, `mentions = ['@<tên>']`.

**`@bot` (TEAM-08).** In `team-chat.service.send()`, after the commit and after publishing the human message: `if (/^@bot\b/i.test(body.trim())) this.bot.answerLater(row)`, which is `void this.answer(row).catch(() => logger.warn('TEAM-08: bot reply failed'))`. `answer()` itself never throws: a missing key or a provider failure (`CHAT_UNAVAILABLE` from `ask`) posts

> `Trợ lý đang bận, vui lòng thử lại hoặc làm ở trang Việc.`

What goes to Claude: the system prompt (today's Hà Nội date, the sender's role, the rule "only tasks"), and **one** user message = the image block (if any) + the message text. No history, no viewing data, no tenant/guest data (TEAM-17). The image is fetched by the BE through its own 5-minute signed URL (`signedContractAssetUrl`) with a 5 s timeout and a 5 MB cap, and sent as a base64 block like `modelMessages` (CHAT-11); media type comes from the response `content-type`, and if the download fails the bot answers from the text alone. Limits: 6 model calls, 25 s (TEAM-08 = CHAT-21). A request that is not about tasks gets one short Vietnamese line about what the bot can do — including "ảnh này là gì?" on a photo.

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
4. Sender check: `payload.senderId !== actor.id` → `NOT_FOUND` (A-43), so only the `@bot` sender ever sees or presses "Xác nhận"/"Hủy" (`canConfirm` in the view).
5. Re-check TEAM-11 / TEAM-13 rights **now** (membership, assignee still active, building still active and in scope) → `FORBIDDEN`.
6. Apply in the same transaction: create the task with `sourceMessageId = messageId` (unique; Prisma `P2002` → `CONFLICT_STATE`), or apply the change/stop to the task **as it is now** with a conditional `updateMany({ where: { id, isActive: true } })`.
7. After commit: post the BOT line `Đã giao: <việc> cho @<tên>` or `Đã cập nhật: <việc>` (or `Đã dừng: <việc>`), and publish `proposal` + `message`.

**Page changes post one bot line (TEAM-13).** `tasks.service.ts` ends every successful write with `postLine(text, payload, origin)` after the commit, in try/catch (a failed post never fails the task write). Wording from `team-text.ts`, `origin = 'PAGE'`:

`<tên> đã giao: <việc>` · `… đã sửa: <việc>` · `… đã dừng: <việc>` · `… đã xong: <việc>` · `… đã hoàn tác: <việc>`

Writes that come from the group use the TEAM-09/TEAM-10 wording instead (`origin = 'BOT'`), so a confirmed card produces exactly one line.

**"Hoàn tác".** The button under a `task_done` notice calls `POST /staff/tasks/:id/undone` — no extra route. Rights: assignee or Boss, same Hà Nội day (TEAM-13); this is exactly "the person who reported it and the Boss", because only those two can tick done. `canUndo` in the view is false on another Hà Nội day, and the FE hides the button then.

**Mentions `@<tên>`.** BOT and TASK_PROPOSAL messages carry `mentions: string[]` built by the BE; the FE wraps exactly those substrings in a highlighted span. Human TEXT messages are not parsed; only a leading `@bot` is highlighted. No mention table, no notification row.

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
- TEAM-15: `POST` into a BOT_DM → `FORBIDDEN`; another manager's BOT_DM → `NOT_FOUND`; the Boss has no BOT_DM in `GET /threads`.
- TEAM-18 image: `photo-sign` returns `type: 'authenticated'`, folder `team/<threadId>`, tag `rooms-team-<threadId>`; a `publicId` outside the folder → `VALIDATION_FAILED`; reusing an `image_asset_id` → `VALIDATION_FAILED`; `GET …/image` expires in ≤ 300 s; no `CLOUDINARY_URL` → `UPLOAD_NOT_CONFIGURED`; a non-member → `NOT_FOUND`.
- TEAM-18 purge: an image 91 days old → `destroyAuthenticatedAsset` called once, `image_deleted_at` set, message and body kept, the view shows `imageExpired: true` and `GET …/image` → `NOT_FOUND`; exactly 90 days (00:00 and 23:59 Hà Nội) → **not** destroyed; a Cloudinary failure → `image_deleted_at` stays null, no crash, log without content; a second run destroys nothing again (`claimDailyRun`).
- TEAM-04 socket: valid handshake connects; `join` the GROUP → `ack { ok: true }`; a sent message arrives as `message` with `mine` per recipient; `read` and `thread` events arrive; no token / bad token / `isActive = false` / old credential version → disconnect, no room joined; a deactivated manager in a room receives **no** push and is removed from it; a rolled-back transaction emits nothing; reconnect re-joins without duplicate listeners; Engine.IO answers `Cache-Control: no-store`.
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

### CP-6 — FE: `/ql/nhom` and `/ql/viec`

Tasks: `FE-TEAM-01..08`. Files: `features/team/*`, `pages/staff/TeamGroupPage.tsx`, `pages/staff/TasksPage.tsx`, `app/routes.tsx`, `layouts/StaffLayout.tsx`, `tests/team/*.test.mjs`, plus every existing route/menu assertion (LESSONS FE-EX-03, FE-P3-01).

**Done when**: `npm run test:components` green (rerun a failing file alone before calling it a regression — LESSONS 13/11/2026); `npm run lint`; `npm run build` run on its own.

**Tests**:

- FE-TEAM-01: exact URLs and query strings, `GET /staff/tasks` built with `URLSearchParams` (no `page`/`limit`), query keys scoped by account (LESSONS FE-P3-03).
- FE-TEAM-02: socket offline → 15 s refetch and an unobtrusive offline state; sending still works through REST; reconnect refetches once.
- FE-TEAM-03: history grouped by Hà Nội day, oldest to newest; the composer disables an empty send, `maxLength` counts the DB characters (LESSONS CHAT-52); one photo, shrunk to ≤ 1568 px, JPG/PNG/WebP ≤ 5 MB, a bigger file refused in the browser; `Ảnh đã hết hạn` instead of a destroyed image; the viewing post renders its `/ql/lich-hen?id=` link and highlights `@<tên>`.
- FE-TEAM-04: a card shows "Giao cho", "Tòa", "Việc", "Lặp lại", "Hạn"; "Xác nhận"/"Hủy" only for the sender; the other members see the state label; after confirm the bot line appears without a reload; `CONFLICT_STATE` shows `error.message` (UI-05); "Hoàn tác" appears under a done notice only for the reporter/Boss and only today.
- FE-TEAM-05: tab "Bot nhắc việc" has no composer; a Boss does not see the tab.
- FE-TEAM-06: "Hôm nay" / "Quá hạn" / "Sắp tới"; done/undone buttons; the Boss sees the person filter and "Giao việc" with any assignee; a manager's form has only themself; edit and "Dừng" with a confirmation; a server `CONFLICT_STATE` is shown and the list refetched.
- FE-TEAM-07: routes `/ql/nhom` and `/ql/viec` are added at the end of the staff children with their page stubs; menu items "Nhóm" and "Việc" with unread badges; a TENANT or GUEST on these URLs is redirected by the guard.
- LOC-01: Vietnamese only, no language switch on these pages; UI only from `src/components/` plus the existing chat panel CSS; Escape closes dialogs and focus returns to the opener (KIT-05).

### CP-7 — QA, reviewer, manual walk

Tasks: `QA-TEAM-01`, `QA-TEAM-02`. Files: `docs/phase-8-team-chat/p8-qa-checklist.md`, `PROGRESS.md`, both `feature_team-chat.md`.

**Done when**: full backend `npm run test`, full frontend `npm run test:components`, both lints, `npm run build` (FE) and `tsc --noEmit` (BE), DB checker — all with the real printed counts; reviewer run once on the uncommitted changes with its full report in the checkpoint; the owner's manual walk with two sessions (Boss + manager), a real `ANTHROPIC_API_KEY` and a real Cloudinary key, at desktop and 360 px.

**Walk = the spec's acceptance list** (TEAM-07 guest + manual booking live in both sessions; the Cầu Giấy DAILY card, double confirm → `CONFLICT_STATE`; the broken-tap photo card vs. "ảnh này là gì?"; "@bot xong việc …" + "Hoàn tác"; a manager's card for someone else → `FORBIDDEN`; a tick on `/ql/viec` posting one line; the 08:00 job once per manager and nothing twice after a restart; an expired image showing "Ảnh đã hết hạn"; a deactivated manager getting `NOT_FOUND` and no push).

## 6. Open questions for the owner

**Answered by the owner 08/12/2026: Q1 a (03:50), Q2 a (keep, Boss sees "(tài khoản đã khóa)"), Q3 a (overdue + due today not done).** Recorded in `docs/spec/22-team-chat.md` TEAM-12, TEAM-14, TEAM-18 and `01-architecture.md`.

**Q1 — What time at night should the image purge run?** (`01-architecture.md` says "time set in the plan"; blocks CP-5, and the cron expression is written in CP-3's job file.)
- a) ★ **03:50** — right after the existing chat purge at 03:30, so the two Cloudinary jobs never overlap.
- b) 02:30 — quieter hour, but further from the other jobs' log window.
- c) Inside the 03:30 chat-purge run — one job less, but one failure then delays both cleanups.

**Q2 — What happens to the open tasks of a manager who is deactivated, locked or deleted?** (TEAM-01 removes their access; the spec does not say what becomes of their tasks. Blocks CP-5 and the Boss's "Việc" list.)
- a) ★ Keep them as they are; the Boss's list still shows them with the note `(tài khoản đã khóa)` so the Boss can stop them or give them again. Nothing automatic, nothing lost.
- b) Stop them automatically (`is_active = false`) when the account is deactivated, with one bot line in the group per task.
- c) Hide them from every list until the account is active again (the work is silently forgotten — not recommended).

**Q3 — What does the unread badge on the menu item "Việc" count?** (TEAM-05/TEAM-14 ask for a badge on both items, but "Việc" is a page, not a thread.)
- a) ★ Open tasks that need attention today: `Quá hạn` + due today not yet done (the number drops to 0 when the day's work is done).
- b) Only `Quá hạn` tasks (a smaller, sharper number).
- c) The unread count of the "Bot nhắc việc" thread (then the badge is really about the reminder, and "Nhóm" + "Việc" can show the same 1).

## 7. `[ASSUMPTION]`s used (technical, no business rule)

- **A1** An account that is locked or deleted has `users.is_active = false`, so membership (TEAM-01) is `role ∈ {BOSS, MANAGER} AND is_active`, rechecked inside every transaction and on every socket delivery.
- **A2** `POST /staff/team/messages` takes `{ body?, image?: TeamPhotoRef }` (`assetId`, `publicId`, `version`, `format`) instead of the bare `imageAssetId` of TEAM-03's shorthand, so the BE can verify the asset against Cloudinary metadata as CHAT-55 does (LESSONS BE-P3-04). Only the asset id is stored.
- **A3** The link ids of a BOT / TASK_PROPOSAL message (viewing, task, completion) live in `team_messages.payload`; the only new FK of that kind is `tasks.source_message_id`.
- **A4** `task_completions` has no `done_by_id`: "Hoàn tác" rights = assignee or Boss on the same Hà Nội day, which is exactly the set "the person who reported it and the Boss" (only those two can tick done).
- **A5** The `@bot` photo is downloaded by the BE through its own 5-minute signed URL (5 s timeout, ≤ 5 MB) and sent to Claude as a base64 block like CHAT-11; the media type comes from the response `content-type`, and a failed download means the bot answers from the text alone.
- **A6** A read mark is `now()` at request time with a forward-only predicate; unread = messages after the mark that are not mine.
- **A7** `ChatbotService.ask`'s `tools` parameter is widened to the SDK's runnable-tool type so the team tools can be passed; no behaviour change for the other three bots.
- **A8** A card's 24 h expiry is applied lazily by a conditional `updateMany` on every history read and confirm attempt (A-43), with no cron.
- **A9** Both jobs live in one `TeamJobs` class, and `DailyJob` gains `'task_reminders'` and `'team_photo_purge'`.
- **A10** Team photos use folder `team/<groupThreadId>` and tag `rooms-team-<groupThreadId>`, added through a `scope: 'chat' | 'team' = 'chat'` argument on `signChatPhoto` / `verifyChatPhoto` / `listChatPhotoAssets`; no existing caller or spec changes.
- **A11** Payload and view shapes (`TeamMessageView`, `TaskView`, `TeamPayload`) are this plan's technical decision; the FE renders what the BE returns (UI-06).
- **A12** `GET /staff/team/threads` returns at most 2 rows (the GROUP and the caller's BOT_DM), so no pagination.

## 8. Dependencies

None new. `socket.io`, `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io-client`, `@anthropic-ai/sdk`, `@nestjs/schedule` are all already installed for Phase 6/7.
