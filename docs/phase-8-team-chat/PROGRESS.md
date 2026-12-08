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

- Next: the planner writes `plans/TEAM/PLAN.md`; its open questions go to the owner in one batch.
