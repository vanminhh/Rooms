# PLAN · Tài khoản Google: không mật khẩu, đăng nhập bằng mã qua Gmail, tự xóa tài khoản (BE-GG-11.., FE-GG-11.., QA-GG-11..)

Quyết định của chủ dự án 28/11/2026, ghi vào spec là **D-51**, luật mới **AUTH-21** (mã qua email) và **AUTH-22** (tự xóa), giả định mới từ **A-31**. Tiếp sau D-50 / AUTH-17..20 đã chạy (commit `95352e6`, `c9f6e79`, `e82d265`, `fdb733d`, `482fd35`).

## 1. Mục tiêu và nhìn từ người dùng

Trong phạm vi: (1) ẩn mọi thứ liên quan mật khẩu với tài khoản chỉ-Google; (2) đăng nhập bằng **SĐT + mã 6 số gửi tới Gmail của tài khoản**; (3) **GUEST tự xóa tài khoản** → khóa vĩnh viễn + ẩn danh, SĐT và Gmail dùng lại được; (4) hộp thoại xác nhận phải **gõ đúng SĐT**; (5) ở `/hoan-tat-google` khi SĐT đã có chủ: hai lối đi "đăng nhập để liên kết" / "đăng nhập để xóa".

Ngoài phạm vi: TENANT tự xóa (liên hệ quản lý), xóa cứng dữ liệu, SMS (D-20), đổi Gmail của tài khoản, gộp tài khoản (AUTH-14).

```
A. Đăng nhập bằng mã qua Gmail (tài khoản không có mật khẩu dùng được)
   /dang-nhap ──[Đăng nhập bằng mã qua email]──► /dang-nhap-ma
        bước 1: SĐT ___  → POST /auth/login-code { phone, portal? } → LUÔN 200 null
                 (không tiết lộ SĐT có tài khoản hay không; chỉ tài khoản đủ điều kiện mới được gửi mã)
        bước 2: Mã 6 số ___ → POST /auth/login-code/verify { phone, code, portal?, remember? }
                 ├─ đúng  → { accessToken, user } + cookie rt → về nhà theo AUTH-06
                 ├─ sai / hết hạn / quá 5 lượt / không đủ điều kiện → OTP_INVALID
                 ├─ is_active = false  → ACCOUNT_LOCKED (AUTH-02, kiểm sau khi mã đúng)
                 └─ lối vào sai        → WRONG_PORTAL (AUTH-16; lối vào quản lý không bao giờ dùng được)

B. Tài khoản chỉ-Google không dính tới mật khẩu
   /toi/tai-khoan, /thue/tai-khoan: KHÔNG hiện thẻ "Đổi mật khẩu" (me.hasPassword = false)
   "Quên mật khẩu" cho tài khoản chỉ-Google: vẫn trả 200 như mọi khi nhưng KHÔNG gửi link (OQ-1)
   Thẻ "Liên kết Google" → [Bỏ liên kết] không còn đòi mật khẩu (vẫn vào được bằng cách A)

C. Khách tự xóa tài khoản (chỉ GUEST)
   /toi/tai-khoan ─ thẻ "Xóa tài khoản" ─[Xóa tài khoản]─► ConfirmDialog
        "Không thể hoàn tác. Gõ đúng số điện thoại 0912345678 để xác nhận."  SĐT ___  [Xóa vĩnh viễn]
        → POST /auth/me/delete { phone }
             ├─ phone khác SĐT tài khoản → VALIDATION_FAILED, fields.phone
             ├─ role ≠ GUEST              → FORBIDDEN (guard)  → TENANT liên hệ quản lý
             ├─ có hợp đồng (lưới an toàn) → CONFLICT_STATE
             └─ ok → ẩn danh + is_active=false + hủy lịch hẹn đang mở + thu hồi phiên + audit user.delete_self
                     → FE đăng xuất, về `/` kèm thông báo "Tài khoản đã được xóa"
        Từ đó: SĐT và Gmail cũ đăng ký lại được; lịch sử lịch hẹn còn, không còn dữ liệu cá nhân;
        dòng cũ không bao giờ đăng nhập được và không bị AUTH-11 "thay thế" (đã khóa).

D. /hoan-tat-google khi SĐT đã có chủ (PHONE_TAKEN)
   [Cập nhật thông tin] SĐT 0912345678 → PHONE_TAKEN
        ├─[Đăng nhập tài khoản này để liên kết Google]─► /dang-nhap?next=%2Ftoi%2Ftai-khoan (SĐT điền sẵn)
        │     → mật khẩu, hoặc cách A nếu tài khoản đó cũng không có mật khẩu
        │     → /toi/tai-khoan → thẻ "Liên kết Google" → [Liên kết] (nếu đã liên kết Google khác → GOOGLE_ALREADY_LINKED)
        └─[Đăng nhập để xóa tài khoản này]─────────────► cùng đường, rồi thẻ "Xóa tài khoản" (chỉ GUEST)
              → sau khi xóa: FE về /dang-nhap kèm thông báo → bấm lại nút Google → NEEDS_PROFILE mới
                → nhập lại SĐT đó → tạo tài khoản Google thành công
   Cả hai lối đi **xóa** `sessionStorage['rooms.pendingGoogle']` (xem §3.4): signupToken 15 phút không còn
   dùng được sau khi đăng nhập (GuestOnly chặn `/hoan-tat-google`) và một lần bấm Google là có token mới.
```

## 2. Backend

### 2.1 Không cần migration

Không thêm/bớt cột, không sửa CHECK → **không có migration, không chạm `prisma/schema.prisma` hay `constraints.sql`**, số kịch bản của `check-constraints.mjs` không đổi (lần gần nhất 132/132). Lý do:

- SĐT ẩn danh vẫn thỏa `users_phone_vn` (`^0[0-9]{9}$`), `NOT NULL` và unique: dùng dải dành riêng `'00' + String(id).padStart(8, '0')` (ví dụ user 37 → `0000000037`). Không ai sở hữu số bắt đầu `00`.
- `email = NULL`, `google_sub = NULL`, `google_email = NULL` thỏa `users_google_pair`.
- `guest_phone` của lịch hẹn cũng thỏa `viewings_phone_vn`.
- Mốc "đã xóa" đọc được từ dữ liệu (`is_active = false` + `password_hash = DELETED_ACCOUNT_PASSWORD_HASH`) và từ `audit_logs.user.delete_self`; cột `deleted_at` là OQ-5.

### 2.2 Tệp

| Tệp | Việc |
|---|---|
| `src/common/crypto/password.ts` | `DELETED_ACCOUNT_PASSWORD_HASH = '!deleted-account'`; thêm vào `isUnusablePasswordHash`; `isGoogleOnly(hash)` (= `GOOGLE_ONLY_PASSWORD_HASH`) |
| `src/common/phone/reserved-phone.ts` (mới, nếu OQ-4 = a) | `RESERVED_PHONE_PREFIX = '00'`, `anonymisedPhone(id)`, `ACCOUNT_PHONE_RE = /^0[1-9][0-9]{8}$/` |
| `src/modules/auth/dto/auth.dto.ts` | `LoginCodeDto`, `LoginCodeVerifyDto`, `DeleteMeDto`; `RegisterDto.phone` / `GoogleCompleteDto.phone` dùng `ACCOUNT_PHONE_RE` |
| `src/modules/auth/dto/managers.dto.ts`, `src/modules/contracts/dto/create-contract.dto.ts` | cùng `ACCOUNT_PHONE_RE` (chỉ nơi tạo dòng `users`; OQ-4) |
| `src/modules/auth/auth.service.ts` | `sendLoginCode`, `loginWithCode`, `deleteMe`; `forgotPassword` bỏ qua tài khoản chỉ-Google; `unlinkGoogle` bỏ điều kiện mật khẩu; `getMe` thêm `hasPassword` |
| `src/modules/auth/auth.controller.ts` | 3 route mới (§2.3) |
| `src/modules/auth/auth.login-code.spec.ts`, `auth.delete-me.spec.ts` (mới) | test §5 |
| `test/auth-account-delete.e2e-spec.ts` (mới) | e2e trên DB dev, trong transaction rollback |
| `src/modules/auth/auth.me.spec.ts`, `auth.account.spec.ts` | `ME_KEYS` thêm `hasPassword` (giữ thứ tự a→z) |
| `src/app.setup.spec.ts` | **không đổi**: không có mã lỗi mới |

### 2.3 Endpoint

| Method | Path | Body → kết quả | Lỗi |
|---|---|---|---|
| POST | `/auth/login-code` `@Public()` `@HttpCode(200)` | `{ phone, portal? }` → `null` **luôn luôn** | `VALIDATION_FAILED` (SĐT sai dạng) |
| POST | `/auth/login-code/verify` `@Public()` `@HttpCode(200)` | `{ phone, code, portal?, remember? }` → `{ accessToken, user }` + cookie `rt` | `VALIDATION_FAILED`, `OTP_INVALID`, `ACCOUNT_LOCKED`, `WRONG_PORTAL`, `TOO_MANY_REQUESTS` |
| POST | `/auth/me/delete` `@Roles('GUEST')` `@HttpCode(200)` | `{ phone }` → `null` | `VALIDATION_FAILED` (`fields.phone`), `FORBIDDEN` (vai khác), `CONFLICT_STATE` (có hợp đồng), `UNAUTHENTICATED` |

DTO (chỉ chữ ký, dùng lại `PHONE_RE`, `CODE_RE`, thông điệp sẵn có):

```ts
export class LoginCodeDto { phone: string; portal?: 'TENANT' | 'STAFF' }
export class LoginCodeVerifyDto { phone: string; code: string; portal?: 'TENANT' | 'STAFF'; remember?: boolean }
export class DeleteMeDto { phone: string }
```

`Me` thêm **một** khóa: `hasPassword: boolean` (= `!isUnusablePasswordHash(password_hash)`). Không trả `password_hash`, không trả lý do.

### 2.4 Thứ tự kiểm trong service

`sendLoginCode(dto, ip)` — khuôn của `resendCode()` (AUTH-13): trả `null` ngay, việc gửi chạy nền, lỗi/giới hạn chỉ ghi log (OQ-2).

1. `otp.takeIp(ip)` (10 mã/IP/giờ) — chạy nền nên 429 không lộ ra ngoài.
2. `user = findUnique({ phone })`. **Đủ điều kiện** = `isActive && role ∈ {GUEST, TENANT} && email !== null && emailVerifiedAt !== null && isUnusablePasswordHash(passwordHash)`. Không đủ → không gửi gì, không ghi gì.
   Hệ quả: tài khoản tự đăng ký có mật khẩu → không gửi (dùng mật khẩu); tenant chờ ký (CON-07) → `emailVerifiedAt = null` → không gửi; tài khoản đã xóa → `isActive = false`, `email = null` → không gửi; MANAGER/BOSS → không bao giờ (mật khẩu dùng được).
3. `dto.portal === 'STAFF'` → không gửi (không có tài khoản nhân sự nào đủ điều kiện).
4. `otp.send(user.email, ip, mailLocale(user))` → dùng lại bảng `email_otps`, mẫu `emailCode` (A-32), giới hạn 5 mã/email/ngày, chờ 60 s.

`loginWithCode(dto, userAgent, ip)` — khuôn của `verifyEmail()`:

1. `user = findUnique({ phone })`; không có hoặc không đủ điều kiện (§2.4 bước 2) → `OTP_INVALID` (cùng câu trả lời, không liệt kê tài khoản).
2. `codeId = await otp.check(user.email, dto.code)` — đếm 1 lượt trước khi so sánh (5 lượt/mã).
3. `!user.isActive` → `ACCOUNT_LOCKED` (AUTH-02, chỉ sau khi mã đúng).
4. `dto.portal` và `!PORTAL_ROLES[portal].includes(user.role)` → `WRONG_PORTAL` (AUTH-16: lối vào `TENANT` chỉ nhận TENANT, lối vào `STAFF` không bao giờ nhận).
5. `$transaction`: `otp.lock(tx, 'phone:…')` rồi `otp.lock(tx, 'email:…')`, đọc lại dòng user, **kiểm lại** 1/3/4 dưới lock (GUEST có thể thành TENANT, có thể bị khóa, CON-07), `otp.markUsed(tx, codeId, now)`, `startSession(...)`, `signAccessToken(current)`.
6. AUTH-05 không phải xử lý riêng: tài khoản đủ điều kiện luôn `must_change_password = false`.

`deleteMe(user, dto, ip)` — AUTH-22:

1. `dto.phone !== user.phone` → `BadRequest({ code: VALIDATION_FAILED, fields: { phone: 'Số điện thoại không đúng' } })` (hộp thoại FE đã kiểm, BE kiểm lại).
2. `$transaction` (một giao dịch, thứ tự lock: dòng user trước, rồi lịch hẹn):
   - `SELECT id FROM users WHERE id = … FOR UPDATE`; đọc lại `current`; `!current` → `UNAUTHENTICATED`; `current.role !== 'GUEST'` → `FORBIDDEN`; `current.phone !== dto.phone` → như bước 1.
   - `tx.contract.count({ where: { tenantId: id } }) > 0` → `CONFLICT_STATE` (lưới an toàn; trigger `check_contract_tenant` đã buộc hợp đồng thuộc TENANT nên GUEST không thể có, nhưng đây là xóa dữ liệu).
   - Hủy lịch hẹn đang mở: `tx.viewing.updateMany({ where: { userId: id, status: { in: ['NEW','CONFIRMED'] } }, data: { status: 'CANCELLED', handledById: null, outcomeNote: 'Khách đã xóa tài khoản' } })` — như VIEW-18 (khách tự hủy, bỏ người xử lý), **không** chặn theo giờ bắt đầu (VIEW-17: NEW quá giờ vẫn phải đóng). Chỉ nhả chỗ của VIEW-16 nên không cần `lockViewingOccupancy`. Đếm `n` để ghi audit.
   - Ẩn danh dòng `users`: `fullName = 'Tài khoản đã xóa'`, `phone = anonymisedPhone(id)`, `email = null`, `googleSub = null`, `googleEmail = null`, `contactPhone = null`, `zaloUrl = null`, `facebookUrl = null`, `emailVerifiedAt = null`, `passwordHash = DELETED_ACCOUNT_PASSWORD_HASH`, `mustChangePassword = false`, `isActive = false`. Giữ `id`, `role = 'GUEST'`, `locale`, `created_at`, `last_login_at`.
   - Ẩn danh bản sao trong `viewings` của chính người đó: `guestName = 'Tài khoản đã xóa'`, `guestPhone = anonymisedPhone(id)` (OQ-3). `user_id` giữ nguyên (FK `onDelete: Restrict`, VIEW-01/VIEW-20 vẫn đúng).
   - Thu hồi phiên: `tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } })`; vô hiệu link đặt lại mật khẩu chưa dùng: `tx.passwordResetToken.updateMany({ where: { userId: id, usedAt: null }, data: { usedAt: now } })`.
   - `audit.log(id, 'user.delete_self', 'user', id, undefined, { viewingsCancelled: n }, ip, tx)` — **không ghi tên/SĐT/email vào `before`**, nếu không dữ liệu cá nhân lại nằm trong `audit_logs` (AUD-01).
3. Thông báo (`notifications`) của người đó **giữ lại** (G-05, không xóa dòng có lịch sử); không ai đọc được vì tài khoản đã khóa.
4. `password_hash` đổi → `credentialVersion` đổi → mọi access JWT cũ bị `AuthGuard` từ chối ngay (AUTH-T3), bên cạnh việc phiên refresh đã thu hồi.

`forgotPassword`: thêm một dòng sau `if (user.role === Role.GUEST && !user.emailVerifiedAt) return;` → `if (isGoogleOnly(user.passwordHash)) return;` (OQ-1 = b). Trả lời và thời gian trả lời không đổi (vẫn trả về trước khi gửi, AUTH-07 không lộ tài khoản). **Chỉ** chặn `GOOGLE_ONLY_PASSWORD_HASH`, không chặn `PENDING_TENANT_PASSWORD_HASH` (CON-07 vẫn cần đường đặt mật khẩu).

`unlinkGoogle`: bỏ `if (isUnusablePasswordHash(...)) throw CONFLICT_STATE`. An toàn vì tài khoản đó vẫn vào được bằng AUTH-21 (`email`, `email_verified_at` giữ nguyên khi bỏ liên kết). Audit `user.unlink_google` không đổi.

### 2.5 Đua và giới hạn

- Hai lần `POST /auth/me/delete` song song: lock dòng user; lần hai thấy `role` vẫn GUEST nhưng `phone` đã là số ẩn danh → `VALIDATION_FAILED` (`fields.phone`), không ghi audit lần hai, không xóa thêm gì.
- Xóa tài khoản đúng lúc ký hợp đồng (CON-07 đổi GUEST→TENANT): cả hai bên khóa dòng `users` nên một bên thắng; nếu ký trước, `deleteMe` đọc lại thấy `role = 'TENANT'` → `FORBIDDEN`.
- `P2002` trên `phone` khi ghi số ẩn danh (ai đó đã đăng ký đúng `00…`+id) → `CONFLICT_STATE`, không để thành 500 (OQ-4 b làm chuyện này gần như không xảy ra, OQ-4 a làm nó không thể xảy ra).
- AUTH-21 không cần bộ đếm mới: 5 lượt/mã + 5 mã/email/ngày + 10 mã/IP/giờ của AUTH-13 đã chặn dò mã; `loginWithCode` không chạy Argon2 nên không có chi phí như AUTH-04 (A-31).
- Mã đăng nhập dùng chung bảng `email_otps` với mã đăng ký: một mã mới làm mã cũ của cùng email hết hiệu lực (đã có trong `otp.issue`).

## 3. Frontend

Chỉ dùng kit `Source/frontend/src/components/` (`ConfirmDialog`, `TextField`, `RoomsButton`, `ElevatedCard`, `FormError`, `Spinner`) + `AuthFrame` của feature auth. Không thư viện mới.

| Tệp | Việc |
|---|---|
| `src/features/auth/api.ts` | `Me.hasPassword: boolean`; `requestLoginCode({ phone, portal })`, `loginWithCode({ phone, code, portal, remember })`, `deleteMeRequest({ phone })` |
| `src/features/auth/schemas.ts` | `loginCodePhoneSchema` (dùng `phoneRule` sẵn có), `loginCodeSchema` (mã 6 số như `verifyEmailSchema`), `deleteAccountSchema` |
| `src/pages/public/LoginCodePage.tsx` (mới) | `/dang-nhap-ma`: 2 bước trong một trang (SĐT → mã), `AuthFrame`, nút "Gửi lại mã" với đếm 60 s như `VerifyEmailPage`; sau bước 1 luôn hiện "Nếu số điện thoại này đăng nhập bằng Google, mã 6 số đã được gửi tới Gmail của tài khoản" (không tiết lộ); `OTP_INVALID` gắn vào ô mã; `WRONG_PORTAL`/`ACCOUNT_LOCKED` vào ô lỗi form; thành công → `acceptSession` + `postLoginPath(role, next)` |
| `src/pages/public/LoginPage.tsx` | dưới "Quên mật khẩu?": link "Đăng nhập bằng mã qua email" → `/dang-nhap-ma` (giữ `next`, `loi-vao`); **ẩn khi `portal === 'STAFF'`**; nhận `location.state.phone` để điền sẵn SĐT (lối đi D) |
| `src/app/routes.tsx` | `/dang-nhap-ma` là **con cuối** của khối `GuestOnly` (bài học FE-EX-03: test đếm con của `GuestOnly` và stub từng trang) |
| `src/app/guards.ts` | `safeNext`: thêm `dang-nhap-ma` vào regex chặn |
| `src/features/auth/GoogleLinkCard.tsx` | bỏ nhánh `needPassword` / link "Quên mật khẩu" (bỏ liên kết không còn bị từ chối) |
| `src/pages/guest/GuestAccountPage.tsx` | bọc thẻ "Đổi mật khẩu" bằng `{user?.hasPassword && …}`; thêm `<DeleteAccountCard />` khi `user?.role === 'GUEST'` |
| `src/pages/tenant/TenantAccountPage.tsx` | bọc thẻ "Đổi mật khẩu" bằng `{user?.hasPassword && …}` (dùng `useAuth()`); không có thẻ xóa |
| `src/features/auth/DeleteAccountCard.tsx` (mới) | `ElevatedCard` + `RoomsButton variant="danger"` (hoặc `outline` nếu kit không có danger) + `ConfirmDialog`: `description` chứa cảnh báo + `TextField` "Nhập lại số điện thoại"; `onConfirm` so sánh `trim()` với `user.phone`, khác → lỗi ngay dưới ô, không gọi API; đúng → `deleteMeRequest` → `signOut()` (useSignOut) → `navigate('/', { state: { notice: 'account-deleted' } })` |
| `src/pages/public/PlaceholderPage.tsx` (trang `/`) | hiện `auth.delete.done` một lần khi `location.state.notice === 'account-deleted'` |
| `src/pages/public/GoogleProfilePage.tsx` | khi `PHONE_TAKEN`: thay link "Đăng nhập" bằng hai `RoomsButton`/`Link` của lối đi D, cả hai `clearPendingGoogle()` rồi `navigate('/dang-nhap?next=%2Ftoi%2Ftai-khoan', { state: { phone: values.phone, intent: 'link' \| 'delete' } })`; `EMAIL_TAKEN` giữ nguyên |
| `src/shared/i18n/vi.ts`, `en.ts` | khóa mới bên dưới (LOC-01: 4 trang này đều có vi + en) |
| `tests/gg/login-code.test.mjs`, `tests/gg/account-delete.test.mjs` (mới) | §5 |

Khóa i18n (vi / en):

| Khóa | vi | en |
|---|---|---|
| `auth.loginCode.link` | Đăng nhập bằng mã qua email | Sign in with an email code |
| `auth.loginCode.title` | Đăng nhập bằng mã | Sign in with a code |
| `auth.loginCode.phoneIntro` | Nhập số điện thoại của tài khoản, mã 6 số sẽ được gửi tới Gmail của tài khoản đó. | Enter the account's phone number; a 6-digit code goes to that account's Gmail. |
| `auth.loginCode.sent` | Nếu số điện thoại này đăng nhập bằng Google, mã 6 số đã được gửi tới Gmail của tài khoản. | If this phone number signs in with Google, a 6-digit code has been sent to the account's Gmail. |
| `auth.loginCode.submit` | Đăng nhập | Sign in |
| `account.delete.title` | Xóa tài khoản | Delete account |
| `account.delete.intro` | Xóa tài khoản sẽ gỡ toàn bộ thông tin cá nhân và không thể hoàn tác. Lịch hẹn đang mở sẽ bị hủy. | Deleting your account removes your personal details and cannot be undone. Open viewings are cancelled. |
| `account.delete.action` | Xóa tài khoản | Delete account |
| `account.delete.confirmTitle` | Xóa tài khoản vĩnh viễn? | Delete your account permanently? |
| `account.delete.confirmBody` | Gõ đúng số điện thoại {phone} để xác nhận. Không thể hoàn tác. | Type the phone number {phone} to confirm. This cannot be undone. |
| `account.delete.confirmLabel` | Nhập lại số điện thoại | Repeat the phone number |
| `account.delete.confirmCta` | Xóa vĩnh viễn | Delete permanently |
| `account.delete.mismatch` | Số điện thoại không đúng | The phone number does not match |
| `auth.delete.done` | Tài khoản đã được xóa. | Your account has been deleted. |
| `auth.google.takenLink` | Đăng nhập tài khoản này để liên kết Google | Sign in to that account to link Google |
| `auth.google.takenDelete` | Đăng nhập để xóa tài khoản này | Sign in to delete that account |

## 4. Sửa spec (làm ở BE-GG-11, trước khi viết code)

| Tệp | Thêm / sửa |
|---|---|
| `docs/spec/00-overview.md` | hàng `\| D-51 \| Tài khoản Google không dùng mật khẩu (owner 28/11/2026): the "Đổi mật khẩu" card is hidden for a Google-only account and "Quên mật khẩu" sends it no link; such an account logs in with its phone and a 6-digit code mailed to the account's Gmail (AUTH-21, no SMS, D-20); unlinking Google no longer needs a password. A GUEST that never rented may delete its own account: the row is locked forever and anonymised, so the phone and the Gmail can register again, while the viewing history stays without personal data (AUTH-22). A TENANT asks the manager. Rules in 10-auth.md (AUTH-21, AUTH-22) \|`; mục Assumptions thêm **A-31** (AUTH-21 không có bộ đếm riêng, dùng giới hạn mã của AUTH-13; không trả `MAIL_UNAVAILABLE`/429 ra ngoài để không lộ tài khoản) và **A-32** (mã đăng nhập dùng lại mẫu email `emailCode`) |
| `docs/spec/00-overview.md` G-04 | thêm: dải `00…` được giữ riêng cho SĐT của tài khoản đã xóa (AUTH-22); nơi tạo tài khoản mới từ chối SĐT bắt đầu `00` (OQ-4 a) |
| `docs/spec/10-auth.md` | **AUTH-21** (mới) điều kiện đủ (`is_active`, vai GUEST/TENANT, có email đã xác minh, mật khẩu không dùng được), `POST /auth/login-code` luôn 200 không lộ tài khoản, `POST /auth/login-code/verify` thứ tự kiểm (mã → khóa → lối vào), dùng lại giới hạn AUTH-13, không ghi audit (như AUTH-16) · **AUTH-22** (mới) chỉ GUEST, phải gõ đúng SĐT, không xóa cứng (G-05): ẩn danh + `is_active = false` vĩnh viễn, SĐT dải `00…`, email/Google xóa, lịch hẹn NEW/CONFIRMED thành CANCELLED, phiên và link đặt lại mật khẩu bị thu hồi, audit `user.delete_self` không chứa dữ liệu cá nhân, tài khoản đã xóa không bao giờ đăng nhập lại và không bị AUTH-11 thay thế (đã khóa), TENANT liên hệ quản lý · **AUTH-07** thêm: tài khoản chỉ-Google không nhận link (trả lời không đổi) · **AUTH-18** sửa câu cuối: không còn "đặt mật khẩu sau bằng Quên mật khẩu"; thay bằng "tài khoản này đăng nhập bằng Google hoặc bằng mã qua Gmail (AUTH-21)" · **AUTH-20** sửa: bỏ liên kết không cần mật khẩu, vì AUTH-21 vẫn là đường vào · **AUTH-11** thêm một câu: dòng đã xóa (khóa) không bao giờ bị thay thế hay hồi sinh · bảng **API** thêm 3 hàng §2.3 và ghi `hasPassword` vào `GET /auth/me` · **Acceptance** thêm 6 dòng của §5 |
| `docs/spec/01-architecture.md` | **không thêm mã lỗi nào** (dùng `OTP_INVALID`, `ACCOUNT_LOCKED`, `WRONG_PORTAL`, `VALIDATION_FAILED`, `CONFLICT_STATE`, `FORBIDDEN`, `TOO_MANY_REQUESTS` sẵn có) — ghi một dòng ở phần Auth rằng `/auth/login-code*` và `/auth/me/delete` dùng các mã này |
| `docs/spec/02-database.md` | phần `users`: ghi rõ dải SĐT `00…` của tài khoản đã xóa và bộ cột bị xóa trắng; **không có thay đổi schema** (giữ nguyên "Planned changes") |
| `docs/spec/13-viewings.md` | VIEW-20: lịch hẹn của tài khoản đã xóa hiện tên/SĐT ẩn danh cho nhân sự; lịch hẹn đang mở bị hủy khi khách xóa tài khoản (AUTH-22) |
| `docs/spec/20-reports-audit-settings.md` | AUD-01: thêm `user.delete_self` (AUTH-22), kèm ghi chú before/after không chứa dữ liệu cá nhân |
| `docs/spec/30-frontend.md` | hàng mới `\| /dang-nhap-ma \| Đăng nhập bằng mã: SĐT → mã 6 số gửi tới Gmail của tài khoản; câu trả lời như nhau dù SĐT có tài khoản hay không; ẩn ở ?loi-vao=quan-ly. vi + en \| AUTH-21 \|`; sửa hàng `/dang-nhap` (link "Đăng nhập bằng mã qua email"), `/toi/tai-khoan` (ẩn thẻ đổi mật khẩu khi `hasPassword = false`; thẻ "Xóa tài khoản" + hộp thoại gõ lại SĐT), `/thue/tai-khoan` (ẩn thẻ đổi mật khẩu; "Bỏ liên kết" không còn đòi mật khẩu), `/hoan-tat-google` (hai nút của lối đi D) |

## 5. Test (giá trị kỳ vọng lấy từ spec, tên test mang ID)

**BE unit** (`auth.login-code.spec.ts`, `auth.delete-me.spec.ts`, fake Prisma + `MailerService` như các spec auth hiện có):

| ID | Ca | Kỳ vọng |
|---|---|---|
| AUTH-21 | tài khoản chỉ-Google, SĐT đúng | `/login-code` trả `null`, có 1 dòng `email_otps` cho email tài khoản |
| AUTH-21 | SĐT không có tài khoản | `null`, **không** có dòng `email_otps`, không gọi mailer |
| AUTH-21 | tài khoản có mật khẩu dùng được / tenant chờ ký / email chưa xác minh / `is_active = false` | `null`, không gửi mã (4 ca) |
| AUTH-21 | `portal: 'STAFF'` | `null`, không gửi mã |
| AUTH-21 | mã đúng | `{ accessToken, user }`, 1 dòng `sessions`, `last_login_at` đổi, mã `used_at` khác null |
| AUTH-21 | mã sai, mã hết hạn, mã đã dùng, lượt thứ 6 | `OTP_INVALID` 400, không có phiên (4 ca) |
| AUTH-21 | SĐT lạ + mã bất kỳ | `OTP_INVALID` 400 (cùng câu trả lời, không lộ tài khoản) |
| AUTH-21 | mã đúng nhưng `is_active = false` | `ACCOUNT_LOCKED` 403, mã **không** bị đánh dấu đã dùng |
| AUTH-21 | GUEST + `portal: 'TENANT'`; TENANT + `portal: 'STAFF'` | `WRONG_PORTAL` 403, không có phiên (2 ca) |
| AUTH-21 | GUEST thành TENANT giữa lúc kiểm (đua dưới lock), `portal: 'TENANT'` | đăng nhập được với vai TENANT |
| AUTH-21 | mã thứ 6 trong ngày cho một email | không gửi thêm, `/login-code` vẫn trả `null` |
| AUTH-20 | bỏ liên kết tài khoản chỉ-Google | 200, `google_sub` và `google_email` = null, audit `user.unlink_google`, **không** `CONFLICT_STATE` |
| AUTH-07 | `forgot-password` cho tài khoản chỉ-Google | 200, **không** tạo `password_reset_tokens`, không gửi mail |
| AUTH-07 | `forgot-password` cho tenant chờ ký (CON-07) | vẫn tạo link (không bị chặn lây) |
| D-51 | `GET /auth/me` của tài khoản chỉ-Google / có mật khẩu | `hasPassword` false / true; `ME_KEYS` đúng danh sách |
| AUTH-22 | GUEST gõ đúng SĐT | `users`: `is_active = false`, `phone = '00' + id (8 số)`, `full_name = 'Tài khoản đã xóa'`, `email`/`google_sub`/`google_email`/`contact_phone`/`zalo_url`/`facebook_url` = null, `email_verified_at` = null, `password_hash = DELETED_ACCOUNT_PASSWORD_HASH`; 1 dòng audit `user.delete_self` không chứa SĐT/email/tên |
| AUTH-22 | GUEST có 1 lịch hẹn NEW, 1 CONFIRMED (một cái đã quá giờ), 1 DONE | hai cái đầu thành `CANCELLED` + `handled_by_id = null` + `outcome_note`, cái DONE không đổi; `guest_name`/`guest_phone` của cả ba thành giá trị ẩn danh; `user_id` giữ nguyên |
| AUTH-22 | phiên và link đặt lại mật khẩu | mọi `sessions.revoked_at` khác null; mọi `password_reset_tokens.used_at` khác null |
| AUTH-22 | gõ sai SĐT, gõ SĐT có khoảng trắng hai đầu | `VALIDATION_FAILED` `fields.phone`; bản trim đúng thì được (AUTH-01) |
| AUTH-22 | TENANT gọi endpoint | `FORBIDDEN` 403, không dòng nào đổi |
| AUTH-22 | GUEST có hợp đồng (dữ liệu dựng tay) | `CONFLICT_STATE` 409, không dòng nào đổi |
| AUTH-22 | gọi hai lần | lần hai `VALIDATION_FAILED`, chỉ 1 dòng audit |
| AUTH-22 | sau khi xóa: đăng nhập bằng SĐT cũ + mật khẩu cũ | `INVALID_CREDENTIALS` 401 |
| AUTH-22 | sau khi xóa: `POST /auth/register` với SĐT cũ và Gmail cũ | tạo được tài khoản mới (id mới), dòng cũ không bị thay thế (AUTH-11) |
| AUTH-22 | sau khi xóa: access JWT cũ | 401 (credentialVersion đổi, AUTH-T3) |
| AUTH-22 | `/login-code` với SĐT ẩn danh | không gửi gì |
| G-04 | `register` / `google/complete` / `managers` với SĐT `0012345678` | `VALIDATION_FAILED` `fields.phone` (nếu OQ-4 = a) |
| LOC-02 | `Accept-Language: en` trên `OTP_INVALID`, `ACCOUNT_LOCKED`, `WRONG_PORTAL` | chữ tiếng Anh sẵn có, `code` không đổi |

**BE e2e** (`test/auth-account-delete.e2e-spec.ts`, mỗi ca một fixture riêng trong một transaction rollback — bài học BE-P5-18/20): (1) tạo GUEST + 1 lịch hẹn NEW → `POST /auth/me/delete` → đọc lại `users`, `viewings`, `sessions`, `audit_logs`; (2) sau đó `POST /auth/register` với cùng SĐT và email → 200; (3) `POST /auth/login-code` + `/verify` cho một GUEST chỉ-Google dựng trong fixture → đăng nhập được, `GET /auth/me` có `hasPassword: false`. Chạy từng file một (DB dev chậm).

**FE** (`tests/gg/login-code.test.mjs`, `tests/gg/account-delete.test.mjs`): `/dang-nhap` có link "Đăng nhập bằng mã qua email", `?loi-vao=quan-ly` không có; `/dang-nhap-ma` bước 1 → hiện câu trả lời trung lập, bước 2 mã sai → chữ API dưới ô mã, mã đúng → chuyển đúng trang theo vai; `safeNext('/dang-nhap-ma') === null`; `hasPassword: false` → không có thẻ "Đổi mật khẩu" ở `/toi/tai-khoan` và `/thue/tai-khoan`, `true` → có; thẻ "Xóa tài khoản" chỉ hiện với GUEST; gõ sai SĐT → không gọi API, hiện `account.delete.mismatch`; gõ đúng → gọi `POST /auth/me/delete` đúng một lần, rồi đăng xuất và về `/` có thông báo; `/hoan-tat-google` với `PHONE_TAKEN` → hai nút, bấm mỗi nút xóa `rooms.pendingGoogle` và chuyển `/dang-nhap?next=%2Ftoi%2Ftai-khoan` với SĐT điền sẵn; parity vi/en đủ khóa mới. Grep trước: test nào đếm con `GuestOnly`, đếm thẻ trang Tài khoản, `ME_KEYS`, link `/dang-nhap?next=`.

## 6. Câu hỏi cho chủ dự án (chỉ phần quyết định 1–5 chưa trả lời)

- **OQ-1 · "Quên mật khẩu" của tài khoản chỉ-Google.** Quyết định 1 nói "không bao giờ dính tới mật khẩu" nhưng AUTH-18 hiện cho đặt mật khẩu qua AUTH-07. (a) giữ nguyên: ẩn thẻ ở trang Tài khoản nhưng ai gõ `/quen-mat-khau` vẫn đặt được mật khẩu (0 dòng BE, nhưng tự mâu thuẫn và "Bỏ liên kết" lại cần luật riêng) · (b) **Đề xuất: không gửi link cho tài khoản chỉ-Google** (1 dòng trong `forgotPassword`, trả lời vẫn giống nhau nên không lộ tài khoản; đường vào thay thế là AUTH-21) · (c) (b) + thêm một câu trên trang `/quen-mat-khau` "Tài khoản đăng nhập bằng Google hãy dùng nút Google hoặc mã qua email" (lộ cách dùng chung, không lộ tài khoản cụ thể). **Chặn: CP-1, CP-2.**
- **OQ-2 · Khi gửi mã thất bại hoặc quá giới hạn.** Chủ dự án nhắc `MAIL_UNAVAILABLE`, nhưng trả mã lỗi đó chỉ khi SĐT có tài khoản đủ điều kiện là **tiết lộ tài khoản**, trái yêu cầu "cùng một câu trả lời". (a) **Đề xuất: luôn 200 `null`, lỗi và giới hạn chỉ ghi log** (đúng khuôn AUTH-13 `resend-code`; người dùng không nhận được mã thì bấm "Gửi lại mã") · (b) trả `MAIL_UNAVAILABLE` 503 / `TOO_MANY_REQUESTS` 429 thật (dễ hiểu hơn, nhưng là một kênh dò tài khoản) · (c) luôn 200 nhưng FE thêm dòng "Chưa nhận được mã? Thử lại sau 1 phút hoặc liên hệ quản lý". **Chặn: CP-2, CP-4.**
- **OQ-3 · Tên và SĐT khách trong `viewings` cũ.** (a) **Đề xuất: ẩn danh cả `guest_name` và `guest_phone`** (đúng "lịch sử còn, dữ liệu cá nhân không còn"; nhân sự thấy "Tài khoản đã xóa") · (b) giữ nguyên tên và SĐT trong lịch hẹn cũ để nhân sự còn liên hệ/đối chiếu (nhưng dữ liệu cá nhân vẫn nằm trong DB sau khi "xóa") · (c) ẩn danh tên, giữ SĐT. **Chặn: CP-3.**
- **OQ-4 · Chặn dải SĐT `00…` khi tạo tài khoản.** (a) **Đề xuất: siết regex nơi tạo dòng `users`** (`^0[1-9][0-9]{8}$` ở `RegisterDto`, `GoogleCompleteDto`, DTO tạo manager, DTO tenant của hợp đồng + 3 schema zod FE) → trùng SĐT ẩn danh là không thể; không migration · (b) không siết gì: xác suất trùng gần 0, nếu trùng thì `POST /auth/me/delete` trả `CONFLICT_STATE` (0 dòng sửa, nhưng một người dùng rủi ro không xóa được tài khoản) · (c) siết cả `^0[1-9]` trong CHECK của DB (cần migration + duyệt hai lần, và phải loại trừ chính các dòng đã xóa → phức tạp hơn, không khuyến nghị). **Chặn: CP-1, CP-3.**
- **OQ-5 · Có cần cột `users.deleted_at` không.** (a) **Đề xuất: không** — `audit_logs` `user.delete_self` đã là bằng chứng thời điểm, `is_active = false` + `password_hash = '!deleted-account'` là trạng thái; **không migration** · (b) thêm cột `deleted_at timestamptz null` cho báo cáo/soát dữ liệu (1 migration, chủ dự án duyệt tạo rồi duyệt áp dụng riêng, +1 kịch bản checker). **Chặn: CP-1 (quyết định có migration hay không).**

**Đã trả lời 28/11/2026:** OQ-1 = (b) không gửi link cho tài khoản chỉ-Google (chủ dự án: việc lấy lại quyền truy cập do Google lo); OQ-2 = (a) luôn 200, chỉ ghi log; **OQ-3 = (b) giữ nguyên tên và SĐT trong lịch hẹn cũ** (khác đề xuất: bỏ bước ẩn danh `viewings` ở §2.4, test §5 đổi theo: lịch hẹn cũ không đổi tên/SĐT); OQ-4 = (a) chặn dải `00` ở nơi tạo tài khoản; OQ-5 = (a) không thêm cột → **không migration**. Đã ghi vào spec thành D-51, A-31, A-32, AUTH-21, AUTH-22, VIEW-18a, G-04.

`[ASSUMPTION]` dùng trong plan: **A-31** (AUTH-21 không có bộ đếm riêng ngoài giới hạn mã của AUTH-13; không trả `MAIL_UNAVAILABLE`/429 ra ngoài), **A-32** (mã đăng nhập dùng lại mẫu `emailCode`, tiêu đề như mã xác minh), dải SĐT ẩn danh `'00' + id(8)`, chữ `'Tài khoản đã xóa'`, chữ tiếng Việt của các thông điệp `fields` (chỉ có bản tiếng Việt, đúng như các thông điệp `fields` hiện có — khoảng trống LOC-01 đã tồn tại), route `/dang-nhap-ma`, và việc `EMAIL_TAKEN` ở nút Google giữ nguyên câu chữ hôm nay (lối đi D chỉ làm cho `PHONE_TAKEN`).

## 7. Việc (ID giữ nguyên khi làm)

- **BE-GG-11** Sửa spec theo §4 (chưa code). *Done when:* D-51, A-31, A-32, AUTH-21, AUTH-22, các sửa AUTH-07/11/18/20, G-04, AUD-01, 13-viewings, 3 hàng API, 6 dòng Acceptance, các hàng 30-frontend đã có trong `docs/spec/`; `git diff --stat` chỉ gồm `docs/`.
- **BE-GG-12** `DELETED_ACCOUNT_PASSWORD_HASH` + `isGoogleOnly`, `Me.hasPassword`, `forgotPassword` bỏ qua tài khoản chỉ-Google (OQ-1), `unlinkGoogle` bỏ điều kiện mật khẩu. *Done when:* các hàng AUTH-07, AUTH-20, D-51 ở §5 xanh; `ME_KEYS` trong `auth.me.spec.ts` và `auth.account.spec.ts` đã cập nhật (a→z).
- **BE-GG-13** `LoginCodeDto`/`LoginCodeVerifyDto`, `sendLoginCode`, `loginWithCode`, 2 route. *Done when:* mọi hàng AUTH-21 ở §5 xanh, kể cả ca đua "GUEST thành TENANT dưới lock" và ca "SĐT lạ trả OTP_INVALID".
- **BE-GG-14** `DeleteMeDto`, `deleteMe`, route `/auth/me/delete`, audit `user.delete_self`. *Done when:* mọi hàng AUTH-22 ở §5 xanh; audit không chứa tên/SĐT/email; test "gọi hai lần" và "đăng ký lại bằng SĐT + Gmail cũ" xanh.
- **BE-GG-15** (nếu OQ-4 = a) `ACCOUNT_PHONE_RE` ở 4 DTO tạo tài khoản. *Done when:* hàng G-04 ở §5 xanh; grep `^0[0-9]{9}$` cho thấy chỉ các chỗ không tạo `users` còn regex cũ; test cũ của `register`/`managers`/`contracts` vẫn xanh.
- **BE-GG-16** ⏸ `npm run lint`, `npm run test`, `npm run build`, `node prisma/check-constraints.mjs . prisma` (số phải **không đổi**), rồi `test/auth-account-delete.e2e-spec.ts` và các file e2e auth cũ, từng file một. *Done when:* báo số thật của từng lệnh; không có migration nào được tạo hay áp dụng.
- **FE-GG-11** `Me.hasPassword` trong `api.ts`; ẩn thẻ "Đổi mật khẩu" ở `/toi/tai-khoan` và `/thue/tai-khoan`; `GoogleLinkCard` bỏ nhánh `needPassword`. *Done when:* 3 ca `hasPassword` ở §5 xanh; test cũ của hai trang Tài khoản cập nhật.
- **FE-GG-12** `requestLoginCode`/`loginWithCode`, `LoginCodePage`, route `/dang-nhap-ma` (con cuối `GuestOnly`), `safeNext`, link trên `LoginPage` (ẩn ở lối vào quản lý), điền sẵn SĐT từ `location.state`. *Done when:* các ca `/dang-nhap-ma`, ca `?loi-vao=quan-ly`, ca `safeNext` xanh; test đếm con `GuestOnly` cập nhật.
- **FE-GG-13** `DeleteAccountCard` + `ConfirmDialog` gõ lại SĐT + đăng xuất + thông báo ở `/`. *Done when:* ca gõ sai (không gọi API), ca gõ đúng (gọi một lần, đăng xuất, thông báo), ca "chỉ GUEST thấy thẻ" xanh.
- **FE-GG-14** Hai nút ở `GoogleProfilePage` khi `PHONE_TAKEN`, xóa `rooms.pendingGoogle`, chuyển `/dang-nhap?next=%2Ftoi%2Ftai-khoan`. *Done when:* ca hai nút + ca sessionStorage đã xóa + ca SĐT điền sẵn xanh.
- **FE-GG-15** Khóa i18n vi + en (§3), không chữ cứng (UI-12). *Done when:* test parity i18n xanh với các khóa mới.
- **FE-GG-16** ⏸ `npm run lint`, `npm run build`, `npm run test:components`. *Done when:* ba lệnh xanh (chạy lại một lần nếu gặp lỗi timing đã biết của suite, bài học 13/11/2026).
- **QA-GG-11** ⏸ reviewer trên thay đổi chưa commit (authorization + xóa dữ liệu), báo cáo đầy đủ trong checkpoint. *Done when:* phát hiện chặn đã sửa hoặc liệt kê kèm lý do.
- **QA-GG-12** ⏸ Kiểm tay, vi + en, 360 px + desktop: (1) tài khoản Google thật → `/toi/tai-khoan` không có thẻ "Đổi mật khẩu", có thẻ "Liên kết Google" và "Xóa tài khoản"; (2) "Quên mật khẩu" với SĐT đó → vẫn 200, không nhận mail; (3) `/dang-nhap-ma` với SĐT đó → nhận mã trong Gmail → vào `/toi`; (4) `/dang-nhap-ma` với SĐT không tồn tại → cùng một câu trả lời; (5) mã sai 5 lần → `OTP_INVALID`; (6) `?loi-vao=quan-ly` không có link mã; (7) bỏ liên kết Google không bị từ chối, sau đó vẫn vào được bằng mã; (8) đặt lịch hẹn rồi xóa tài khoản: hộp thoại đòi gõ SĐT, gõ sai bị chặn, gõ đúng → bị đăng xuất, lịch hẹn ở trang nhân sự thành "Đã hủy" và hiện "Tài khoản đã xóa"; (9) đăng ký lại bằng đúng SĐT + Gmail đó → được; (10) lối đi D: đăng ký Google bằng SĐT của tenant seed `0900000004` → hai nút → đăng nhập → liên kết Google; (11) lối đi D với một GUEST: đăng nhập → xóa → bấm Google lại → hoàn tất bằng SĐT đó. *Done when:* mỗi dòng có kết quả thật.

## 8. Điểm dừng

| CP | Gồm | Cổng duyệt |
|---|---|---|
| **CP-1** | BE-GG-11 (spec) | ⏸ cần câu trả lời OQ-1..OQ-5; nếu OQ-5 = (b) thì mới có migration và phải duyệt tạo rồi duyệt áp dụng riêng |
| **CP-2** | BE-GG-12, BE-GG-13 | ⏸ báo cáo: `lint`, `test`, `build` thật; khẳng định "không migration" |
| **CP-3** | BE-GG-14, BE-GG-15, BE-GG-16 | ⏸ **duyệt chạy e2e trên DB dev** (ca xóa chạy trong transaction rollback, không để lại dòng nào); `check-constraints` phải giữ nguyên số |
| **CP-4** | FE-GG-11, FE-GG-12 | ⏸ báo cáo; cần BE của CP-2 đã commit |
| **CP-5** | FE-GG-13, FE-GG-14, FE-GG-15, FE-GG-16 | ⏸ báo cáo |
| **CP-6** | QA-GG-11 (reviewer) + QA-GG-12 (kiểm tay) | chủ dự án nghiệm thu rồi commit |

Mỗi ⏸ báo cáo theo "Change workflow" rule 4 (tệp đã sửa, kết quả lệnh thật, cách kiểm tay, `[ASSUMPTION]`, câu commit đề xuất kèm ID) và thêm dòng vào `docs/LESSONS.md` nếu có lỗi phải làm lại; cập nhật `PROGRESS.md` của phần này trước mỗi báo cáo. Ước lượng: BE ~10 tệp (3 mới), FE ~12 tệp (3 mới), ~17 khóa i18n, 0 migration.

## 9. Rủi ro

- **Mất đường vào.** Nếu AUTH-21 có lỗi mà AUTH-07 đã chặn tài khoản chỉ-Google (OQ-1 b), người dùng Google chỉ còn nút Google. Giảm rủi ro: làm BE-GG-13 (mã qua email) **trước** phần chặn `forgotPassword`, và CP-2 chỉ dừng khi cả hai cùng xanh.
- **Xóa dữ liệu không hoàn tác.** `POST /auth/me/delete` ghi đè tên/SĐT/email ngay; git không cứu được DB. Bắt buộc: gõ đúng SĐT (FE + BE), `@Roles('GUEST')`, lock dòng user, một transaction, e2e chỉ chạy trong rollback, reviewer trước khi dừng.
- **Dò tài khoản.** `/auth/login-code` phải giống nhau về **thân phản hồi** cho mọi trường hợp; thời gian trả lời cũng phải giống (trả trước, gửi mã chạy nền — như `resendCode`). Một ngày nào đó trả `MAIL_UNAVAILABLE` ở đây sẽ phá tính chất này (OQ-2).
- **Giới hạn mã dùng chung.** Mã đăng nhập và mã đăng ký chung bảng `email_otps`: 5 mã/email/ngày tính gộp, và một mã mới làm mã cũ hết hiệu lực. Người dùng bấm "Gửi lại" nhiều lần có thể hết hạn mức trong ngày.
- **Test đếm sẵn có đỏ.** `ME_KEYS` (2 spec BE), số con `GuestOnly` và các test đếm thẻ trang Tài khoản (FE) chắc chắn đỏ khi thêm `hasPassword`, route `/dang-nhap-ma`, thẻ xóa; đã nêu ở §2.2, §3, §5 — grep trước lần chạy đầu.
- **Dải `00…`.** Nếu OQ-4 = (b), một SĐT `00`+id đã tồn tại sẽ làm lần xóa đó trả `CONFLICT_STATE`; phải có test cho nhánh này để không thành 500.
- **Lịch hẹn quá giờ.** Hủy không kiểm giờ bắt đầu (khác `cancelMine`), nên một lịch hẹn NEW quá giờ cũng bị hủy — đúng VIEW-17 (không có gì tự đổi) nhưng nhân sự sẽ thấy nó biến khỏi "Việc hôm nay"; nêu trong QA-GG-12 bước 8.
