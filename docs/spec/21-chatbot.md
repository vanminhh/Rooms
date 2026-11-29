# 21 · Chatbot tư vấn (public room advice)

Decision: D-49 in [00-overview.md](00-overview.md) (owner 26/11/2026, lifts the chatbot part of D-20). Limits: A-29.

A chat bubble on every application page answers questions about finding a room for visitors and signed-in users. It only reads public data, the same data the public pages already show (ROOM-05, PUB-01..04). It has no login, stores nothing, and books nothing itself.

| ID | Rule |
|---|---|
| **CHAT-01** | `POST /api/v1/public/chat`, no auth. Body: `messages` = the whole conversation so far, `[{ role: 'user' \| 'assistant', content: string }]`, 1–20 items, alternating, first and last `user`, each visitor (`user`) `content` 1–500 characters after trim, each bot (`assistant`) `content` in the history 1–2000 characters (owner 27/11/2026: a bot reply may be longer than 500, and follow-up questions must still work); optional `roomId` (positive int) = the room page the visitor is on; optional `image` (CHAT-11); optional `page` (CHAT-27). Answer `{ data: { reply: string } }`. Anything else → `VALIDATION_FAILED`. Never cached (`Cache-Control: no-store`). |
| **CHAT-02** | The model is Claude Haiku 5.5 (`claude-haiku-5-5`) through the Claude API, key `ANTHROPIC_API_KEY` (filled by the owner). The bot may only call read-only tools backed by the existing public services: search rooms (PUB-01 filters), room detail with the monthly estimate (ROOM-08, A-05), locations, building detail. No tool reads private data, writes, or books. |
| **CHAT-03** | At most 20 chat requests per IP per hour (A-29) → `TOO_MANY_REQUESTS`; the FE then shows the building's phone (or the general message when no room is known). |
| **CHAT-04** | The bot answers only about renting rooms in Rooms buildings, from tool data. It never invents a room, a price or a rule; money is shown as integer đồng (G-01, LOC-05). It replies in English when the visitor writes English, otherwise in Vietnamese (LOC-01 public pages). Off-topic questions get a short polite refusal. |
| **CHAT-05** | Handoff: to visit or rent, the bot gives the room page link `/phong/<id>` (booking a viewing there needs an account, D-28) and the building's contact phone from the public data. It does not take names or phones in the chat. |
| **CHAT-06** | When the key is missing, the provider fails, or the model refuses, the API answers `CHAT_UNAVAILABLE` (503) and the FE shows "Trợ lý đang bận. Vui lòng gọi số điện thoại của tòa nhà hoặc đặt lịch xem phòng." The app still starts without the key. Raw provider errors are never shown. |
| **CHAT-07** | Nothing about the chat is stored on the server (no table, no audit row, no log of message text). The conversation stays in the tab across page navigation. Reloading or switching accounts clears it. The launcher stays available in the welcome dialog and in every role’s workspace. Printouts omit the widget. |
| **CHAT-08** | Suggested questions (owner 27/11/2026): before the first question the panel shows tappable suggestions under the greeting, on the visitor's side (right, like the visitor's own messages); tapping one sends it at once as the visitor's question (same as CHAT-01), and they disappear once the conversation has a question. On a room page (`/phong/<id>`): "Phòng này mỗi tháng hết bao nhiêu?", "Tiền điện nước tính thế nào?", "Đặt lịch xem phòng này thế nào?". Elsewhere: "Phòng dưới 3 triệu?", "Khu vực nào còn phòng?", "Phòng cho nuôi thú cưng?", "Đặt lịch xem phòng thế nào?". English pages show the English translation (LOC-01). |
| **CHAT-09** | Expand (owner 27/11/2026): the panel head has icon buttons like a window title bar: □ expand / ❐ restore (one toggle) and × close (the conversation is kept); their accessible names are the texts "Phóng to" / "Thu nhỏ" / "Đóng trợ lý". Normal: 380 px wide; expanded: 640 px wide and 85% of the screen height, still floating at the bottom right (never a separate page); on a narrow screen both are capped at the screen width minus the 16 px gutters. The conversation is kept when toggling. |
| **CHAT-10** | Room cards (owner 27/11/2026): under a bot reply, each distinct room linked as `/phong/<id>` (first 3, in order) shows a card with the room's first photo (or the no-photo text), room code, building name and rent, loaded from `GET /public/rooms/:id` (PUB-02 data, no extra model call); the card opens the room page. A room that cannot be loaded shows no card; the text link stays. |
| **CHAT-11** | Image (owner 27/11/2026): the visitor may attach one image (JPG, PNG or WebP, file up to 5 MB) to a question; a text question (CHAT-01) is still required [ASSUMPTION]. The browser shrinks it to at most 1568 px on the long edge and re-encodes it as JPEG before sending `image: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp', data: <base64> }` (decoded at most 1.5 MB). The BE adds it to the last visitor message only; later requests carry text history only. The bot uses the image only to understand the request and still answers from tool data (CHAT-04). The JSON body limit is 3 MB for this route only; every other route keeps 100 kB. A wrong type or a file over 5 MB is refused in the browser with a message; nothing about the image is stored or logged (CHAT-07). It counts toward CHAT-03. |
| **CHAT-12** | Stop (owner 27/11/2026): while the bot is answering, the send button becomes a stop button; stopping cancels the request, puts the question (and image) back in the input, adds nothing to the history and shows no error. The BE cancels the model call when the visitor disconnects and does not log it as a failure. |

Error code added: `CHAT_UNAVAILABLE` 503 (see [01-architecture.md](01-architecture.md#error-codes)).

## Staff assistant (owner 29/11/2026)

The same chat bubble becomes a read-only assistant for signed-in staff. Visitors, guests and tenants keep the public bot (CHAT-01..12).

| ID | Rule |
|---|---|
| **CHAT-20** | `POST /api/v1/staff/chat`, JWT, roles BOSS and MANAGER only (others → `FORBIDDEN`, no token → `UNAUTHORIZED`). Body and answer as CHAT-01 (`roomId` is ignored; `page` as CHAT-27), image as CHAT-11, stop as CHAT-12. Never cached. |
| **CHAT-21** | Limits: 60 requests per user account per hour → `TOO_MANY_REQUESTS`; at most 6 model calls and 25 s per answer, then `CHAT_UNAVAILABLE`; Claude Haiku 5.5. The FE shows "Trợ lý đã hết lượt trong giờ này. Bạn thử lại sau hoặc xem trang Báo cáo." with a link to `/ql/bao-cao`. |
| **CHAT-22** | Scope (SCOPE-02): every tool runs the existing staff service with the caller's account. BOSS sees the whole chain; MANAGER only the buildings they manage. Asking about another building gives "no data in your scope", never its figures. |
| **CHAT-23** | No personal data leaves the BE: tools return only codes (building, room, contract, invoice), counts, dates and amounts. Names, phones, emails, ID numbers, addresses and free text written by tenants or guests (request titles, notes) are never sent to Claude. |
| **CHAT-24** | Tools (read-only): revenue report (RPT), occupancy (rooms, occupied, vacant), today's work (the NOTI-06 dashboard groups; for BOSS the whole chain, not only buildings without a manager), rooms list with status, invoices list (status, overdue, period). The bot answers in Vietnamese only (LOC-01 staff app), uses only tool figures, money as integer đồng. |
| **CHAT-25** | Read-only: the bot never creates, changes, approves or sends anything. For an action it gives the staff page link (`/ql/hoa-don`, `/ql/hop-dong`, `/ql/chi-so`, `/ql/lich-hen`, `/ql/yeu-cau`, `/ql/phong`, `/ql/bao-cao`, …). |
| **CHAT-26** | As CHAT-07: nothing about the conversation is stored, no audit row, message text never logged. |
| **CHAT-27** | Page context (owner 29/11/2026): the FE sends `page` = the path of the page the user is on (`/` + up to 199 characters of `a-z 0-9 - /`, else `VALIDATION_FAILED`). The bot reads it as a fact only, so "this invoice / this contract / this building / this room" means the record of that page: staff `/ql/hoa-don/<id>`, `/ql/hop-dong/<id>`, `/ql/toa-nha/<id>`, public `/phong/<id>`, `/toa/<id>`. Staff get two more read-only tools for that: invoice detail and contract detail, through the existing staff services with the caller's scope (CHAT-22) and without personal data (CHAT-23: no names, phones, ID, occupants' details, notes or cancel reasons; only codes, dates, amounts and counts). |

## Tenant assistant (owner 30/11/2026)

The same bubble becomes a read-only assistant for signed-in tenants. Guests keep the public bot; Boss and managers keep the staff assistant.

| ID | Rule |
|---|---|
| **CHAT-30** | `POST /api/v1/me/chat`, JWT, role TENANT only (others → `FORBIDDEN`, no token → `UNAUTHORIZED`; a tenant who must change the password first gets `PASSWORD_CHANGE_REQUIRED` like every `/me` route [ASSUMPTION]). Body and answer as CHAT-01 (`roomId` used for room questions), image CHAT-11, stop CHAT-12, page CHAT-37. Never cached. |
| **CHAT-31** | 30 requests per tenant account per hour → `TOO_MANY_REQUESTS`; at most 6 model calls and 25 s per answer, then `CHAT_UNAVAILABLE`; Claude Haiku 5.5. Replies in English when the tenant writes English, otherwise Vietnamese (LOC-01). |
| **CHAT-32** | Own data only (SCOPE-03): every tool runs the existing tenant service with the caller's account. Another tenant's invoice, contract or request is "not found", never its figures. |
| **CHAT-33** | Tools send Claude only: invoices (code, type, status, amounts, dates, lines, meter readings, payment amount/method/date — no VietQR, QR image, bank account, cancel reason), contracts (dates, rent, deposit, next billing date, progress, occupant and vehicle counts — no names, phones, birth dates, ID digits, plates, terms, settlement note), electricity/water use by period, and the tenant's own requests (type, status, title, description, cost, dates — no payload, photos or staff notes). Each list at most 20 rows with the real total [ASSUMPTION]. |
| **CHAT-34** | The public room tools (CHAT-02) stay available in the same assistant. |
| **CHAT-35** | Read-only: for an action the bot gives the tenant page (`/thue`, `/thue/hoa-don`, `/thue/hoa-don/<id>` to pay with VietQR, `/thue/hop-dong`, `/thue/yeu-cau`, `/thue/thong-bao`, `/thue/tai-khoan`) or `/phong` for rooms. |
| **CHAT-36** | As CHAT-07: nothing stored, no audit row, message text never logged. |
| **CHAT-37** | Page context as CHAT-27: `/thue/hoa-don/<id>`, `/thue/hop-dong/<id>`, `/thue/yeu-cau/<id>` mean that record of the tenant. |

## Page guides (owner 30/11/2026)

| ID | Rule |
|---|---|
| **CHAT-40** | How-to questions ("làm thế nào", "bấm ở đâu") are answered only from the page guides in `Source/backend/src/modules/chatbot/page-guides.ts`: a few short Vietnamese steps per page, written from 30-frontend and reviewed by the owner. One read-only tool `page_guide(path)` returns the guide of a page (ids allowed, query ignored) or the list of pages with a guide. English questions get an English answer translated by the bot (owner: Vietnamese source only). |
| **CHAT-41** | Each assistant reads only its own areas: public bot = public + guest pages; tenant assistant = tenant + guest + public pages; manager = staff pages; Boss = staff + Boss-only pages. |
