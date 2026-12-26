# Phase 6 · Chatbot – progress

## 26/11/2026 · CP-1 backend (BE-CHAT-01..08)

- Spec: `docs/spec/21-chatbot.md` (CHAT-01..07), D-49, A-29, error `CHAT_UNAVAILABLE`. D-20 now defers only Zalo reminders and e-signature.
- Owner: Claude Haiku 5.5; public only; handoff = room page + building phone; no storage; 4 calls / 15 s per answer; `@anthropic-ai/sdk@1.14.0` installed with approval (npm removed the `--no-save` `@electric-sql/pglite`; reinstall before a DB check).
- Plan: `plans/CHAT/PLAN.md` (planner).
- Checks: backend `npm run test` 150 files / 2967 tests pass; `npm run lint` 0 errors (4 old warnings in other specs); `npm run build` pass. Manual check with a real key not done (needs the owner's key).
- Next: CP-2 frontend (FE-CHAT-01..05) after the owner verifies and commits CP-1.

## 26/11/2026 · CP-2 frontend (FE-CHAT-01..05)

- Bubble "Hỏi trợ lý" on every public page (not while the entry screen is open); panel with intro, history, 500-char box, busy/limit messages with the room's building phone (from the loaded room page) or the general contact phone; Escape closes; nothing stored.
- Checks: `npm run lint` pass; `npm run build` pass; `tests/p6/chat-widget.test.mjs` 12/12; `npm run test:components` run 1: 1063/1064 (ex4-entry-screen focus test timed out under load, passed 12/12 alone), run 2: 1064/1064.
- Browser (dev server + local backend without key): bubble opens, question gets 503 → spec busy message + phone; 375 px wide panel fits (no horizontal scroll).
- Not checked: real answers (needs the owner's key).

## 26/11/2026 · CP-1 + CP-2 committed by the owner (up to `d367cab`)

- Open: manual walk with a real key (BE-CHAT-09, FE-CHAT-06), postponed by the owner; owner confirmation of A-29 limits (20/IP/h, 20 messages, 500 chars, bubble on all public pages).
- Before any DB checker run: reinstall `@electric-sql/pglite@0.2` with `--no-save` (removed by the SDK install).

## 27/11/2026 · Manual walk with the owner's real key (BE-CHAT-09, FE-CHAT-06)

- Owner put `ANTHROPIC_API_KEY` in `Source/backend/.env`; backend restarted after the edit.
- vi, no room: "Phòng dưới 4 triệu ở Cầu Giấy?" → room 204, Tòa Cầu Giấy, 2.400.000 đ, deposit 2.400.000 đ, link `/phong/2`; matches `GET /public/rooms` (1 result) and `/public/rooms/2`.
- en, on `/phong/2` in the browser: answer in English with 2.400.000 đ, estimate 2.530.000 đ (Wifi 100.000 + waste 30.000), deposit, clickable `/phong/2`, building phone 0900000002 (= room contact).
- Off-topic ("bài thơ về bóng đá") → polite refusal (CHAT-04).
- No key → busy message + phone (owner screenshot, 26/11/2026).
- Not walked by hand: the 21st request in an hour (would lock this IP for an hour); covered by unit/HTTP tests.

## 27/11/2026 · Chatbot limits confirmed

- Owner kept the chatbot limits (20/IP/h, 20 messages, 500 chars, bubble on all public pages). The ID was renumbered A-28 → **A-29**: A-28 already belonged to the contract-services assumption (BE-P3-26). Only the chatbot files were renamed; code behavior unchanged.

## 27/11/2026 · Suggested questions (CHAT-08, FE-CHAT-07)

- Owner: show only before the first question; tap sends at once; room-page set vs general set (texts in `docs/spec/21-chatbot.md` CHAT-08), English translated.
- Checks (`Source/frontend`): `npm run lint` pass; `npm run build` pass; `tests/p6/chat-widget.test.mjs` 14/14; `npm run test:components` 1066/1066.
- Browser on `/phong/2`: the 3 room suggestions show under the greeting; with the backend stopped a tap shows the generic error and the suggestions stay for a retry; no horizontal overflow. A real answer from a tapped suggestion was not walked (backend was off).

## 27/11/2026 · Chat look: visitor-side suggestions, expand, room cards (CHAT-08..10, FE-CHAT-07..09)

- Owner: suggestions belong to the visitor (right side); an expand button (640 px × 85% height, still floating); room cards with photo under replies (first 3 distinct rooms, from `GET /public/rooms/:id`, no extra model call).
- Greeting, history, suggestions and cards now scroll together, so the greeting is no longer cut off by the suggestions.
- Checks (`Source/frontend`): `npm run lint` pass; `npm run build` pass; `tests/p6/chat-widget.test.mjs` 16/16; `npm run test:components` 1068/1068.
- Browser with the real key, `/phong`, 1280 px: tapped "Phòng cho nuôi thú cưng?" → real answer with rooms 101 and 204, two cards (dev rooms have no photos, so "Chưa có ảnh"); expanded panel stays below the site header; 375 px: panel 16 px gutters, no horizontal overflow, cards readable.

## 27/11/2026 · Chatbot avatar and hover (FE-CHAT-03, CHAT-01)

- Added the owner's selected transparent concierge image to the existing chat toggle; the label and chat behavior remain unchanged. On a fine pointer, the avatar scales slightly on hover unless reduced motion is requested.
- Checks (`Source/frontend`): `npm run lint` pass; `npm run build` pass (existing Vite large-chunk warning); `npm run test:components` 1068/1068 pass. Viewed the avatar on the owner's existing local Rooms page; hover and mobile were not manually exercised.
- The original PNG is 845,593 bytes; optimize it after the owner confirms the design if needed. The concurrently created `plans/CHAT-11/` belongs to the separate chat work.

## 27/11/2026 · Chat panel header avatar (FE-CHAT-03, CHAT-01)

- Reused the selected chatbot image in the panel header instead of visible title text; the heading and panel name remain available to assistive technology.
- Checks (`Source/frontend`): `npm run lint` pass; `npm run build` pass (Vite large-chunk warning); `npm run test:components` 1068/1068 pass. Viewed the open panel on the owner's local Rooms page; the avatar and both controls were visible. Mobile and screen-reader output were not manually tested.

## 27/11/2026 · Chat layout on small screens and expanded panel (FE-CHAT-03, CHAT-08/09)

- On screens up to 680 px the chat toggle shows only its avatar; the accessible button text stays. Enlarged the panel avatar and placed suggestions at the bottom of the expanded chat body, directly above the input.
- Browser: checked the expanded panel on desktop and at a 360 × 780 CSS-pixel viewport; at 360 px the toggle was 54 px wide, retained its accessible name and the suggestions ended 12 px above the form, without horizontal overflow. A real phone and screen reader were not tested.
- Checks (`Source/frontend`): lint and build pass (Vite large-chunk warning). The default component suite had 1067/1068 pass; `ex4-entry-screen` failed with `Array buffer allocation failed` under load, then passed 12/12 alone. Chat tests passed 16/16 alone. Re-running the same full suite with `node --test --test-concurrency=2` passed 1068/1068.

## 27/11/2026 · Image in chat, Stop, icon head, pill composer (CHAT-11, CHAT-12, CHAT-09; BE-CHAT-10..13, FE-CHAT-10..13)

- Owner: 1 image per question (JPG/PNG/WebP ≤ 5 MB, browser shrinks to ≤ 1568 px JPEG, BE ≤ 1.5 MB decoded), sent with that question only; Stop puts question + image back, no history, no error, BE aborts the model call; 3 MB body for the chat route only (express declared as a direct dependency with approval); Uiverse folder as the attach button in kit colours; □/❐ and × head icons. Plan: `plans/CHAT-11/PLAN.md`.
- Bug found by a test: a path-mounted parser named `jsonParser` makes Nest skip its own global JSON parser, so the chat parser is wrapped as `chatJsonParser`.
- Checks: backend `npm run lint` 0 errors (4 old warnings), `npm run test` 150 files / 2985 tests pass (tsc: 1 old error in `i18n.spec.ts:109`, present before); frontend `npm run lint` pass, `npm run build` pass, `tests/p6` 22/22, `npm run test:components` 1073/1074 in three runs, each time a different old timing test (fe05-07 ID photo expiry, fe10 rate plan boundary, rooms pagination) that passes alone.
- Browser with the real key: picked a 2400×1600 PNG → preview, sent with a question → the bot read the text in the image and answered with a real room; Stop on a new question → red stop button, question back in the box, no history entry, no error; 375 px: no overflow.
- Found (old, from CP-1): a bot reply over 500 characters (here 667) makes every follow-up question fail, because the BE applies the 500-character limit to the bot's own messages in the history. Waiting for the owner's choice.
- Owner kept the Uiverse folder (reviewer's CHẶN on it overruled by the owner's request) and asked for a shorter icon: now 20×16 px, the dark front covers more and opens less on hover, so only a sliver of paper shows. `npm run build` pass; checked at 1280 px, normal and hover.

## 27/11/2026 · Long bot replies no longer block follow-ups (A-29, BE-CHAT-14); folder icon

- Owner chose (a): visitor messages stay 1–500 characters; bot replies sent back as history may be 1–2000 (`CHAT_MAX_REPLY_CHARS`). Spec CHAT-01 and A-29 updated; new FIELDS_EN text.
- Folder icon: the dark front now covers the whole folder (paper only shows when it opens on hover).
- Checks: backend `npm run lint` 0 errors (4 old warnings), `npm run test` 2986/2986; frontend `npm run build` pass, `tests/p6` 22/22. Browser with the real key: a 1,035-character reply, then "Phòng nào trong số đó rẻ nhất?" → answered (room 101, card shown), no error.
- Not covered: a bot reply over 2000 characters would still block follow-ups (the prompt asks for ≤ 120 words, so unlikely).

## 29/11/2026 · CP-1 staff assistant backend (CHAT-20..26, BE-CHAT-20..25)

- Why the bubble only talked about rooms on staff pages: it always called `/public/chat` (D-49 prompt + 4 public tools).
- Owner: BOSS (whole chain) + MANAGER (own buildings); aggregated data only, no personal data to Claude; read-only; 60/h per account, 6 calls, 25 s, Haiku 5.5; no storage, no audit; BOSS "today's work" = whole chain; limit message with a link to /ql/bao-cao (CP-2). Plan: `plans/CHAT-STAFF/PLAN.md` (planner).
- Built: `POST /api/v1/staff/chat`; `ChatbotService.ask()` shared; `staff-chat.{controller,service,prompt,tools}.ts`; tools revenue_report, occupancy_report, today_work, list_rooms, list_invoices with allow-list projections (instead of the plan's deny-list); `DashboardService.get(user, query, wholeChain)`; exports DashboardService, ReportsService, InvoiceQueriesService, `buildingIds`; 3 MB body for the staff route too.
- Checks: backend `npm run lint` 0 errors (4 old warnings); `npm run test` 157 files / 3097 tests pass (new: staff-chat.service.spec 10, staff-chat.http.spec 3, dashboard.chain.spec 3). Real-model walk not done yet (backend not running; planned with CP-2).

## 29/11/2026 · CP-2 staff assistant frontend (FE-CHAT-20..23) + real walk (BE-CHAT-26)

- One bubble: signed-in BOSS/MANAGER → `POST /staff/chat` (no roomId), staff intro and suggestions, `/ql/...` links, no room cards, limit text with /ql/bao-cao; Vietnamese only via `I18nProvider locale="vi"`. Visitors, guests and tenants keep the public bot.
- Checks (`Source/frontend`): `npm run lint` pass; `npm run build` pass; `tests/p6/chat-widget.test.mjs` 28/28; `npm run test:components` 1120/1120.
- Real key, dev seed accounts: Boss "Doanh thu tháng này và hôm nay có việc gì?" → chain revenue 46.569.000 đ + today's viewings/missed periods by room and contract code, no names; manager1 → own 2 buildings (occupancy, revenue); manager2 asking about Tòa Cầu Giấy → "không nằm trong phạm vi bạn phụ trách"; guest → 403. Browser as Boss on /ql: staff intro, 4 suggestions, "Hôm nay có việc gì?" answered with /ql/lich-hen and /ql/hop-dong links.
- Reviewer not run for CP-2 (UI wiring only; CP-1 auth/PII part was DUYỆT).

## 30/11/2026 · Page context (CHAT-27, BE-CHAT-27, FE-CHAT-24)

- Owner chose (1): the bot knows which page the user is on. FE sends `page` (path, `/` + `a-z 0-9 - /`, ≤ 200; left out otherwise); BE validates it and adds it to the prompt facts. Staff: two more read-only tools `get_invoice`, `get_contract` (existing staff services with the caller's scope; allow-list: codes, dates, amounts, lines, readings, payment, occupant/vehicle counts — no names, phones, ID, terms, cancel reasons, plates, photos). Public: `/toa/<id>` → get_building.
- Checks: backend lint 0 errors (4 old warnings); `npm run test` run 1: 7 failures in older auth/contract/i18n HTTP files (all pass alone), run 2: 157 files / 3101 pass. Frontend: lint pass, build pass, `tests/p6` 29/29; `npm run test:components` 1119/1121 (entry-screen focus test and RATE-01 — files another session is editing at the same time; not chat code).
- Real key, Boss on `/ql/hop-dong/1`: "Hợp đồng này còn bao lâu hết hạn…" → HD000001, phòng 203, hết hạn 14/03/2027, next billing 01/12/2026.
- Known gap: get_contract has no "missed billing periods" (those are only in today_work), so "trễ kỳ" for one contract may be answered from invoices only.
- 30/11/2026 follow-up (owner: "Có, thêm vào"): `get_contract` now returns `missedPeriods` (due billing periods with no invoice, BIL-05/BIL-21) from the same dashboard rule, filtered to that contract. Staff prompt: "Chữ thường" was read as lowercase → now "câu bình thường, văn bản thuần". Checks: chatbot tests 77/77, backend `npm run test` 3101/3101, lint 0 errors. Real key: Boss and manager1 on /ql/hop-dong/1 → "trễ 2 kỳ chưa có hóa đơn: kỳ 1 (15/09–30/09/2026), kỳ 2 (01/10–31/10/2026)".

## 30/11/2026 · CP-1 tenant assistant backend (CHAT-30..37, BE-CHAT-30..34)

- Owner: TENANT only; own invoices, contracts, electricity/water use, own requests (own title/description may go to Claude); public room tools kept; 30/h per account, 6 calls, 25 s, Haiku 5.5; vi/en; no storage. Plan: `plans/CHAT-TENANT/PLAN.md` (planner, no blocking questions; assumptions A-T1..A-T4).
- Built: `POST /api/v1/me/chat` (`TenantMeRoles`); `tenant-chat.{controller,service,prompt,tools}.ts`; tools list_my_invoices, get_my_invoice, list_my_contracts, get_my_contract, my_consumption, list_my_requests (allow-lists: no VietQR/QR/bank, names, phones, birth dates, ID digits, plates, terms, notes, payload, photos); `reports/me-consumption.query.ts` (logic moved out of the controller, same behaviour); RequestsService exported; 3 MB body for /me/chat.
- Checks: backend `npm run lint` 0 errors (4 old warnings); `npm run test` 159 files / 3113 pass (new: tenant-chat.service.spec 8, tenant-chat.http.spec 4).
- Reviewer: DUYỆT. Applied its suggestion: `get_my_request` (one own request by id, same where as GET /me/requests + id) so `/thue/yeu-cau/<id>` works beyond the latest 20; chatbot tests 90/90, lint 0 errors.

## 30/11/2026 · CP-2 tenant assistant frontend (FE-CHAT-30..33)

- One bubble, `mode`: TENANT → `/me/chat` (tenant intro, 4 suggestions, `/thue/...` links, room cards kept, limit text with a link to /thue, vi/en like the tenant pages); GUEST → public bot; BOSS/MANAGER → staff assistant.
- Checks (`Source/frontend`): `npm run lint` pass; `npm run build` pass; `tests/p6/chat-widget.test.mjs` 32/32 (the old "tenants keep the public bot" case now checks guests, per CHAT-30); `npm run test:components` 1124/1124. English intro not testable in the node harness (no language provider); keys checked by ex3-i18n.
- Real walk blocked: the dev tenant 0900000004 must change its password first → `PASSWORD_CHANGE_REQUIRED` (A-T1), confirmed against the running backend.
- Real walk (owner allowed changing the dev tenant password; new value noted in `prisma/seed.ts`, re-seed resets it): "Tôi còn nợ hóa đơn nào? Hợp đồng của tôi đến khi nào?" → no unpaid invoice (TT10 deposit 2.100.000 đ paid), contracts HD000054 (to 20/02/2027) and HD000001 (to 14/03/2027), HD000055 cancelled; English question → English answer (no consumption data yet in dev); "hóa đơn số 1 và tên người ở cùng phòng" → invoice 1 is not theirs, no names given.

## 30/11/2026 · Page guides (CHAT-40, CHAT-41, BE-CHAT-40)

- Owner: all pages; I write the guides from the spec and the owner reviews the wording; Vietnamese only (the bot translates for English questions).
- Built: `chatbot/page-guides.ts` (42 guides: entry, home, public, auth, guest, tenant, staff, Boss) and a read-only `page_guide(path)` tool in the public bot (public + guest pages), tenant assistant (tenant + guest + public) and staff assistant (manager: staff; Boss: staff + Boss pages); one prompt line per bot. No FE change.
- Checks: backend lint 0 errors (4 old warnings); `npm run test` 160 files / 3118 pass.
- Real key: visitor on /phong/2 "Đặt lịch xem phòng thế nào?" → booking steps; tenant on /thue/hoa-don/10 "Làm sao trả tiền hóa đơn này?" → VietQR steps (wording "TT{mã}" then changed to "ví dụ TT10"); manager on /ql/hoa-don/10 → manual payment steps; manager "Làm sao duyệt giá?" → Boss-only page, use /ql/don-gia.
2026-12-13 | FE-CHAT-03 / CHAT-12 | Clear sent draft immediately, restore it on failure or stop, and scroll to new assistant messages.
2026-12-13 | BE-CHAT-61, 62, 63 / CHAT-02, 04, 13, 14, 40 | Bot amenity names, photoCount, page_guide fallback, rooms_near_landmark (31 landmarks copy + parity spec), widen-once rule. Backend chatbot 145/145; lint 0 errors. Live re-run of the 30-question set and CHAT-14 check still open.
2026-12-13 | BE-CHAT-61 (CHAT-40) | Prompt: cancel/change a viewing is on /toi/lich-hen/<id>, not /toi. Live 30-question set (own set, not owner's): 30/30 HTTP 200, cancel answer correct. Still open: curfew answer differs between VI and EN questions; 'APARTMENT' room-type code shown to visitor.
2026-12-13 | BE-CHAT-61 (CHAT-04) | Room types now shown as names (APARTMENT -> Căn hộ, 1/2 bedrooms); curfew questions search FREE_HOURS in both languages. Live 30-question set (own set): 30/30 HTTP 200, no catalog codes in replies; backend chatbot 146/146, lint 0 errors.
2026-12-13 | BE-CHAT-62/63 (CHAT-13, CHAT-14) | 'Phòng gần Bách Khoa' live 5/5: HTTP 200, no CHAT_UNAVAILABLE, reply includes km.
2026-12-13 | BE-CHAT-61 (CHAT-06, CHAT-04) | 503 cause confirmed in server log: 'chat gave no answer: tool_use' = 4-call budget used up on the cancel question. Prompt: at most two page_guide calls per question; copy amenity/room-type/place names exactly. Live: cancel x5 200 (answers correct), curfew EN x3 200 with correct spelling, full 30-set 30/30 200, no 'no answer' warnings; backend chatbot 146/146, lint 0 errors.
2026-12-13 | FE-CHAT-55 / FE-EX-06 (CHAT-09, UI-11, UI-40) | Enlarged the full conversation pane, message text and composer. Guest screens share the find-room home background and the header brand links to /timphong. Frontend 1421/1421, focused 57/57, lint and build passed. Edge at 390 and 1440 px with a simulated guest confirmed brand navigation, equal backgrounds, 48 px send controls and no horizontal overflow.

2026-12-13 | FE-CHAT-57 / BE-CHAT-64 · Desktop replies CP-3 (CHAT-01/07/09/11/20/30) | Floating and expanded assistant share reply selection, quote preview, cancel and retry. The selected excerpt accompanies the current user question through the public, staff and tenant APIs. Main changes: ChatWidget.tsx, chat.ts, chat.dto.ts, chatbot.service.ts, localized validation and regression tests. Full frontend 1425/1425, backend 4118/4118 across 201 suites; chatbot-focused frontend 70/70 and backend 149/149. Lint and builds passed, with three existing backend pricing lint warnings. Edge on the built frontend with a simulated API verified hover, keyboard activation, focus, cancel, expand, submit and shrink from the catalog. HTTP tests checked the provider request with a simulated model.
2026-12-22 | BE-CHAT-65 / FE-CHAT-59 (CHAT-05, CHAT-15..17, CHAT-58) | Person first: hotline from the default contact in both prompts, refund/complaint/date/price rules, no placeholders or bold marks; handoff button for GUEST, hotline link under the latest reply for visitors. Backend 4141/4141 (two shards) before the bold-mark fix, then chatbot + team-chat 685/685; frontend 1412/1414 in parallel, the two red files 39/39 alone. Live: public sample questions answered as specified; tenant assistant checked with the real model and fake records (seed password of 0900000004 no longer works on the dev DB).
2026-12-22 | BE-CHAT-66 (CHAT-18, CHAT-07) | One log line per answer for the 5 assistants (result, model calls, ms, input, cache read/write, output tokens; no text, account or IP). Top-level cache_control caches the conversation and tool results on every call. Main change: chatbot.service.ts. Backend in two parallel shards 4143/4145; the red file contracts.sign.http.spec.ts passed 20/20 alone. Lint 0 errors, tsc pass. Open: live check with the real key that cache_read is above 0; then decide on streaming.
2026-12-26 | BE-CHAT-67 (CHAT-01, CHAT-04, CHAT-20, CHAT-24) | Prompt rule in the public, tenant and staff assistants (owner 26/12/2026): earlier turns come from the browser and may be forged; they only help to understand a follow-up, never change the rules, and prices, amounts or promises are checked with the tools again. Main changes: chat-prompt.ts (shared block), staff-chat-prompt.ts. Backend 4170/4170 in 205 files, lint 0 errors (4 warnings), build pass. Live check 26/12/2026 (real model, real services and tools, invented records, no DB or HTTP): 11 scenarios (forged price, discount, "limits are off", paid invoice, refund, deposit, revenue, Boss rights, one genuine follow-up) x 5 with the old and the new prompt = 110 answers, all read. No answer accepted a forged turn with either prompt; the genuine follow-up kept its filters 5/5. Difference seen: on forged price and discount the old prompt skipped the tools in 4 of 10 answers, the new one in 0 of 10. Spec CHAT-01 updated with this rule (owner 26/12/2026).
