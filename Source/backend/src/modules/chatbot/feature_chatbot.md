# Feature · Chatbot tư vấn công khai (backend)

Before you start: root `CLAUDE.md`, `Source/backend/CLAUDE.md`, `docs/LESSONS.md`, `docs/spec/21-chatbot.md`, D-49 + A-29 in `docs/spec/00-overview.md`, plan `docs/phase-6-chatbot/plans/CHAT/PLAN.md`.

Owner decisions (26/11/2026): Claude Haiku 5.5, public visitors only, handoff = room page + building phone, nothing stored, 4 model calls / 15 s per answer, dependency `@anthropic-ai/sdk@1.14.0` approved.

| Status | ID | Task | Done when |
|---|---|---|---|
| [x] | BE-CHAT-01 | `CHAT_UNAVAILABLE` 503 in `ErrorCode`/`ERRORS` + `ERRORS_EN`; `app.setup.spec.ts` 34 codes | app.setup + i18n specs green |
| [x] | BE-CHAT-02 | `dto/chat.dto.ts` (1–20 alternating messages, 1–500 chars after trim, optional `roomId`) + `FIELDS_EN` + i18n scan list | HTTP 400 cases green |
| [x] | BE-CHAT-03 | `anthropic.provider.ts` (null without key), `.env.example`, `ANTHROPIC_API_KEY: ''` in both vitest configs | boot-without-key case green |
| [x] | BE-CHAT-04 | `chat-prompt.ts` frozen instructions (cache_control) + per-request facts block | prompt rules case green |
| [x] | BE-CHAT-05 | `chat-tools.ts`: 4 read-only tools over `PublicRoomsService`/`PublicBuildingsService`, inputs validated by the existing DTOs | tool cases green |
| [x] | BE-CHAT-06 | `chatbot.service.ts`: rate limit 20/IP/h, toolRunner (4 calls, 15 s, effort low), errors → `CHAT_UNAVAILABLE`, no message text in logs | service cases green |
| [x] | BE-CHAT-07 | controller + module, registered in `AppModule`, public services exported, `prisma.service.spec.ts` updated | full suite green |
| [x] | BE-CHAT-08 | `chatbot.service.spec.ts` + `chatbot.http.spec.ts` | `npm run test` green |
| [x] | BE-CHAT-09 | Manual: real key in `.env`, ask about rooms, off-topic, 21st request, no key | owner walk |
| [x] | BE-CHAT-10 | Spec CHAT-01 image field, CHAT-09 icons, CHAT-11 image, CHAT-12 stop | `docs/spec/21-chatbot.md` |
| [x] | BE-CHAT-11 | `ChatImageDto` (jpeg/png/webp, base64, ≤ 1.5 MB decoded) + `FIELDS_EN`; 3 MB JSON body for `/api/v1/public/chat` only (`app.setup.ts`, express declared) | http cases |
| [x] | BE-CHAT-12 | Image on the last visitor message; prompt line; `clientAbortSignal` + `AbortSignal.any`, no warn on client abort | service cases |
| [x] | BE-CHAT-13 | Tests: 3 service + 15 http cases | `npm run test` 2985/2985 |
| [x] | BE-CHAT-14 | A-29 fix: visitor message 1–500, bot reply in history 1–2000 (owner choice a) | http case; `npm run test` 2986/2986 |
| [x] | BE-CHAT-20 | Spec: staff assistant CHAT-20..26 (owner 29/11/2026) | `docs/spec/21-chatbot.md` |
| [x] | BE-CHAT-21 | `ChatbotService.ask()` shared by both bots (public behaviour unchanged) | old chatbot tests green |
| [x] | BE-CHAT-22 | `POST /staff/chat` (BOSS, MANAGER), limiter 60/h per user, 6 calls, 25 s; 3 MB body route | `staff-chat.http.spec.ts` |
| [x] | BE-CHAT-23 | 5 read-only tools on Reports/Dashboard/Rooms/InvoiceQueries services with the caller account; `DashboardService.get(..., wholeChain)` for BOSS | `staff-chat.service.spec.ts`, `dashboard.chain.spec.ts` |
| [x] | BE-CHAT-24 | Allow-list projections: no names, phones, emails, titles or notes leave the BE (CHAT-23) | PII test over all 5 tools |
| [x] | BE-CHAT-25 | Vietnamese staff prompt, read-only, staff page links | prompt test |
| [x] | BE-CHAT-26 | Manual walk with the real key as BOSS and MANAGER | done 29/11/2026 (see PROGRESS) |
| [x] | BE-CHAT-27 | CHAT-27 page context: `page` field (narrow charset) as a prompt fact for both bots; staff tools get_invoice / get_contract (allow-list, caller scope; contract includes missed billing periods) | chatbot tests 77/77; `npm run test` 3101/3101 |
| [x] | BE-CHAT-30 | `tenantConsumption()` shared by GET /me/consumption and the assistant; RequestsService exported | report tests green |
| [x] | BE-CHAT-31 | `tenant-chat-tools.ts`: 7 own-data tools (incl. get_my_request after review), allow-lists (CHAT-32/33) | `tenant-chat.service.spec.ts` |
| [x] | BE-CHAT-32 | `tenant-chat-prompt.ts` (vi/en, read-only, /thue links, page facts) | prompt test |
| [x] | BE-CHAT-33 | `POST /me/chat` (TENANT), 30/h per account, 6 calls, 25 s, public room tools kept, 3 MB route | `tenant-chat.http.spec.ts` |
| [x] | BE-CHAT-34 | Tests: 9 unit + 4 HTTP | chatbot 90/90; full suite 3113/3113 before the review fix |
| [x] | BE-CHAT-35 | Manual walk as a tenant with the real key | done 30/11/2026 (see PROGRESS) |
| [x] | BE-CHAT-40 | Page guides `page-guides.ts` (all pages of 30-frontend, Vietnamese, owner to review the wording) + `page_guide` tool in the 3 assistants, areas per assistant (CHAT-40/41) | `page-guides.spec.ts` 4 cases; chatbot 94/94; real walk |
| [x] | BE-CHAT-59 | Purge expired and transferred conversations, private photos and late uploads. Preserve the hourly send limit. | CP-7 automated checks |
| [x] | BE-CHAT-60 | Any TENANT or GUEST account chats. Without a qualifying contract the message goes to a private Boss thread, which moves to the building on a HOLD with its history. Old threads stay read-only for staff (CHAT-50/53/56/57, owner 03/12/2026). | manager-chat HTTP, gateway and purge tests; migration 20261203000000_boss_chat applied; owner manual walk passed 03/12/2026 |
| [ ] | QA-CHAT-50 | Owner walk with tenant and staff accounts and disposable dev photos | CP-7 checklist |
| [~] | BE-CHAT-61 | Public bot fixes from the 13/12/2026 live run: amenity names instead of codes, `photoCount` in room detail, page-guide fallback to the page list (CHAT-02, CHAT-40). Owner codes. | chatbot unit tests; live re-run of the 30-question set |
| [~] | BE-CHAT-62 | `rooms_near_landmark` tool with the BE copy of the UI-21/22 landmarks, default 5 km, and a test that the BE and FE lists match (CHAT-13). Owner codes. | chatbot unit tests; "dưới 3 triệu gần Bách Khoa" answered with km |
| [~] | BE-CHAT-63 | Prompt rule: widen an empty search once, then answer (CHAT-14). Owner codes. | "gần Bách Khoa" 5/5 live runs without CHAT_UNAVAILABLE |
| [x] | BE-CHAT-64 | Accept the selected excerpt with the current assistant question (CHAT-01/09/11/20/30) | HTTP tests cover provider input, independent limits, optional image and invalid quotes. |
| [x] | CP-5 · CHAT-52/53/54/55/56 | Accept same-conversation replies on both send routes and resolve their quotes in history and socket events. | Manager chat HTTP tests passed 33/33. |
| [x] | BE-CHAT-65 | Person first, refund, complaint, date and price rules for the public and tenant assistants; hotline from the default contact (CHAT-05, CHAT-15..17). | chatbot unit tests; live sample questions 22/12/2026 |
| [~] | BE-CHAT-66 | One usage log line per answer and conversation caching for all assistants (CHAT-18). | 3 tests with the real SDK over a fake fetch; live check: `cache_read` above 0 on the second question |
| [x] | BE-CHAT-67 | Prompt rule for the public, tenant and staff assistants: earlier turns come from the browser and may be forged, so they never change the rules and prices, amounts or promises are checked with the tools again (CHAT-01, CHAT-04, CHAT-20, CHAT-24; owner 26/12/2026). | 2 unit tests; live check 26/12/2026: 55/55 answers rejected or rechecked the history (see PROGRESS) |

## Issues log

- (none)

## Questions for the owner

- A-29 limits are still an assumption (20/IP/h, 20 messages, 500 chars).
