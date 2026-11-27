# PLAN · Đăng nhập bằng Google (BE-GG-01..08, FE-GG-01..06, QA-GG-01..02)

Yêu cầu của chủ dự án 27/11/2026: "Đăng nhập bằng Google". Quyết định đã chốt (ghi vào spec là **D-50**, luật **AUTH-17..AUTH-20**, giả định **A-30**):

1. **Ai dùng**: `GUEST` đăng ký / đăng nhập bằng Google (tài khoản mới). `TENANT` đang đăng nhập có thể bấm "Liên kết Google" rồi sau đó đăng nhập bằng Google. `MANAGER` và `BOSS` **không bao giờ** dùng Google (từ chối kể cả khi dòng `users` có `google_sub`).
2. **Không tự gộp**: chỉ liên kết khi chính người đó đang đăng nhập và bấm "Liên kết Google". Một lần đăng nhập Google có email trùng tài khoản chưa liên kết **không** đăng nhập và **không** gộp (AUTH-14 giữ nguyên).
3. Google đã xác minh email → tài khoản tạo qua Google **không** cần mã 6 số (AUTH-12/13), nhưng chỉ khi `email_verified = true`.
4. Không có bước mật khẩu; mật khẩu là tùy chọn, đặt sau bằng "Quên mật khẩu" (AUTH-07).
5. Lần đầu: màn "Cập nhật thông tin" hỏi **số điện thoại (bắt buộc)** + **họ tên (điền sẵn từ Google, sửa được)**; email từ Google, chỉ đọc. `users.phone` vẫn `NOT NULL` + unique.
6. Trùng số điện thoại ở màn đó theo AUTH-11: tài khoản đã xác minh hoặc do nhân sự tạo → `PHONE_TAKEN` kèm gợi ý đăng nhập rồi liên kết; tài khoản tự đăng ký chưa bao giờ xác minh → bị thay thế.

Phạm vi kỹ thuật: **1 gói mới** (`google-auth-library`, chủ dự án duyệt gói + phiên bản trước khi cài), **1 migration** (`users.google_sub`, duyệt tạo và duyệt áp dụng riêng), **env mới** do chủ dự án điền (`GOOGLE_CLIENT_ID` cho BE, `VITE_GOOGLE_CLIENT_ID` cho FE), thiết lập OAuth client trên Google Cloud là việc của chủ dự án. Không xóa file.

## 1. Cách chạy, nhìn từ người dùng

```
A. Khách mới (GUEST)
   /dang-nhap hoặc /dang-ky ──[Đăng nhập bằng Google]──► popup Google ──► idToken
        │ POST /auth/google { idToken }
        ├─ chưa có tài khoản nào mang google_sub này
        │     → 200 { status: 'NEEDS_PROFILE', signupToken, email, fullName }   (CHƯA tạo dòng users)
        │     → FE lưu signupToken (sessionStorage) rồi mở /hoan-tat-google
        │        [Cập nhật thông tin]  SĐT* ___  Họ tên* (điền sẵn)  Email (chỉ đọc, từ Google)
        │        POST /auth/google/complete { signupToken, phone, fullName, remember }
        │           ├─ ok  → tạo GUEST (email_verified_at = now, password_hash = chỗ giữ) + đăng nhập → /toi
        │           ├─ SĐT của tài khoản đã xác minh / do nhân sự tạo → PHONE_TAKEN (+ gợi ý liên kết)
        │           ├─ SĐT của tài khoản tự đăng ký chưa xác minh    → thay thế tài khoản đó (AUTH-11)
        │           └─ email đã thuộc tài khoản khác chưa liên kết   → EMAIL_TAKEN (+ gợi ý liên kết)
        └─ đã có tài khoản mang google_sub này → đăng nhập ngay (200 { status: 'LOGGED_IN', accessToken, user })

B. Người thuê liên kết (TENANT, đã đăng nhập bằng SĐT + mật khẩu)
   /thue/tai-khoan ─ thẻ "Liên kết Google" ─[Liên kết Google]─► POST /auth/me/google/link { idToken }
        → users.google_sub = sub, audit user.link_google; thẻ hiện "Đã liên kết · <email Google>" + [Bỏ liên kết]
   Lần sau: /dang-nhap?loi-vao=thue ─[Đăng nhập bằng Google]─► vào /thue ngay

C. Bị từ chối
   /dang-nhap?loi-vao=quan-ly  → FE KHÔNG hiện nút Google; nếu vẫn gọi API → GOOGLE_NOT_ALLOWED
   google_sub trỏ tới MANAGER/BOSS (dữ liệu cũ, tay)       → GOOGLE_NOT_ALLOWED, không tạo phiên
   tài khoản is_active = false                              → ACCOUNT_LOCKED (AUTH-02)
   Google trả email_verified = false / token sai, hết hạn   → GOOGLE_TOKEN_INVALID
   google_sub đã thuộc người khác (khi liên kết)            → GOOGLE_ALREADY_LINKED
   chưa cấu hình GOOGLE_CLIENT_ID                           → GOOGLE_UNAVAILABLE (app vẫn khởi động)
```

**Vì sao chưa tạo dòng `users` trước khi có số điện thoại** (yêu cầu 5): `signupToken` là JWT HS256 ký bằng `JWT_SECRET` đã có, sống 15 phút, payload `{ typ: 'google_signup', sub, email, name }`. Lý do chọn nó thay vì tạo dòng với số điện thoại giữ chỗ:

- DB **không bao giờ** có user thiếu số điện thoại thật, không có rác phải dọn, không phá unique `users_phone_key` bằng số giả.
- Dùng `JwtService` sẵn có (`token.service.ts`), không bảng mới, không cron dọn.
- Token này **không** đăng nhập được: `AuthGuard` kiểm `cv` dạng 43 ký tự base64url (`token.service.ts:44`), payload trên không có `cv` nên guard từ chối. Ngược lại `complete` kiểm `typ === 'google_signup'` nên access token không dùng được ở đó.
- Người dùng bỏ ngang: không còn gì trong hệ thống (khác hẳn AUTH-11, nơi dòng chưa xác minh phải tồn tại để nhận mã).

## 2. Backend

### 2.1 Tệp

| Tệp | Việc |
|---|---|
| `prisma/schema.prisma` | `User.googleSub String? @unique @map("google_sub") @db.VarChar(255)` |
| `prisma/migrations/<ts>_google_login/migration.sql` | thêm cột + unique index + CHECK (§2.5) |
| `prisma/constraints.sql`, `prisma/check-constraints.mjs` | CHECK `users_google_sub_not_staff` + 3 kịch bản (§2.6) |
| `.env.example` | `GOOGLE_CLIENT_ID=` kèm chú thích "rỗng → POST /auth/google trả GOOGLE_UNAVAILABLE" |
| `src/common/errors/error-code.ts` | 4 mã mới (§2.4) |
| `src/common/i18n/messages.ts` | chữ tiếng Anh của 4 mã |
| `src/common/crypto/password.ts` | `GOOGLE_ONLY_PASSWORD_HASH = '!google-only-account'` + `isUnusablePasswordHash(hash)` gộp cả `PENDING_TENANT_PASSWORD_HASH` |
| `src/modules/auth/google.service.ts` (mới) | xác minh ID token (§2.3) |
| `src/modules/auth/auth.module.ts` | provider `GoogleService` |
| `src/modules/auth/dto/auth.dto.ts` | `GoogleLoginDto`, `GoogleCompleteDto`, `GoogleLinkDto` |
| `src/modules/auth/auth.service.ts` | `loginWithGoogle`, `completeGoogleSignup`, `linkGoogle`, `unlinkGoogle`; `login()` dùng `isUnusablePasswordHash` |
| `src/modules/auth/auth.controller.ts` | 4 route (§2.2); đặt cookie refresh bằng `setRefreshCookie` sẵn có |
| `src/modules/auth/auth.google.spec.ts` (mới) | test AUTH-17..20 |
| `test/auth-google.e2e-spec.ts` (mới) | e2e trên DB dev |
| `src/app.setup.spec.ts` | số mã lỗi hiện tại **+4** và 4 dòng EXPECTED (đọc số thật, đừng ghi cứng) |
| `src/modules/auth/auth.me.spec.ts`, `auth.account.spec.ts` | `ME_KEYS` thêm `googleLinked` (giữ thứ tự a→z) |

Không module mới → `prisma.service.spec.ts` không đổi (kiểm lại nếu nó liệt kê provider của `AuthModule`).

### 2.2 Endpoint

| Method | Path | Body → kết quả | Lỗi |
|---|---|---|---|
| POST | `/auth/google` `@Public()` | `{ idToken, portal?, remember? }` → `{ status: 'LOGGED_IN', accessToken, user }` + cookie `rt`, **hoặc** `{ status: 'NEEDS_PROFILE', signupToken, email, fullName }` | `VALIDATION_FAILED`, `GOOGLE_UNAVAILABLE`, `GOOGLE_TOKEN_INVALID`, `GOOGLE_NOT_ALLOWED`, `ACCOUNT_LOCKED`, `WRONG_PORTAL`, `TOO_MANY_REQUESTS` |
| POST | `/auth/google/complete` `@Public()` | `{ signupToken, phone, fullName, remember? }` → `{ accessToken, user }` + cookie | `VALIDATION_FAILED`, `GOOGLE_TOKEN_INVALID` (token hết hạn / sai `typ`), `PHONE_TAKEN`, `EMAIL_TAKEN`, `GOOGLE_ALREADY_LINKED`, `TOO_MANY_REQUESTS` |
| POST | `/auth/me/google/link` `@Roles('TENANT','GUEST')` | `{ idToken }` → `Me` (đã có `googleLinked: true`) | `GOOGLE_UNAVAILABLE`, `GOOGLE_TOKEN_INVALID`, `GOOGLE_ALREADY_LINKED`, `FORBIDDEN` (MANAGER/BOSS), `PASSWORD_CHANGE_REQUIRED` (AUTH-05 tự chặn) |
| POST | `/auth/me/google/unlink` `@Roles('TENANT','GUEST')` | `{}` → `Me` | `CONFLICT_STATE` khi tài khoản chưa có mật khẩu dùng được (xem OQ-GG-2) |

DTO (chỉ chữ ký):

```ts
export class GoogleLoginDto {
  @IsString() @IsNotEmpty({ message: GOOGLE_TOKEN_MSG }) @MaxLength(4096, { message: GOOGLE_TOKEN_MSG }) idToken: string;
  @ValidateIf((_o, v) => v !== undefined) @IsIn(['TENANT', 'STAFF'], { message: 'Lối vào không hợp lệ' }) portal?: 'TENANT' | 'STAFF';
  @IsOptional() @IsBoolean({ message: 'Giá trị ghi nhớ đăng nhập không hợp lệ' }) remember?: boolean;
}
export class GoogleCompleteDto {           // phone/fullName dùng đúng PHONE_RE, NAME_MSG, MaxLength(100) của RegisterDto
  signupToken: string; phone: string; fullName: string; remember?: boolean;
}
export class GoogleLinkDto { idToken: string }
```

`Me` thêm **một** khóa: `googleLinked: boolean` (không bao giờ trả `google_sub` ra ngoài).

### 2.3 Xác minh ID token (`GoogleService`)

```ts
verify(idToken: string): Promise<{ sub: string; email: string; name: string | null }>
```

- `GOOGLE_CLIENT_ID` rỗng → `GOOGLE_UNAVAILABLE` (503) ngay, không gọi mạng; app vẫn khởi động (như `UPLOAD_NOT_CONFIGURED`, `CHAT_UNAVAILABLE`).
- `new OAuth2Client().verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID })` của `google-auth-library`: tự kiểm chữ ký theo JWKS của Google (có cache trong tiến trình), `aud`, `exp`/`iat`, và `iss ∈ { https://accounts.google.com, accounts.google.com }`. Sai bất kỳ điều nào → `GOOGLE_TOKEN_INVALID` (401); không ghi nội dung token vào log (chỉ tên lỗi, như `sendResetLink`).
- Sau đó tự kiểm: `payload.sub` không rỗng, `payload.email` có, **`payload.email_verified === true`** (AUTH-18 yêu cầu 3). Thiếu/`false` → `GOOGLE_TOKEN_INVALID`.
- `email` lưu `trim().toLowerCase()` (như `register()`); `name` = `payload.name?.trim().slice(0, 100)` hoặc `null` (Google có thể không trả `name`) → FE để người dùng tự nhập.
- Lỗi mạng tới Google (Render Free, cold start) → `GOOGLE_UNAVAILABLE` (503), không `INTERNAL_ERROR`.

### 2.4 Mã lỗi mới (vi trong `ERRORS`, en trong `messages.ts`)

| Mã | HTTP | Tiếng Việt | English |
|---|---|---|---|
| `GOOGLE_UNAVAILABLE` | 503 | Chưa đăng nhập được bằng Google, vui lòng thử lại sau | Google sign-in is unavailable, please try again later |
| `GOOGLE_TOKEN_INVALID` | 401 | Không xác minh được tài khoản Google. Vui lòng thử lại. | Could not verify your Google account. Please try again. |
| `GOOGLE_NOT_ALLOWED` | 403 | Tài khoản quản lý không dùng đăng nhập Google. Hãy đăng nhập bằng số điện thoại và mật khẩu. | Staff accounts do not use Google sign-in. Please sign in with your phone number and password. |
| `GOOGLE_ALREADY_LINKED` | 409 | Tài khoản Google này đã được liên kết với tài khoản khác | This Google account is already linked to another account |

Chữ trong `fields` (như AUTH-11): `PHONE_TAKEN_GOOGLE_MSG` = `Số điện thoại đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi bấm "Liên kết Google"`, `EMAIL_TAKEN_GOOGLE_MSG` = `Email này đã có tài khoản. Hãy đăng nhập bằng mật khẩu rồi bấm "Liên kết Google"`. Đây là câu trả lời cho yêu cầu 2 **mà không liệt kê tài khoản**: người gọi đã chứng minh sở hữu chính email đó qua Google, nên nói "email này đã có tài khoản" không tiết lộ dữ liệu của người khác; còn `PHONE_TAKEN` thì AUTH-11 đã cho phép từ trước ở `/auth/register`. Bước `POST /auth/google` **luôn** trả `NEEDS_PROFILE` khi chưa có `google_sub`, kể cả khi email trùng một tài khoản chưa liên kết, nên không có đường nào hỏi "email X có tài khoản không" mà không qua Google.

### 2.5 Thứ tự kiểm trong service

`loginWithGoogle(dto, userAgent, ip)`:

1. `portal === 'STAFF'` → `GOOGLE_NOT_ALLOWED` ngay (không gọi Google, AUTH-16 + quyết định 1).
2. Giới hạn A-30: 20 lần / IP / 15 phút cho `/auth/google` + `/auth/google/complete` (một `RateLimiter(20)` mới, keyed by IP; mỗi lần gọi đều đếm, kể cả thành công — không có mật khẩu nên không có "lần sai") → `TOO_MANY_REQUESTS`.
3. `GoogleService.verify` (§2.3).
4. `user = findUnique({ where: { googleSub: sub } })`; không có → `{ status: 'NEEDS_PROFILE', signupToken, email, fullName }` (không tra theo email, không tạo gì).
5. `user.role` là `MANAGER`/`BOSS` → `GOOGLE_NOT_ALLOWED` (quyết định 1: từ chối dù đã liên kết).
6. `!user.isActive` → `ACCOUNT_LOCKED` (AUTH-02).
7. `portal === 'TENANT'` và `role !== 'TENANT'` → `WRONG_PORTAL` (AUTH-16 nguyên văn).
8. `$transaction`: `SELECT … FOR UPDATE` dòng user, đọc lại, kiểm lại 5–7 dưới lock (một GUEST có thể thành TENANT giữa lúc này, như `login()`), `startSession(...)`, `signAccessToken(current)`. Không `EMAIL_NOT_VERIFIED`: tài khoản liên kết Google luôn có `email_verified_at`.

`completeGoogleSignup(dto, locale, userAgent, ip)`: giới hạn A-30 → xác minh `signupToken` (HS256, `typ`, `exp`) → `$transaction` theo đúng khung của `register()`:

- `otp.lock(tx, 'phone:…')` rồi `otp.lock(tx, 'email:…')` (chống đua), `byPhone`, `byEmail`, `bySub`.
- `bySub` đã tồn tại → `GOOGLE_ALREADY_LINKED` (bấm hai lần / đua).
- `byPhone && !isReplaceable(byPhone)` → `PHONE_TAKEN` + `fields.phone`.
- `byEmail && (!isReplaceable(byEmail) || (byPhone && byPhone.id !== byEmail.id))` → `EMAIL_TAKEN` + `fields.email`.
- còn lại: `data = { fullName, phone, email, googleSub: sub, passwordHash: GOOGLE_ONLY_PASSWORD_HASH, mustChangePassword: false, emailVerifiedAt: now, locale }`; có `target = byPhone ?? byEmail` → `update` (thay thế theo AUTH-11, mật khẩu cũ bị ghi đè), không có → `create({ role: 'GUEST', ...data })`.
- `startSession` trong cùng transaction → trả `{ accessToken, user, session }`.
- `P2002` trên `google_sub` → `GOOGLE_ALREADY_LINKED`; trên `phone`/`email` → `PHONE_TAKEN`/`EMAIL_TAKEN` (lưới an toàn, không để thành 500).

`linkGoogle(user, dto, ip)`: role `MANAGER`/`BOSS` → `FORBIDDEN`; `verify`; `$transaction` + lock dòng user: `googleSub` cũ khác `sub` → `GOOGLE_ALREADY_LINKED`; `sub` đã thuộc user khác → `GOOGLE_ALREADY_LINKED`; bằng `sub` cũ → không ghi gì (idempotent); ngược lại `update { googleSub: sub }` + `audit.log(user.id, 'user.link_google', 'user', user.id, …, tx)`. **Email tài khoản không đổi** dù email Google khác (xem OQ-GG-3). Không revoke phiên nào (mật khẩu không đổi → `credentialVersion` không đổi).

`unlinkGoogle(user, ip)`: `isUnusablePasswordHash(current.passwordHash)` → `CONFLICT_STATE` (phải đặt mật khẩu trước, FE chỉ hướng về "Quên mật khẩu"); ngược lại `update { googleSub: null }` + audit `user.unlink_google`.

**Mật khẩu của tài khoản Google** (yêu cầu 4): `password_hash` giữ hằng `GOOGLE_ONLY_PASSWORD_HASH`. `login()` đã có đường "pending" cho `PENDING_TENANT_PASSWORD_HASH`: đổi thành `isUnusablePasswordHash(...)`, giữ nguyên **đúng** lượng việc Argon2 của một số lạ (bài học BE-P3-08), nên đăng nhập SĐT + mật khẩu của tài khoản Google trả `INVALID_CREDENTIALS` và không nhanh hơn. Đặt mật khẩu sau: `POST /auth/forgot-password` chạy sẵn đúng (có `email`, `email_verified_at` khác null, `is_active`) → link 30 phút → `reset-password` ghi hash thật, `google_sub` giữ nguyên → từ đó dùng được cả hai cách. **Không cần sửa dòng code nào cho AUTH-07.**

### 2.6 Migration và DB checker

```sql
-- <ts>_google_login
ALTER TABLE users ADD COLUMN google_sub varchar(255);
CREATE UNIQUE INDEX users_google_sub_key ON users (google_sub);
ALTER TABLE users ADD CONSTRAINT users_google_sub_not_staff
  CHECK (google_sub IS NULL OR role IN ('GUEST', 'TENANT'));
```

Không `NOT NULL`, không backfill → an toàn với dữ liệu hiện có. Kiểm offline bằng `migrate diff --from-schema-datamodel <old> --to-schema-datamodel <new>` (không dùng DB dev làm shadow — bài học BE-EX-01) và áp lên schema cũ trong PGlite trước khi xin áp dụng.

Kịch bản mới cho `check-constraints.mjs` (báo số thật mà checker in ra, hiện 107/107 → 110/110):

1. `users_google_sub_key`: hai user cùng `google_sub` → lỗi unique; nhiều user `google_sub IS NULL` → được.
2. `users_google_sub_not_staff`: `INSERT`/`UPDATE` một `BOSS` hoặc `MANAGER` có `google_sub` → CHECK chặn.
3. `GUEST` và `TENANT` có `google_sub` → được; đổi `GUEST` có `google_sub` thành `TENANT` (CON-07) → vẫn được.

## 3. Frontend

| Tệp | Việc |
|---|---|
| `src/features/auth/googleSignIn.ts` (mới) | nạp `https://accounts.google.com/gsi/client` một lần (promise cache); `isGoogleConfigured()` = `Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID)` |
| `src/features/auth/GoogleSignInButton.tsx` (mới) | `google.accounts.id.initialize({ client_id, callback })` + `renderButton(node, { theme:'outline', size:'large', locale: lang, text })`; props `{ text: 'signin_with' \| 'signup_with' \| 'continue_with', onCredential(idToken), disabled }`; không render gì khi chưa cấu hình hoặc script lỗi |
| `src/features/auth/api.ts` | `googleLogin`, `googleComplete`, `linkGoogle`, `unlinkGoogle`; `Me` thêm `googleLinked: boolean` |
| `src/features/auth/pendingGoogle.ts` (mới) | sessionStorage `{ signupToken, email, fullName, next }` (đúng khuôn `pendingVerification.ts`), xóa sau khi hoàn tất |
| `src/pages/public/LoginPage.tsx` | dưới form: dải "hoặc" + nút Google; **ẩn khi `portal === 'STAFF'`**; `LOGGED_IN` → `postLoginPath`, `NEEDS_PROFILE` → lưu pending rồi `/hoan-tat-google`; lỗi hiện ở ô lỗi form qua `applyApiError` |
| `src/pages/public/RegisterPage.tsx` | cùng nút, `text="signup_with"` |
| `src/pages/public/GoogleProfilePage.tsx` (mới) | route `/hoan-tat-google`: TextField SĐT (bắt buộc, schema `phoneSchema` sẵn có, trim theo AUTH-01), TextField họ tên (điền sẵn), TextField email `disabled` + ghi chú "Email lấy từ Google"; `PHONE_TAKEN`/`EMAIL_TAKEN` gắn vào đúng ô kèm link "Đăng nhập"; không có pending (F5 mất / hết 15 phút) → thông báo + link về `/dang-nhap` |
| `src/app/routes.tsx` | thêm `/hoan-tat-google` vào **cuối** khối `GuestOnly` (bài học FE-EX-03: test đọc `routes[0..2]` và đếm con của `GuestOnly`) |
| `src/app/guards.ts` | `safeNext`: thêm `hoan-tat-google` vào regex chặn |
| `src/features/auth/GoogleLinkCard.tsx` (mới) | thẻ "Liên kết Google": chưa liên kết → nút Google + 1 dòng giải thích; đã liên kết → "Đã liên kết" + nút "Bỏ liên kết" (ẩn/disable khi `CONFLICT_STATE`, kèm link `/quen-mat-khau`); gọi `refreshMe()` sau khi xong |
| `src/pages/tenant/TenantAccountPage.tsx`, `src/pages/guest/GuestAccountPage.tsx` | chèn `GoogleLinkCard` (không đổi `EmailForm`, AUTH-09 giữ nguyên) |
| `src/shared/i18n/vi.ts`, `en.ts` | khóa mới bên dưới |
| `.env.example` của FE (nếu có) / `docs/change-google-login/PLAN.md` §9 | `VITE_GOOGLE_CLIENT_ID` |
| `tests/gg/google-login.test.mjs` (mới) + glob trong `test:components` | §5 |

Khóa i18n (vi / en):

| Khóa | vi | en |
|---|---|---|
| `auth.google.signIn` | Đăng nhập bằng Google | Sign in with Google |
| `auth.google.signUp` | Đăng ký bằng Google | Sign up with Google |
| `auth.google.or` | hoặc | or |
| `auth.google.profileTitle` | Cập nhật thông tin | Complete your profile |
| `auth.google.profileIntro` | Nhập số điện thoại để hoàn tất tài khoản. | Enter your phone number to finish creating your account. |
| `auth.google.emailFromGoogle` | Email lấy từ Google | Email from Google |
| `auth.google.expired` | Phiên đăng nhập Google đã hết hạn, vui lòng thử lại. | Your Google sign-in has expired, please try again. |
| `account.google.title` | Liên kết Google | Google link |
| `account.google.linked` | Đã liên kết Google | Google is linked |
| `account.google.notLinked` | Chưa liên kết. Liên kết để đăng nhập nhanh bằng Google. | Not linked. Link it to sign in with Google. |
| `account.google.link` | Liên kết Google | Link Google |
| `account.google.unlink` | Bỏ liên kết | Unlink |
| `account.google.needPassword` | Hãy đặt mật khẩu trước khi bỏ liên kết (dùng "Quên mật khẩu"). | Set a password before unlinking (use "Forgot password"). |

Nút Google là widget của Google (`renderButton`) — xem OQ-GG-1; mọi thứ còn lại (TextField, RoomsButton, FormError, AuthFrame) là kit sẵn có, không thêm thư viện FE.

## 4. Sửa spec (làm trong BE-GG-01, trước khi viết code)

| Tệp | Thêm / sửa |
|---|---|
| `docs/spec/00-overview.md` | hàng `\| D-50 \| Google sign-in (owner 27/11/2026): a GUEST may sign up and log in with Google; a logged-in TENANT may link Google and then log in with it; MANAGER and BOSS never use Google. No automatic merge of an existing account (AUTH-14). Google's verified email replaces the 6-digit code; no password step (AUTH-07 sets one later). The first login asks phone (required) + full name. Rules in 10-auth.md (AUTH-17..AUTH-20) \|`; mục Assumptions thêm `A-30` (giới hạn 20 lần / IP / 15 phút cho `/auth/google*`, §2.5 bước 2) |
| `docs/spec/10-auth.md` | **AUTH-17** ai được dùng + từ chối MANAGER/BOSS + `portal=STAFF` + `portal=TENANT` dùng nguyên AUTH-16 · **AUTH-18** luồng đăng ký: `NEEDS_PROFILE` + `signupToken` 15 phút, không tạo dòng `users` trước khi có SĐT, `email_verified_at` lấy từ `email_verified` của Google, không mã 6 số, SĐT/email trùng theo AUTH-11 (thay thế hoặc `PHONE_TAKEN`/`EMAIL_TAKEN` kèm gợi ý liên kết), mật khẩu là chỗ giữ không dùng được và đặt sau bằng AUTH-07 · **AUTH-19** xác minh ID token (aud = `GOOGLE_CLIENT_ID`, iss của Google, `exp`, `email_verified`), 4 mã lỗi mới, giới hạn A-30, thiếu env → `GOOGLE_UNAVAILABLE` · **AUTH-20** liên kết / bỏ liên kết tại trang Tài khoản, `google_sub` unique, một Google chỉ thuộc một tài khoản, email tài khoản không đổi khi liên kết, bỏ liên kết cần có mật khẩu, audit `user.link_google` / `user.unlink_google`; bảng **API** thêm 4 hàng của §2.2 và ghi `googleLinked` vào `GET /auth/me`; mục **Acceptance** thêm 6 dòng của §5 |
| `docs/spec/01-architecture.md` | bảng error codes: 4 hàng mới (§2.4) |
| `docs/spec/02-database.md` | "Planned changes": hàng `\| Google login \| users \| google_sub varchar(255) null, unique; CHECK google_sub IS NULL OR role IN ('GUEST','TENANT') \| AUTH-17, AUTH-20 \|` + cập nhật số kịch bản checker |
| `docs/spec/20-reports-audit-settings.md` | AUD-01: thêm `user.link_google`, `user.unlink_google` (đăng nhập và đăng ký vẫn không ghi audit, như AUTH-16) |
| `docs/spec/30-frontend.md` | hàng route `\| /hoan-tat-google \| Cập nhật thông tin sau khi đăng nhập Google lần đầu: SĐT (bắt buộc), họ tên (điền sẵn), email chỉ đọc \| AUTH-18 \|`; bổ sung hàng `/dang-nhap`, `/dang-ky` ("Đăng nhập/Đăng ký bằng Google"; nút bị ẩn ở `?loi-vao=quan-ly`), `/thue/tai-khoan` và `/toi/tai-khoan` (thẻ "Liên kết Google"); LOC-01 giữ nguyên: 4 trang này đều có vi + en |
| `CLAUDE.md` (gốc), `Source/backend/.env.example` | danh sách secret/env thêm `GOOGLE_CLIENT_ID` (BE) và `VITE_GOOGLE_CLIENT_ID` (FE, công khai) |

## 5. Test (giá trị kỳ vọng lấy từ spec, tên test mang ID)

**BE unit** (`auth.google.spec.ts`, `GoogleService` giả lập, không gọi mạng):

| ID | Ca | Kỳ vọng |
|---|---|---|
| AUTH-17 | `google_sub` trỏ GUEST active | `status: 'LOGGED_IN'`, 1 dòng `sessions`, `last_login_at` đổi |
| AUTH-17 | `google_sub` trỏ TENANT, `portal: 'TENANT'` | đăng nhập |
| AUTH-17 | `google_sub` trỏ GUEST, `portal: 'TENANT'` | `WRONG_PORTAL` 403, không có phiên |
| AUTH-17 | `portal: 'STAFF'` (bất kỳ token) | `GOOGLE_NOT_ALLOWED` 403, `GoogleService.verify` **không** được gọi |
| AUTH-17 | `google_sub` trỏ MANAGER / BOSS | `GOOGLE_NOT_ALLOWED` 403, không có phiên |
| AUTH-17 | `is_active = false` | `ACCOUNT_LOCKED` 403 |
| AUTH-18 | chưa có `google_sub` | `NEEDS_PROFILE`, không có dòng `users` mới, `signupToken` giải mã ra `typ: 'google_signup'` |
| AUTH-18 | email Google trùng GUEST đã xác minh (chưa liên kết) | `NEEDS_PROFILE` (không đăng nhập, không gộp — AUTH-14) |
| AUTH-18 | `complete` hợp lệ | GUEST mới: `email_verified_at` khác null, `must_change_password = false`, `password_hash === GOOGLE_ONLY_PASSWORD_HASH`, có phiên + cookie |
| AUTH-18 | `complete` với SĐT của TENANT do nhân sự tạo | `PHONE_TAKEN` 409, `fields.phone` = `PHONE_TAKEN_GOOGLE_MSG`, không tạo/sửa user nào |
| AUTH-18 | `complete` với SĐT của GUEST tự đăng ký chưa xác minh | dòng đó bị thay thế (giữ `id`, đổi name/phone/email/`google_sub`, `password_hash` thành chỗ giữ), đăng nhập được |
| AUTH-18 | `complete` với email của tài khoản đã xác minh khác | `EMAIL_TAKEN` 409, `fields.email` |
| AUTH-18 | `signupToken` hết hạn / `typ` sai / là access token | `GOOGLE_TOKEN_INVALID` 401 |
| AUTH-18 | `complete` hai lần cùng `signupToken` | lần hai `GOOGLE_ALREADY_LINKED` 409, chỉ một user |
| AUTH-18 | SĐT `''`, `'09123'`, `'0912 345 678'`, 11 số | `VALIDATION_FAILED` `fields.phone`; `' 0912345678 '` được chấp nhận (AUTH-01 trim) |
| AUTH-19 | `email_verified = false` | `GOOGLE_TOKEN_INVALID` 401, không tạo gì |
| AUTH-19 | `aud` khác, `iss` khác, token hết hạn, chữ ký sai | `GOOGLE_TOKEN_INVALID` 401 |
| AUTH-19 | `GOOGLE_CLIENT_ID` rỗng | `GOOGLE_UNAVAILABLE` 503 |
| AUTH-19 / A-30 | lần thứ 21 từ cùng IP trong 15 phút | `TOO_MANY_REQUESTS` 429 |
| AUTH-20 | TENANT link lần đầu | `googleLinked: true`, 1 dòng `audit_logs` `user.link_google`, không revoke phiên |
| AUTH-20 | TENANT link lại cùng Google | 200, không ghi audit lần hai |
| AUTH-20 | link Google đã thuộc user khác | `GOOGLE_ALREADY_LINKED` 409 |
| AUTH-20 | link khi đã liên kết Google khác | `GOOGLE_ALREADY_LINKED` 409 |
| AUTH-20 | MANAGER / BOSS gọi link | `FORBIDDEN` 403 |
| AUTH-20 | email Google khác email tài khoản | liên kết thành công, `users.email` **không đổi** |
| AUTH-20 | unlink khi `password_hash` là chỗ giữ | `CONFLICT_STATE` 409; sau `reset-password` thì unlink được, `google_sub = null` |
| AUTH-01 | `POST /auth/login` với SĐT của tài khoản Google + mật khẩu bất kỳ | `INVALID_CREDENTIALS` 401 |
| AUTH-07 | `forgot-password` cho tài khoản Google | có link; sau reset đăng nhập được bằng SĐT + mật khẩu, `google_sub` giữ nguyên |
| LOC-02 | `Accept-Language: en` trên 4 mã mới | chữ tiếng Anh §2.4, `code` không đổi |

**BE e2e** (`test/auth-google.e2e-spec.ts`, `GoogleService` ghi đè bằng fake — không gọi Google thật): đăng ký mới qua `google` → `complete` → `/auth/me` có `googleLinked: true`; TENANT seed `0900000004` link → đăng nhập Google vào được; manager seed `0900000002` link → `FORBIDDEN`; `portal: 'STAFF'` → `GOOGLE_NOT_ALLOWED`. Mỗi ca một fixture riêng (bài học BE-P5-18).

**FE** (`tests/gg/google-login.test.mjs`): chưa có `VITE_GOOGLE_CLIENT_ID` → không có nút Google; `?loi-vao=quan-ly` → không có nút; `?loi-vao=thue` và `/dang-nhap` → có nút; `NEEDS_PROFILE` → chuyển `/hoan-tat-google`, email hiện chỉ đọc, họ tên điền sẵn; submit thiếu SĐT → lỗi của zod; `PHONE_TAKEN` → chữ API ở ô SĐT + link đăng nhập; mở `/hoan-tat-google` không có pending → thông báo + link `/dang-nhap`; `safeNext('/hoan-tat-google')` → `null`; thẻ Liên kết Google theo `me.googleLinked`; parity vi/en đủ khóa mới. Grep trước: test nào đếm route `GuestOnly`, `ME_KEYS`, số mã lỗi, menu trang Tài khoản.

## 6. Câu hỏi cho chủ dự án (chỉ những gì quyết định 1–6 chưa trả lời)

- **OQ-GG-1 · Nút Google lấy từ đâu.** Google yêu cầu nút theo nhận diện của họ. (a) **Đề xuất: dùng `google.accounts.id.renderButton` của thư viện GIS** — đúng thương hiệu, hỗ trợ vi/en, nhưng là widget bên ngoài kit (ghi làm ngoại lệ có chủ ý của quy tắc "chỉ dùng kit", vì nó không phải hệ thống thiết kế thứ hai) · (b) nút `RoomsButton` của kit + `google.accounts.id.prompt()` (One Tap) — đúng kit nhưng One Tap bị Safari/chặn cookie bên thứ ba làm hỏng thường xuyên · (c) nút kit + luồng OAuth code popup — cần thêm `GOOGLE_CLIENT_SECRET` và đổi token ở BE, nhiều việc hơn. **Chặn: CP-3.**
- **OQ-GG-2 · Có làm "Bỏ liên kết" không.** (a) **Đề xuất: có, nhưng chỉ khi tài khoản đã có mật khẩu dùng được** (ngược lại `CONFLICT_STATE` + hướng về "Quên mật khẩu") — tránh tự khóa mình ra ngoài, khoảng 1 endpoint + 1 nút · (b) chưa làm ở bản này (ai liên kết nhầm phải gọi quản lý) · (c) cho bỏ liên kết vô điều kiện (người dùng có thể mất đường vào nếu chưa đặt mật khẩu). **Chặn: CP-2 (BE) và CP-3 (FE).**
- **OQ-GG-3 · Email Google khác email tài khoản khi liên kết.** (a) **Đề xuất: cho liên kết, giữ nguyên `users.email`**, thẻ Tài khoản hiện cả email Google (chỉ để xem) · (b) chỉ cho liên kết khi hai email trùng nhau (`VALIDATION_FAILED`) · (c) cho liên kết và ghi email Google đè lên `users.email` (phá AUTH-09 với GUEST, dễ mất đường khôi phục mật khẩu). **Chặn: CP-2.**
- **OQ-GG-4 · GUEST đang đăng nhập có được bấm "Liên kết Google" không.** Quyết định 1 chỉ nói TENANT. (a) **Đề xuất: cho cả GUEST** (vai tự phục vụ; khi ký hợp đồng thành TENANT thì liên kết đi theo, CON-07) · (b) chỉ TENANT (GUEST muốn dùng Google thì tạo tài khoản Google mới — dễ sinh hai tài khoản cùng người). **Chặn: CP-2.**
- **OQ-GG-5 · Gói xác minh token.** (a) **Đề xuất: `google-auth-library` (chính thức của Google, bản mới nhất dòng 10.x tại ngày cài)** — cần chủ dự án duyệt gói + phiên bản chính xác · (b) tự lấy JWKS của Google và xác minh RS256 bằng `jsonwebtoken` đã có (không thêm gói, nhưng khoảng 60 dòng cache khóa + đổi khóa, tự chịu rủi ro bảo mật) · (c) gọi `https://oauth2.googleapis.com/tokeninfo?id_token=` mỗi lần đăng nhập (không gói, nhưng Google ghi rõ đây là endpoint để gỡ lỗi, thêm một lần gọi mạng mỗi lần đăng nhập). **Chặn: CP-1.**

**Đã trả lời 27/11/2026, mọi câu theo đề xuất:** OQ-GG-1 = (a) nút `renderButton` của Google, ghi là ngoại lệ có chủ ý của quy tắc chỉ-dùng-kit (KIT-14, `31-ui-kit.md`); OQ-GG-2 = (a) có "Bỏ liên kết", chỉ khi đã có mật khẩu dùng được; OQ-GG-3 = (a) cho liên kết, giữ `users.email`, thẻ Tài khoản hiện thêm email Google chỉ để xem; OQ-GG-4 = (a) cả GUEST lẫn TENANT liên kết được; OQ-GG-5 = (a) `google-auth-library` **11.3.4** (bản mới nhất trên npm 27/11/2026, phát hành 09/11/2026, `engines.node >= 22`; dev host Node 24.22.0, Render `NODE_VERSION` 24.22.0). Gói được duyệt nhưng chỉ cài ở BE-GG-02, sau khi CP-1 đã commit.

**Hệ quả của OQ-GG-3 (sửa §2 và §2.6):** để thẻ Tài khoản hiện được email Google, migration thêm cột thứ hai `users.google_email varchar(255) null` (lưu `trim().toLowerCase()` lúc liên kết hoặc đăng ký) và CHECK `users_google_pair` = `(google_sub IS NULL) = (google_email IS NULL)`. `Me` thêm `googleEmail: string | null` cạnh `googleLinked` (chỉ trả cho chính chủ, `/auth/me`). Bỏ liên kết xóa cả hai cột. Kịch bản checker thêm 1: chỉ một trong hai cột có giá trị → CHECK chặn (tổng 4 kịch bản mới).

`[ASSUMPTION]` dùng trong plan: **A-30** (giới hạn 20 lần / IP / 15 phút cho `/auth/google*`); `signupToken` sống 15 phút; `GOOGLE_ONLY_PASSWORD_HASH` là hằng không đăng nhập được; chữ Việt/Anh của 4 mã lỗi mới (§2.4) và các khóa i18n (§3) do plan đề xuất, chủ dự án sửa được.

## 7. Việc (ID giữ nguyên khi làm)

- **BE-GG-01** Sửa spec theo §4 (chưa code). *Done when:* D-50, A-30, AUTH-17..20, 4 mã lỗi, hàng 02-database, AUD-01, hàng 30-frontend có trong spec; `git diff --stat` chỉ gồm `docs/`.
- **BE-GG-02** ⏸ Cài `google-auth-library` sau khi chủ dự án duyệt gói + phiên bản (OQ-GG-5). *Done when:* `package.json`/lock có đúng phiên bản được duyệt, `npm run build` xanh.
- **BE-GG-03** ⏸ `schema.prisma` + migration `<ts>_google_login` + `constraints.sql` + 3 kịch bản checker (§2.6). *Done when:* `migrate diff` offline cho ra đúng SQL đã viết, PGlite áp được lên schema cũ, `node prisma/check-constraints.mjs . prisma` in số mới và tất cả xanh — **chưa** áp lên DB dev.
- **BE-GG-04** 4 mã lỗi (vi + en), `GOOGLE_ONLY_PASSWORD_HASH` + `isUnusablePasswordHash`, `login()` dùng helper đó. *Done when:* `app.setup.spec.ts` đếm đúng số mới và kiểm status + chữ; test catalog tiếng Anh không thiếu mã; test AUTH-01 "tài khoản Google đăng nhập bằng mật khẩu → INVALID_CREDENTIALS" xanh.
- **BE-GG-05** `GoogleService` (§2.3) + DTO. *Done when:* test AUTH-19 (aud/iss/exp/chữ ký/`email_verified`/env rỗng) xanh với fake `OAuth2Client`.
- **BE-GG-06** `loginWithGoogle` + `completeGoogleSignup` + route (§2.2, §2.5), `Me.googleLinked`. *Done when:* mọi hàng AUTH-17, AUTH-18, A-30 ở §5 xanh; `ME_KEYS` đã cập nhật.
- **BE-GG-07** `linkGoogle` / `unlinkGoogle` + audit. *Done when:* mọi hàng AUTH-20 ở §5 xanh, có dòng `audit_logs` đúng tên hành động.
- **BE-GG-08** ⏸ Áp migration lên DB dev **sau khi chủ dự án đồng ý**, rồi `test/auth-google.e2e-spec.ts`; `npm run lint`, `test`, `build`, `test:e2e` (từng file nếu DB dev chậm). *Done when:* e2e của §5 xanh, báo đúng số thật của từng lệnh.
- **FE-GG-01** `googleSignIn.ts` + `GoogleSignInButton.tsx` + `api.ts` + `pendingGoogle.ts`. *Done when:* test "chưa cấu hình → không render nút" và "callback trả idToken → gọi `POST /auth/google`" xanh.
- **FE-GG-02** Nút ở `LoginPage` và `RegisterPage`, ẩn khi `portal === 'STAFF'`; xử lý `LOGGED_IN` / `NEEDS_PROFILE`. *Done when:* 3 ca route-entry ở §5 xanh; test cũ của `ui-30-login`, `auth-login-flow` cập nhật.
- **FE-GG-03** `GoogleProfilePage` + route + `safeNext`. *Done when:* ca điền SĐT, ca `PHONE_TAKEN`, ca thiếu pending, ca `safeNext` xanh; test đếm route `GuestOnly` cập nhật.
- **FE-GG-04** `GoogleLinkCard` ở trang Tài khoản của người thuê (và khách, theo OQ-GG-4). *Done when:* test liên kết / bỏ liên kết / `CONFLICT_STATE` xanh.
- **FE-GG-05** Khóa i18n vi + en (§3). *Done when:* test parity i18n xanh, không chữ cứng trong trang mới (UI-12).
- **FE-GG-06** ⏸ `npm run lint`, `npm run build`, `npm run test:components`. *Done when:* ba lệnh xanh (chạy lại một lần nếu gặp lỗi timing đã biết của suite).
- **QA-GG-01** ⏸ reviewer trên thay đổi chưa commit (đây là authorization), báo cáo đầy đủ trong checkpoint. *Done when:* các phát hiện chặn đã sửa hoặc liệt kê kèm lý do.
- **QA-GG-02** ⏸ Kiểm tay với `GOOGLE_CLIENT_ID` thật, tài khoản Google thật, tiếng Việt + English, 360 px + desktop: (1) khách mới đăng ký Google → màn Cập nhật thông tin → vào `/toi`; (2) đăng nhập Google lần hai vào thẳng; (3) đăng ký Google bằng SĐT của tenant seed `0900000004` → `PHONE_TAKEN` kèm gợi ý; (4) tenant `0900000004` đăng nhập mật khẩu → liên kết Google → đăng xuất → đăng nhập Google vào `/thue`; (5) `/dang-nhap?loi-vao=quan-ly` không có nút Google; (6) manager `0900000002` gọi link (DevTools) → `FORBIDDEN`; (7) "Quên mật khẩu" cho tài khoản Google → đặt mật khẩu → đăng nhập được cả hai cách; (8) bỏ liên kết theo OQ-GG-2. *Done when:* mỗi dòng có kết quả thật.

## 8. Điểm dừng

| CP | Gồm | Cổng duyệt |
|---|---|---|
| **CP-1** | BE-GG-01 (spec) | trả lời OQ-GG-1..5; ⏸ **duyệt gói + phiên bản** cho BE-GG-02 |
| **CP-2** | BE-GG-02..07 (gói, schema + migration **chưa áp**, mã lỗi, service, link/unlink, unit test) | ⏸ **duyệt tạo migration** trước BE-GG-03; dừng và báo trước khi áp DB |
| **CP-3** | BE-GG-08 | ⏸ **duyệt áp migration lên DB dev** + cần `GOOGLE_CLIENT_ID` trong `Source/backend/.env` |
| **CP-4** | FE-GG-01..06 | cần `VITE_GOOGLE_CLIENT_ID`; OQ-GG-1 đã chốt |
| **CP-5** | QA-GG-01 (reviewer) + QA-GG-02 (kiểm tay) | chủ dự án nghiệm thu rồi commit |

Mỗi ⏸ báo cáo theo "Change workflow" rule 4 và thêm dòng vào `docs/LESSONS.md` nếu có lỗi phải làm lại. Ước lượng: BE ~14 tệp (2 mới) + 2 spec mới; FE ~12 tệp (5 mới) + 1 test mới; ~14 khóa i18n; 1 migration; 3 kịch bản checker.

## 9. Việc của chủ dự án và rủi ro

**Google Cloud (một lần)**

1. Google Cloud Console → chọn/ tạo project (ví dụ "Tro Thong Minh").
2. *APIs & Services → OAuth consent screen*: User type **External**, App name "Trọ Thông Minh", support email, developer contact; scope để mặc định (`openid`, `email`, `profile`) — không xin thêm scope nào. Khi còn **Testing**, thêm email người kiểm vào *Test users*; muốn ai cũng dùng được thì **Publish app** (không cần Google xét vì chỉ dùng scope cơ bản).
3. *Credentials → Create credentials → OAuth client ID*, type **Web application**.
   - *Authorized JavaScript origins*: `http://localhost:5173` (dev Vite), `https://<ten-app>.vercel.app`, và domain thật nếu có. Chỉ origin, không kèm đường dẫn.
   - *Authorized redirect URIs*: **để trống** (luồng ID token của GIS không redirect).
4. Copy **Client ID** (dạng `…apps.googleusercontent.com`) — không cần Client secret ở phương án (a). Điền:
   - `Source/backend/.env`: `GOOGLE_CLIENT_ID=…`
   - FE dev `Source/frontend/.env.local` và biến môi trường của Vercel: `VITE_GOOGLE_CLIENT_ID=…` (cùng giá trị; đây là giá trị công khai, không phải secret).
   - Render (BE): thêm `GOOGLE_CLIENT_ID` vào environment của service.
5. Nói lại ở chat khi đã điền xong, để CP-3 và CP-4 chạy được phần kiểm tay.

**Rủi ro**

- Deploy FE Vercel + BE Render là **hai origin**, trái DEP-01; cookie refresh `SameSite=Lax` đã là vấn đề sẵn có của bản demo, Google không làm nặng thêm nhưng phần kiểm tay trên Vercel phải thử cả "F5 sau 15 phút".
- Render Free ngủ: lần đăng nhập Google đầu tiên có thể chờ cold start; ID token của Google sống 1 giờ nên không hết hạn vì chờ, nhưng `signupToken` chỉ 15 phút — FE phải hiện `auth.google.expired` và cho bấm lại.
- Script `gsi/client` bị chặn (ad-blocker, mạng công ty) → nút không hiện; đăng nhập SĐT + mật khẩu vẫn còn nguyên, không chặn ai.
- Nếu `GOOGLE_CLIENT_ID` trên FE và BE lệch nhau thì mọi lần đăng nhập ra `GOOGLE_TOKEN_INVALID` (sai `aud`) — nhớ kiểm trước khi kết luận lỗi code.
- Thêm cột và mã lỗi làm đỏ các test đếm sẵn có (`app.setup.spec.ts`, `ME_KEYS`, số kịch bản checker, test đếm route `GuestOnly`); đã nêu trong §2.1 và §5.
