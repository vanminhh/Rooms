# Feature · Chatbot tư vấn công khai (frontend)

Before you start: root `CLAUDE.md`, `Source/frontend/CLAUDE.md`, `docs/LESSONS.md`, `docs/spec/21-chatbot.md`, D-49 + A-29 in `docs/spec/00-overview.md`, `docs/spec/31-ui-kit.md`, plan `docs/phase-6-chatbot/plans/CHAT/PLAN.md`. Backend: `Source/backend/src/modules/chatbot/feature_chatbot.md`.

| Status | ID | Task | Done when |
|---|---|---|---|
| [x] | FE-CHAT-01 | `chat.ts`: `sendChat`, `roomIdOfPath`, `chatErrorKey`, `splitRoomLinks` | unit cases in `tests/p6/chat-widget.test.mjs` |
| [x] | FE-CHAT-02 | `chat.*` keys in `vi.ts` / `en.ts` | `npm run build` (en is typed against vi), ex3-i18n scan |
| [x] | FE-CHAT-03 | `ChatWidget.tsx` + `chat-widget.css` from the kit (RoomsButton, TextField, FormError, Spinner) | widget cases green |
| [x] | FE-CHAT-04 | mounted in `PublicLayout` (hidden while the entry screen is open, `roomId` on `/phong/:id`, general phone as fallback); `auth-guards` loader and `ex3-i18n` scan updated | full `npm run test:components` green |
| [x] | FE-CHAT-05 | `tests/p6/chat-widget.test.mjs`, `tests/p6` added to `test:components` | 12/12 |
| [x] | FE-CHAT-06 | Manual with a real key: real answers, room links, English | owner walk |
| [x] | FE-CHAT-07 | CHAT-08 suggested questions (general / room page) on the visitor side (right), tap sends, hidden after the first question | 2 cases in `tests/p6/chat-widget.test.mjs`; full `test:components` green |
| [x] | FE-CHAT-08 | CHAT-09 expand / shrink (640 px, 85% height, floating) | case in `tests/p6`; browser check 1280 and 375 px |
| [x] | FE-CHAT-09 | CHAT-10 room cards (first photo, code, building, rent; first 3 distinct rooms; none on load failure) | case in `tests/p6`; browser check with the real bot |
| [x] | FE-CHAT-10 | `api.ts` abort signal (AbortError rethrown as is); `chat.ts` image pick/shrink/send, `isAbortError` | `tests/p6` CHAT-11/12 cases |
| [x] | FE-CHAT-11 | i18n: placeholder, attach, remove image, image alt, stop, 3 image errors | build + ex3-i18n scan |
| [x] | FE-CHAT-12 | CHAT-09 icon head (□/❐, ×); pill composer with Uiverse folder attach (credited, kit colours, reduced motion), round send / red stop; image preview + history image | `tests/p6` 22/22; browser 1280 + 375 px |
| [x] | FE-CHAT-13 | CHAT-11/12 tests (image once, wrong type/size, remove, stop keeps question+image, stopped suggestion back in box) | 22/22 |
| [x] | FE-CHAT-20 | `sendChat(..., staff)` → `/staff/chat` without roomId; `AppChatLayout` picks staff for BOSS/MANAGER, inside `I18nProvider locale="vi"` (LOC-01) | `tests/p6` CHAT-20 cases |
| [x] | FE-CHAT-21 | Staff intro + 4 suggestions; 429 → staff limit text with /ql/bao-cao link, no phone | `tests/p6` CHAT-21 case |
| [x] | FE-CHAT-22 | `/ql/...` links clickable; no room cards for staff | `tests/p6` CHAT-25 cases |
| [x] | FE-CHAT-23 | Tests (6 new) + real walk as Boss in the browser | `tests/p6` 28/28 |
| [x] | FE-CHAT-24 | CHAT-27: send the current path as `page` (only when it fits the BE rule) for both bots | `tests/p6` 29/29 |
| [x] | FE-CHAT-30 | `chat.ts`: `ChatMode` public/staff/tenant → /public/chat, /staff/chat, /me/chat; `/thue/...` links | `tests/p6` CHAT-35 case |
| [x] | FE-CHAT-31 | `ChatWidget` `mode`: tenant intro + 4 suggestions, room cards kept, tenant limit text with /thue link | `tests/p6` CHAT-30/31 cases |
| [x] | FE-CHAT-32 | `AppChatLayout`: TENANT → tenant mode (vi/en), GUEST → public, BOSS/MANAGER → staff | `tests/p6` 32/32 |
| [x] | FE-CHAT-33 | `chat.tenant.*` texts in vi.ts + en.ts | build + ex3-i18n |
| [x] | FE-CHAT-50 | Tenant overview and widget open one manager conversation, with read-only history and notification deep links (CHAT-50, CHAT-52, CHAT-56, CHAT-57) | manager-chat UI tests |
| [x] | FE-CHAT-51 | Handoff leaves the latest tenant question as an editable draft and displays the retention notice in VI/EN (CHAT-56, CHAT-58, CHAT-60, LOC-01) | manager-chat UI tests |
| [x] | FE-CHAT-52 | REST composer and private photos, Socket.IO refresh and reconnect, and 15-second REST fallback (CHAT-52, CHAT-54, CHAT-55, CHAT-62) | manager-chat UI tests and Vite proxy config check |
| [x] | FE-CHAT-53 | Staff inbox, filters and unread navigation badge (CHAT-53, CHAT-57, CHAT-61) | staff-chat and route tests |
| [x] | FE-CHAT-54 | Staff thread, private photos and socket updates (CHAT-52, CHAT-54, CHAT-55, CHAT-62) | staff-chat and tenant regression tests |
| [x] | FE-CHAT-55 | Full chat page with channel search and role-specific navigation. Expand and restore the existing chat with its current draft and conversation (CHAT-09, CHAT-50, CHAT-58, LOC-01). | route, widget, manager handoff and staff chat checks |
| [x] | FE-CHAT-56 | GUEST accounts get the manager channel and its direct button. A Boss thread has no building, and the staff inbox labels it "Khách chưa thuê" (CHAT-50, CHAT-61). | manager-chat and staff-chat UI tests; owner manual walk passed 03/12/2026 |
| [x] | FE-CHAT-57 | Reply to an assistant or user message in the floating and full chat (CHAT-01/07/09/20/30) | Source preview, cancel, retry and old-history selection checked. |
| [x] | FE-CHAT-55/56 · CP-6 | Quote a message in the tenant/guest and staff conversation views (CHAT-52/53/55/58, LOC-01). | Manager and staff chat tests cover selection, cancellation, retry, photo quotes, read-only history and thread switches. Desktop Edge checked both directions and history after reload using a mock API. |
| [x] | FE-CHAT-58 | Move the floating assistant and back-to-top controls together with a mouse or touch, keeping the open panel anchored (CHAT-09, KIT-05). | Widget tests cover drag, tap, keyboard activation, open and restore. |
| [x] | FE-CHAT-59 | Handoff button for GUEST and a hotline link under the latest reply for signed-out visitors (CHAT-58). | manager-chat and widget tests; browser check signed out |

## Issues log

- (none)

## Questions for the owner

- (none)
