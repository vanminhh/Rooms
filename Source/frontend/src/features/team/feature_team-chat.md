# Feature · Nhóm nội bộ và trang Việc (frontend)

Before you start: root `CLAUDE.md`, `Source/frontend/CLAUDE.md`, `docs/LESSONS.md`, `docs/spec/22-team-chat.md`, `docs/spec/30-frontend.md` (`/ql/nhom`, `/ql/viec`), `docs/spec/31-ui-kit.md`, plan `docs/phase-8-team-chat/plans/TEAM/PLAN.md`. Backend counterpart: `Source/backend/src/modules/team-chat/feature_team-chat.md`.

UI from the kit only (`src/components/`); Vietnamese only (LOC-01, staff app). Reuse the manager-chat socket hook and message list patterns in `features/public/` (`use-manager-chat-socket.ts`, `ManagerChatPanel.tsx`) and the staff inbox page layout.

| Status | ID | Task | Done when |
|---|---|---|---|
| [ ] | FE-TEAM-01 | API client + query keys for team threads, messages, proposals and tasks | unit test of URLs (exact query, LESSONS `listPath`) |
| [ ] | FE-TEAM-02 | Socket hook `/team` with 15 s refetch fallback (TEAM-04) | hook test |
| [ ] | FE-TEAM-03 | `/ql/nhom` tab "Nhóm Rooms": history, composer (1–2000 and/or one photo, shrunk to 1568 px), day groups, bot messages, viewing link, "Ảnh đã hết hạn" (TEAM-03, TEAM-07, TEAM-18) | page test |
| [ ] | FE-TEAM-04 | Cards (new task, change, stop) with "Xác nhận"/"Hủy" for the sender only, state labels; "Hoàn tác" under done notices (TEAM-10, TEAM-13) | page test |
| [ ] | FE-TEAM-05 | Tab "Bot nhắc việc" (managers only, read-only) (TEAM-15) | page test |
| [ ] | FE-TEAM-06 | `/ql/viec`: Hôm nay / Quá hạn / Sắp tới, tick done/undone, Boss filter + "Giao việc", edit, "Dừng" (TEAM-11..14) | page test |
| [ ] | FE-TEAM-07 | Menu items "Nhóm", "Việc" with unread badges; routes + route test stubs (LESSONS FE-EX-03, FE-P3-01) | route and menu tests |
| [ ] | FE-TEAM-08 | `npm run test`, `npm run lint`, `npm run build`, `npm run test:components` | all green |
| [ ] | QA-TEAM-02 | Browser walk at desktop and 360 px with two sessions | owner walk |

## Issues log

- (none)

## Questions for the owner

- (none open)
