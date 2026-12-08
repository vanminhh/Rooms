# 22 · Nhóm nội bộ, bot giao việc và nhắc việc (team chat, tasks)

Decision: D-55 in [00-overview.md](00-overview.md) (owner 08/12/2026). Assumptions: A-43..A-49. Plan: `docs/phase-8-team-chat/plans/TEAM/PLAN.md`.

Boss and the managers share one internal group, like a team chat. A bot ("Trợ lý Rooms") posts every new viewing there at once, so nobody misses a customer. On request, the bot turns a message such as "@bot thêm task liên hệ khách mỗi ngày cho quản lý Cầu Giấy" into a task, after the sender confirms it. Every morning the bot also sends each manager a private message with that day's tasks and the ones not done yet. Staff app only, Vietnamese only (LOC-01). Tenants, guests and visitors never see any of this.

## Group and messages

| ID | Rule |
|---|---|
| **TEAM-01** | Members: there is exactly one group for the whole chain. Its members are derived and never stored: the BOSS plus every MANAGER with `is_active = true` who is not locked or deleted. A manager who is deactivated, locked or deleted loses access at once (the socket check included, TEAM-04); their old messages stay under their name. Anyone else gets `NOT_FOUND` from every team route. |
| **TEAM-02** | Storage: `team_threads` (`kind` GROUP \| BOT_DM, `user_id` = the manager of a BOT_DM, null for the GROUP; one GROUP, at most one BOT_DM per user), `team_messages` (thread, `kind` TEXT \| BOT \| TASK_PROPOSAL, `sender_id`, `body`, `payload` JSON, `proposal_state` PENDING \| CONFIRMED \| CANCELLED \| EXPIRED, time) and `team_read_marks` (thread, user, `last_read_at`). A TEXT message has a sender; BOT and TASK_PROPOSAL messages have none. Only a TASK_PROPOSAL has `payload` and `proposal_state`. Nothing is hard-deleted (G-05, A-45). |
| **TEAM-03** | Sending to the GROUP: `POST /staff/team/messages { body }`, `body` 1–2000 characters after trim, no NUL, no other field (`VALIDATION_FAILED`). Text only, no image (A-44). Messages are never edited or deleted. History: `GET /staff/team/threads/:id/messages?beforeId=`, newest first in pages of at most 50, shown oldest to newest and grouped by Hà Nội day. Every response has `Cache-Control: no-store`. |
| **TEAM-04** | Real time with socket.io, namespace `/team`, built the same way as CHAT-54: joined with the access JWT and checked like `JwtAuthGuard` and TEAM-01 / TEAM-12 on every delivery. The socket only pushes after the database commit (new message, proposal state change, read mark). Sending always goes through REST. When the socket is down, the page refetches every 15 s and reconnects by itself. |
| **TEAM-05** | Read marks: each member has their own mark per thread (`POST /staff/team/threads/:id/read`). A mark only moves forward. The staff menu items "Nhóm" and "Việc của tôi" show unread counts (TEAM-14). |
| **TEAM-06** | At most 60 GROUP messages per account per hour → `TOO_MANY_REQUESTS`. This counter is separate from CHAT-59 (A-46). |

## Bot in the group

| ID | Rule |
|---|---|
| **TEAM-07** | New viewing: right after a viewing is saved, by a guest (`POST /me/viewings`, VIEW-01) or by staff (`POST /viewings`, VIEW-03, A-47), the bot posts one BOT message in the GROUP. Its fields: "Lịch hẹn mới", the guest's name and phone, the room code and building name, the date and hour, the note if any, "@<tên người phụ trách>" (the building's active manager, else Boss, SCOPE-04), and a link `/ql/lich-hen?id=<viewingId>`. The phone is shown in full (owner 08/12/2026). Like VIEW-19, it is posted after the transaction, and a failure is logged without its content and never fails the booking. The text is built by the BE; nothing about the viewing goes to Claude. The VIEW-19 email is unchanged. |
| **TEAM-08** | Command: a GROUP message whose trimmed body starts with `@bot` (case-insensitive) is saved like any message and then answered by the bot after the commit. Only that message's text is sent to Claude (Claude Haiku 5.5, `ANTHROPIC_API_KEY`), with today's Hà Nội date and the sender's role. No earlier messages, no viewing data, nothing about a tenant or guest. The bot handles only "giao việc / thêm task". For anything else it replies with a short line on what it can do. It uses at most 6 model calls and 25 s, as CHAT-21. When the key is missing or the provider fails, the bot posts "Trợ lý đang bận, vui lòng thử lại hoặc giao việc ở trang Việc." This is an owner-approved exception to CHAT-62 for the team group only; tenant manager chat keeps CHAT-62. |
| **TEAM-09** | Bot tools: `find_assignee(text)` is read-only. It returns candidates among active managers and the Boss, matched by name, or by building code, name or district (`buildings.district`). Each candidate carries only user id, display name, role and the code, name and district of their buildings, with no phone or email. A building with no active manager gives the Boss (SCOPE-04). `propose_task({ assigneeId, buildingId?, title, repeat, dueDate? })` writes nothing but one TASK_PROPOSAL message in the GROUP, after the BE validates the arguments as TEAM-10. If several managers match ("Cầu Giấy" with two buildings of two managers) or none does, the bot asks which one and proposes nothing. |
| **TEAM-10** | Proposal card: shows "Giao cho", "Tòa" (if any), "Việc", "Lặp lại" ("Một lần" / "Hằng ngày") and "Hạn". Only the sender of the `@bot` message sees "Xác nhận" and "Hủy" (A-43). `POST /staff/team/proposals/:id/confirm` and `/cancel` change `proposal_state` from PENDING by a conditional update; any other state, or another user, → `CONFLICT_STATE` / `NOT_FOUND`. Confirming re-checks the TEAM-11 rights at that moment and creates the task in the same transaction (`tasks.source_message_id` unique). The bot then posts "Đã giao: <việc> cho @<tên>". A PENDING proposal older than 24 h becomes EXPIRED when anyone reads it or tries to confirm it (A-43). |

## Tasks

| ID | Rule |
|---|---|
| **TEAM-11** | Who assigns: the BOSS may assign a task to any member of TEAM-01, the Boss included. A MANAGER may assign only to themself. A task from the page (`POST /staff/tasks`) and a task from a proposal follow the same rules. Anything else → `FORBIDDEN`. |
| **TEAM-12** | Task fields: `title` 1–200 characters, `assignee_id`, optional `building_id` (active, and within the assignee's scope when the assignee is a manager), `created_by_id`, `repeat` NONE \| DAILY, optional `due_date` (a Hà Nội `date`, not before today when created), `done_at`, `is_active`, `source_message_id`. Kinds: **Một lần** (`repeat = NONE`): done once (`done_at`). `due_date` is the deadline; after it the task is "Quá hạn" until done. **Hằng ngày** (`repeat = DAILY`): appears every day from its creation date, and is ticked done per Hà Nội day in `task_completions (task_id, on_date)`. An optional `due_date` is its last day; after that it ends by itself. |
| **TEAM-13** | Changes: the assignee or the Boss ticks done (`POST /staff/tasks/:id/done`) and may undo it the same day (`/undone`). For a DAILY task, done and undone apply to today only. The creator or the Boss edits `title`, `due_date` and `building_id`, or stops the task (`is_active = false`, "Dừng"). Nobody deletes a task (G-05). The assignee cannot be changed: stop the task and give a new one. Status changes use conditional updates (`CONFLICT_STATE` on 0 rows). No audit row (A-48). |
| **TEAM-14** | Pages: `/ql/nhom`, "Nhóm", has two tabs: "Nhóm Rooms" (the GROUP with its proposal cards) and "Bot nhắc việc" (the BOT_DM, managers only). `/ql/viec`, "Việc", shows "Hôm nay", "Quá hạn" and "Sắp tới". A manager sees their own tasks. The Boss sees everyone's, with a filter by person and the "Giao việc" form; a manager's form only assigns to themself. Unread badges appear on both menu items (TEAM-05). |

## Morning reminder

| ID | Rule |
|---|---|
| **TEAM-15** | Each active manager has one BOT_DM thread with the bot, created on first use. Only the bot writes in it; the manager reads it and marks it read, and sending there → `FORBIDDEN` (A-49). The Boss has no BOT_DM. |
| **TEAM-16** | Every day at 08:00 `Asia/Ho_Chi_Minh` (and once at app start if today's run has not happened, as D-21 / D-44(4)), each active manager with at least one open task gets one BOT message in their BOT_DM. It lists: today's DAILY tasks; DAILY tasks not ticked yesterday ("Hôm qua chưa xong"); one-time tasks not done, overdue first ("Quá hạn"), then those due today, then the rest; a link to `/ql/viec`. A manager with no open task gets nothing. Missed days are not resent. The job is idempotent (`claimDailyRun`). |

## Privacy

| ID | Rule |
|---|---|
| **TEAM-17** | Team message text and task titles are never logged and never written to `audit_logs`. Only `@bot` messages (TEAM-08) and the tool results of TEAM-09 go to Claude. The guest phone in TEAM-07 is visible to every member, by owner decision on 08/12/2026. |

Routes (all JSON `{ data }`, `no-store`, roles BOSS and MANAGER, plus TEAM-01): `GET /staff/team/threads` lists the visible threads with their unread counts; `GET /staff/team/threads/:id/messages`; `POST /staff/team/messages`; `POST /staff/team/threads/:id/read`; `POST /staff/team/proposals/:id/confirm|cancel`; `GET /staff/tasks?assigneeId=&view=today|overdue|upcoming`; `POST /staff/tasks`; `PATCH /staff/tasks/:id`; `POST /staff/tasks/:id/done|undone|stop`. No new error code.

## Acceptance

- [ ] A guest booking and a manual booking each put one "Lịch hẹn mới" message in the group, seen live by Boss and every manager; a failing bot post still saves the booking (TEAM-07).
- [ ] Boss: "@bot thêm task liên hệ khách mỗi ngày cho quản lý Cầu Giấy" gives a card for the Cầu Giấy manager, DAILY. Pressing "Xác nhận" creates exactly one task, and confirming twice gives `CONFLICT_STATE` (TEAM-09, TEAM-10).
- [ ] A manager asking the bot to give a task to another manager gets no task: the card cannot be confirmed (`FORBIDDEN`, TEAM-11).
- [ ] The 08:00 job sends one message per manager with open tasks, none to a manager without, and nothing twice on a restart (TEAM-16).
- [ ] A deactivated manager gets `NOT_FOUND` on every team route and receives no socket push (TEAM-01).
