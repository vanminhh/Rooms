# Phase 7 · Chat with the manager – progress

## 02/12/2026 · CP-1 spec + schema (SPEC-CHAT-50, BE-CHAT-50)

- Owner answers: first round 1c 2a 3a 4 socket.io 5b 6 (90-day purge per conversation) 7 private images 8 email at first contact / first message of a later session; planner Q1..Q12 "theo đề xuất" (recorded in `plans/CHAT-50/PLAN.md` §3). Q11 had no ★: socket.io kept as the owner first chose; packages not installed (ask at CP-4).
- Spec: D-53, CHAT-50..62 in `docs/spec/21-chatbot.md`, A-36..A-40, G-05 exception (also in root `CLAUDE.md`), `CHAT_MESSAGE` in 19-notifications, 2 tables in 02-database. No new error code.
- Schema: `ChatConversation`, `ChatMessage`, enum `ChatMessageKind`, `NotificationKind.CHAT_MESSAGE`; migration `20261202000000_manager_chat` written by hand (matches `prisma migrate diff` from HEAD) + 2 CHECKs in `constraints.sql`. **Not applied to any database.**
- Checks: `prisma validate` OK; DB checker 153/153 (15 new CHAT scenarios); backend lint 0 errors (4 old warnings); `tsc --noEmit -p tsconfig.build.json` pass; `npm run test` 3243/3246 — the same 3 tests fail on HEAD without these changes (`app.setup.spec.ts` error-code count 38 vs 39 ×2, `contracts.service.spec.ts` rollback fixture).
- Migration applied to the dev database with the owner's OK (02/12/2026): `prisma migrate status` listed only `20261202000000_manager_chat` pending; `prisma migrate deploy` applied it; status now "Database schema is up to date!". Read-only check: both tables exist with PK, 3 FKs and the CHECKs `chat_messages_body_not_blank`, `chat_messages_kind_shape`; `NotificationKind` ends with `CHAT_MESSAGE`; 0 rows in each table.
- Next: owner commits CP-1; then CP-2 (tenant REST).
