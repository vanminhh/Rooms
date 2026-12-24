# Feature · Nhóm nội bộ, bot giao việc và nhắc việc (backend)

Before you start: root `CLAUDE.md`, `Source/backend/CLAUDE.md`, `docs/LESSONS.md`, `docs/spec/22-team-chat.md`, D-55 + A-43..A-49 in `docs/spec/00-overview.md`, `docs/spec/21-chatbot.md` (CHAT-21, CHAT-54, CHAT-62 for the patterns reused), `docs/spec/13-viewings.md` VIEW-19, plan `docs/phase-8-team-chat/plans/TEAM/PLAN.md`.

Owner decisions (08/12/2026), first round:
- AI reads only `@bot` messages; giving a task is a card that the sender confirms.
- Tasks are one-time or daily; the Boss assigns to anyone, a manager only to themself.
- The reminder is an in-app bot message, with no email.
- The viewing post shows the guest's full phone.

Second round:
- Photos are allowed; `@bot` reads a photo only to understand the task, and photos are destroyed after 90 days.
- No message limit.
- Through `@bot`, "done" is applied at once with "Hoàn tác", while a change or a stop is a card.
- The "Việc" page keeps its buttons, and each change made there is posted to the group.
- No audit row.
- The reminder thread is read-only.

Reuse: the socket gateway pattern in `chatbot/manager-chat.gateway.ts` + `manager-chat.events.ts`, the private image signing and signed URLs of CHAT-55 (`manager-chat` photo-sign / image routes), the purge job pattern in `jobs/chat-purge.job.ts`, the Claude loop in `chatbot.service.ts` (`ChatbotService.ask`), `anthropic.provider.ts`, `viewings.service.ts` `notifyNew()` / `create()`, `jobs/job-state.ts` `claimDailyRun`, `notifications/notify.ts` `responsibleStaffIds()`.

| Status | ID | Task | Done when |
|---|---|---|---|
| [x] | SPEC-TEAM-01 | Spec 22-team-chat.md (TEAM-01..18), D-55, A-43..A-49 (2 owner rounds), notes in CHAT-25/62, VIEW-19, 01/02/30 spec files | owner reviews checkpoint 1 |
| [x] | BE-TEAM-01 | Schema: 5 tables + 4 enums, migration `20261208010000_team_chat_tasks` (inserts the GROUP row), CHECKs in `constraints.sql`, 32 scenarios in `check-constraints.mjs` | `prisma validate` OK; DB checker 200/200; applies on the previous schema in PGlite; applied to the dev DB with the owner's OK 08/12/2026 |
| [x] | BE-TEAM-02 | Membership + thread access (TEAM-01, TEAM-15), with lock/deactivation rechecked per request | unit cases for each role/state | `team-membership.ts`; HTTP spec: tenant/guest NOT_FOUND on all 6 routes, locked 401, deactivation inside the transaction 404, other manager's BOT_DM 404 (also for the Boss) |
| [x] | BE-TEAM-03 | REST: threads, history, send (text and/or image), read mark, no limit (TEAM-03, TEAM-05, TEAM-06), `no-store` | HTTP spec | `team-chat.http.spec.ts` 11/11 |
| [x] | BE-TEAM-12 | Images: photo-sign, signed view URL ≤ 5 min, purge job after 90 days + start-up catch-up (TEAM-18) | image + purge specs | `files.service.spec` 51/51 (2 TEAM-18), HTTP spec photo cases, `team-photo-purge.job.spec.ts` 3/3 |
| [x] | BE-TEAM-04 | Socket `/team`, push after commit, access recheck per delivery (TEAM-04) | gateway spec | `team-chat.gateway.spec.ts` 6/6 |
| [x] | BE-TEAM-05 | Viewing post from `book()` and `create()`, after commit, failure only logged (TEAM-07) | Owner reviewed and committed as `096cb48`; latest related regression 239/239 (owner-reported). |
| [x] | BE-TEAM-06 | `@bot` with optional image: tools `find_assignee`, `find_task`, `propose_task`, `propose_task_change`, `mark_task_done`; prompt (tasks only, image only to understand the task), limits, unavailable reply (TEAM-08, TEAM-09) | Part A committed as `fdff708`. Part B committed as `bac0dec` (team+viewings 476/476, lint/build pass); confirm/cancel/expiry remain BE-TEAM-07, conversation additions BE-TEAM-13 and membership BE-TEAM-14. |
| [x] | BE-TEAM-07 | Card confirm/cancel/expire for new task and change/stop, applied in the same transaction; "Hoàn tác" on done notices (TEAM-10, TEAM-11, TEAM-13) | Confirm/cancel service and routes, post-commit proposal events and lazy history expiry implemented; HTTP/socket tests written, owner rerun pending. Undo reuses the existing task endpoint; payload ids/onDate support FE button visibility. |
| [x] | BE-TEAM-13 | Bot conversation (owner 08/12/2026): the sender's last 20 bot exchanges within 12 hours as context (owner 09/12/2026), plus `read_group_messages` only when the asker refers to the group (A-53); natural tone; page guides in the GROUP; every member's BOT_DM accepts text and is answered there with the CHAT-22 read-only tools scoped as SCOPE-02, the Boss gets a BOT_DM; no task changes from the BOT_DM; Boss-only "post to group" draft card confirmed through the TEAM-10 routes, posted with "(Boss nhờ)" (TEAM-08, TEAM-15, TEAM-17, A-49 replaced, A-50) | Part A committed as `418a352`, part B as `64be1a6`. Part C: Boss-only private draft tool, role-specific prompt, atomic GROUP insert/confirmation and cancel/expiry implemented; HTTP/service regressions written, owner rerun pending. |
| [x] | BE-TEAM-14 | Group membership (owner 08/12/2026): table `team_group_members` + migration adding the active managers (owner OK before applying); GROUP history, send, read, photo, `@bot` and socket pushes check group membership; Boss-only add/remove routes with one BOT line each; removed managers keep tasks, "Việc", BOT_DM and reminders (TEAM-01, TEAM-19, A-52) | Stage A committed as `8d67098`; owner applied `20261208020000_team_group_members` with migrate deploy, generated client 6.19.3 and reported DB checker 202/202. Stage B helpers, REST membership service/routes, assistant/tool rechecks and HTTP/socket regressions implemented; owner test/lint/type check rerun pending. |
| [x] | BE-TEAM-08 | Tasks REST: list views, create, edit, done/undone/stop, daily completions; each page change posts one bot line in the group (TEAM-12, TEAM-13) | Part A committed as `d0cab53`. Part B (edit/done/undone/stop) in progress; owner checks pending. |
| [x] | BE-TEAM-09 | Job `task-reminders` 08:00 + start-up catch-up (TEAM-16) | Text grouping/2000-character cap, atomic daily claim + private reminder inserts, post-commit events and AppModule registration implemented; pure text/job/bootstrap/provider regressions. Review 09/12/2026: jobs+team-chat+chatbot+prisma.service 634/634, lint 0 errors, build and `tsc -p tsconfig.build.json` pass. |
| [x] | BE-TEAM-11 | Page guides for `/ql/nhom` and `/ql/viec` in `chatbot/page-guides.ts` (CHAT-40) | Vietnamese wording and shared staff guides implemented; page list and manager/Boss access, query-string and tenant/public exclusion regression added. Review 09/12/2026: wording matches TEAM-01/08/11..16/19 and A-50/A-52; chatbot+team-chat 566/566, lint 0 errors, build and `tsc -p tsconfig.build.json` pass. Button names are an [ASSUMPTION] for CP-6. |
| [x] | BE-TEAM-10 | Module in `AppModule` (+ `prisma.service.spec.ts`), full suite, lint, type check | Run 09/12/2026 on `6c523d5`: `npm run test` 184/185 files, 3863/3864 tests; the one failure is the known CON-02 baseline (Issues log), outside team chat. `npm run lint` 0 errors (4 old warnings). `npm run build` and `tsc --noEmit -p tsconfig.build.json` exit 0. Owner accepted CON-02 as a known exception on 09/12/2026; it is to be fixed as a separate contracts task. |
| [x] | BE-TEAM-15 | Shared internal bot memory (TEAM-20) | Managers add shared notes. The Boss edits or removes notes. Every internal account can recall them in its own DM or the group. |
| [ ] | QA-TEAM-01 | Manual walk with Boss + manager sessions and the real key | owner walk |
| [x] | BE-TEAM-16 | Resolve selected GROUP mentions against active membership (TEAM-21) | Persist verified account spans and return them in history and socket events. |
| [x] | BE-TEAM-17 | Team bot nickname and self-mention rule (TEAM-21/22) | Only the Boss changes the shared handle. Every staff account receives the same name and validated group mentions. |
| [x] | BE-INQ-04 | Boss hands a pending public inquiry to a manager through a confirmed chat task (INQ-04, TEAM-10/15). | Group and private message entry points passed HTTP checks. Confirmation, conflict rollback and cancellation verified. |
| [~] | BE-TEAM-18 | Two-person staff conversations and unread state (TEAM-23) | Only the two participants may read, send and receive private messages, including after leaving the GROUP. Opening from either side resolves the same thread. Up to five photos count as one message. |
| [x] | BE-TEAM-19 | Persist replies in writable team threads (TEAM-03/08/15/19/23) | The HTTP tests cover same-thread source validation, restricted membership, stored history, event payloads, mentions and explicit bot invocation. |
| [x] | BE-TEAM-20 | Resolve explicit GROUP bot mentions anywhere in new message text (TEAM-08/20/21/22) | Distinguish selected people and email addresses, preserve the question and dispatch once. |
| [~] | BE-TEAM-21 | Open questions and `manager_performance` in the Boss's BOT_DM (TEAM-24, D-73) | `manager-performance.spec.ts` and `team-dm.http.spec.ts` pass; owner asks "quản lý nào làm việc tốt nhất" with the real key. |

## Issues log

- Existing baseline carried from CP-3: `contracts.service.spec.ts` "CON-02: null price is distinguished from room ineligibility" still expects a room predicate without the sample-room `NOT` filter. The historical full regression was 3431/3432; the latest BE-TEAM-05 related regression is 239/239 (owner-reported). The contract test and implementation were unchanged during the BE-TEAM-05 checkpoint; see `docs/phase-8-team-chat/PROGRESS.md`.

## Questions for the owner

- (none open; BE-TEAM-10 CON-02 exception accepted by the owner 09/12/2026)
