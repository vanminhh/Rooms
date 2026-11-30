# PLAN · Quản lý tài khoản đăng nhập trong app nhân sự (BE-AD-01.., FE-AD-01.., QA-AD-01..)

Yêu cầu chủ dự án 30/11/2026: *"chỗ trang quản lý boss và quản lý tui muốn thêm 1 tiện ích là xem được tài khoản login sdt, email, thông tin tài khoản đó"*, trả lời OQ cùng ngày (§5): **chỉ Boss**, bảng danh sách gọn + trang chi tiết, và **quản lý đầy đủ** (tạo khách, sửa, khóa/mở, xóa, đặt lại mật khẩu).
Spec chưa có luật nào cho phần này → CP-1 viết họ luật mới `ACC-01..ACC-10` trước khi code. Các điểm chủ dự án **chưa** quyết nằm ở §5.2 (OQ-8..OQ-12).

## 1. Mục tiêu và phạm vi

**Trong phạm vi:**
1. Trang `/ql/tai-khoan-nguoi-dung` (menu nhóm **Quản trị**, nhãn **"Tài khoản"**), **chỉ Boss** (`@Roles('BOSS')`, quản lý không có menu và gọi API cũng 403).
2. **Bảng danh sách**: `STT` (FE tự tính), `SĐT`, `Email`, `Đã xác minh`, `Họ tên`. Một ô tìm (SĐT **hoặc** email **hoặc** tên) + bộ lọc vai + trạng thái.
3. **Chi tiết một tài khoản** (mọi trường còn lại): vai, trạng thái (hoạt động / đã khóa / đã xóa), cách đăng nhập (mật khẩu / Google + Gmail / chờ ký hợp đồng / đã xóa), ngôn ngữ, ngày tạo, đăng nhập lần cuối, `must_change_password`, liên hệ công khai (nhân sự), tòa phụ trách (quản lý), hợp đồng (người thuê), số lịch hẹn (khách).
4. **Hành động** trên tài khoản `GUEST` / `TENANT` / `MANAGER` (tài khoản `BOSS` **chỉ xem**): tạo khách, sửa họ tên / SĐT / email, khóa – mở khóa, xóa (hiệu lực như AUTH-22), đặt lại mật khẩu (mật khẩu tạm hiện một lần). Mỗi hành động ghi `audit_logs`; **xem thì không ghi gì**.

**Ngoài phạm vi:** đổi vai (`role`) — người thuê chỉ sinh ra từ hợp đồng (CON-07), quản lý chỉ sinh ra ở `/ql/nhan-su` (AUTH-08); gán tòa cho quản lý (vẫn ở `/ql/toa-nha/:id`); xem/sửa CCCD (luồng riêng có audit `occupant.view_id`); bỏ liên kết Google thay người dùng; gộp tài khoản (AUTH-14); xuất CSV; xem danh sách phiên đăng nhập.

**Không có migration.** Mọi cột đã có trong `users`; quan hệ `contracts.tenant_id`, `viewings.user_id`, `buildings.manager_id` đã có index. Không sửa `schema.prisma` hay `constraints.sql` → `node prisma/check-constraints.mjs . prisma` **phải giữ nguyên số** (lần gần nhất 107/107, 22/11/2026). Tìm `contains` trên `full_name` không có index: quy mô vài trăm dòng, chấp nhận (`[ASSUMPTION] A-AD-1`).

## 2. Kiến trúc

```
FE  /ql/tai-khoan-nguoi-dung   (StaffLayout → nhóm "Quản trị", nhãn "Tài khoản"; route Boss-only trong routes.tsx)
    AccountsPage.tsx
      ├─ AccountTable       ô tìm + 2 bộ lọc + bảng STT/SĐT/Email/Đã xác minh/Họ tên + phân trang   → GET /accounts
      ├─ AccountDetail      thẻ chi tiết của dòng đang chọn + các nút hành động                      → GET /accounts/:id
      ├─ AccountForm        tạo khách / sửa thông tin (react-hook-form + zod)                        → POST /accounts, PATCH /accounts/:id
      └─ ConfirmDialog ×4   khóa / mở khóa / xóa / đặt lại mật khẩu (+ hộp hiện mật khẩu tạm 1 lần)  → PATCH, POST .../delete, POST .../reset-password
                                   │
BE  modules/auth/accounts.controller.ts      @Roles('BOSS')  (nằm trong AuthModule → không sửa AppModule)
    modules/auth/accounts.service.ts         đọc: list/detail      ──► prisma.user (+ contracts, viewings, buildings)
    modules/auth/account-admin.service.ts    ghi: create/update/lock/unlock/delete/resetPassword
          │  mỗi hành động: 1 $transaction · SELECT … FOR UPDATE dòng users · kiểm lại dưới lock
          │  · map P2002 (phone/email) → PHONE_TAKEN / VALIDATION_FAILED(fields.email)
          └─ AuditService.log(...) trong cùng transaction (AUD-01)
```

Không dính tiền, không dính phạm vi tòa (Boss thấy tất cả) → không dùng `scopeWhere`; `@Roles('BOSS')` là toàn bộ phân quyền (SCOPE-01/SCOPE-05).

### 2.1 Tệp

| Tệp | Việc |
|---|---|
| `Source/backend/src/modules/auth/dto/accounts.dto.ts` (mới) | `AccountsQueryDto`, `AccountIdParamsDto`, `CreateAccountDto`, `UpdateAccountDto` (§2.3) |
| `Source/backend/src/modules/auth/accounts.service.ts` (mới) | `list(actor, query)`, `detail(actor, id)`; `AccountRow`, `AccountDetailView` |
| `Source/backend/src/modules/auth/account-admin.service.ts` (mới) | `createGuest`, `update` (gồm khóa/mở), `remove`, `resetPassword` |
| `Source/backend/src/modules/auth/accounts.controller.ts` (mới) | 6 route §2.2, tất cả `@Roles('BOSS')` + `@Header('Cache-Control','no-store')` |
| `Source/backend/src/modules/auth/auth.module.ts` | thêm 1 controller + 2 service (không tạo module mới → không đụng test danh sách module `prisma.service.spec.ts`, bài học BE-P2-10) |
| `Source/backend/src/modules/auth/accounts.read.spec.ts` (mới) | test đọc §6 |
| `Source/backend/src/modules/auth/accounts.admin.spec.ts` (mới) | test ghi §6 (fake Prisma như `managers.service.spec.ts`) |
| `Source/backend/src/modules/auth/accounts.http.spec.ts` (mới) | vai, không lộ cột, `no-store`, LOC-02 (khuôn `managers.http.spec.ts`) |
| `Source/backend/test/accounts-admin.e2e-spec.ts` (mới, CP-4) | xóa + đặt lại mật khẩu trên DB dev **trong transaction rollback**, mỗi ca một fixture (bài học BE-P5-18/20) |
| `Source/frontend/src/features/accounts/api.ts` (mới) | type + `listAccounts`, `getAccount`, `createAccount`, `updateAccount`, `deleteAccount`, `resetAccountPassword` |
| `Source/frontend/src/features/accounts/AccountTable.tsx`, `AccountDetail.tsx`, `AccountForm.tsx` (mới) | 3 thành phần của feature (dùng kit, không tạo thư mục component mới) |
| `Source/frontend/src/pages/staff/AccountsPage.tsx` (mới) | ghép trang, khuôn `VehiclesPage.tsx` + `ManagersPage.tsx` |
| `Source/frontend/src/app/routes.tsx` | route `tai-khoan-nguoi-dung` **trong khối Boss-only** cạnh `nhan-su` |
| `Source/frontend/src/layouts/StaffLayout.tsx` | 1 mục trong nhóm `Quản trị` (chỉ `isBoss`) |
| `Source/frontend/src/shared/i18n/staff.ts` | khóa chữ mới (§4) |
| `Source/frontend/tests/ad/accounts-read.test.mjs`, `tests/ad/accounts-admin.test.mjs` (mới) | test §6 |
| `docs/spec/*` | §3, chỉ ở CP-1 |

Dùng lại, **không viết mới**: `pageParams`/`paginated`, `hashPassword`, `randomToken` (hoặc `randomBytes(8).toString('base64url').slice(0,10)` như `contract-password.service.ts`), `PENDING_TENANT_PASSWORD_HASH` / `GOOGLE_ONLY_PASSWORD_HASH` / `DELETED_ACCOUNT_PASSWORD_HASH` / `isUnusablePasswordHash` (`common/crypto/password.ts`), `ACCOUNT_PHONE_RE` / `anonymisedPhone` / `DELETED_ACCOUNT_NAME` / `DELETED_ACCOUNT_VIEWING_NOTE` (`common/deleted-account.ts`), `lockOtpKey` (`otp.service.ts`) để khóa theo `phone:`/`email:` như `register()`, `AuditService`, kit `ElevatedCard`/`TextField`/`SelectField`/`RoomsButton`/`ConfirmDialog`/`StatusBadge`/`SectionHeading`/`Spinner`/`FormError`, `useStaffText`, `authScopeKey`.

### 2.2 Route (tất cả `@Roles('BOSS')`, prefix `/api/v1`)

| Method | Path | Body / query → kết quả | Lỗi |
|---|---|---|---|
| GET | `/accounts` | `AccountsQueryDto` → `Paginated<AccountRow>` | `VALIDATION_FAILED`, `FORBIDDEN`, `UNAUTHENTICATED` |
| GET | `/accounts/:id` | → `AccountDetailView` | `NOT_FOUND`, `FORBIDDEN` |
| POST | `/accounts` | `CreateAccountDto` → `{ account: AccountDetailView, temporaryPassword }` (hiện **một lần**) | `VALIDATION_FAILED` (SĐT/tên/email sai dạng, SĐT bắt đầu `00` → G-04), `PHONE_TAKEN`, `VALIDATION_FAILED` `fields.email` (email đã dùng) |
| PATCH | `/accounts/:id` | `UpdateAccountDto` (`fullName?`, `phone?`, `email?`, `isActive?`) → `AccountDetailView` | `VALIDATION_FAILED`, `PHONE_TAKEN`, `NOT_FOUND`, `FORBIDDEN` (tài khoản BOSS, tài khoản đã xóa), `CONFLICT_STATE` |
| POST | `/accounts/:id/delete` | → `null` | `NOT_FOUND`, `FORBIDDEN` (BOSS), `CONFLICT_STATE` (có hợp đồng, quản lý còn được gán tòa, đã xóa rồi) |
| POST | `/accounts/:id/reset-password` | → `{ temporaryPassword }` (một lần) | `NOT_FOUND`, `FORBIDDEN` (BOSS), `CONFLICT_STATE` (chờ ký hợp đồng A-23, đã xóa, tài khoản chỉ-Google → OQ-10) |

**Không có mã lỗi mới** → `src/app.setup.spec.ts` không đổi (bài học BE-P2-02). Khóa và mở khóa đi chung `PATCH` (`isActive`) đúng khuôn `PATCH /managers/:id` (AUTH-08) nhưng vẫn ghi hai hành động audit riêng; không thêm route cho việc đó.

### 2.3 DTO (chỉ chữ ký)

```ts
export class AccountsQueryDto extends PaginationQuery {
  q?: string;                                   // ≤ 100 ký tự, chặn NUL (bài học BE-P3-10), trim
  role?: 'GUEST' | 'TENANT' | 'MANAGER' | 'BOSS';
  state?: 'ACTIVE' | 'LOCKED' | 'DELETED' | 'ALL';   // mặc định: ALL nhưng **loại** tài khoản đã xóa
  sort?: '-createdAt' | 'createdAt' | 'fullName' | '-fullName';
}
export class AccountIdParamsDto { id!: number }                       // 1..2147483647
export class CreateAccountDto { phone!: string; fullName!: string; email?: string }   // ACCOUNT_PHONE_RE, ≤100, IsEmail ≤255
export class UpdateAccountDto { fullName?: string; phone?: string; email?: string | null; isActive?: boolean }
```

`UpdateAccountDto`: ít nhất một khóa, bỏ các khóa `undefined` trước khi kiểm "chỉ các trường này" (bài học BLD-02, BE-P3-23).

### 2.4 Kiểu trả về

```ts
export interface AccountRow {               // đúng các cột bảng chủ dự án yêu cầu; STT do FE tính
  id: number; phone: string; email: string | null; emailVerified: boolean; fullName: string;
}

export interface AccountDetailView extends AccountRow {
  role: Role;
  isActive: boolean;
  isDeleted: boolean;                       // password_hash === DELETED_ACCOUNT_PASSWORD_HASH (AUTH-22)
  loginMethod: 'PASSWORD' | 'GOOGLE_ONLY' | 'PENDING_TENANT' | 'DELETED';   // suy từ password_hash, không trả hash
  googleLinked: boolean; googleEmail: string | null;                        // AUTH-20, chỉ đọc
  mustChangePassword: boolean;
  locale: string;
  createdAt: string; lastLoginAt: string | null;                            // ISO
  contactPhone: string | null; zaloUrl: string | null; facebookUrl: string | null;   // AUTH-09
  buildings: { id: number; code: string; name: string; isActive: boolean }[];        // MANAGER
  contracts: { id: number; code: string; status: ContractStatus; buildingName: string; roomCode: string }[]; // TENANT
  viewingCount: number;                                                             // GUEST
  canEdit: boolean; canLock: boolean; canDelete: boolean; canResetPassword: boolean; // BE quyết, FE chỉ hiện nút (UI-06)
}
```

**Tuyệt đối không trả:** `password_hash`, `google_sub`, số/ảnh CCCD, token, mật khẩu tạm (trừ đúng một lần trong phản hồi tạo / đặt lại), dữ liệu `sessions`.

`can*` do BE tính (bảng §2.5) để FE không nhắc lại luật nghiệp vụ (UI-06); BE vẫn kiểm lại khi nhận lệnh.

### 2.5 Luật từng hành động (sẽ thành ACC-04..ACC-09)

| Hành động | Cho phép | Hiệu lực | Audit |
|---|---|---|---|
| **Tạo** `POST /accounts` | chỉ tạo `GUEST` | `role='GUEST'`, `phone` (ACCOUNT_PHONE_RE, không bắt đầu `00`, unique), `fullName`, `email?` (unique, chữ thường), mật khẩu tạm sinh ở BE + `mustChangePassword = true`, `isActive = true`, `locale = 'vi'`; `email_verified_at` → **OQ-11**. Mật khẩu tạm có trong phản hồi **một lần**, không lưu, không log | `user.create_guest`, entity `user`, after = `{ role, phone, fullName, email, isActive, mustChangePassword }` (như `manager.create`) |
| **Sửa** `PATCH` (`fullName`/`phone`/`email`) | `GUEST`, `TENANT`, `MANAGER`; **không** `BOSS`, không tài khoản đã xóa | `phone` unique + ACCOUNT_PHONE_RE (không `00`); đổi `email` → `email_verified_at = null` (OQ-9); `email: null` xóa email; **không** đổi `role`; bản sao trong `occupants` (người ký) / `viewings.guest_name,guest_phone` **không** đổi theo (OQ-8) | `user.update`, before/after chỉ các trường thay đổi |
| **Khóa / mở** `PATCH { isActive }` | `GUEST`, `TENANT`, `MANAGER`; không `BOSS`, không tài khoản đã xóa | giữ nguyên dữ liệu; khóa → thu hồi **mọi** phiên (`sessions.revoked_at`) và vô hiệu link đặt lại chưa dùng (AUTH-T3, AUTH-02); với `MANAGER` giống hệt AUTH-08: **giữ** `buildings.manager_id`, tòa đó dùng liên hệ Boss (BLD-04, SCOPE-04), vẫn tính vào giới hạn 2 tòa (BLD-03); mở khóa trả lại như cũ. `isActive` không đổi → không ghi gì | `user.lock` / `user.unlock`, before/after `{ isActive }` |
| **Xóa** `POST /:id/delete` | `GUEST`, `TENANT`, `MANAGER`; **từ chối** `BOSS` (`FORBIDDEN`), từ chối khi có **bất kỳ** hợp đồng (`tenantId` hoặc `createdById`? → chỉ `tenantId`, `CONFLICT_STATE`), khi là quản lý còn được gán tòa (`buildings.manager_id = id`, kể cả tòa đã khóa → Boss gỡ gán ở `/ql/toa-nha/:id` trước), khi đã xóa rồi | đúng hiệu lực AUTH-22, không xóa cứng (G-05): `isActive=false`, `fullName=DELETED_ACCOUNT_NAME`, `phone=anonymisedPhone(id)`, `email=null`, `emailVerifiedAt=null`, `googleSub=null`, `googleEmail=null`, `contactPhone/zaloUrl/facebookUrl=null`, `passwordHash=DELETED_ACCOUNT_PASSWORD_HASH`, `mustChangePassword=false`; lịch hẹn `NEW`/`CONFIRMED` → `CANCELLED` + `handledById=null` + `outcomeNote=DELETED_ACCOUNT_VIEWING_NOTE`; lịch hẹn cũ giữ tên/SĐT đã đặt (AUTH-22, chủ dự án 28/11/2026); thu hồi phiên + link đặt lại. SĐT và Gmail cũ đăng ký lại được; dòng này không bao giờ bị AUTH-11 thay thế | `user.delete_by_boss`, after `{ viewingsCancelled: n, role }` — **không** tên/SĐT/email (AUD-01) |
| **Đặt lại mật khẩu** `POST /:id/reset-password` | `GUEST`, `TENANT`, `MANAGER`; từ chối `BOSS`; `CONFLICT_STATE` khi `PENDING_TENANT_PASSWORD_HASH` (A-23: lần ký đầu mới sinh mật khẩu) và khi đã xóa; tài khoản chỉ-Google → **OQ-10** | mật khẩu tạm mới (hiện một lần), `mustChangePassword = true`, thu hồi mọi phiên + link đặt lại chưa dùng; `isActive` **không** đổi (AUTH-07) | dùng lại `user.reset_password_by_staff` (đã có trong AUD-01), after `{ by: 'accounts-page' }` |
| **Xem** | — | không ghi gì (ACC-10, chủ dự án 30/11/2026) | — |

Mỗi hành động: một `prisma.$transaction`, `lockOtpKey(tx, 'phone:…')` + `'email:…'` khi SĐT/email thay đổi (đúng thứ tự của `register()`), `SELECT id FROM users WHERE id = … FOR UPDATE`, đọc lại dòng và **kiểm lại** vai + trạng thái dưới lock (một `GUEST` có thể vừa thành `TENANT` do CON-07), rồi mới ghi. `P2002` trên `phone`/`email` → `PHONE_TAKEN` / `VALIDATION_FAILED` `fields.email`, không để thành 500 (bài học BE-P2-11).

## 3. Sửa spec (BE-AD-01, trước khi code)

| Tệp | Thêm / sửa |
|---|---|
| `docs/spec/00-overview.md` | hàng quyết định mới (số tiếp theo sau D-51 — grep `docs/spec` trước khi đặt, bài học 27/11/2026): Boss quản lý tài khoản đăng nhập ở một trang riêng; mục Assumptions thêm `A-AD-1` (không index mới) và các giả định còn lại của §5.2 khi được chốt |
| `docs/spec/10-auth.md` | mục mới **"Quản lý tài khoản (Boss)"**: **ACC-01** chỉ Boss, quản lý không thấy · **ACC-02** bảng 5 cột + chi tiết, danh sách trường được hiện / cấm hiện · **ACC-03** tìm kiếm + bộ lọc + tài khoản đã xóa mặc định ẩn · **ACC-04** tạo GUEST · **ACC-05** sửa họ tên/SĐT/email · **ACC-06** khóa/mở (liên hệ với AUTH-08) · **ACC-07** xóa (hiệu lực AUTH-22, các trường hợp từ chối) · **ACC-08** đặt lại mật khẩu · **ACC-09** không đổi vai ở đây · **ACC-10** xem không ghi audit; bảng **API** thêm 6 hàng §2.2; **Acceptance** thêm 6 dòng của §6 |
| `docs/spec/20-reports-audit-settings.md` | AUD-01 thêm: `user.create_guest`, `user.update`, `user.lock`, `user.unlock`, `user.delete_by_boss` (ACC-04..07, không dữ liệu cá nhân trong before/after ngoài những gì AUD-01 đã cho phép với `manager.create`); nêu rõ xem tài khoản **không** ghi log |
| `docs/spec/30-frontend.md` | hàng `/ql/tai-khoan-nguoi-dung` (Boss: bảng STT/SĐT/Email/Đã xác minh/Họ tên, chi tiết + 5 hành động) + ID `ACC-*`, `LOC-01`; ghi chú `/ql/tai-khoan` vẫn là trang tài khoản của chính nhân sự |
| `docs/spec/02-database.md` | một câu: `users` được Boss đọc/ghi qua trang này; **không thay đổi schema** |

## 4. Frontend

Khuôn có sẵn: `VehiclesPage.tsx` (ô tìm + bộ lọc + phân trang) và `ManagersPage.tsx` (tạo tài khoản + hộp hiện mật khẩu tạm một lần + khóa/mở) — **lấy nguyên hai khuôn này**, không thiết kế mới, không CSS mới (dùng lại `features/managers/managers.css`). Bảng dùng `<table>` trong `ElevatedCard` theo KIT (xem `31-ui-kit.md`); `STT = (page - 1) * limit + index + 1`; cột "Đã xác minh" hiện `StatusBadge`. Chọn một dòng → `AccountDetail` bên dưới (desktop: hai cột; 360 px: chi tiết nằm dưới bảng). Mật khẩu tạm: hộp thoại "chỉ hiện một lần", đúng chữ đã có của `/ql/nhan-su`.

**i18n — sửa đề bài:** app nhân sự **có tiếng Anh** (`01-architecture.md` LOC-01 dòng 54, UI-01). Chữ mới thêm cặp khóa vào `src/shared/i18n/staff.ts` (khóa = chuỗi tiếng Việt) và gọi qua `useStaffText()`; không chữ cứng (UI-12). Dự kiến ~40 khóa, trong đó dùng lại khóa đã có: "Tài khoản", "Số điện thoại", "Họ và tên", "Trạng thái", "Đang hoạt động", "Đã khóa", "Chưa có email", "Mật khẩu tạm", "Đã ghi lại, đóng", "Tạo tài khoản", "Đặt lại mật khẩu", "Xóa", "Sửa", "Hủy", "Tiếp tục", "Thử lại", "Trang trước", "Tất cả" (grep trước khi thêm). Khóa mới ví dụ: "STT" / *No.*, "Đã xác minh" / *Verified*, "Chưa xác minh" / *Not verified*, "Tìm theo SĐT, email hoặc tên" / *Search by phone, email or name*, "Vai tài khoản" / *Account role*, "Khách" / *Guest*, "Đã xóa" / *Deleted*, "Cách đăng nhập" / *Sign-in method*, "Chờ ký hợp đồng" / *Awaiting signing*, "Đăng nhập lần cuối" / *Last sign-in*, "Chưa đăng nhập lần nào" / *Never signed in*, "Ngôn ngữ" / *Language*, "Thêm tài khoản khách" / *Add guest account*, "Sửa thông tin tài khoản" / *Edit account details*, "Khóa tài khoản" / *Lock account*, "Mở khóa tài khoản" / *Unlock account*, "Xóa tài khoản vĩnh viễn?" / *Delete this account permanently?*, "Không tìm thấy tài khoản phù hợp." / *No matching accounts.*, "Phân trang tài khoản" / *Account pages*, "Đổi email sẽ khiến email cần xác minh lại." / *Changing the email marks it unverified again.*

**Test cũ sẽ đỏ khi thêm menu/route** (bài học FE-P3-01, FE-EX-03, FE-LP-01): grep `nhan-su`, `Nhân sự`, `Quản trị` trong `Source/frontend/tests/` — ít nhất `p2/cp2-staff-layout.test.mjs`, `auth-guards.test.mjs`, `p3/fe01-skeleton.test.mjs`; cập nhật mảng menu kỳ vọng, số route Boss-only và stub trang mới trong cùng thay đổi.

## 5. Câu hỏi bỏ ngỏ

### 5.1 Đã trả lời 30/11/2026 (chốt, đưa vào spec ở CP-1)

- **OQ-1 = chỉ Boss.** Quản lý không có mục menu; API `@Roles('BOSS')`, quản lý gọi → `FORBIDDEN`.
- **OQ-2 = bảng gọn + chi tiết.** Bảng: `STT`, `SĐT`, `email`, `đã xác minh`, `họ tên`. Mọi trường khác nằm ở chi tiết. Thiết kế chọn: **`GET /accounts/:id`** (nhỏ hơn việc nhồi quan hệ vào mọi dòng danh sách, và cần một lần gọi khi mở chi tiết dù theo cách nào). Không bao giờ hiện `password_hash`, `google_sub`, CCCD, token.
- **OQ-3 = (a).** Một ô tìm khớp SĐT **hoặc** email **hoặc** tên (`contains`, không phân biệt hoa thường, escape `\ % _`), bộ lọc vai + trạng thái. Tài khoản đã xóa (AUTH-22, SĐT `00…`) **ẩn mặc định**, chỉ hiện với trạng thái "Đã xóa", vẫn ở dạng ẩn danh. **Không** bộ lọc tòa (Boss thấy tất cả).
- **OQ-4 = không ghi audit khi chỉ xem** (ACC-10).
- **OQ-5 = nhóm "Quản trị", nhãn "Tài khoản"**, route `/ql/tai-khoan-nguoi-dung` (vì `/ql/tai-khoan` đã là trang tài khoản của chính nhân sự). Xem OQ-12 về trùng nhãn.
- **OQ-6 = quản lý đầy đủ**, mỗi hành động một điểm dừng riêng: tạo (chỉ GUEST), sửa (họ tên/SĐT/email), khóa–mở, xóa (hiệu lực AUTH-22), đặt lại mật khẩu; tài khoản `BOSS` chỉ xem (Boss tự sửa ở `/ql/tai-khoan`); mọi hành động ghi audit. Luật chi tiết ở §2.5.
- **OQ-7 = đề xuất của plan.** `ACC-01..ACC-10` trong `docs/spec/10-auth.md`, một `D-` mới trong `00-overview.md`, hàng route trong `30-frontend.md`, dòng AUD-01 trong `20-reports-audit-settings.md`.

### 5.2 Vòng hai (đã trả lời 30/11/2026, xem 5.3)

- **OQ-8 · Đổi SĐT hoặc tên của người đã có hợp đồng / lịch hẹn.** `occupants` (người ký) và `viewings.guest_name/guest_phone` là **bản sao** lúc ký / lúc đặt, hợp đồng in ra lấy từ `occupants`. (a) **Đề xuất: chỉ đổi dòng `users`**, bản sao cũ giữ nguyên (lịch sử đúng với giấy tờ đã ký; nếu cần sửa người ký thì sửa ở `/ql/hop-dong/:id` → Người ở) · (b) đổi luôn `occupants` của người ký ở các hợp đồng đang hiệu lực (tiện hơn, nhưng sửa dữ liệu đã in và đã ký) · (c) chặn đổi SĐT khi tài khoản còn hợp đồng `HOLD`/`ACTIVE` (`CONFLICT_STATE`). **Chặn: CP-1, CP-3.**
- **OQ-9 · Đổi email thì xác minh ra sao.** Đổi email đặt `email_verified_at = null`; với `GUEST` tự đăng ký, chưa xác minh thì **không đăng nhập được** (AUTH-12 `EMAIL_NOT_VERIFIED`, FE mở `/xac-minh-email` và bấm "Gửi lại mã") và `forgot-password` không gửi link (AUTH-07). (a) **Đề xuất: BE gửi ngay một mã xác minh tới email mới** (dùng lại `otp.issue`, giới hạn AUTH-13) và trang hiện cảnh báo "người dùng phải xác minh lại" · (b) chỉ xóa xác minh, không gửi gì (người dùng tự bấm "Gửi lại mã"; đơn giản nhất, 0 dòng mailer) · (c) giữ `email_verified_at` khi Boss là người đổi (coi Boss như đã kiểm chứng; trái tinh thần AUTH-12/AUTH-14). **Chặn: CP-1, CP-3.**
- **OQ-10 · Đặt lại mật khẩu cho tài khoản chỉ-Google (`hasPassword = false`).** D-51 nói tài khoản tạo qua Google **không bao giờ có mật khẩu**. (a) **Đề xuất: từ chối `CONFLICT_STATE`** và trang ghi "Tài khoản này đăng nhập bằng Google hoặc mã qua Gmail (AUTH-21)" · (b) cho đặt mật khẩu tạm → tài khoản có mật khẩu thật, thẻ "Đổi mật khẩu" xuất hiện lại, phải sửa D-51 · (c) cho phép nhưng đồng thời bỏ liên kết Google (hai việc một lệnh, khó giải thích). **Chặn: CP-4.**
- **OQ-11 · Khách do Boss tạo: email coi là đã xác minh chưa?** AUTH-11/AUTH-12 nói tài khoản **do nhân sự tạo** không cần xác minh email và đăng nhập được ngay; nhưng địa chỉ đó chưa ai chứng minh là của người dùng, mà AUTH-07 lại gửi link đặt lại mật khẩu tới đó. (a) **Đề xuất: `email_verified_at = now`** (đúng khuôn tenant của CON-07, đăng nhập được ngay bằng mật khẩu tạm; cột "Đã xác minh" hiện "Đã xác minh") · (b) `null` + gửi mã xác minh tới email đó (an toàn hơn, nhưng khách phải xác minh mới đăng nhập được — AUTH-12) · (c) `null` và không gửi gì (khách sẽ bị `EMAIL_NOT_VERIFIED`, phải tự gửi lại mã). **Chặn: CP-1, CP-3.**
- **OQ-12 · Trùng nhãn "Tài khoản".** Menu nhân sự đã có mục cấp một **"Tài khoản"** → `/ql/tai-khoan` (tài khoản của chính mình, cũng là link ở avatar), nên sẽ có hai mục cùng tên (và hai kết quả cùng tên trong hộp tìm nhanh `StaffQuickNav`). (a) **Đề xuất: giữ nhãn "Tài khoản" trong nhóm Quản trị như chủ dự án nói, đổi mục cấp một thành "Tài khoản của tôi"** / *My account* (1 khóa i18n, rõ ràng) · (b) giữ nguyên hai mục cùng tên "Tài khoản" · (c) mục mới đặt tên "Tài khoản người dùng" / *User accounts*, mục cũ không đổi. **Chặn: CP-5.**

`[ASSUMPTION]` dùng trong plan (phải nhắc lại ở checkpoint): **A-AD-1** không thêm index cho tìm theo tên · route nằm trong `AuthModule` · `loginMethod` suy từ `password_hash`, không trả `hasPassword` thô · `can*` do BE tính · khóa/mở dùng chung `PATCH` với sửa thông tin · khóa một quản lý ở trang này **giống hệt** `PATCH /managers/:id { isActive: false }` của AUTH-08 (giữ `manager_id`, vẫn tính giới hạn 2 tòa) · xóa một quản lý còn được gán tòa bị từ chối `CONFLICT_STATE` (chủ dự án 30/11/2026) · mật khẩu tạm sinh như `contract-password.service.ts`.

### 5.3 Câu trả lời vòng hai, 30/11/2026 (thắng mọi chỗ khác trong plan)

- **OQ-8 = (a)** chỉ đổi dòng `users`; `occupants` và `viewings.guest_name/guest_phone` giữ bản sao lúc ký / đặt.
- **OQ-9 = (a)** đổi email → `email_verified_at = null` và BE gửi ngay mã xác minh tới email mới (`otp`, giới hạn AUTH-13; gửi lỗi chỉ ghi log, việc sửa vẫn thành công).
- **OQ-10 = (a)** tài khoản chỉ-Google (`GOOGLE_ONLY_PASSWORD_HASH`) → đặt lại mật khẩu bị từ chối `CONFLICT_STATE`; trang không hiện nút đó.
- **OQ-11 → bỏ hẳn "Tạo tài khoản"**: chủ dự án trả lời "boss không thể tạo tài khoản". Bỏ `POST /accounts`, `CreateGuestDto`, audit `user.create_guest`, ca ACC-04 "tạo khách", `AccountForm` chế độ tạo và hộp mật khẩu tạm của việc tạo. Hộp mật khẩu tạm vẫn dùng cho "Đổi mật khẩu". Các luật ACC đánh số lại ở CP-1.
- **OQ-12 = (a)** mục mới trong nhóm Quản trị tên **"Tài khoản"**; mục cấp một cũ `/ql/tai-khoan` đổi thành **"Tài khoản của tôi"** / *My account*.

## 6. Test (tên test mang ID `ACC-*`; giá trị kỳ vọng lấy từ spec viết ở CP-1)

**BE đọc** — `accounts.read.spec.ts` (fake Prisma):

| ID | Ca | Kỳ vọng |
|---|---|---|
| ACC-01 | MANAGER / TENANT / GUEST gọi `list` và `detail` | `FORBIDDEN` 403 (5 ca gộp theo vai) |
| ACC-02 | một dòng danh sách | khóa trả về **đúng** `{ id, phone, email, emailVerified, fullName }` (test khóa chính xác, a→z, như `ME_KEYS`) |
| ACC-02 | chi tiết một tài khoản mỗi vai | khóa đúng `AccountDetailView`; **không** có `passwordHash`, `googleSub`; `buildings` chỉ với MANAGER, `contracts` chỉ với TENANT, `viewingCount` với GUEST |
| ACC-02 | `loginMethod` với 4 giá trị `password_hash` (argon2 thật, `!google-only-account`, `!pending-contract-tenant`, `!deleted-account`) | `PASSWORD` / `GOOGLE_ONLY` / `PENDING_TENANT` / `DELETED` |
| ACC-02 | `can*` của tài khoản BOSS / tenant có hợp đồng / quản lý còn tòa / tài khoản đã xóa | `canEdit`/`canLock`/`canDelete`/`canResetPassword` đúng bảng §2.5 |
| ACC-03 | `q` = SĐT đủ 10 số, 4 số cuối, email, một phần tên (chữ thường có dấu) | tìm ra đúng dòng (4 ca) |
| ACC-03 | `q` = `%`, `_`, `\`, chuỗi chứa NUL, chuỗi có khoảng trắng hai đầu | escape đúng (không khớp bừa), NUL → `VALIDATION_FAILED` không 500, trim trước khi tìm |
| ACC-03 | mặc định / `state=DELETED` / `state=LOCKED` / `role=MANAGER` | tài khoản đã xóa bị loại ở mặc định và chỉ hiện ở `DELETED`; mỗi bộ lọc có trong `where` cùng lúc (bài học BE-P2-17) |
| ACC-03 | `page=2&limit=20`, `sort=fullName` | `skip/take` đúng `pageParams`; `meta` của `Paginated` không bị mất (bài học BE-P4-19) |
| ACC-10 | một lần `list` + một lần `detail` | `audit.log` **không** được gọi |

**BE ghi** — `accounts.admin.spec.ts`:

| ID | Ca | Kỳ vọng |
|---|---|---|
| ACC-04 | tạo khách hợp lệ | 1 dòng `users` `role='GUEST'`, `mustChangePassword=true`, `isActive=true`, `email_verified_at` theo OQ-11; phản hồi có `temporaryPassword` ≥ 10 ký tự; đăng nhập được bằng mật khẩu đó; 1 audit `user.create_guest` |
| ACC-04 | SĐT đã có / email đã có / SĐT `0012345678` / tên rỗng / email sai dạng | `PHONE_TAKEN`, `VALIDATION_FAILED` `fields.email`, `VALIDATION_FAILED` `fields.phone` (G-04), `VALIDATION_FAILED` ×2 — không dòng nào được tạo |
| ACC-04 | hai lệnh tạo song song cùng SĐT | một thành công, một `PHONE_TAKEN` (khóa `phone:` + bắt `P2002`) |
| ACC-05 | sửa họ tên, sửa SĐT, sửa email | dòng `users` đổi; đổi email → `email_verified_at = null`; 1 audit `user.update` chỉ chứa trường đã đổi |
| ACC-05 | sửa SĐT thành SĐT của người khác / dạng sai / `00…` | `PHONE_TAKEN` / `VALIDATION_FAILED` ×2, không dòng nào đổi |
| ACC-05 | gửi `{}` (không trường nào) / gửi `role` | `VALIDATION_FAILED` (ACC-09: không đổi vai) |
| ACC-05 | sửa tài khoản BOSS / tài khoản đã xóa | `FORBIDDEN` / `FORBIDDEN`, không đổi gì |
| ACC-05 | người ký có hợp đồng, đổi SĐT | theo OQ-8 (bản sao `occupants` đổi hay không) |
| ACC-06 | khóa một TENANT | `isActive=false`, mọi `sessions.revoked_at` khác null, `password_reset_tokens.used_at` khác null, audit `user.lock` |
| ACC-06 | khóa một MANAGER đang phụ trách 2 tòa | `buildings.manager_id` **không** đổi (AUTH-08, BLD-03/BLD-04), audit `user.lock` |
| ACC-06 | mở khóa lại | `isActive=true`, audit `user.unlock`, phiên cũ vẫn bị thu hồi |
| ACC-06 | `isActive` gửi đúng giá trị hiện tại | không ghi audit, không thu hồi phiên |
| ACC-07 | xóa một GUEST có 1 lịch hẹn `NEW`, 1 `CONFIRMED` (một cái đã quá giờ), 1 `DONE` | đúng hiệu lực AUTH-22 ở §2.5 (kiểm từng cột); hai lịch đầu `CANCELLED` + `handled_by_id=null` + `outcome_note`, `DONE` không đổi, `guest_name`/`guest_phone` cũ **giữ nguyên**; 1 audit `user.delete_by_boss` **không** chứa tên/SĐT/email |
| ACC-07 | xóa TENANT có hợp đồng / MANAGER còn được gán tòa (kể cả tòa đã khóa) / tài khoản BOSS / tài khoản đã xóa | `CONFLICT_STATE`, `CONFLICT_STATE`, `FORBIDDEN`, `CONFLICT_STATE` — không dòng nào đổi |
| ACC-07 | sau khi xóa: đăng nhập SĐT + mật khẩu cũ; access JWT cũ; `POST /auth/register` với SĐT và email cũ | `INVALID_CREDENTIALS` 401; 401 (credentialVersion đổi, AUTH-T3); tạo được tài khoản mới, dòng cũ không bị thay thế (AUTH-11) |
| ACC-08 | đặt lại mật khẩu một TENANT | `temporaryPassword` mới trong phản hồi, đăng nhập được, `mustChangePassword=true`, phiên + link đặt lại bị thu hồi, `isActive` **không** đổi, audit `user.reset_password_by_staff` |
| ACC-08 | tenant chờ ký (A-23) / tài khoản đã xóa / tài khoản chỉ-Google / tài khoản BOSS | `CONFLICT_STATE`, `CONFLICT_STATE`, theo OQ-10, `FORBIDDEN` |
| ACC-04..08 | GUEST vừa thành TENANT giữa lúc xử lý (đua dưới `FOR UPDATE`) | kiểm lại dưới lock: xóa bị `CONFLICT_STATE` (đã có hợp đồng), các lệnh khác theo luật của vai mới |
| LOC-02 | `Accept-Language: en` trên `PHONE_TAKEN`, `CONFLICT_STATE` | chữ tiếng Anh sẵn có, `code` không đổi |

**BE HTTP** `accounts.http.spec.ts`: 6 route không token → 401; token MANAGER → 403 (fake Prisma phải có `building.findMany` cho guard, bài học BE-P4-14b); token BOSS → 200/201; body không chứa `passwordHash`/`googleSub` (so khớp khóa thật); `Cache-Control: no-store` trên cả 6 route (bài học BE-P5-04); `?limit=1000` → `VALIDATION_FAILED`; `PATCH` với khóa lạ → `VALIDATION_FAILED`.

**BE e2e** `test/accounts-admin.e2e-spec.ts` (CP-4, mỗi ca một fixture riêng trong một transaction rollback, chạy **từng file một** — bài học BE-P5-18/20, BE-EX-06): (1) tạo khách rồi đăng nhập bằng mật khẩu tạm; (2) xóa khách có lịch hẹn → đọc lại `users`, `viewings`, `sessions`, `audit_logs` (chỉ `JSON.stringify` `before`/`after`/`ip`, bài học BE-GG-16); (3) đặt lại mật khẩu một tenant seed rồi đăng nhập.

**FE** `tests/ad/accounts-read.test.mjs`: menu nhóm "Quản trị" có mục mới **chỉ với BOSS**, MANAGER không có; route Boss-only (MANAGER gõ URL bị đưa về `/ql`); bảng hiện 5 cột đúng thứ tự và `STT` đúng ở trang 2; tìm → gọi `GET /accounts?q=…` **một lần** với query đúng; đổi bộ lọc → `page` về 1; rỗng → "Không tìm thấy tài khoản phù hợp."; chọn một dòng → gọi `GET /accounts/:id` và hiện vai + cách đăng nhập + đăng nhập lần cuối; parity vi/en các khóa mới.
`tests/ad/accounts-admin.test.mjs`: form tạo khách kiểm dạng SĐT/email ở client (zod) và hiện `error.fields` của API (UI-05); mật khẩu tạm hiện **một lần** và mất khi đóng; sửa thông tin gọi `PATCH` với **chỉ** trường đã đổi; cảnh báo "email cần xác minh lại" khi đổi email; khóa/mở/xóa/đặt lại mật khẩu đều qua `ConfirmDialog` (gõ xác nhận với xóa) và gọi API đúng một lần; nút bị ẩn/disabled theo `can*` (tài khoản BOSS: không nút nào); sau mỗi lệnh invalidate query danh sách + chi tiết.

**Kiểm tay (QA-AD-02)**, vi + en, 360 px + desktop: (1) Boss mở trang, tìm theo SĐT / email / một phần tên của tenant seed; (2) mở chi tiết → đủ trường, không trường cấm (xem DevTools phản hồi: không `passwordHash`, `googleSub`, CCCD); (3) đăng nhập quản lý: không thấy mục menu, gõ URL bị chặn; (4) tạo khách mới → mật khẩu tạm hiện một lần → đăng nhập bằng khách đó, bị buộc `/doi-mat-khau` (AUTH-05); (5) sửa họ tên, SĐT, email của khách đó → cột "Đã xác minh" và đường đăng nhập theo OQ-9/OQ-11; (6) khóa khách đó → phiên của khách bị đăng xuất ngay, đăng nhập lại → `ACCOUNT_LOCKED`; mở khóa → vào lại được; (7) đặt lại mật khẩu một tenant seed → tenant bị đăng xuất, mật khẩu tạm mới dùng được; (8) xóa khách đó (có 1 lịch hẹn mở) → lịch hẹn ở `/ql/lich-hen` thành "Đã hủy", SĐT cũ đăng ký lại được; (9) thử xóa một tenant có hợp đồng và một quản lý còn tòa → thông báo `CONFLICT_STATE` rõ ràng; (10) `/ql/nhat-ky` có đúng các dòng audit của bước 4–8 và **không** có dòng nào cho việc chỉ xem; (11) đổi sang English → mọi nhãn tiếng Anh.

## 7. Việc và điểm dừng (ID giữ nguyên khi làm)

| CP | Việc | Done when |
|---|---|---|
| **CP-1** | **BE-AD-01** sửa spec §3 (chưa code): `ACC-01..ACC-10`, D mới, A-AD-1, 6 hàng API, dòng AUD-01, hàng `30-frontend.md` | ⏸ **cần trả lời OQ-8, OQ-9, OQ-11** (OQ-10 muộn nhất ở CP-4, OQ-12 ở CP-5); `git diff --stat` chỉ gồm `docs/`; số D-/A- mới không trùng (grep `docs/spec`) |
| **CP-2** | **BE-AD-02** `AccountsQueryDto`/`AccountIdParamsDto` + `AccountsService.list/detail` + controller (2 route GET) + đăng ký trong `AuthModule`; **BE-AD-03** `accounts.read.spec.ts`; **BE-AD-04** `accounts.http.spec.ts` (phần GET) | ⏸ `npm run lint`, `npm run test`, `npm run build` (BE) xanh với số thật; `node prisma/check-constraints.mjs . prisma` **giữ nguyên số**; khẳng định "không migration"; mọi hàng ACC-01/02/03/10 của §6 xanh |
| **CP-3** | ~~BE-AD-05 tạo khách~~ (bỏ, OQ-11) + **BE-AD-06** `PATCH /accounts/:id` (sửa + khóa/mở) trong `account-admin.service.ts`, audit `user.create_guest` / `user.update` / `user.lock` / `user.unlock` | ⏸ mọi hàng ACC-04/05/06 xanh, kể cả ca song song cùng SĐT và ca "GUEST thành TENANT dưới lock"; lint/test/build xanh |
| **CP-4** | **BE-AD-07** `POST /accounts/:id/delete` (hiệu lực AUTH-22) + **BE-AD-08** `POST /accounts/:id/reset-password`; **BE-AD-09** `test/accounts-admin.e2e-spec.ts` | ⏸ **cần trả lời OQ-10**; **duyệt chạy e2e trên DB dev** (mỗi ca trong transaction rollback, không để lại dòng nào); mọi hàng ACC-07/08 xanh; lint/test/build xanh |
| **CP-5** | **FE-AD-01** `features/accounts/api.ts` + `AccountTable` + `AccountDetail`; **FE-AD-02** `AccountsPage` + route Boss-only + mục menu + sửa các test menu cũ; **FE-AD-03** khóa i18n vi/en | ⏸ **cần trả lời OQ-12**; **phải đợi các thay đổi UI chưa commit của việc khác được commit** (xem §8); `npm run lint`, `npm run build`, `npm run test:components` (FE) xanh; `tests/ad/accounts-read.test.mjs` xanh |
| **CP-6** | **FE-AD-04** `AccountForm` (tạo + sửa) + hộp mật khẩu tạm một lần; **FE-AD-05** 4 hộp thoại hành động + invalidate query; **FE-AD-06** khóa i18n còn lại | ⏸ `tests/ad/accounts-admin.test.mjs` xanh; lint/build/test:components xanh (chạy lại một lần nếu gặp lỗi timing đã biết của suite, bài học 13/11/2026) |
| **CP-7** | **QA-AD-01** reviewer (Sonnet 5) trên thay đổi chưa commit — phân quyền + xóa dữ liệu + mật khẩu; **QA-AD-02** kiểm tay 11 bước §6 | ⏸ báo cáo reviewer đầy đủ trong checkpoint, phát hiện chặn đã sửa hoặc nêu lý do; mỗi dòng kiểm tay có kết quả thật |

Mỗi ⏸ báo cáo theo "Change workflow" rule 4 (tệp đã sửa, kết quả lệnh thật, cách kiểm tay, `[ASSUMPTION]`, câu commit đề xuất kèm ID task + ID spec); thêm dòng vào `docs/LESSONS.md` nếu có lỗi phải làm lại; cập nhật `docs/change-account-directory/PROGRESS.md` trước mỗi báo cáo. Ước lượng: BE 8 tệp mới + 1 sửa, FE 5 tệp mới + 3 sửa + ~3 test cũ, ~40 khóa i18n, **0 migration**.

## 8. Rủi ro

- **Cây làm việc đang bẩn.** Hiện có thay đổi chưa commit của việc khác: `Source/frontend/src/components/Navigation.css` và `Source/frontend/tests/p2/cp2-staff-layout.test.mjs` (đúng tệp test menu mà CP-5 phải sửa), cùng `docs/LESSONS.md`, `docs/phase-ui/PROGRESS.md`, `docs/spec/31-ui-kit.md`. **CP-5/CP-6 chỉ được bắt đầu sau khi chủ dự án commit các thay đổi đó**, nếu không "về lại commit gần nhất" sẽ xóa cả hai việc (Change workflow rule 1). CP-1..CP-4 chỉ chạm `docs/` và `Source/backend/` nên làm trước được.
- **Xóa dữ liệu không hoàn tác.** `POST /accounts/:id/delete` ghi đè tên/SĐT/email ngay; git không cứu được DB, và lần này **Boss xóa tài khoản của người khác** (khác AUTH-22 là tự xóa). Bắt buộc: `ConfirmDialog` gõ lại SĐT, `@Roles('BOSS')`, kiểm lại dưới `FOR UPDATE`, một transaction, e2e chỉ trong rollback, reviewer trước khi dừng.
- **Leo quyền / lộ dữ liệu.** Một endpoint mới trả SĐT, email, Gmail của mọi người và sửa được tài khoản. Rủi ro: thiếu `@Roles('BOSS')` trên một route, hoặc `select` quá rộng làm lọt `password_hash`/`google_sub`. Giảm: test vai cho **cả 6** route, test khóa chính xác của hai kiểu trả về.
- **Tự khóa chính mình.** Nếu sau này cho phép sửa tài khoản `BOSS`, Boss có thể tự khóa hoặc tự xóa và không ai vào được hệ thống (DEP-08: Boss chỉ sinh ra từ seed). Phiên bản này chặn cứng: `BOSS` chỉ xem.
- **Hai đường cho cùng một việc.** Khóa/mở quản lý có ở cả `/ql/nhan-su` (AUTH-08) và trang mới. Luật phải là **một** (plan: dùng đúng luật AUTH-08, giữ `manager_id`); nếu không, hai trang sẽ cho hai kết quả khác nhau và test của `/ql/nhan-su` sẽ đỏ.
- **Mật khẩu tạm.** Chỉ có trong phản hồi của lệnh tạo / đặt lại, không log, không lưu, không đưa vào `audit_logs`, mất khi rời trang (như `/ql/nhan-su`). Một lần lộ ra log là một lần phải đổi mật khẩu người dùng.
- **Test menu/route cũ đỏ.** Các tệp FE đã nêu ở §4 chắc chắn đỏ; grep trước lần chạy đầu.
- **Hiệu năng.** `contains` trên `full_name` + các subquery quan hệ ở chi tiết; dev DB ~0,8 s/query. Giữ `limit` mặc định 20; chỉ nghĩ tới index khi thực sự chậm.
- **Chuỗi phụ thuộc dài.** 7 điểm dừng, FE phụ thuộc BE đã commit. Nếu chủ dự án muốn nhỏ hơn: làm CP-1 → CP-2 → CP-5 (chỉ đọc, dùng được ngay) rồi mới tới các hành động.
