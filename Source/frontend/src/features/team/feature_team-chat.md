# Feature · Nhóm nội bộ và trang Việc (frontend)

Before you start: root `CLAUDE.md`, `Source/frontend/CLAUDE.md`, `docs/LESSONS.md`, `docs/spec/22-team-chat.md`, `docs/spec/30-frontend.md` (`/ql/nhom`, `/ql/viec`), `docs/spec/31-ui-kit.md`, plan `docs/phase-8-team-chat/plans/TEAM/PLAN.md`. Backend counterpart: `Source/backend/src/modules/team-chat/feature_team-chat.md`.

UI from the kit only (`src/components/`); Vietnamese only (LOC-01, staff app). Reuse the manager-chat socket hook and message list patterns in `features/public/` (`use-manager-chat-socket.ts`, `ManagerChatPanel.tsx`) and the staff inbox page layout.

| Status | ID | Task | Done when |
|---|---|---|---|
| [x] | FE-TEAM-01 | Scoped API client for threads, messages, members, proposals and tasks | Exact HTTP request and query key checks |
| [x] | FE-TEAM-02 | Account-wide socket `/team` with 15 s fallback (TEAM-04) | Socket and recovery checks |
| [x] | FE-TEAM-03 | GROUP history, composer, private photos, viewing links and membership controls (TEAM-03/07/18/19) | Page and scope checks |
| [x] | FE-TEAM-04 | Task and group-post cards with sender-only confirmation/cancellation. Same-day undo for the reporter and Boss (TEAM-10/13/15) | Page checks |
| [x] | FE-TEAM-05 | Private text conversation for every active Boss and manager. Boss can confirm a draft for the GROUP here (TEAM-15/19) | DM, removed manager and draft checks |
| [x] | FE-TEAM-06 | Task groups, Boss person filter, create/edit/stop/done/undo (TEAM-11..14) | Page checks |
| [x] | FE-TEAM-07 | Staff routes and menu badges for unread messages and the caller's outstanding work (TEAM-05/14) | Route and menu checks |
| [x] | FE-TEAM-08 | `npm run test` runs `test:components` including the team suite. Lint and production build | 09/12/2026 · 1298/1298 passed, including 21 team tests. ESLint, TypeScript and production build passed. |
| [x] | FE-TEAM-09 | Align internal chat, task groups and assignment dialog with the staff inbox (TEAM-14, KIT-16) | 1300/1300, lint and build passed. Edge checked at 1280 and 360 px. |
| [~] | QA-TEAM-02 | Browser walk at desktop and 360 px with two sessions | owner walk |
| [x] | FE-TEAM-10 | Group member and bot suggestions while typing @ (TEAM-21) | Select by pointer or keyboard. Only the tagged account sees its mention in bold on live delivery and in history. |
| [x] | FE-TEAM-11 | Touch selection and shared bot name (TEAM-21/22) | Members can tap another member or the bot. Only the Boss can rename it. Tabs, bot bylines in both threads and mention suggestions update for all staff. |
| [~] | FE-TEAM-12 | Open staff direct tabs from names in chat or the Thành viên list and show a red dot on incoming unread messages (TEAM-23) | Opening the same person selects one tab. The first incoming message adds a tab while the reader stays in the current chat. Each message can carry up to five photos in one bubble. |
| [x] | FE-TEAM-13 | Reply from writable internal threads (TEAM-03/15/23) | Hover or focus reveals the reply action. Sending includes the selected source ID. Read-only history shows stored quotes. |
| [x] | FE-TEAM-14 | Offer member and bot mentions throughout the group composer (TEAM-08/21/22) | Verified keyboard and pointer selection in a partially typed message. |

## Issues log

- FE-TEAM-08 resolved on 09/12/2026. All 24 previous failures are covered by the passing full frontend run. Results and the production route check are in the [phase progress](../../../../../docs/phase-8-team-chat/PROGRESS.md).

## Questions for the owner

- QA-TEAM-02 awaits the owner's staging walk. See the [two-role checklist](../../../../../docs/phase-8-team-chat/p8-qa-checklist.md).
