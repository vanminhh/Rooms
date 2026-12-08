# 22 · Nhóm nội bộ, bot giao việc và nhắc việc (team chat, tasks)

Decision: D-55 in [00-overview.md](00-overview.md) (owner 08/12/2026). Assumptions: A-43..A-49. Plan: `docs/phase-8-team-chat/plans/TEAM/PLAN.md`.

Boss and the managers share one internal group, like a team chat. A bot ("Trợ lý Rooms") posts every new viewing there at once, so nobody misses a customer. People talk to the bot in the group with `@bot`, with text and optionally a photo:
- to give a task: a card the sender confirms;
- to change or stop a task: a card the sender confirms;
- to report a task done: done at once, with "Hoàn tác".

Every morning the bot sends each manager a private message with that day's tasks and the ones not done yet. Staff app only, Vietnamese only (LOC-01). Tenants, guests and visitors never see any of this.

## Group and messages

| ID | Rule |
|---|---|
| **TEAM-01** | Members: there is exactly one group for the whole chain. Its members are derived and never stored: the BOSS plus every MANAGER with `is_active = true` who is not locked or deleted. A manager who is deactivated, locked or deleted loses access at once (the socket check included, TEAM-04); their old messages stay under their name. Anyone else gets `NOT_FOUND` from every team route. |
| **TEAM-02** | Storage: `team_threads` has `kind` GROUP \| BOT_DM and `user_id`, the manager of a BOT_DM, null for the GROUP. There is one GROUP and at most one BOT_DM per user. `team_messages` has the thread, `kind` TEXT \| BOT \| TASK_PROPOSAL, `sender_id`, `body`, `image_asset_id`, `image_deleted_at`, `payload` JSON, `proposal_state` PENDING \| CONFIRMED \| CANCELLED \| EXPIRED, and the time. `team_read_marks` has the thread, the user and `last_read_at`. A TEXT message has a sender and a body or an image or both; BOT and TASK_PROPOSAL messages have no sender and no image. A TASK_PROPOSAL always has `payload` and `proposal_state`. A BOT message may have `payload`, the ids it links to (viewing, task, completion for "Hoàn tác"), but never `proposal_state`. Rows are never hard-deleted (G-05); text is kept forever (A-45). Images follow TEAM-18. |
| **TEAM-03** | Sending to the GROUP: `POST /staff/team/messages { body?, image? }`, where `image` is the uploaded asset reference verified against Cloudinary like CHAT-55. `body` is 1–2000 characters after trim, with no NUL. A message needs a body, an image, or both; any other field → `VALIDATION_FAILED`. Messages are never edited or deleted by people. History: `GET /staff/team/threads/:id/messages?beforeId=`, newest first in pages of at most 50, shown oldest to newest and grouped by Hà Nội day. Every response has `Cache-Control: no-store`. |
| **TEAM-04** | Real time with socket.io, namespace `/team`, built the same way as CHAT-54. It is joined with the access JWT and checked like `JwtAuthGuard` and TEAM-01 / TEAM-15 on every delivery. The socket only pushes after the database commit: a new message, a proposal state change or a read mark. Sending always goes through REST. When the socket is down, the page refetches every 15 s and reconnects by itself. |
| **TEAM-05** | Read marks: each member has their own mark per thread, set with `POST /staff/team/threads/:id/read`. A mark only moves forward. The staff menu item "Nhóm" shows the unread count (TEAM-14). |
| **TEAM-06** | No message limit in the group (owner 08/12/2026). CHAT-59 applies only to tenant manager chat. |
| **TEAM-18** | Images (owner 08/12/2026): one per message, JPG, PNG or WebP up to 5 MB. The browser shrinks it to at most 1568 px on the long edge, as CHAT-11. It is uploaded as a private (`authenticated`) Cloudinary asset in the team folder, signed by the BE like CHAT-55 (`POST /staff/team/photo-sign`). Only the asset id is stored. Each view gets a signed URL valid ≤ 5 minutes, after the TEAM-01 check. 90 days after the message was sent, a daily job at 03:50 `Asia/Ho_Chi_Minh` (owner 08/12/2026), plus a catch-up at start-up, destroys the image and sets `image_deleted_at`. The message stays and shows "Ảnh đã hết hạn". If the image cannot be destroyed, it waits for the next run. |

## Bot in the group

| ID | Rule |
|---|---|
| **TEAM-07** | New viewing: right after a viewing is saved, by a guest (`POST /me/viewings`, VIEW-01) or by staff (`POST /viewings`, VIEW-03, A-47), the bot posts one BOT message in the GROUP. Its fields: "Lịch hẹn mới", the guest's name and phone, the room code and building name, the date and hour, the note if any, "@<tên người phụ trách>" (the building's active manager, else Boss, SCOPE-04), and a link `/ql/lich-hen?id=<viewingId>`. The phone is shown in full (owner 08/12/2026). Like VIEW-19, it is posted after the transaction, and a failure is logged without its content and never fails the booking. The text is built by the BE; nothing about the viewing goes to Claude. The VIEW-19 email is unchanged. |
| **TEAM-08** | Command: a GROUP message whose trimmed body starts with `@bot` (case-insensitive) is saved like any message and then answered by the bot after the commit. Only that message goes to Claude (Claude Haiku 5.5, `ANTHROPIC_API_KEY`): its text, its image if any, today's Hà Nội date and the sender's role. No earlier message, no viewing data, nothing about a tenant or guest. The bot handles only tasks: give, change, stop, report done. It uses an image only to understand the task (owner 08/12/2026: a photo of a broken tap can become "Sửa vòi P302"). Any other request, including a general question about a photo, gets a short line on what it can do. It uses at most 6 model calls and 25 s, as CHAT-21. When the key is missing or the provider fails, the bot posts "Trợ lý đang bận, vui lòng thử lại hoặc làm ở trang Việc." This is an owner-approved exception to CHAT-62 for the team group only; tenant manager chat keeps CHAT-62. |
| **TEAM-09** | Bot tools. **Read-only:** `find_assignee(text)` returns candidates among active managers and the Boss, matched by name, or by building code, name or district (`buildings.district`). Each candidate carries only user id, display name, role and the id, code, name and district of their buildings (owner BE-TEAM-06 part A, 08/12/2026), with no phone or email. A building with no active manager gives the Boss (SCOPE-04). `find_task(text)` returns the sender's open tasks: for the Boss, every open task; for a manager, the tasks assigned to them. Each task carries only id, title, assignee name, building code, repeat and due date. **Cards:** `propose_task({ assigneeId, buildingId?, title, repeat, dueDate? })` and `propose_task_change({ taskId, title?, buildingId?, dueDate?, stop? })` write nothing but one TASK_PROPOSAL message, after the BE validates the arguments as TEAM-11 / TEAM-13. **Immediate:** `mark_task_done({ taskId })` ticks the task at once with the TEAM-13 rights. For a DAILY task it ticks today. The bot then posts "Đã xong: <việc> (@<tên>)" with "Hoàn tác" (owner 08/12/2026). If several people or tasks match, or none does, the bot asks which one and changes nothing. |
| **TEAM-10** | Card: a new task shows "Giao cho", "Tòa" (if any), "Việc", "Lặp lại" ("Một lần" / "Hằng ngày") and "Hạn". A change shows the task with the old and new values, or "Dừng việc". Only the sender of the `@bot` message sees "Xác nhận" and "Hủy" (A-43). `POST /staff/team/proposals/:id/confirm` and `/cancel` change `proposal_state` from PENDING by a conditional update. Any other state → `CONFLICT_STATE`; another user → `NOT_FOUND`. Confirming re-checks the rights of TEAM-11 / TEAM-13 at that moment and applies the card in the same transaction. A new task is created once (`tasks.source_message_id` unique); a change is applied to the task as it is now. The bot then posts "Đã giao: <việc> cho @<tên>" or "Đã cập nhật: <việc>". A PENDING card older than 24 h becomes EXPIRED when anyone reads it or tries to confirm it (A-43). "Hoàn tác" under a done notice is open to the person who reported it and to the Boss, on the same Hà Nội day (TEAM-13). |

## Tasks

| ID | Rule |
|---|---|
| **TEAM-11** | Who assigns: the BOSS may assign a task to any member of TEAM-01, the Boss included. A MANAGER may assign only to themself. A task from the page (`POST /staff/tasks`) and a task from a card follow the same rules. Anything else → `FORBIDDEN`. |
| **TEAM-12** | Task fields: `title` 1–200 characters, `assignee_id`, optional `building_id`, `created_by_id`, `repeat` NONE \| DAILY, optional `due_date`, `done_at`, `is_active`, `source_message_id`. The building must be active, and within the assignee's scope when the assignee is a manager. `due_date` is a Hà Nội `date`, not before today when created. Kinds: **Một lần** (`repeat = NONE`): done once (`done_at`). `due_date` is the deadline; after it the task is "Quá hạn" until done. **Hằng ngày** (`repeat = DAILY`): appears every day from its creation date, and is ticked done per Hà Nội day in `task_completions (task_id, on_date)`. An optional `due_date` is its last day; after that it ends by itself. |
| **TEAM-13** | Changes, from the page buttons (kept, owner 08/12/2026) or through `@bot` in the group: the assignee or the Boss ticks done (`POST /staff/tasks/:id/done`) and may undo it the same day (`/undone`). For a DAILY task, done and undone apply to today only. The creator or the Boss edits `title`, `due_date` and `building_id`, or stops the task (`is_active = false`, "Dừng"). Nobody deletes a task (G-05). The assignee cannot be changed: stop the task and give a new one. When the assignee is deactivated, locked or deleted, their open tasks stay as they are. The Boss's list shows them with "(tài khoản đã khóa)", for the Boss to stop or give again; nothing is automatic (owner 08/12/2026). Status changes use conditional updates (`CONFLICT_STATE` on 0 rows). Every change made on the page also makes the bot post one line in the GROUP ("<tên> đã giao / sửa / dừng / xong / hoàn tác: <việc>"), so the whole team sees it. No audit row (A-48). |
| **TEAM-14** | Pages: `/ql/nhom`, "Nhóm", has two tabs: "Nhóm Rooms" (the GROUP with its cards, photos and "Hoàn tác" buttons) and "Bot nhắc việc" (the BOT_DM, managers only). `/ql/viec`, "Việc", shows "Hôm nay", "Quá hạn" and "Sắp tới", with the buttons of TEAM-13. Groups (owner 08/12/2026), by the Hà Nội date: **Hôm nay** = every running DAILY task (from its creation date to its `due_date`), every open one-time task due today or with no `due_date`, and a one-time task done today (shown done, with "Hoàn tác", until the day ends). **Quá hạn** = open one-time tasks with `due_date` before today. **Sắp tới** = open one-time tasks with `due_date` after today. Stopped tasks and one-time tasks done on an earlier day are not listed. A manager sees their own tasks. The Boss sees everyone's, with a filter by person and the "Giao việc" form; a manager's form only assigns to themself. Badges: "Nhóm" shows the unread count of the caller's threads (TEAM-05). "Việc" counts the caller's own tasks that are overdue plus those due today and not done, so it drops to 0 once the day's work is done (owner 08/12/2026). |

Mutation defaults for TEAM-13 (BE-TEAM-08 part B, owner instructions 08/12/2026):

- **[ASSUMPTION]** An empty `PATCH /staff/tasks/:id` returns `VALIDATION_FAILED` with `fields.title = "Không có thay đổi nào"`.
- **[ASSUMPTION]** A task id that does not exist, or is not visible to the caller as Boss, assignee or creator, returns `NOT_FOUND` for mutations. An unrelated manager learns nothing about whether the task exists.
- **[ASSUMPTION]** The creator or Boss may edit the deadline of an already-completed one-time task; the deadline still follows TEAM-12 and the completion is preserved.

## Morning reminder

| ID | Rule |
|---|---|
| **TEAM-15** | Each active manager has one BOT_DM thread with the bot, created on first use. Only the bot writes in it. The manager reads it and marks it read; sending there → `FORBIDDEN`. To change a task or report it done, the manager uses `@bot` in the group or the "Việc" page (A-49). The Boss has no BOT_DM. |
| **TEAM-16** | Every day at 08:00 `Asia/Ho_Chi_Minh`, each active manager with at least one open task gets one BOT message in their BOT_DM. The job also runs once at app start if today's run has not happened, as D-21 / D-44(4). It lists: today's DAILY tasks; DAILY tasks not ticked yesterday ("Hôm qua chưa xong"); one-time tasks not done, overdue first ("Quá hạn"), then those due today, then the rest; and a link to `/ql/viec`. A manager with no open task gets nothing. Missed days are not resent. The job is idempotent (`claimDailyRun`). |

## Privacy

| ID | Rule |
|---|---|
| **TEAM-17** | Team message text, image ids and task titles are never logged and never written to `audit_logs`. Only `@bot` messages with their image (TEAM-08) and the tool results of TEAM-09 go to Claude; images otherwise go only to Cloudinary. The guest phone in TEAM-07 is visible to every member, by owner decision on 08/12/2026. |

Routes (all JSON `{ data }`, `no-store`, roles BOSS and MANAGER, plus TEAM-01):
- `GET /staff/team/threads` lists the visible threads with their unread counts.
- `GET /staff/team/threads/:id/messages`, `POST /staff/team/messages`, `POST /staff/team/threads/:id/read`.
- `POST /staff/team/photo-sign`, `GET /staff/team/messages/:id/image`.
- `POST /staff/team/proposals/:id/confirm|cancel`.
- `GET /staff/tasks?assigneeId=&view=today|overdue|upcoming`, `POST /staff/tasks`, `PATCH /staff/tasks/:id`, `POST /staff/tasks/:id/done|undone|stop`.

No new error code.

## Acceptance

- [ ] A guest booking and a manual booking each put one "Lịch hẹn mới" message in the group, seen live by Boss and every manager; a failing bot post still saves the booking (TEAM-07).
- [ ] Boss: "@bot thêm task liên hệ khách mỗi ngày cho quản lý Cầu Giấy" gives a card for the Cầu Giấy manager, DAILY. Pressing "Xác nhận" creates exactly one task, and confirming twice gives `CONFLICT_STATE` (TEAM-09, TEAM-10).
- [ ] A photo of a broken tap with "@bot giao cho quản lý tòa CG01 sửa cái này" gives a card with a matching title; the same photo with "@bot ảnh này là gì?" gets the short refusal (TEAM-08).
- [ ] A manager writing "@bot xong việc liên hệ khách" ticks today's completion at once; "Hoàn tác" removes it the same day (TEAM-09, TEAM-13).
- [ ] A manager asking the bot to give a task to another manager gets no task: the card cannot be confirmed (`FORBIDDEN`, TEAM-11).
- [ ] Ticking a task on `/ql/viec` makes the bot post one line in the group (TEAM-13).
- [ ] The 08:00 job sends one message per manager with open tasks, none to a manager without, and nothing twice on a restart (TEAM-16).
- [ ] After 90 days an image shows "Ảnh đã hết hạn" and its message stays (TEAM-18).
- [ ] A deactivated manager gets `NOT_FOUND` on every team route and receives no socket push (TEAM-01).
