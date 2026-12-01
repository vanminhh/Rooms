# 30 · Frontend

App: `Source/frontend` (React 19 + Vite + TS). Every page is built from the official UI kit in `src/components/` ([31-ui-kit.md](31-ui-kit.md)): wrap pages in `.rooms-theme`, use `RoomsHeader`/`RoomsFooter` in layouts, `StatusBadge` for statuses, `formatMoney` for money.

## Apps and layouts

| App | Layout | Base route | Who |
|---|---|---|---|
| Công khai | `PublicLayout` – top menu: "Tìm phòng" → `/phong`, "Khu vực" → `/khu-vuc`, "Liên hệ" → footer `/timphong#lien-he`, button "Lên lịch xem" → `/phong`, account button (KIT-17: "Đăng nhập", "Đăng ký"; logged in: "Trang của tôi", "Tài khoản của tôi", "Đăng xuất"); 4-column footer with Boss contact (owner, 08/11/2026); `/` is the entry screen (UI-11), the home page is `/timphong` (owner 29/11/2026) | `/`, `/timphong` | everyone |
| Khách có tài khoản | `GuestLayout` – mobile-first bottom nav: "Lịch hẹn", "Tài khoản"; link "Tìm phòng" back to `/phong` (owner 12/11/2026, Phase Extra EX-2) | `/toi` | GUEST, TENANT |
| Người thuê | `TenantLayout` – mobile-first bottom nav, room switcher when the tenant has several contracts; link "Lịch hẹn xem phòng" to `/toi`; account and sign-out in the account button (KIT-17) | `/thue` | TENANT |
| Nhân sự | `StaffLayout` – side nav, building selector (Boss: all + "Tất cả tòa"; manager: own), Boss-only items | `/ql` | MANAGER, BOSS |

Route guard: not logged in → `/dang-nhap?next=...`; wrong role → own home (AUTH-06); `must_change_password` → `/doi-mat-khau`; email not verified after sign-up → `/xac-minh-email` (AUTH-12).

The public, guest and tenant layouts have the language switch "Tiếng Việt / English" (LOC-03, UI-12).


## Pages (36)

### Public (10)

For the lower part of `/timphong`, the owner approved `public-home_03.png` and `public-home_04.png` on 01/12/2026 (UI-21, LOC-01). Show the three mapped districts even when they have no vacancies. Use public room counts and prices. Each card opens the filtered catalog, and the map link opens `/khu-vuc`. The rental steps lead from choosing a room to viewing, signing and moving in. Display the three named examples from the reference with a visible illustration notice in both languages. The viewing inquiry at `#dat-lich` takes a name, phone/Zalo number and building and opens an email draft addressed to Rooms. The visitor sends the message from their email app. Booking still takes place on a room's detail page (VIEW-01).

| Route | Page | Spec |
|---|---|---|
| `/`, `/timphong` | The entry screen at `/` opens the public home at `/timphong` (UI-11). From its header through its four benefit cards, the home follows `public-home_01.png` with the current Rooms palette and Hanoi photo (owner, 01/12/2026). The header and hero 3D controls open a coming-soon dialog. The three counts use public locations. The photo caption identifies the building of the first featured room and uses its public listing total; the image carries its illustration label. The search shows district, budget, catalog room type and availability (currently vacant only), then opens `/phong`. Further down are featured rooms, districts, three viewing steps and the contact footer. | UI-11, UI-20/21, ROOM-05, PUB-01/06, KIT-11 |
| `/phong` | Tìm phòng: keyword search, a heart per room saved in this browser, a saved-only view using the same filters and sorting; filters district, ward, building, price range, and (D-32) area, max occupants, floor, building amenities, balcony, window, pets allowed, room type; options from `/public/filters`; every filter in the URL query so the link can be shared; "Xóa bộ lọc"; empty state "Không có phòng phù hợp" with the button to clear | ROOM-05, PUB-06/07 |
| `/khu-vuc` | UI-11 (owner 30/11/2026): the header and footer open the building directory. A building selector displays the owner's Google Maps embed for Cầu Giấy (default), Đống Đa or Hoàng Mai, including when no rooms are available. Below the map, visitors can filter buildings with public rooms by district and open building details, photos and address-based directions. | BLD-05, PUB-02, ROOM-07, LOC-01 |
| `/toa/:id` | Chi tiết tòa: info, rates (electric tiers, water, services), contact, public rooms | BLD-04, RATE |
| `/phong/:id` | Chi tiết phòng: photos ("Chưa có ảnh" when none), price, furniture, min term 3 months, deposit (1 month), monthly estimate (ROOM-08), contact, calendar and hourly booking. Stitch layout: breadcrumb (Trang chủ › quận › tòa › phòng), room code + status, share button, first photo as the main image, all thumbnails below Share when multiple photos exist, thumbnail selection updates the main image in place, main image opens the large-photo view, facts strip (area, max occupants, floor, furniture), booking panel (sticky on desktop): price, deposit, "Tối thiểu 3 tháng", a month calendar where days that cannot be booked are disabled (legend "Còn chỗ" / "Không đặt được" / "Đã chọn"), then free hours from `/public/rooms/:id/viewing-times` before login or the no-store `/me/rooms/:id/viewing-times` after login, an optional note and "Gửi yêu cầu" (D-29; before: the 3 slots). Not logged in: the panel shows "Đăng nhập để đặt lịch" and comes back to this room after login or sign-up. After booking: "Đặt lịch thành công. Vui lòng đợi Rooms xác nhận." with the phones of the manager and of Boss and a link to `/toi/lich-hen/:id` (VIEW-14), plus the success popup with "Xem lịch hẹn" / "Đóng". `VIEWING_OVERLAP_WARNING` opens the acknowledgement dialog (VIEW-16a); `VIEWING_TIME_TAKEN` reloads the hours | VIEW-01, VIEW-08, VIEW-14, VIEW-21, ROOM-07 |
| `/dang-nhap` | Đăng nhập: phone, password, "Ghi nhớ đăng nhập", "Quên mật khẩu?", note "Chưa có tài khoản? Đăng ký" → `/dang-ky` + Boss contact + link "Xem phòng trống". Layout of the owner's auth mockups (`Artifacts/layout_rooms/2026-10-26-stitch-mockups/2026-10-28-auth-layouts/ref/`): illustration photo + slogan on the left (hidden on narrow screens), form card on the right; the same frame for `/quen-mat-khau` and `/doi-mat-khau` | AUTH-01, AUTH-10 |
| `/dang-nhap`, `/dang-ky` + Google | Under the form: "hoặc" and Google's own button "Đăng nhập bằng Google" / "Đăng ký bằng Google" (KIT-14), in the page language; hidden at `?loi-vao=quan-ly` and when `VITE_GOOGLE_CLIENT_ID` is empty. `LOGGED_IN` → home as AUTH-06; `NEEDS_PROFILE` → `/hoan-tat-google`; `EMAIL_TAKEN` (the Gmail already has an account) shows its field text in the form error slot and stays | AUTH-17, AUTH-18 |
| `/hoan-tat-google` | Cập nhật thông tin after the first Google login: phone (required), full name (prefilled), email read only "Email lấy từ Google"; `PHONE_TAKEN` under the phone with two buttons "Đăng nhập tài khoản này để liên kết Google" and "Đăng nhập để xóa tài khoản này" (both drop the pending sign-up and open the login with the phone filled in, then `/toi/tai-khoan`), `EMAIL_TAKEN` under the email with a link to log in; without a pending sign-up or after 15 minutes: "Phiên đăng nhập Google đã hết hạn" + link to `/dang-nhap`. vi + en | AUTH-18 |
| `/dang-nhap-ma` | Đăng nhập bằng mã: phone, then the 6-digit code mailed to the account's Gmail; the same reply whether or not the phone has an account; "Gửi lại mã" after 60 s. Linked from `/dang-nhap` ("Đăng nhập bằng mã qua email"), not at `?loi-vao=quan-ly`. vi + en | AUTH-21 |
| `/dang-nhap?loi-vao=thue`, `?loi-vao=quan-ly` | The same login page reached through an entry (AUTH-16, D-43): title "Đăng nhập người thuê" / "Đăng nhập quản lý", no sign-up link. On `WRONG_PORTAL`, the form explains the required role and offers plain `/dang-nhap` (owner 30/11/2026) | AUTH-16 |
| `/dang-ky` | Đăng ký: full name, phone, email, password; then the code step. Same frame as `/dang-nhap`; prominent link "Đã có tài khoản? Đăng nhập" opens `/dang-nhap` directly (UI-11) | AUTH-11 |
| `/xac-minh-email` | Xác minh email: 6-digit code sent to the address, "Gửi lại mã" with a 60 s countdown, errors of AUTH-13; used after sign-up and when an unverified account tries to log in | AUTH-12, AUTH-13 |
| `/quen-mat-khau` | Quên mật khẩu; with `?token=` from the email link it shows the new-password form | AUTH-07 |
| `/doi-mat-khau` | Đổi mật khẩu (forced on first login) | AUTH-05 |

### Guest (3, GUEST + TENANT)

| Route | Page | Spec |
|---|---|---|
| `/toi` | Lịch hẹn của tôi: upcoming viewings first (waiting for confirmation, then confirmed), then past; each with room, time and status; empty state with "Tìm phòng" | VIEW-20 |
| `/toi/lich-hen/:id` | Chi tiết lịch hẹn: room/building/address, appointment time, status and public contact; no confirmation method/time or cancellation-side display. "Hủy lịch" requires confirmation and is available only for own NEW/CONFIRMED before start; note "Muốn đổi giờ? Gọi quản lý" | VIEW-18, VIEW-20 |
| `/toi/tai-khoan` | Tài khoản: name (read only), phone (read only), email (read only for a guest, editable for a tenant), language, change password (hidden when `hasPassword` is false, D-51); card "Liên kết Google" as on `/thue/tai-khoan`; for a GUEST a card "Xóa tài khoản" whose dialog asks the phone again, then logs out to `/` with "Tài khoản đã được xóa" | AUTH-09, AUTH-12, AUTH-15, AUTH-20, AUTH-22 |

### Tenant (6)

Tenant screens use the staff portal's hierarchy for headings, status badges, lists and actions (UI-02, UI-03, UI-07, KIT-16). On the overview, the selected room and outstanding invoices appear first, followed by inbox and request counts and the room's utility usage. Tenant accounts keep their tenant navigation when following the shared viewing links at `/toi` and `/toi/lich-hen/:id`.

| Route | Page | Spec |
|---|---|---|
| `/thue` | Tổng quan: before move-in → deposit invoice with VietQR and content `TT{id}` (copy button) + move-in date; after → contract summary. From Phase 4: invoice to pay, next billing date; from Phase 5: unread notifications, open requests, 6-period electric/water bar chart. Room switcher when the tenant has several contracts | D-35, BIL-10 |
| `/thue/hoa-don`, `/thue/hoa-don/:id` | Hóa đơn: list (unpaid/overdue first); detail with lines, tier lines, readings (with the photo when one was attached, D-38), VietQR image + content `TT{id}` with copy button, auto-refresh status on focus, "Báo lỗi thanh toán" | BIL-10, REQ-07 |
| `/thue/hop-dong`, `/thue/hop-dong/:id` | Hợp đồng: current + past contracts; term progress; deposit; print page (CON-22); signed scan (CON-16); occupants (CCCD last 4 only); vehicles (read-only). The buttons "Báo trả phòng", "Xin gia hạn", "Cập nhật người ở", "Cập nhật xe" come with requests in Phase 5 | CON, REQ-03 |
| `/thue/yeu-cau`, `/thue/yeu-cau/:id` | Yêu cầu và sự cố: list by type; create incident with photos; status timeline; "Đã sửa xong" / "Chưa ổn" | REQ |
| `/thue/thong-bao` | Thông báo: inbox, unread dot, mark all read | NOTI-01 |
| `/thue/tai-khoan` | Tài khoản: change password (hidden when `hasPassword` is false, D-51), email; card "Liên kết Google": not linked → Google's button; linked → "Đã liên kết Google" + Google email (read only) + "Bỏ liên kết"; no card for an account made through Google while linked (`hasPassword` false, owner 28/11/2026) | AUTH-09, AUTH-20 |

### Staff (13, MANAGER + BOSS)

| Route | Page | Spec |
|---|---|---|
| `/ql` | Việc hôm nay: task groups with counts (NOTI-06), occupancy ring, collected vs outstanding bar; red card "Kỳ chưa có hóa đơn" lists each missed period (room, tenant, period dates) with the button "Tạo hóa đơn kỳ này" (confirm dialog, then opens "Chốt chỉ số"). Phase 2: only the cards "Lịch hẹn mới" and (Boss) "Giá chờ duyệt" | NOTI-06, BIL-21, RPT |
| `/ql/toa-nha`, `/ql/toa-nha/:id` | Tòa nhà: manager edits amenities/description; Boss creates, assigns manager, services, locks (confirm dialog: manager will be unassigned, N open viewings) | BLD, SVC |
| `/ql/phong` | Phòng: group each page by building then floor when viewing multiple buildings, and by floor when one building is selected. The grid is colored by derived status, "Hiện phòng đã khóa"; "Đang thuê"/"Đã cọc" cards show the signer's name, phone and "N/max người" (ROOM-11); the card grid stretches to fill the width; create/edit, photos; "Đề xuất giá", "Quá hạn" + "Đề xuất lại" | ROOM, ROOM-11, PRC-01, PRC-07 |
| `/ql/lich-hen` | Lịch hẹn: list by date/hour, manual add, call/Zalo. NEW offers "Xác nhận" and "Gửi email xác nhận" (owner email required), including late confirmation; no method/time metadata. After start, open NEW/CONFIRMED has two outcome buttons: "Đã xem" (DONE directly) and "Hủy" (CANCELLED, note required). No no-show button. Edit time after phone agreement, with VIEW-16 capacity checks. Marks "Quá giờ, chưa xác nhận" and actual cross-building/capacity "Trùng giờ", not valid same-building groups. DONE may become LOST with note; "Chốt" opens contract creation from Phase 3 | VIEW-04, VIEW-09, VIEW-15..18, VIEW-22 |
| `/ql/hop-dong`, `/ql/hop-dong/:id` | Hợp đồng (also the tenant list): wizard create (signer lookup box that fills name, phone and email from an existing guest or tenant account, CON-23) → print page (CON-22) → upload scan → show temp password once → record the deposit (confirm dialog with the amount, UI-04) → move-in readings; occupants with CCCD photos; vehicles; services; reset password; cancel (with the deposit kept and the refund shown before confirming). Renew (Phase 5) and the move-out settlement with dry-run preview (Phase 4) come later | CON, D-35, BIL-10, BIL-11 |
| `/ql/chi-so` | Chốt chỉ số: mobile-first list of due drafts from the 1st, number inputs, optional photo (D-38), abnormal warning; rooms still missing after the 1st marked red (D-42) | MTR, NOTI-10 |
| `/ql/hoa-don`, `/ql/hoa-don/:id` | Hóa đơn: filters; record manual payment (method picker, confirm dialog with amount); reissue; remind; escalate payment issue | BIL-11, BIL-12 |
| `/ql/don-gia` | Đơn giá: current rates per building (tier ladder), history, propose change, proposal status | RATE |
| `/ql/yeu-cau` | Yêu cầu và sự cố: 3-column board (Chờ / Đang xử lý / Hoàn thành); approve/reject change requests; record cost | REQ |
| `/ql/xe` | Tra cứu xe: search by plate | CON-14 |
| `/ql/hop-dong/moi` | Show rooms by building and floor, with status and price. Only eligible rooms can be selected. “Có gửi xe” opens a plate, vehicle type and parking service for each vehicle. The contract list shows one row per contract with a link to its details. | CON-01, CON-02, CON-14 |
| `/ql/thong-bao` | Thông báo: send to building or room (Boss: all buildings); read counts | NOTI-02 |
| `/ql/bao-cao` | Báo cáo: monthly revenue bars + profit line; outstanding; occupancy; Boss: building comparison | RPT |
| `/ql/tai-khoan` | Tài khoản của tôi (menu label, D-52): password; public contact (phone, Zalo, Facebook) with preview | AUTH-09 |

### Boss only (5)

| Route | Page | Spec |
|---|---|---|
| `/ql/giao-dich` | Giao dịch ngân hàng: unmatched first; escalated payment issues; assign to invoice / mark refunded | BANK-05 |
| `/ql/duyet-gia` | Duyệt giá: pending room prices and rate plans, old → new, % change, approve/reject with note; expired ones apart, reject only | PRC-03, PRC-07, PRC-12, RATE-01 |
| `/ql/nhan-su` | Nhân sự: create (temporary password shown once), deactivate/reactivate managers, their buildings; buildings are assigned on `/ql/toa-nha/:id` (owner 01/11/2026) | AUTH-08, BLD-03 |
| `/ql/tai-khoan-nguoi-dung` | **Boss only.** Tài khoản (menu group "Quản trị"): search box (phone, email or name) + role and state filters; table STT / SĐT / Email / Đã xác minh / Họ tên; a row opens the detail (role, state, login method, dates, contacts, buildings, contracts, viewings) and "Lịch sử thay đổi" (AUD-04; "Xóa" per entry and "Xóa toàn bộ lịch sử", each with a confirmation dialog, ACC-10), with the allowed actions: Sửa (name, phone, email), Khóa / Mở khóa, Đặt lại mật khẩu (temporary password shown once), Xóa (confirm by typing the phone). Checkboxes per row and "Chọn tất cả" (rows of the page shown) + "Xóa N tài khoản đã chọn" with one confirmation; refused accounts are skipped and listed (ACC-11). Deleted accounts only under the "Đã xóa" filter. vi + en | ACC-01..ACC-11 |
| `/ql/cai-dat` | Cài đặt: bank account, webhook shown read-only with how to turn it off by changing the secret (Q-P4-11, D-45), contract template, email templates, default contact | settings |
| `/ql/nhat-ky` | Nhật ký thao tác | AUD-04 |

## UI rules

- **UI-01** Text is Vietnamese; the public, auth, guest, tenant and staff pages also have English (LOC-01). Money `Intl.NumberFormat('vi-VN')` + " đ" and dates `dd/mm/yyyy` in both languages (LOC-05). One shared formatter in `shared/`.
- **UI-02** Status is always text + color, never color alone. Use the labels defined in each module spec (contract 14, invoice 16, request 18, viewing 13, approval 12) from one shared map.
- **UI-03** Every list has 4 states: loading, empty (with the next action), error (with retry), data.
- **UI-04** Money actions (manual payment, reissue, assign transaction, settlement, approve price) show a confirm dialog stating the amount.
- **UI-05** Show API `error.message` to the user; map `error.fields` onto form fields.
- **UI-06** No business calculation in FE. Totals, estimates, settlement previews come from the API (`dryRun`).
- **UI-07** Tenant app, "Chốt chỉ số" and manual payment are designed for 360 px width first.
- **UI-08** Accessible: labels on every input, visible keyboard focus, buttons are `<button>`, images have `alt`. Across all layouts, clicking or tapping a control adds no outer focus ring. Keyboard navigation uses a contrasting 2 px ring, and forced-colors mode preserves the system focus indication. Invalid fields keep their validation styling.
- **UI-09** Server state via TanStack Query; invalidate the affected lists after every mutation. Forms via react-hook-form + zod mirroring BE validation.
- **UI-11** Entry screen (owner 12/11/2026, D-23, D-24; Phase Extra EX-4). `/` is always the entry screen (owner 29/11/2026, so the browser Back button returns to it): it offers three choices: "Tìm phòng" → the home page `/timphong`, "Tôi đang thuê" → `/thue` (login first if needed, at `/dang-nhap?loi-vao=thue`), "Quản lý tòa nhà" → `/ql` (login first if needed, at `/dang-nhap?loi-vao=quan-ly`). At those two entries only the matching roles can log in (AUTH-16, D-43). The choice is remembered in the browser; the header has "Chọn lại" → `/`. The logo, the "Trang chủ" breadcrumb and the 404 link lead to `/timphong`. The corner of the header is the account button (KIT-17, owner 01/12/2026, replaces the single "Đăng nhập" / "Đăng ký" / "Trang của tôi" link of 21/11/2026): signed out its menu has "Đăng nhập" and "Đăng ký" whatever the choice; a logged-in user gets "Trang của tôi", "Tài khoản của tôi" and "Đăng xuất". The sign-up page's "Đã có tài khoản? Đăng nhập" opens the plain login directly (owner 30/11/2026). A guest account has no entry of its own and logs in at `/dang-nhap` (the plain login, open to every role, D-43), reached from the header; the overlay's former "Khách đã có tài khoản? Đăng nhập" line was removed (owner 29/11/2026). It appears only on `/`: a shared room link, `/dang-nhap`, and a link from a notification or an email open their page directly. A logged-in user who picks an area their role cannot use lands on their own home (AUTH-06); the choice grants nothing (SCOPE-05). Background: the Rooms video (Q-08) with a still image when the video is missing, fails or is slow, and with reduced-motion (KIT-05); the page stays usable by keyboard and touch and has no horizontal overflow at 360 px. Built from the kit only.
- **UI-12** Language (D-27; Phase Extra EX-3). All texts of the translated areas come from one dictionary per language; no text is hard-coded in a page. The switch changes the page at once, without reload and without losing form input. API errors arrive already in the chosen language (LOC-02). A missing English text shows the Vietnamese one (LOC-04).
- **UI-10** Uploads: request a signature from `POST /files/sign` and upload directly to Cloudinary. For room images, send only the Cloudinary response fields `assetId`, `publicId`, `version`, and `format` to the API (FILE-02); never send a delivery URL. Other upload purposes follow their module spec.

Viewing availability (VIEW-21): `/phong/:id` uses `/public/rooms/:id/viewing-times` before login and `/me/rooms/:id/viewing-times` after login. The latter uses the account phone server-side and no-store, allowing another room when an existing WEB or MANUAL place already counts that phone at a full building/hour, while keeping that guest's hours in other buildings selectable when hard limits pass (owner option B, 16/11/2026). Submission may return VIEWING_OVERLAP_WARNING with fields.visitAt; show the warning and offer "Chọn giờ khác" / "Vẫn đặt". Resend the same values with acceptOverlap: true only on explicit continue. Staff manual creation and rescheduling use the same warning (VIEW-16a). No phone is sent by the client; no access to manual rows is granted. Reload hours on VIEWING_TIME_TAKEN; POST always validates current rules. Never personalize the public cache.
