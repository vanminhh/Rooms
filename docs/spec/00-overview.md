# 00 · Overview

## Product

Trọ Thông Minh manages a chain of mini apartment buildings (chung cư mini) for rent in Hà Nội. One owner (Boss) employs managers; each manager runs up to 2 buildings. Guests browse rooms without an account and sign up (phone, email, password; the email is verified by a code) to book, follow and cancel viewings; the building's manager confirms each booking by phone or email; the same account gets tenant rights when a contract is signed (D-25, D-26). Rent is collected monthly via VietQR bank transfer confirmed automatically by a bank webhook.

## Roles

| Role | `users.role` | Scope | Has account |
|---|---|---|---|
| Khách (visitor) | – | Public pages only | No |
| Khách có tài khoản (guest) | `GUEST` | Own viewings (`/toi`) | Yes, self sign-up with a verified email (D-25) |
| Người thuê (tenant) | `TENANT` | Everything a guest has + own contracts (may rent several rooms) | Yes: the guest account at contract creation, or created at signing when the signer has none (D-01, D-26) |
| Quản lý (manager) | `MANAGER` | Buildings where `buildings.manager_id = user.id` (max 2) | Yes, created by Boss |
| Boss | `BOSS` | Everything. Exactly one Boss exists | Yes, seeded |

Boss uses the same staff app as managers, with all buildings visible plus 5 Boss-only pages. A building without a manager (or whose manager is deactivated) falls back to Boss: Boss's contact is shown publicly and the building's tasks appear for Boss.

## Hierarchy

Boss → Manager (≤ 2 buildings) → Building (address, district, ward in Hà Nội) → Room → Contract (≥ 3 months) → Occupants + Vehicles. The signer of a contract holds the tenant account.

## Glossary (VI → EN → identifier)

| Vietnamese | English | Identifier |
|---|---|---|
| Tòa, chung cư mini | building | `buildings` |
| Phòng | room | `rooms` |
| Khách | visitor (no account) | – |
| Khách có tài khoản | guest | `GUEST` |
| Người thuê | tenant | `TENANT` |
| Đánh giá | review (of an incident repair) | REQ-09 |
| Người ở cùng | occupant | `occupants` |
| Quản lý | manager | `MANAGER` |
| Lịch hẹn xem phòng | viewing | `viewings` |
| Hợp đồng | contract | `contracts` |
| Giữ chỗ | hold (signed or not, before move-in) | `HOLD` |
| Hiệu lực | active (moved in) | `ACTIVE` |
| Ngày vào ở | move-in date, contract start | `start_date` |
| Ngày thu | billing date: the 1st of each month (D-40) | – |
| Kỳ | billing period | `period_no`, `period_start`, `period_end` |
| Cọc | deposit | `deposit`, invoice type `DEPOSIT` |
| Hóa đơn | invoice | `invoices` |
| Chốt chỉ số | meter reading | `meter_readings` |
| Đơn giá, bảng giá | rate plan | `rate_plans` |
| Bậc (điện) | tier | `rate_tiers` |
| Dịch vụ | service (wifi, rác, gửi xe...) | `services` |
| Ghi thu tay | manual payment | payment `source = MANUAL` |
| Giao dịch ngân hàng | bank transaction | `bank_transactions` |
| Báo lỗi thanh toán | payment issue | request `PAYMENT_ISSUE` |
| Thanh lý | contract termination | – |
| Quyết toán | settlement | `settlements` |
| Gia hạn | renewal | `previous_contract_id` |
| Yêu cầu | request | `requests` |
| Sự cố | incident | request `INCIDENT` |
| Thông báo | announcement / notification | `announcements`, `notifications` |
| Duyệt giá | price approval | `ApprovalStatus` |
| Việc hôm nay | today's tasks (staff dashboard) | `GET /dashboard` |

## Global rules

- **G-01** Money is an integer number of đồng (VND). No floats anywhere (DB, BE, FE).
- **G-02** Business dates (move-in, period, due date, reading date) are `date`. Event times are `timestamptz`. All date logic runs in timezone `Asia/Ho_Chi_Minh`.
- **G-03** UI text is Vietnamese by default. Public pages, auth pages, the guest area and the tenant area and staff app also have English; contract documents are Vietnamese only (D-27, [01-architecture.md](01-architecture.md#languages) LOC-01..06). Money displays as `2.984.000 đ`, dates as `dd/mm/yyyy`, in both languages.
- **G-04** Phone numbers are Vietnamese mobile format `^0[0-9]{9}$` and are the login name. The range starting `00` is reserved for deleted accounts (AUTH-22): every place that creates an account (sign-up, Google sign-up, manager creation, a contract signer) refuses a phone starting `00` (owner 28/11/2026, D-51).
- **G-05** Nothing that has history is hard-deleted. Buildings, rooms, users, services use `is_active = false`. Owner-approved exceptions: deleting change history (ACC-10, D-52) and purging manager chat at the 90-day retention limit or after the tenant transfers to another building (CHAT-56, D-53).
- **G-06** Every price change (room price, electric tiers, water, services) is proposed by a manager and approved by Boss. Boss's own changes are approved immediately.
- **G-07** Authorization and all money calculation live in the BE. The FE only hides what a role cannot do.
- **G-08** Room status is never stored; it is derived (see [11-buildings-rooms.md](11-buildings-rooms.md#room-status)).
- **G-09** Invoice code shown to users and used as bank transfer content is `TT` + invoice id (e.g. `TT1523`). It is not stored.
- **G-10** Every money, price, contract or CCCD-view action writes an `audit_logs` row.

## Decisions (confirmed by owner)

| # | Decision |
|---|---|
| D-01 | Tenant account belongs to the signer (phone). If the signer already has an account (guest or tenant) it is reused with its password (D-26); otherwise it is created when the contract is signed, the manager hands over a temporary password and the first login forces a password change. One person may rent several rooms (changed 12/11/2026) |
| D-02 | Replaced 12/11/2026 by D-25: there is a public sign-up page. Before: no sign-up, accounts only at contract signing |
| D-03 | Contract minimum term is 3 months, chosen in whole months |
| D-04 | Deposit is paid at signing through a `DEPOSIT` invoice with VietQR (or recorded manually) |
| D-05 | Billing by calendar month (D-40): every period runs from the 1st to the last day of the month, and a partial first or last month is prorated (D-41). **Postpaid**: each period's invoice charges rent + utilities + services of the month just lived. Before 16/11/2026 the cycle anchored on each move-in date |
| D-06 | Every room has its own electric and water meter. Electricity is tiered per building. Water is per m³ or per person, chosen per building |
| D-07 | Services are chosen per contract. Parking is per vehicle; each vehicle type is its own service with its own price |
| D-08 | Contract rent is locked to the approved room price at creation. Renewal keeps the old rent |
| D-09 | A new rate applies from the first period that **starts** on/after its effective date |
| D-10 | Originally all money went to one Boss bank account. D-56 adds an optional receiving-account override per building; a bank webhook confirms transfers. No partial payments. Late payment: reminders only, no fee |
| D-11 | Manual payment records a method: `CASH`, `BANK_TRANSFER`, `CARD`, `OTHER` |
| D-12 | Wrong transfers: tenant reports a payment issue → manager checks → escalates to Boss → Boss assigns the transaction to an invoice or marks it refunded |
| D-13 | A contract must be renewed or terminated before its end date. No invoice is created for a period beyond the end date; an unresolved expired contract is flagged red |
| D-14 | Moving out early still charges rent until the contract end date, deducted from the deposit; any extra deposit kept is decided by the manager |
| D-15 | Repair cost of incidents is always paid by the owner; it is recorded for reports |
| D-16 | Contract is printed from a template, signed on paper, scan uploaded (the "PDF" is the browser's print / save as PDF of the filled template, D-36) |
| D-17 | The contract keeps its signer's CCCD information for residence registration; roommates' CCCD numbers/photos are optional (owner 20/11/2026). When supplied, numbers remain encrypted and photos private. This does not make the optional signer idNumber at initial contract creation newly mandatory (CON-01), expose anyone's full number or delete existing records |
| D-18 | Each building has at most 1 manager; each manager at most 2 buildings |
| D-19 | Database: PostgreSQL on Neon or Supabase, Prisma 6, integer auto-increment ids |
| D-20 | Deferred: Zalo reminders, e-signature. The AI chatbot was deferred until D-49 (26/11/2026) |
| D-21 | The monthly invoice cron also runs at app start and catches up missed days: it creates DRAFTs for billing dates in the last 7 days that have none, so a server restart at 00:05 never loses an invoice. Periods missed for more than 7 days show red in "Việc hôm nay", and staff create them with the button "Tạo hóa đơn kỳ này" (owner 04/11/2026, [16-billing.md](16-billing.md) BIL-05, BIL-21) |
| D-22 | Deployment: FE and API on one origin, one always-on BE instance, BE and DB in the same region, `trust proxy` set to the exact proxy count, `NODE_ENV` required, public GETs cached 60 s at the CDN (owner 04/11/2026, [01-architecture.md](01-architecture.md#deployment) DEP-01..06, PUB-05) |

Decisions D-23..D-34 come from the Home101 brief (`docs/home101-adoption-brief.md`, questions `Q-H101-01..12`, owner 12/11/2026). They change rules that Phase 1 and 2 already built; that code is fixed in Phase Extra (`docs/phase-extra-home101/README.md`). Later the same day the owner replaced the answers behind D-25, D-28, D-29, D-30, D-31 and D-34 to avoid SMS fees and to make booking immediate; the rows below hold the final text ("revised").

| # | Decision |
|---|---|
| D-23 | Q-H101-01: Rooms stays one chain; no outside landlords. Three entry choices: "Tìm phòng", "Tôi đang thuê", "Quản lý tòa nhà". A choice only navigates; it never creates a role or grants a right (UI-11). Since 20/11/2026 a choice can refuse a login of the wrong kind of account (D-43) |
| D-24 | Q-H101-02: the entry screen is a first-visit overlay on `/`, remembered in the browser, with a way to choose again; links to a room, to login and from notifications go straight to their target. It has a background video of Rooms with a still image as fallback (asset: Q-08) |
| D-25 | Q-H101-03, revised: public sign-up with full name, Vietnamese mobile number, email and password. The **email** is verified by a 6-digit code; no SMS or Zalo code is used (cost). Login stays phone + password; password recovery by the email link (AUTH-07, AUTH-11..14). The phone is not verified by the system: the manager confirms it by calling (D-30). Email provider: Resend (Q-14) |
| D-26 | Q-H101-04: one continuous identity. Signing a contract adds tenant rights to the guest's account; password, viewings and history are kept; after the contract ends or is cancelled the account keeps its guest area. An account locked by staff is never unlocked automatically (CON-07, CON-12) |
| D-27 | Q-H101-05: Vietnamese + English for public pages, the guest, tenant and staff areas; contracts Vietnamese only; VND only, no currency choice (LOC-01..06) |
| D-28 | Q-H101-06, revised: browsing needs no login; booking needs an account and email. GUEST verifies email; TENANT must have email but need not verify it (owner option B, 15/11/2026; AUTH-12). Resend sends emails; no SMS. Viewings made before the change and viewings staff enter by hand belong to no account and are not linked to one (VIEW-01, VIEW-03) |
| D-29 | Q-H101-07, revised 14/11/2026: choose an exact start hour 8:00–19:00, every day, future through day 30. Each building/hour holds up to 3 distinct guests with NEW/CONFIRMED viewings; multiple rooms for one guest count once. Count stored guest phone across WEB and MANUAL (clarified 15/11/2026). The responsible person cannot hold open viewings in two buildings at the same hour. Owner option B (16/11/2026): a guest may proceed after a cross-building warning and explicit acknowledgement, with a travel reminder for different districts (VIEW-16a). Each account/room has at most one open viewing; each WEB room booking counts toward 3 creations/account/day. Legacy slots remain (VIEW-02, VIEW-02a, VIEW-08, VIEW-16) |
| D-30 | Q-H101-08, revised 14/11/2026: booking succeeds at once when capacity permits, with "Đặt lịch thành công. Vui lòng đợi Rooms xác nhận." and public contacts. Staff confirm by phone or send the confirmation email; late confirmation is allowed, without storing the method or time. After start, NEW or CONFIRMED can become "Đã xem" (DONE) or "Hủy" (CANCELLED); a no-show uses cancellation, with no separate status. NEW → DONE directly was clarified 15/11/2026. Staff agree rescheduling by phone (VIEW-09). Guest cancellation is allowed only before start and clears handled_by_id; staff actions record their id (VIEW-04, VIEW-15..18) |
| D-31 | Q-H101-09: the building's manager conducts the viewing (Boss when the building has none). No separate guide accounts and no dispatch by area, skill or free time (VIEW-07). The rest of H101-DISPATCH is not built |
| D-32 | Q-H101-10: room filters added: area, max occupants, floor, building amenities, balcony, window, pets allowed, room type. Furniture is not a filter (ROOM-10, PUB-06). Pets are set per room; the room-type and amenity lists are fixed in ROOM-10 and BLD-08 (Q-09..Q-11) |
| D-33 | Q-H101-11: no review of viewings. Only the "service at home" is reviewed, which in Rooms is the repair of an incident, by the tenant (REQ-09, Phase 5; details Q-13) |
| D-34 | Q-H101-12, revised: two emails only. (1) Every new booking is emailed at once to the building's manager (to Boss when the building has no active manager or the manager has no email) with the guest's name, phone and email, the room, the building and the time, so the manager can call without opening the site. (2) The confirmation email the manager sends to the guest with a button (D-30). No inbox for guests, no reminders, no SMS or Zalo (VIEW-15, VIEW-19, NOTI-08; D-20 unchanged) |

Decisions D-35..D-37: owner 16/11/2026, before Phase 3 (`docs/phase-3-contracts/README.md`).

| # | Decision |
|---|---|
| D-35 | Phase 3 covers the whole deposit loop: the `DEPOSIT` invoice with VietQR (BIL-10), staff recording the deposit by hand (BIL-11, `DEPOSIT` invoices only until Phase 4), move-in with the first meter readings (CON-10), and cancelling a HOLD contract after the deposit was paid with its settlement (CON-12). The bank webhook, monthly invoices, periodic readings and the move-out settlement stay in Phase 4 |
| D-36 | No PDF library: the contract is a print page of the filled `settings.contract_template`; staff and the tenant print it or save it as PDF from the browser (replaces the "PDF" of D-16; `GET /contracts/:id/pdf` becomes the print page, CON-22) |
| D-37 | The signed contract scan is private like the CCCD photos: a Cloudinary authenticated asset, shown only through a signed URL valid ≤ 5 minutes, to staff in scope and to the contract's tenant (CON-06, CON-16) |
| D-38 | Meters need no photo (Q-P3-2): every meter is outside the room, the manager reads it himself at the end of each month (D-40) and checks it again on site if needed; tenants never declare readings (CON-10, MTR-07) |
| D-39 | The task "call the guests whose viewing was cancelled by a deposit" stays in "Việc hôm nay" until staff press "Đã gọi" (Q-P3-1, VIEW-06) |
| D-40 | Calendar-month billing for the whole chain (Q-16, owner 16/11/2026): every period runs from the 1st to the last day of the month; there is no billing-day setting. Managers enter every reading in time for the invoices to be issued on the **1st** of the next month; the invoice is due on the last day of the billing month and becomes overdue the next day if unpaid (owner update 22/11/2026) |
| D-41 | Partial months (owner 16/11/2026): a contract still ends exactly `term_months` after the move-in date (`end_date` = start + N months − 1 day). The first month (move-in → end of that month) and the last month (1st → `end_date`) are prorated: amount × days in the period ÷ days of that calendar month (28–31). Rent and every fixed service (ROOM, PERSON, VEHICLE) are prorated the same way; electricity and water follow the readings |
| D-42 | Late readings (owner 16/11/2026): if by the end of the 1st some invoices are still waiting for readings, the system emails Boss the list every day at 08:00 from the 2nd to the 10th; after the 10th it stops emailing and the rooms stay red in "Việc hôm nay" for the manager to handle; tenants see nothing until the invoice is issued (NOTI-10) |
| D-43 | Login by entry (owner 20/11/2026): the entry choice also separates the logins. Through "Tôi đang thuê" only a TENANT can log in; through "Quản lý tòa nhà" only a MANAGER or the BOSS. Any other account is refused **by the BE**, no session is created (AUTH-16). There is still one login page `/dang-nhap`; the entry is a query parameter that changes its title. "Tìm phòng", `/dang-nhap` opened directly and every other route keep the login open to every role; guests reach it from the header (the entry screen's "Khách đã có tài khoản? Đăng nhập" was removed by the owner on 29/11/2026). The choice still grants nothing (SCOPE-05) |
| D-44 | Phase 4 choices (owner 22/11/2026, Q-P4-1..12 in `docs/phase-4-money/README.md`): (1) money events (new invoice, payment received, reminders) write a `notifications` row **and** send an email; the in-app inbox page stays in Phase 5. (2) The bank webhook is built behind the adapter interface with a fake adapter for tests; the real provider (Q-03) is plugged in before go-live. (3) No reconciliation job in Phase 4 (BANK-08). (4) A missed 08:00 reminder run is caught up once at start-up if today has not been sent; missed days are not resent (NOTI-05). (5) MTR-08: with fewer than 3 previous periods there is no abnormal-consumption check. (6) BIL-12 `corrections` change only that period's readings (meter replacement fields included); the BE recomputes every line. (7) `POST /invoices/:id/remind` resends the email + notification of an UNPAID invoice, at most once per invoice per Hà Nội day (`TOO_MANY_REQUESTS` otherwise). (8) `POST /settlements/:id/refund-paid { method, paidAt?, note? }` sets `refund_paid_at` once, no undo. (9) MTR-12: no route to edit a reading; a wrong reading is fixed by reissuing the invoice (BIL-12). (10) Settlement `moveOutDate` is between the contract `start_date` and today. (11) No webhook on/off switch; it is turned off by changing the secret. (12) A FINAL invoice is due **today + 7 days** (BIL-18). (13) PER_PERSON water is not prorated in a partial contract month (occupants × full price; BIL-07, D-41) |
| D-45 | Phase 5 choices (owner 24/11/2026, Q-P5-1..16 in `docs/phase-5-operations/README.md`): (1) `contracts_one_open_per_room` becomes `WHERE status = 'ACTIVE' OR (status = 'HOLD' AND previous_contract_id IS NULL)` so a signed renewal can wait beside its ACTIVE contract; the BE also blocks a new contract for a room whose old contract ended while its renewal is still HOLD (migration). (2) A-17 confirmed (Q-13): repair review columns on `requests` (migration). (3) Tenant request photos: upload purpose `REQUEST_PHOTO`, max 5, stored like room images. (4) Announcements and `REQUEST_UPDATED` are in-app only, no email. (5) Settings page shows the webhook read-only with how to turn it off by changing the secret (Q-P4-11 kept). (6) A vehicle added mid-month is charged the full month it starts, like occupants (Q-P3-18) and stopping vehicles (Q-P3-20). (7) Boss "Cất" is stored as `invoices.archived_at` + `archived_by_id` (migration). (8) Charts use a chart library (package chosen and approved before install). (9) Settlement of a contract that has a signed renewal → `CONFLICT_STATE` until the renewal is cancelled. (10) A HOLD renewal is cancelled with the existing `POST /contracts/:id/cancel`: no settlement, no refund. (11) Sent announcements are never edited or deleted. (12) Only tenants create `INCIDENT`. (13) Revenue report: at most 24 months, default the last 12. (14) Settings edits the 5 keys; the contract template stays a draft until Q-15. (15) Approving RENEW only sets APPROVED and opens the prefilled renewal form; `payload.contractId` is written when the renewal is created, and approved requests without one show in "Việc hôm nay". (16) The audit page shows before/after; the BE strips hashes, temporary passwords and full ID numbers |
| D-46 | Renewal clauses (owner 24/11/2026, Q-P5-17). The renewal form starts with the previous contract's supplementary clauses. When staff create the renewal, omitting `terms` copies those clauses, a string replaces them and explicit `null` clears them (CON-17, CON-22). |
| D-47 | Go-live (26/11/2026, Q-GL-6): add a public database readiness check (DEP-10). |
| D-48 | Go-live (26/11/2026, Q-03 / Q-GL-3): use SePay webhooks for the MB Bank receiving account. |
| D-49 | AI chatbot (owner 26/11/2026): Claude API with Claude Haiku 5.5, for public visitors only (rooms, prices, estimates, areas, how to book); handoff = the room's booking page and the building's phone; no chat history stored. Rules in [21-chatbot.md](21-chatbot.md) (CHAT-01..07) |
| D-50 | Google sign-in (owner 27/11/2026): a GUEST may sign up and log in with Google; a logged-in GUEST or TENANT may link Google and then log in with it; MANAGER and BOSS never use Google. No automatic merge of an existing account (AUTH-14 stays); a Gmail that already has a verified or staff-created account is refused with `EMAIL_TAKEN` at the Google button itself (owner 28/11/2026). Google's verified email replaces the 6-digit code; no password step (a password can be set later through AUTH-07). The first Google login asks phone (required) and full name (prefilled); a taken phone follows AUTH-11. Unlink only when the account has a usable password; linking keeps the account email. Google's own button is an allowed exception to the kit (KIT-14). Token check with `google-auth-library` 11.3.4. Rules in [10-auth.md](10-auth.md) (AUTH-17..AUTH-20); plan in `docs/change-google-login/` |
| D-51 | Google account without a password (owner 28/11/2026): an account created through Google never deals with passwords: no "Đổi mật khẩu" card, and "Quên mật khẩu" sends it no link (recovery is Google's own sign-in). It can also log in with its phone and a 6-digit code mailed to the account's Gmail (AUTH-21, no SMS, D-20); unlinking Google needs no password. A GUEST that never rented may delete its own account after typing its phone number again: the row is locked forever and anonymised so the phone and the Gmail can register again; its open viewings are cancelled and its past viewings keep the name and phone they were booked with (AUTH-22). A TENANT asks the manager. At "Cập nhật thông tin" a taken phone offers "log in to that account to link Google" or "log in to delete it". No schema change. Rules in [10-auth.md](10-auth.md) (AUTH-21, AUTH-22); plan in `docs/change-google-login/plans/GG-2/` |
| D-52 | Account management by the Boss (owner 30/11/2026): a Boss-only page lists every login account (STT, SĐT, Email, Đã xác minh, Họ tên) with a detail view, and lets the Boss edit name/phone/email, lock/unlock, delete (effect of AUTH-22) and reset the password of guests, tenants and managers; the Boss account itself is view only. The Boss does not create accounts there. Looking writes no audit; every change does. The Boss may permanently delete an account's change history (one entry or all, after confirmation; owner-approved exception to G-05, ACC-10). No schema change. The Boss may also tick several accounts (or every row of the page) and delete them after one confirmation; refused ones are skipped and listed (ACC-11). Rules ACC-01..ACC-11 in [10-auth.md](10-auth.md); plan in `docs/change-account-directory/` |
| D-53 | Chat with the manager (owner 02/12/2026): one chat per tenant account, routed to the current building and opened directly or by handoff from the tenant assistant with the last question prefilled. Transfer only after the current building's tenancy ends and a contract in the new building is ACTIVE. Stored in `chat_conversations` / `chat_messages`; real time with socket.io, sending through REST; private Cloudinary images (1 per message, ≤ 5 MB, ≤ 20 per conversation). Permanently delete the old conversation, messages and images on transfer or 90 days after the last exchange, whichever comes first. SYSTEM messages do not extend retention. Seen by the tenant, the responsible person, managers who took part and Boss (Boss may answer); tenant notice merged per conversation, email only at first contact or the first tenant message after 7 days of silence; 60 messages per account per hour; read only without a qualifying contract while awaiting transfer. The bots still store nothing. Rules in [21-chatbot.md](21-chatbot.md) (CHAT-50..62); plan in `docs/phase-7-manager-chat/` |
| D-54 | Account place and profile (owner 03/12/2026): the Boss's account list shows "Tòa / Phòng", derived (manager: its buildings; tenant: building · room of HOLD/ACTIVE contracts; else "—") with a building filter; the Boss changes a manager's buildings from its account detail through the building API (a building of another manager moves after a warning); accounts store optional gender (Nam/Nữ/Khác) and date of birth, edited by the Boss and by the owner of the account, never copied from contracts. Rules ACC-12..ACC-16 in [10-auth.md](10-auth.md); plan in `docs/change-account-profile/` |
| D-55 | Team group, bot tasks and reminders (owner 08/12/2026). One internal group for the Boss and every active manager, real time like D-53. A bot posts every new viewing there at once, with the guest's full phone. A message starting with `@bot` is sent to Claude Haiku 5.5, with its photo if any, and only that message; this is an exception to CHAT-62 for the team group only. The bot uses a photo only to understand the task. Giving, changing or stopping a task through the bot is a card that the sender confirms. Reporting a task done is applied at once, with "Hoàn tác". Every other bot keeps CHAT-02 / CHAT-25. The group takes one private photo per message; photos are destroyed after 90 days, and text is kept. There is no message limit. The "Việc" page keeps its buttons, and each change made there is posted to the group. A task is either one-time with a deadline or repeated every day. The Boss assigns to anyone; a manager assigns only to themself. At 08:00 each manager gets a private in-app bot message listing today's tasks and those not done; no email. Rules in [22-team-chat.md](22-team-chat.md) (TEAM-01..18); plan in `docs/phase-8-team-chat/` |

Decisions D-56..D-61: owner 12/12/2026, [multi-building plan](../change-multi-building/plans/MB-1..MB-3/PLAN.md).

| # | Decision |
|---|---|
| D-56 | A building may override the global `bank_account`, `contract_template` and `default_contact`; the global value is the fallback. Email templates and webhook configuration remain global. A transfer to an account other than the invoice building's effective account remains unmatched for the Boss to assign manually. |
| D-57 | Only the Boss can create rooms in bulk. At most 60 rooms per submission; validate all rows and create all or none. Each room code is entered manually. The Boss can fill other values from the first room and then edit them. |
| D-58 | Only the Boss creates a building using a three-step wizard: building information, services and prices, then rooms. A source building only prefills editable values in the FE; the BE receives the explicit final values and does not copy a source building. The rooms step can be deferred. |
| D-59 | A new or renewed contract code is the building code followed by `-` and the contract id padded to six digits, e.g. `CG01-000123`. Existing codes remain unchanged. |
| D-60 | Staff and tenant invoices show the building code before the room code, e.g. `CG01 · P203`. Transfer content stays `TT{id}`. |
| D-61 | Active buildings appear in the public building directory from the API. The Boss selects new-building coordinates on an OpenStreetMap map and may upload an exterior image; existing buildings may lack coordinates. A building without a 3D model shows its exterior image, a notice and its rooms. GLB models remain manually maintained in code. |
| D-62 | If neither the building nor the global settings has a receiving account, signing and issuing/viewing an invoice still work; no VietQR is shown (owner 12/12/2026). |
| D-63 | When an active building lacks an approved current electricity or water rate, its already rented rooms are hidden from public inventory; the active building remains in the directory (owner 12/12/2026). |
| D-64 | The Boss selects a building location by entering the address manually, automatically locating it, adjusting the pin and confirming the coordinates (owner 12/12/2026). The original Google Maps provider was replaced by D-65. |
| D-65 | The building location picker uses Geoapify for map tiles and address geocoding because Google billing could not be set up. The owner configures a Geoapify API key; the free plan can be used commercially with the required attributions (owner 12/12/2026). |
| D-66 | Boss selects a current Hà Nội ward/commune, enters the house number and street, searches, adjusts and confirms the building pin; a changed address requires confirming the location again. Existing buildings retain their old addresses until edited. Public filtering uses ward/commune, including old ward names until updated (owner 12/12/2026). |
| D-67 | A same-hour guest viewing overlap between different buildings always includes a travel-time reminder and requires explicit acknowledgement; the hard VIEW-16 limits still apply (owner 12/12/2026). This revises the district-dependent wording in D-29. |

## Assumptions (not yet confirmed — implement, keep easy to change)

- **A-54** [ASSUMPTION, D-56] Only `bank_account`, `contract_template`, and `default_contact` may be overridden per building, with the same validation as global settings; other keys return `VALIDATION_FAILED`.
- **A-55** [ASSUMPTION, D-57] A bulk room request has at most 60 rows.
- **A-56** [ASSUMPTION, D-57] Bulk room prices share `effectiveFrom`, default today in Hà Nội; a room without a supplied price has no price proposal and retains `price = null`.
- **A-57** [ASSUMPTION, D-58] Prefill active source services and their current rates; show an unpriced active service with an empty price. Never prefill locked services.
- **A-58** [ASSUMPTION, withdrawn] The destination-existing-service case no longer applies; the number is retained.
- **A-59** [ASSUMPTION, D-56] The bank transaction page keeps its existing receiving-account and note fields, without a new column.
- **A-60** [ASSUMPTION, D-59] Old `HD` contract codes and new building-prefixed codes must both remain readable and searchable; do not restrict them to one format.
- **A-61** [ASSUMPTION, D-58] The wizard sends two requests: one atomic building/setup request and one atomic bulk-room request. If the latter fails, the building exists without the requested rooms; display this clearly and do not create the building again. An active building can still appear in the public building directory under D-61, while BLD-05 and ROOM-05 continue to govern rentable listings.
- **A-62** [ASSUMPTION, withdrawn] Room generation from building counts and its floor allocation are removed; the number is retained.
- **A-63** [ASSUMPTION, D-58] The rooms step can be skipped and rooms added later.
- **A-64** [ASSUMPTION, D-58] Prefill only existing per-building overrides from the source; a source key using the global value remains global in the new building. Every prefilled override is editable or removable before submission.
- **A-65** [ASSUMPTION, withdrawn] Adding a room creates an empty row; the room code is entered manually.
- **A-66** [ASSUMPTION, D-61] Only the Boss sets or changes building coordinates and its exterior image.
- **A-67** [ASSUMPTION, D-61, D-64, D-65] The FE automatically searches the completed address after a pause while the picker is open, and also offers an explicit retry. Search Geoapify with a Vietnam filter. On no match, place the pin in central Hà Nội and ask the Boss to move it. Show the provider and data-source attributions, and prevent confirming until the map tile under the pin is visible.
- **A-68** [ASSUMPTION, D-61] Store latitude and longitude together as nullable `Decimal(9,6)`, with valid coordinate ranges; return numbers in the API.
- **A-69** [ASSUMPTION, D-61] An active building without coordinates still appears in the directory, contact forms and footer, but not geographic distance or map results. A missing exterior photo uses `/images/rooms-hanoi-exterior.webp`.
- **A-70** [ASSUMPTION, D-61] The mapping of building codes to existing GLB models stays in code. An unmapped building has no 3D model.
- **A-71** [ASSUMPTION, D-61] Boss uploads one exterior image before or after creating a building through a `BUILDING_IMAGE` signature, without a building id, to `buildings/`. Verify immutable asset metadata as in FILE-02; allow JPG/PNG/WebP, max 1920 px long side, and reject files over 5 MB in the FE. An upload abandoned before creation may remain orphaned; on replacement or removal request deletion by the old asset id and log deletion failures.
- **A-72** [ASSUMPTION, D-61; D-63] Active status uses BLD-06 and rentable rooms use ROOM-05. Existing UI-25 inventory cards remain visible as unavailable when applicable; they cannot be booked. D-63 hides rented cards when either current utility rate is missing.
- **A-73** [ASSUMPTION, D-61; revised D-66] The BE requires both coordinates on new building creation and when an address changes; other updates may omit them and existing buildings may retain nulls. A missing coordinate returns `VALIDATION_FAILED` with the field identified.

- **A-28** [ASSUMPTION, BE-P3-26 API collection behavior] PATCH contract services supplies the full desired serviceIds set (empty clears current membership); already selected archived services may be retained; unchanged/order-only sets do not create a change audit; GET reads historical ENDED/CANCELLED selections in scope while writes remain HOLD/ACTIVE. Before/after membership is kept in audit history. Q-P3-22 separately confirms approved-rate eligibility for newly added services; no monthly billing effective-date rule is inferred from this API behavior.
- **A-29** [ASSUMPTION, D-49 default proposed 26/11/2026, confirmed by the owner 27/11/2026] Chatbot limits: unlimited questions and conversation turns (owner 05/12/2026), with recent history bounded per API request, at most 500 characters per visitor message (bot replies sent back as history: at most 2000, owner 27/11/2026); the bubble shows on every application page and passes the room id on a room page ([21-chatbot.md](21-chatbot.md) CHAT-01, CHAT-03).
- **A-30** [ASSUMPTION, D-50, proposed 27/11/2026] Google sign-in limits: 20 calls per IP per 15 minutes to `/auth/google` and `/auth/google/complete` together, every call counted (there is no wrong password to count); the sign-up token of AUTH-18 lives 15 minutes.
- **A-31** [ASSUMPTION, D-51, proposed 28/11/2026] The login code of AUTH-21 has no counter of its own: the code limits of AUTH-13 apply (5 tries per code, 5 codes per email per day, 10 per IP per hour, resend after 60 s), shared with the sign-up code. `POST /auth/login-code` always answers 200; a mail failure or a limit is only logged (owner 28/11/2026: never reveal whether a phone has an account).
- **A-32** [ASSUMPTION, D-51, proposed 28/11/2026] The login code reuses the email template of the sign-up code (`emailCode`); a deleted account's phone becomes `00` + its id on 8 digits and its name "Tài khoản đã xóa".
- **A-33** [ASSUMPTION, D-52, chosen 30/11/2026 at the owner's request "có lịch sử, làm cách tối ưu nhất"] `user.update` keeps old → new values so the account shows its history; deleting the account (ACC-06, AUTH-22) masks the personal values (phone, email, name, Gmail) of that account's earlier audit rows as "(đã xóa)" and keeps action, time, actor and field names. This is the only edit ever made to `audit_logs` rows.
- **A-35** [ASSUMPTION, D-52, proposed and confirmed by the owner 30/11/2026] After the Boss changes an email (ACC-04) the code is mailed only to a GUEST: only a guest has a page to enter it (AUTH-12, `/xac-minh-email`). A tenant or manager email is marked unverified with no mail, as their own email change works today (AUTH-09).
- **A-36** [ASSUMPTION, D-53, proposed 02/12/2026] A tenant may open manager chat if they have a qualifying HOLD or ACTIVE contract at the building resolved by the BE. A HOLD in a different building never transfers the chat (CHAT-50).
- **A-37** [ASSUMPTION, D-53] A manager-chat message body is 1–2000 characters after trim, like a bot reply (CHAT-52).
- **A-38** [ASSUMPTION, D-53] The tenant's `CHAT_MESSAGE` notice links to `/thue?chat=<conversationId>` (one unread notice per conversation); staff get no `notifications` row, only the unread badge and `/ql/tin-nhan?c=<id>` in the email (CHAT-57).
- **A-39** [ASSUMPTION, D-53] The tenant panel shows the responsible person's name, or "Quản lý tòa nhà" for Boss, never a personal phone (CHAT-61).
- **A-40** [ASSUMPTION, D-53] Staff share one read mark per conversation (`staff_last_read_at`): any staff member who opens it marks it read for all staff (CHAT-51).
- **A-41** [ASSUMPTION, D-54, proposed and confirmed by the owner 04/12/2026] Deleting an account (ACC-06, AUTH-22) also clears `gender` and `date_of_birth`, and masks them in its earlier audit rows like the other personal values (A-33).
- **A-42** [ASSUMPTION, D-54, proposed and confirmed by the owner 04/12/2026] An owner changing its own gender or date of birth through `PATCH /auth/me` writes no audit, like the other AUTH-09 fields; only the Boss's change (`user.update`, ACC-09) appears in "Lịch sử thay đổi".
- **A-43** [ASSUMPTION, D-55, confirmed with the plan 08/12/2026] Only the sender of the `@bot` message may confirm or cancel its task card; an unconfirmed card expires after 24 h (TEAM-10).
- **A-44** Replaced by the owner 08/12/2026: the group takes photos, which `@bot` reads to understand a task; they are destroyed after 90 days (TEAM-08, TEAM-18).
- **A-45** [ASSUMPTION, D-55, confirmed with the plan 08/12/2026] The team group and the bot messages are kept with no retention purge, unlike CHAT-56 (TEAM-02).
- **A-46** Replaced by the owner 08/12/2026: the group has no message limit (TEAM-06).
- **A-47** [ASSUMPTION, D-55, confirmed with the plan 08/12/2026] Viewings that staff add by hand (VIEW-03) are also posted to the group, not only guest bookings (TEAM-07).
- **A-48** [ASSUMPTION, D-55, confirmed by the owner 08/12/2026] Task changes write no `audit_logs` row; the task row keeps its creator, its `done_at` and its daily completions (TEAM-13).
- **A-49** [replaced by the owner 08/12/2026] ~~The manager cannot reply in the "Bot nhắc việc" thread.~~ Every member, the Boss included, may now write text in their own "Bot nhắc việc" thread to ask the bot about the project's data within their scope (TEAM-15).
- **A-53** [ASSUMPTION, D-55] `read_group_messages` (TEAM-08) covers the last 4 hours by default and 24 hours at most, returns at most the 50 newest people's text messages with each body cut to 300 characters, and leaves out photos, bot posts, cards and viewing posts, so no guest data reaches Claude.
- **A-52** [ASSUMPTION, D-55] Every group member, not only the Boss, can see the list of group members; only the Boss can change it (TEAM-19).
- **A-51** [ASSUMPTION, D-55] A request in the group such as "@bot chào mọi người đi" is answered at once in the group, with no draft to confirm, because the request is already visible to everyone; only the Boss's request from the private thread gets a draft (TEAM-08, TEAM-15).
- **A-50** [ASSUMPTION, D-55] Task changes are not made in the "Bot nhắc việc" thread: they stay with `@bot` in the group or the "Việc" page, so the whole team sees every change (TEAM-13, TEAM-15).
- **A-27** [ASSUMPTION, BE-P3-25 technical date-entry default] Vehicle registeredAt/removedAt default to today's Hanoi date; staff may supply an actual date no later than today, with removal on/after registration. Removed registrations remain immutable and a new POST preserves their old interval. Q-P3-19/20/21 separately confirm writable contract statuses, monthly parking departure and automatic vehicle removal on HOLD cancellation.
- **A-01** [ASSUMPTION] On early move-out, services (wifi, rác, parking) are charged in full for the current period; remaining periods charge rent only.
- **A-02** [ASSUMPTION] Deposit invoice due date = contract `start_date` (or issue date if later). Move-in is blocked until it is paid.
- **A-03** [ASSUMPTION] Viewing bookings: 3 per day per account, counted from the `viewings` table ([13-viewings.md](13-viewings.md) VIEW-02). Before 12/11/2026 the public form had 5 per hour per IP and 3 per day per phone; that form is removed (D-28).
- **A-04** [ASSUMPTION] Abnormal consumption warning when a period's kWh or m³ is more than 2× the average of the previous 3 periods.
- **A-05** Confirmed by the owner (01/11/2026), no longer an assumption: public "ước tính chi phí/tháng" = room price + services with unit ROOM + services with unit PERSON × 1 + water for 1 person when `water_mode = PER_PERSON`. Electricity and per-m³ water are not added; their unit prices are shown with "chưa gồm điện, nước – tính theo đồng hồ của phòng". Details: [11-buildings-rooms.md](11-buildings-rooms.md) ROOM-08.
- **A-06** [ASSUMPTION] Days a tenant stays after `end_date` without renewal are not charged automatically; staff may add them to the settlement as damages with a note.
- **A-07** [ASSUMPTION] Login without "Ghi nhớ đăng nhập" keeps the session until the browser closes, max 12 hours.
- **A-08** [ASSUMPTION] Login is also limited to 20 failures per IP per 15 minutes, on top of the 5-per-phone limit ([10-auth.md](10-auth.md) AUTH-04).
- **A-09** [ASSUMPTION] The renewal switch has no 7-day limit: a missed switch, or a renewal signed after its start date, is switched by the next cron run ([16-billing.md](16-billing.md) BIL-06).
- **A-10** [ASSUMPTION] Settlement is refused while the contract still has a billing period without an invoice; staff create it first with "Tạo hóa đơn kỳ này" ([16-billing.md](16-billing.md) BIL-21).
- **A-11** [ASSUMPTION] Email code: 6 digits, valid 5 minutes, single use, 5 wrong tries per code, resend after 60 s, at most 5 codes per email address per day and 10 per IP per hour ([10-auth.md](10-auth.md) AUTH-13). The limits stop the form from being used to flood someone's mailbox.
- **A-12** [ASSUMPTION] Text typed by people (room and building descriptions, notes, announcements) is not translated; it is shown as typed in both languages (LOC-04).
- **A-13** [ASSUMPTION] A viewing still waiting for confirmation when its start time has passed stays as it is and is marked "Quá giờ, chưa xác nhận" for staff; nothing is confirmed or cancelled automatically (VIEW-17).
- **A-14** [ASSUMPTION] Responsibility changes preserve open viewings. Mark "Trùng giờ" for current cross-building conflicts of a responsible person or guest, or a building/hour exceeding 3 distinct guests; several guests/rooms in one building within capacity are valid (VIEW-22).
- **A-15** [ASSUMPTION] A manager's email is used as typed for notices. Email verification is required for password recovery except for Boss (AUTH-07, ACC-17).
- **A-18** [ASSUMPTION] At contract creation, when the signer's phone already has a guest account, the staff member (who is with the signer) confirms on the form that the account is the signer's before it is reused; if the signer says it is not theirs, the contract is not created and Boss sorts out the account (CON-07). The owner had no preference on 12/11/2026.
- **A-21** [ASSUMPTION] A prorated amount is rounded to the nearest đồng, half up, once per line (G-01).
- **A-22** [ASSUMPTION] When a new pending tenant account has several unsigned HOLD contracts, the first successfully signed contract activates the account and issues its one temporary password. Later signatures reuse that password. A pending account is identified by its unusable password marker, and first activation is serialized under its user lock.
- **A-23** [ASSUMPTION] Staff password reset is unavailable while a tenant still has the unusable pending-account password marker: sign a contract first to issue the initial password. Reset returns `CONFLICT_STATE` for that pending account and never activates it. Resetting an account locked by staff preserves its locked state (D-26).
- **A-24** [ASSUMPTION, implementation limit of BE-P3-20] If a boundary day contains different meter values and a recorded meter replacement, date-only records cannot identify their physical meter order reliably. Move-in returns `CONFLICT_STATE` for history review instead of guessing from insertion ids/timestamps. A single unambiguous replacement or an explicit replacement at move-in is supported. This is not an owner-confirmed business choice; resolving ambiguous historical meter epochs needs the later meter-history workflow.
- **A-16** [ASSUMPTION] A tenant keeps role `TENANT` after all their contracts ended: they still read past contracts and invoices and use the guest area (D-26, CON-12).
- **A-25** [ASSUMPTION, BE-P3-23 implementation default, Q-P3-16] Occupant additions/edits/move-out dates are writable only for HOLD/ACTIVE contracts; ENDED/CANCELLED occupant history remains readable. The owner requested continuation after these options were presented but has not directly confirmed this individual policy; disclose it at the checkpoint.
- **A-26** [ASSUMPTION, BE-P3-23 implementation default, Q-P3-17] Occupant mutations validate the inclusive overlap peak across the affected stay dates, including planned HOLD occupants. Keep the existing current-day room-limit guard and also protect registered stays from today onward when lowering a room limit or moving in; ignore past peaks for those transitions. These are the proposed defaults used after the continuation request, not an explicit owner answer to this individual policy.
- **A-17** Confirmed by the owner 24/11/2026 (Q-13, D-45). Repair review: 1–5 stars + optional comment, once per incident, editable for 7 days, read by staff in scope only; hiding a comment needs a reason. These are the values the brief proposed for viewing reviews, reused for repairs (REQ-09, Q-13).

## Open questions (do not implement until answered)

- **Q-01** [OPEN] While an early-leaving tenant is still paying rent until the end date, may the room be rented to someone else? If yes, is the old tenant's overlapping rent reduced?
- **Q-02** [OPEN] Real electric tier table (kWh bounds and prices) per building. Use seed values from [12-pricing.md](12-pricing.md) until then.
- **Q-03** Answered 26/11/2026 (D-48): SePay webhooks for the MB Bank receiving account.
- **Q-04** Answered for go-live: seven retries over about 33 minutes and a paginated transaction history API. See BANK-08 in [17-bank.md](17-bank.md).
- **Q-05** Answered by the owner (04/11/2026): keep the 7-day limit and add the button "Tạo hóa đơn kỳ này" for older missed periods (D-21, BIL-21).
- **Q-06** Answered (D-44): a missed run is caught up once at start-up; missed days are skipped. Original question: reminders at 08:00 match one exact day (NOTI-05). If that run is missed, should they be sent late on the next run, or skipped?
- **Q-07** Closed by the owner (12/11/2026): no SMS or Zalo code is used, so no SMS provider is needed (D-25).
- **Q-08** [OPEN] The background video of the entry screen (D-24): the owner provides the file. Until then the still image is used.
- **Q-09** Answered by the owner (12/11/2026): "Cho nuôi thú cưng" is set per room (ROOM-10).
- **Q-10** Updated by the owner on 08/12/2026. Rooms can carry several of the four labels Studio, Nhà ở, Căn hộ and Có gác xép (ROOM-10, PUB-06).
- **Q-11** Answered by the owner (12/11/2026): building amenities are "Thang máy", "Chỗ để xe", "Bảo vệ", "Camera", "Máy giặt chung", "Sân phơi", "Khóa vân tay", "Giờ giấc tự do" (BLD-08).
- **Q-12** Answered by the owner (12/11/2026, revised the same day): viewings start on the hour from 8:00 to 19:00 every day, so the last one ends at 20:00; managers do not enter days off (VIEW-08, D-29).
- **Q-13** Answered 24/11/2026 (D-45): yes. Original question: confirm D-33 and A-17: is the repair of an incident the only thing reviewed, with the values of A-17?
- **Q-14** Answered by the owner (12/11/2026), clarified 15/11/2026: use Resend whenever `MAIL_PROVIDER=resend`, `MAIL_API_KEY` and `MAIL_FROM` are all configured, including local development. The owner creates the account, verifies the sending domain and fills `MAIL_*`. Without complete configuration, development/test use the console mailer; production sends fail with `MAIL_UNAVAILABLE` instead of silently logging. Sign-up codes, password links, the new-booking email and the confirmation email all go through it (AUTH-13, NOTI-07).
- **Q-15** [CLOSED 01/12/2026] The real contract text (D-36): the owner's "HỢP ĐỒNG THUÊ NHÀ" form, adapted for rooms (Điều 1 room, Điều 5.2 building price table, Điều 6 postpaid calendar months via VietQR or cash; legal bases Bộ luật Dân sự 91/2015 and Luật Nhà ở 27/2023). Built into the API as the official default (`isDraft: false`); Bên A is the Boss account; CCCD, ngày cấp, nơi cấp and nơi ĐKTT of both parties are dotted lines filled by hand. Plan: `docs/phase-3-contracts/plans/CON-22-real-template/PLAN.md`.
- **Q-16** Answered by the owner (16/11/2026): calendar-month billing, invoices issued on the 1st, due at the end of the billing month; the manager reads every meter at the end of the month, so MTR-10 holds (D-40, D-41).
