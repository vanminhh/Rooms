# Feature · Nhóm nội bộ, bot giao việc và nhắc việc (backend)

Before you start: root `CLAUDE.md`, `Source/backend/CLAUDE.md`, `docs/LESSONS.md`, `docs/spec/22-team-chat.md`, D-55 + A-43..A-49 in `docs/spec/00-overview.md`, `docs/spec/21-chatbot.md` (CHAT-21, CHAT-54, CHAT-62 for the patterns reused), `docs/spec/13-viewings.md` VIEW-19, plan `docs/phase-8-team-chat/plans/TEAM/PLAN.md`.

Owner decisions (08/12/2026): AI reads only `@bot` messages and proposes a card that the sender confirms; one-time and daily tasks, the Boss assigns to anyone and a manager only to themself; the reminder is an in-app bot message, with no email; the viewing post shows the guest's full phone.

Reuse: the socket gateway pattern in `chatbot/manager-chat.gateway.ts` + `manager-chat.events.ts`, the quota in `manager-chat-quota.ts`, the Claude loop in `chatbot.service.ts` (`ChatbotService.ask`), `anthropic.provider.ts`, `viewings.service.ts` `notifyNew()` / `create()`, `jobs/job-state.ts` `claimDailyRun`, `notifications/notify.ts` `responsibleStaffIds()`.

| Status | ID | Task | Done when |
|---|---|---|---|
| [x] | SPEC-TEAM-01 | Spec 22-team-chat.md (TEAM-01..17), D-55, A-43..A-49, notes in CHAT-25/62, VIEW-19, 01/02/30 spec files | owner reviews checkpoint 1 |
| [ ] | BE-TEAM-01 | Schema: 5 tables + 4 enums, migration written by hand, CHECKs in `constraints.sql`, scenarios in `check-constraints.mjs`, seed of the GROUP thread | `prisma validate`; DB checker all green; **owner OK before applying** |
| [ ] | BE-TEAM-02 | Membership + thread access (TEAM-01, TEAM-15), with lock/deactivation rechecked per request | unit cases for each role/state |
| [ ] | BE-TEAM-03 | REST: threads, history, send, read mark, quota (TEAM-03, TEAM-05, TEAM-06), `no-store` | HTTP spec |
| [ ] | BE-TEAM-04 | Socket `/team`, push after commit, access recheck per delivery (TEAM-04) | gateway spec |
| [ ] | BE-TEAM-05 | Viewing post from `book()` and `create()`, after commit, failure only logged (TEAM-07) | viewings spec: post sent; failing post keeps booking |
| [ ] | BE-TEAM-06 | `@bot`: tools `find_assignee` / `propose_task`, prompt, limits, unavailable reply (TEAM-08, TEAM-09) | service spec with a fake Claude client; nothing but the `@bot` text sent |
| [ ] | BE-TEAM-07 | Proposal confirm/cancel/expire, task created in the same transaction (TEAM-10, TEAM-11) | double confirm → CONFLICT_STATE; manager → other → FORBIDDEN |
| [ ] | BE-TEAM-08 | Tasks REST: list views, create, edit, done/undone/stop, daily completions (TEAM-12, TEAM-13) | HTTP + service specs |
| [ ] | BE-TEAM-09 | Job `task-reminders` 08:00 + start-up catch-up (TEAM-16) | job spec: once per day, only managers with open tasks |
| [ ] | BE-TEAM-11 | Page guides for `/ql/nhom` and `/ql/viec` in `chatbot/page-guides.ts` (CHAT-40), wording reviewed by the owner | `page-guides.spec.ts` list extended |
| [ ] | BE-TEAM-10 | Module in `AppModule` (+ `prisma.service.spec.ts`), full suite, lint, type check | `npm run test`, `npm run lint`, `tsc --noEmit -p tsconfig.build.json` |
| [ ] | QA-TEAM-01 | Manual walk with Boss + manager sessions and the real key | owner walk |

## Issues log

- (none)

## Questions for the owner

- (none open; A-44, A-46, A-48, A-49 are proposed and listed at checkpoint 1)
