# PLAN · Tra cứu tài khoản đăng nhập trong app nhân sự (BE-AD-01.., FE-AD-01.., QA-AD-01..)

Yêu cầu của chủ dự án 30/11/2026: *"chỗ trang quản lý boss và quản lý tui muốn thêm 1 tiện ích là xem được tài khoản login sdt, email, thông tin tài khoản đó"*.
Spec **chưa có luật nào** cho tiện ích này → mọi lựa chọn nghiệp vụ nằm ở §5 (câu hỏi bỏ ngỏ), không tự quyết.

## 1. Mục tiêu và phạm vi

**Trong phạm vi (bản nhỏ nhất đủ dùng):** một trang trong app nhân sự `/ql`, **chỉ đọc**, tra cứu tài khoản đăng nhập theo SĐT / email / tên, hiện thông tin tài khoản (vai, SĐT đăng nhập, email, trạng thái, cách đăng nhập, mốc thời gian) kèm một dòng liên kết tới hợp đồng / lịch hẹn của người đó. Boss và quản lý đều vào được, nhưng **thấy khác nhau theo phạm vi tòa** (SCOPE-02/SCOPE-05).

**Ngoài phạm vi (cố ý không làm, chờ chủ dự án nếu muốn):** mọi hành động trên tài khoản — khóa/mở khóa, đặt lại mật khẩu, sửa email/tên, xóa, bỏ liên kết Google, gộp tài khoản (OQ-6). Không trang chi tiết riêng (`/ql/.../:id`): một endpoint danh sách trả đủ dữ liệu, thẻ mở rộng ngay trên trang như `/ql/xe`. Không xem ảnh CCCD (đã có luồng riêng có audit ở `/ql/hop-dong/:id`, AUD-01 `occupant.view_id`). Không xuất Excel/CSV.

**Không có migration.** Mọi cột cần đọc đã có trong `users` (`phone`, `email`, `email_verified_at`, `is_active`, `password_hash`, `google_sub`, `google_email`, `locale`, `created_at`, `last_login_at`, `contact_phone`, `zalo_url`, `facebook_url`) và quan hệ `contracts.tenant_id`, `viewings.user_id` đã có index (`@@index([userId, createdAt])`). Không thêm/bớt cột, không sửa `constraints.sql` → số kịch bản của `node prisma/check-constraints.mjs . prisma` **phải không đổi** (lần gần nhất 107/107, 22/11/2026). Tìm theo `contains` trên `full_name` là scan bảng `users` — quy mô vài trăm dòng, không cần index mới (`[ASSUMPTION] A-AD-1`).

## 2. Kiến trúc

```
FE  /ql/tra-cuu-tai-khoan  (StaffLayout → nhóm menu, OQ-5)
      AccountLookupPage.tsx  ──  khuôn của VehiclesPage (ô tìm + bộ lọc + danh sách thẻ + phân trang)
        │  useQuery(['accounts','lookup', authScopeKey(user), q, role, state, buildingId, page])
        ▼
     features/accounts/api.ts  listAccounts()  →  GET /api/v1/accounts?q&role&state&buildingId&page&limit
        │
BE   modules/auth/accounts.controller.ts   @Roles('BOSS','MANAGER')   (nằm trong AuthModule, không sửa AppModule)
        │
     modules/auth/accounts.service.ts
        │  1. where theo vai của người gọi  (BOSS: OQ-1a..c ; MANAGER: tenant/guest trong tòa mình, OQ-1)
        │  2. where theo q / role / state / buildingId  (khuôn ContractsService.list: trim + escape \ % _)
        │  3. findMany + count  →  paginated(...)  (common/pagination.ts)
        ▼
     prisma: users  ←  contracts(tenant_id, building_id)  ←  viewings(user_id → room.building_id)
```

Luồng dữ liệu không chạm tiền, không ghi gì (trừ audit nếu OQ-4 = b).

### 2.1 Tệp

| Tệp | Việc |
|---|---|
| `Source/backend/src/modules/auth/dto/accounts.dto.ts` (mới) | `AccountsQueryDto` (§2.3) |
| `Source/backend/src/modules/auth/accounts.service.ts` (mới) | `list(actor, query)`, `AccountView`; dùng `allowedBuildingIds` đã nạp sẵn trong `actor.buildingIds` (SCOPE-02) |
| `Source/backend/src/modules/auth/accounts.controller.ts` (mới) | 1 route `GET /accounts` |
| `Source/backend/src/modules/auth/auth.module.ts` | thêm `AccountsController`, `AccountsService` (không tạo module mới → không đụng test danh sách module của `prisma.service.spec.ts`, bài học BE-P2-10) |
| `Source/backend/src/modules/auth/accounts.service.spec.ts` (mới) | test §6 (fake Prisma như `managers.service.spec.ts`) |
| `Source/backend/src/modules/auth/accounts.http.spec.ts` (mới) | vai + "không lộ cột nào khác", khuôn `managers.http.spec.ts` (nhớ cho token MANAGER một `building.findMany`, bài học BE-P4-14b) |
| `Source/frontend/src/features/accounts/api.ts` (mới) | `AccountView`, `listAccounts(query)` |
| `Source/frontend/src/features/accounts/AccountCard.tsx` (mới) | một thẻ `ElevatedCard` hiện các trường §2.4 |
| `Source/frontend/src/pages/staff/AccountLookupPage.tsx` (mới) | trang, khuôn `VehiclesPage.tsx` |
| `Source/frontend/src/app/routes.tsx` | thêm route con của `/ql` (Boss-only hay cả quản lý tùy OQ-1) |
| `Source/frontend/src/layouts/StaffLayout.tsx` | một mục menu (OQ-5) |
| `Source/frontend/src/shared/i18n/staff.ts` | các khóa chữ mới (§4) |
| `Source/frontend/tests/ad/account-lookup.test.mjs` (mới) | test §6 |
| `docs/spec/*` | §3 (chỉ làm ở CP-1, sau khi có câu trả lời) |

Dùng lại, không viết mới: `pageParams`/`paginated`, `scopeWhere`/`allowedBuildingIds`, `isUnusablePasswordHash` (`common/crypto/password.ts`), `anonymisedPhone`/`RESERVED_PHONE_PREFIX` (`common/deleted-account.ts`), kit `ElevatedCard`, `TextField`, `SelectField`, `RoomsButton`, `SectionHeading`, `Spinner`, `FormError`, `StatusBadge`, `authScopeKey`, `useStaffText`.

### 2.2 Route

| Method | Path | Vai | Query → kết quả | Lỗi |
|---|---|---|---|---|
| GET | `/accounts` | `BOSS`, `MANAGER` (OQ-1) | `AccountsQueryDto` → `Paginated<AccountView>` | `VALIDATION_FAILED` (query sai dạng), `OUT_OF_SCOPE` (`buildingId` ngoài phạm vi quản lý — như `ContractsService.list`), `UNAUTHENTICATED`, `FORBIDDEN` (vai TENANT/GUEST) |

Không thêm mã lỗi mới → **không sửa** `src/app.setup.spec.ts` (bài học BE-P2-02). Header `Cache-Control: no-store` như mọi route nhân sự riêng tư (bài học BE-P5-04).

### 2.3 DTO (chỉ chữ ký)

```ts
// accounts.dto.ts
export class AccountsQueryDto extends PaginationQuery {
  q?: string;                 // ≤ 100 ký tự, chặn NUL (bài học BE-P3-10); khớp SĐT / email / tên
  role?: 'GUEST' | 'TENANT' | 'MANAGER' | 'BOSS';
  state?: 'ACTIVE' | 'LOCKED' | 'ALL';            // mặc định 'ALL' (OQ-3)
  buildingId?: number;        // 1..2147483647
  sort?: '-createdAt' | 'createdAt' | 'fullName' | '-fullName';
}
```

### 2.4 `AccountView` (chữ ký; danh sách trường cuối cùng do OQ-2 quyết)

```ts
export interface AccountView {
  id: number;
  role: Role;
  fullName: string;
  phone: string;              // SĐT đăng nhập
  email: string | null;
  emailVerified: boolean;     // email_verified_at !== null (AUTH-12)
  isActive: boolean;          // false = đã khóa
  isDeleted: boolean;         // AUTH-22: password_hash là dấu "đã xóa" (OQ-3)
  loginMethod: 'PASSWORD' | 'GOOGLE_ONLY' | 'PENDING_TENANT' | 'DELETED'; // suy từ password_hash, không trả hash
  googleLinked: boolean;
  googleEmail: string | null; // AUTH-20, chỉ đọc
  locale: string;
  createdAt: string;          // ISO
  lastLoginAt: string | null; // ISO
  contactPhone: string | null; zaloUrl: string | null; facebookUrl: string | null; // chỉ có nghĩa với nhân sự (AUTH-09)
  buildings: { id: number; code: string; name: string }[];      // MANAGER: tòa phụ trách
  contracts: { id: number; code: string; status: ContractStatus; buildingName: string; roomCode: string }[]; // TENANT, trong phạm vi người gọi
  viewingCount: number;       // GUEST: số lịch hẹn trong phạm vi người gọi
}
```

**Không bao giờ trả:** `password_hash` (chỉ suy ra `loginMethod`/`hasPassword`), `google_sub` (AUTH-20), mật khẩu tạm, token, số CCCD / ảnh CCCD (CON, luồng riêng có audit), `sessions`.

### 2.5 Luật phạm vi (dự kiến, chốt theo OQ-1)

- **BOSS**: `where` rỗng (thấy mọi tài khoản) — kể cả MANAGER và chính Boss, tùy OQ-1.
- **MANAGER** (`actor.buildingIds = [..]`, chỉ tòa đang hoạt động, SCOPE-02):
  ```
  OR: [ { contracts: { some: { buildingId: { in: ids } } } },              // người thuê của tòa mình
        { viewingsOwned: { some: { room: { buildingId: { in: ids } } } } } ]  // khách đã đặt lịch ở tòa mình
  AND: { role: { in: ['GUEST','TENANT'] } }                                // không thấy nhân sự khác (OQ-1)
  ```
  `buildingIds = []` (chưa được giao tòa) → trả danh sách rỗng, **không** 403.
- `contracts` và `viewingCount` trong kết quả cũng lọc theo cùng `ids` → quản lý không thấy hợp đồng tòa khác của cùng một người (SCOPE-02).
- TENANT/GUEST gọi route → `FORBIDDEN` (guard `@Roles`, SCOPE-01).

## 3. Sửa spec (làm ở BE-AD-01, trước khi viết code)

Chờ OQ-7 chọn chỗ đặt luật. Phương án đề xuất: thêm mục **"Tra cứu tài khoản"** với họ ID mới `ACC-01..ACC-06` vào `docs/spec/10-auth.md` (cùng module `auth`, cùng bảng `users`), không tạo file spec mới.

| Tệp | Thêm / sửa |
|---|---|
| `docs/spec/00-overview.md` | một hàng quyết định mới (số tiếp theo sau D-51, grep trước khi đặt số — bài học 27/11/2026) mô tả tiện ích tra cứu tài khoản chỉ đọc, và `[ASSUMPTION]` mới (A-AD-1 không index mới; các giả định khác sinh ra từ câu trả lời OQ) |
| `docs/spec/10-auth.md` | **ACC-01** ai xem được gì (OQ-1) · **ACC-02** các trường được hiện và các trường tuyệt đối không hiện (OQ-2) · **ACC-03** tìm kiếm và bộ lọc, tài khoản đã xóa (OQ-3) · **ACC-04** audit (OQ-4) · **ACC-05** chỉ đọc, mọi hành động nằm ngoài (OQ-6) · **ACC-06** route + Acceptance; thêm hàng `GET /accounts` vào bảng API; thêm 3–4 dòng Acceptance của §6 |
| `docs/spec/20-reports-audit-settings.md` | chỉ khi OQ-4 = b: thêm `user.view_account` vào AUD-01 |
| `docs/spec/30-frontend.md` | một hàng cho route mới (tên trang, bộ lọc, ai thấy) + ID `ACC-*`, `LOC-01` |
| `docs/spec/02-database.md` | một câu: `users` được đọc chỉ-đọc bởi tra cứu tài khoản; **không thay đổi schema** |

## 4. Frontend

Chỉ kit `src/components/`, không thư viện mới, khuôn `VehiclesPage.tsx` (ô tìm + `SelectField` + danh sách `ElevatedCard` + phân trang) nên không có CSS mới ngoài việc dùng lại `features/contracts/contracts.css` hoặc `features/managers/managers.css`.

**i18n — lưu ý sửa đề bài:** app nhân sự **có tiếng Anh** (LOC-01 trong `docs/spec/01-architecture.md` dòng 54 và UI-01: public, auth, guest, tenant **và staff**). Chữ mới phải thêm cặp khóa vào từ điển `src/shared/i18n/staff.ts` (khóa = chuỗi tiếng Việt, giá trị = tiếng Anh) và gọi qua `useStaffText()`; không chữ cứng (UI-12). Dự kiến ~22 khóa: "Tra cứu tài khoản" / *Account lookup*, "Số điện thoại, email hoặc tên" / *Phone number, email or name*, "Vai tài khoản" / *Account role*, "Trạng thái tài khoản" / *Account status*, "Đang hoạt động" + "Đã khóa" (đã có), "Tài khoản đã xóa" / *Deleted account*, "Cách đăng nhập" / *Sign-in method*, "Mật khẩu" / *Password*, "Google" , "Chờ ký hợp đồng" / *Awaiting signing*, "Email đã xác minh" / *Email verified*, "Email chưa xác minh" / *Email not verified*, "Chưa có email" (đã có), "Ngày tạo" / *Created*, "Đăng nhập lần cuối" / *Last sign-in*, "Chưa đăng nhập lần nào" / *Never signed in*, "Ngôn ngữ" / *Language*, "Liên hệ công khai" / *Public contact*, "Không tìm thấy tài khoản phù hợp." / *No matching accounts.*, "Đang tra cứu tài khoản" / *Looking up accounts*, "Phân trang tài khoản" / *Account pages*, "Tòa phụ trách" / *Assigned buildings*, "lịch hẹn" / *viewings*. Dùng lại khóa đã có khi trùng chữ (grep trước).

Hiển thị: SĐT và email để nguyên (`UI-01`), ngày qua formatter chung `dd/mm/yyyy` (`LOC-05`), trạng thái bằng `StatusBadge` + nhãn từ từ điển. Không tính toán nghiệp vụ ở FE (`UI-06`).

**Test cũ sẽ đỏ khi thêm menu/route** (bài học FE-P3-01, FE-EX-03): grep `Tra cứu xe`, `/ql/xe`, `nhan-su` trong `Source/frontend/tests/` — hiện có `p2/cp2-staff-layout.test.mjs`, `auth-guards.test.mjs`, `p3/fe01-skeleton.test.mjs`, `p3/fe08-vehicles-dashboard.test.mjs`; cập nhật mảng menu kỳ vọng và stub trang mới trong cùng thay đổi.

## 5. Câu hỏi bỏ ngỏ (spec im lặng ⇒ chủ dự án quyết; không code trước khi có câu trả lời)

- **OQ-1 · Quản lý thấy tài khoản nào, Boss thấy tài khoản nào?**
  (a) **Đề xuất:** quản lý thấy **người thuê có hợp đồng ở tòa mình** + **khách đã đặt lịch xem ở tòa mình**, không thấy nhân sự nào; Boss thấy **mọi** tài khoản kể cả quản lý và Boss. Đúng SCOPE-02/SCOPE-05, không thêm khái niệm mới.
  (b) quản lý chỉ thấy **người thuê** của tòa mình (khách đặt lịch đã có ở `/ql/lich-hen`); Boss thấy mọi tài khoản.
  (c) chỉ Boss vào được trang (quản lý không có menu, route Boss-only như `/ql/nhan-su`) — nhỏ nhất, nhưng trái câu "trang quản lý boss **và quản lý**".
  **Chặn: CP-1, CP-2, CP-3.**
- **OQ-2 · Trường nào được hiện?** Đề xuất (a): vai, họ tên, **SĐT đăng nhập**, email + đã/chưa xác minh, trạng thái (hoạt động / đã khóa / đã xóa), **cách đăng nhập** (mật khẩu / Google + Gmail đã liên kết / chờ ký hợp đồng), ngôn ngữ, ngày tạo, đăng nhập lần cuối, liên hệ công khai (chỉ nhân sự), tòa phụ trách (quản lý), hợp đồng/số lịch hẹn trong phạm vi. (b) gọn hơn: chỉ vai, tên, SĐT, email, trạng thái, đăng nhập lần cuối. (c) (a) + `must_change_password` và số phiên đang mở (hữu ích khi hỗ trợ, nhưng là chi tiết an ninh).
  Trong cả ba: **không bao giờ** hiện `password_hash`, `google_sub`, số/ảnh CCCD (đã có luồng riêng có audit), token. **Chặn: CP-2.**
- **OQ-3 · Tìm kiếm, bộ lọc, tài khoản đã xóa.** (a) **Đề xuất:** một ô tìm khớp SĐT **hoặc** email **hoặc** tên (`contains`, không phân biệt hoa thường như `/ql/hop-dong`), bộ lọc vai + trạng thái + tòa; tài khoản đã xóa (AUTH-22, SĐT `00…`) **mặc định ẩn**, chỉ hiện khi chọn trạng thái "Đã xóa" và vẫn ẩn danh (không còn email/tên thật trong DB). (b) tìm **chính xác** theo SĐT/email thôi, không tìm theo tên (ít rủi ro "lướt" danh sách người thuê, nhưng khó dùng). (c) như (a) nhưng tài khoản đã xóa không bao giờ hiện. **Chặn: CP-2, CP-3.**
- **OQ-4 · Xem tài khoản có ghi `audit_logs` không?** (a) **Đề xuất: không** — AUD-01 chỉ ghi thao tác thay đổi và hai lần xem đặc biệt (CCCD, bản scan hợp đồng); tra cứu SĐT/email là việc thường ngày, ghi log mỗi lần tìm sẽ phình bảng. (b) ghi `user.view_account` cho mỗi tài khoản được mở xem chi tiết (thêm 1 dòng AUD-01, 1 hàng spec; log to hơn). (c) chỉ ghi khi **quản lý** (không phải Boss) xem. **Chặn: CP-1, CP-2.**
- **OQ-5 · Route và chỗ trong menu.** (a) **Đề xuất:** `/ql/tra-cuu-tai-khoan`, mục **"Tra cứu tài khoản"** trong nhóm **"Khách thuê"**, ngay dưới "Tra cứu xe" (cùng kiểu "tiện ích tra cứu"). (b) nhóm **"Quản trị"**, cạnh "Nhân sự" (nếu chủ dự án coi đây là việc quản trị; nhưng nhóm đó hiện toàn mục Boss-only). (c) đưa vào trang `/ql/nhan-su` thành tab thứ hai (không thêm route, nhưng `/ql/nhan-su` đang là Boss-only nên quản lý sẽ không vào được). **Chặn: CP-3.**
- **OQ-6 · Có cần hành động nào không, hay chỉ đọc?** (a) **Đề xuất: chỉ đọc** ở lần làm này (đúng câu "xem được"). (b) thêm **khóa / mở khóa** tài khoản khách-người thuê (hiện spec chỉ cho khóa quản lý, AUTH-08; AUTH-07 nói rõ khóa tài khoản khách **không** thuộc Phase Extra → cần quyết định nghiệp vụ mới + audit + thu hồi phiên). (c) thêm **đặt lại mật khẩu** (đã có sẵn đường qua hợp đồng `POST /contracts/:id/reset-password`, AUTH-07 — nên không làm lại ở đây). Mỗi hành động là một checkpoint riêng, không gộp vào CP-2/CP-3. **Chặn: phạm vi CP-2, CP-3.**
- **OQ-7 · Họ ID spec và file nào sửa.** (a) **Đề xuất:** `ACC-01..ACC-06` thêm vào `docs/spec/10-auth.md` + hàng route trong `30-frontend.md` + một D-mới trong `00-overview.md`. (b) file spec mới `docs/spec/22-accounts.md` (tách gọn, nhưng thêm một file cho 6 luật). (c) không ID mới, viết thành `AUTH-23` (ít ID hơn, nhưng khó tham chiếu trong tên test). **Chặn: CP-1.**

`[ASSUMPTION]` dùng trong plan (phải báo lại ở checkpoint): **A-AD-1** không thêm index cho tìm theo tên (quy mô nhỏ); route `/accounts` nằm trong `AuthModule`; `loginMethod` suy từ `password_hash` thay vì trả `hasPassword` thô; `buildingIds = []` trả danh sách rỗng chứ không 403.

## 6. Test (giá trị kỳ vọng lấy từ spec sẽ viết ở CP-1; tên test mang ID `ACC-*`)

**BE unit** `accounts.service.spec.ts` (fake Prisma, khuôn `managers.service.spec.ts`):

| ID | Ca | Kỳ vọng |
|---|---|---|
| ACC-01 | MANAGER có tòa 1; dữ liệu: tenant tòa 1, tenant tòa 2, guest có lịch hẹn tòa 1, guest không liên quan, manager khác, Boss | chỉ 2 dòng (tenant tòa 1, guest tòa 1); `findMany` được gọi với `where` chứa `buildingId: { in: [1] }` (khẳng định chính lời gọi, bài học BE-EX-08) |
| ACC-01 | MANAGER `buildingIds = []` | `data: []`, `meta.total = 0`, không 403 |
| ACC-01 | BOSS | thấy đủ 6 dòng (theo OQ-1a) |
| ACC-01 | MANAGER + `buildingId` của tòa khác | `OUT_OF_SCOPE` 403 |
| ACC-01 | TENANT / GUEST gọi service | `FORBIDDEN` 403 |
| ACC-02 | một dòng bất kỳ | khóa trả về **đúng** danh sách `AccountView` (test khóa chính xác, a→z); không có `passwordHash`, `googleSub` |
| ACC-02 | tài khoản Google (`GOOGLE_ONLY_PASSWORD_HASH`), tài khoản mật khẩu, tenant chờ ký (`PENDING_TENANT_PASSWORD_HASH`) | `loginMethod` = `GOOGLE_ONLY` / `PASSWORD` / `PENDING_TENANT` (3 ca) |
| ACC-02 | MANAGER xem một tenant có hợp đồng ở tòa 1 và tòa 2 | `contracts` chỉ chứa hợp đồng tòa 1 |
| ACC-03 | `q` = SĐT đủ 10 số / 4 số cuối / email / một phần tên (chữ thường, có dấu) | tìm ra đúng dòng (4 ca) |
| ACC-03 | `q` = `%` / `_` / `\` / chuỗi có NUL | không khớp bừa (escape), NUL → `VALIDATION_FAILED`, không 500 |
| ACC-03 | `q` có khoảng trắng hai đầu | trim trước khi tìm (AUTH-01) |
| ACC-03 | tài khoản đã xóa (AUTH-22, SĐT `0000000037`) | mặc định không xuất hiện; chỉ hiện khi `state` = "đã xóa", và không có email/Gmail (theo OQ-3) |
| ACC-03 | `state=LOCKED`, `role=MANAGER`, `buildingId` | mỗi bộ lọc có trong `where` cùng lúc với phạm vi (bài học BE-P2-17) |
| ACC-03 | `page=2&limit=20`, `sort=fullName` | `skip/take` đúng `pageParams`, `meta` của `Paginated` không bị mất (bài học BE-P4-19) |
| ACC-04 | một lần tra cứu | số dòng `audit_logs` = 0 (nếu OQ-4 = a) hoặc đúng 1 dòng `user.view_account` (nếu = b) |

**BE HTTP** `accounts.http.spec.ts`: `GET /accounts` không token → 401; token TENANT → 403; token MANAGER → 200 (fake Prisma phải có `building.findMany` cho guard, bài học BE-P4-14b); body không chứa `passwordHash`/`googleSub` (so khớp khóa thật, không chỉ `select`); `Cache-Control: no-store`; `?limit=1000` → `VALIDATION_FAILED`; `Accept-Language: en` không đổi `code` (LOC-02).

**FE** `tests/ad/account-lookup.test.mjs`: menu nhân sự có mục mới đúng nhóm, với MANAGER và với BOSS theo OQ-1; route render trang; nhập SĐT rồi submit → gọi `GET /accounts?q=…` **một lần** với đúng query; đổi bộ lọc → `page` về 1; danh sách rỗng → "Không tìm thấy tài khoản phù hợp."; một thẻ hiện SĐT, email, nhãn trạng thái và cách đăng nhập; đổi tài khoản/vai → query key đổi (`authScopeKey`); parity vi/en cho các khóa mới. Cập nhật 4 tệp test menu đã nêu ở §4.

**Kịch bản kiểm tay (QA-AD-02)**, vi + en, 360 px + desktop: (1) Boss tìm theo SĐT của một tenant seed → thấy đúng tài khoản, email, ngày tạo, đăng nhập lần cuối; (2) Boss tìm theo email và theo một phần tên → ra đúng; (3) đăng nhập **quản lý** tòa A: tìm SĐT tenant tòa B → không có kết quả; tìm tenant tòa A → có; (4) quản lý tìm SĐT của Boss / của quản lý khác → không có kết quả (OQ-1a); (5) tài khoản Google thật → cột cách đăng nhập hiện "Google" + Gmail, không hiện gì liên quan mật khẩu; (6) tài khoản đã xóa (AUTH-22) → theo OQ-3; (7) bộ lọc "Đã khóa" với một quản lý đã khóa (chỉ Boss); (8) đổi sang English → mọi nhãn tiếng Anh; (9) mở DevTools xem phản hồi `GET /accounts`: không có `passwordHash`, `googleSub`, CCCD.

## 7. Việc và điểm dừng (ID giữ nguyên khi làm)

| CP | Việc | Gồm | Done when |
|---|---|---|---|
| **CP-1** | **BE-AD-01** sửa spec theo §3 (chưa code) | `10-auth.md` (ACC-01..06 + hàng API + Acceptance), `00-overview.md` (D mới + A-AD-1), `30-frontend.md`, `02-database.md`, (và `20-...md` nếu OQ-4 = b) | ⏸ **cần câu trả lời OQ-1..OQ-7**; `git diff --stat` chỉ gồm `docs/`; số D-/A- mới không trùng (grep `docs/spec`) |
| **CP-2** | **BE-AD-02** `AccountsQueryDto` + `AccountsService.list` + `AccountsController` + đăng ký trong `AuthModule`; **BE-AD-03** `accounts.service.spec.ts`; **BE-AD-04** `accounts.http.spec.ts` | 4 tệp mới + `auth.module.ts` | ⏸ `npm run lint`, `npm run test`, `npm run build` trong `Source/backend` xanh (báo số thật); `node prisma/check-constraints.mjs . prisma` **giữ nguyên số**; khẳng định "không migration"; mọi hàng §6 BE xanh |
| **CP-3** | **FE-AD-01** `features/accounts/api.ts` + `AccountCard`; **FE-AD-02** `AccountLookupPage` + route + mục menu + sửa 4 test menu cũ; **FE-AD-03** khóa i18n vi/en | 5 tệp mới + `routes.tsx`, `StaffLayout.tsx`, `shared/i18n/staff.ts` + 4 test cũ | ⏸ `npm run lint`, `npm run build`, `npm run test:components` trong `Source/frontend` xanh (chạy lại một lần nếu gặp lỗi timing đã biết của suite, bài học 13/11/2026); mọi hàng §6 FE xanh |
| **CP-4** | **QA-AD-01** reviewer (Sonnet 5) trên thay đổi chưa commit — đây là phân quyền + dữ liệu cá nhân; **QA-AD-02** kiểm tay §6 | — | ⏸ báo cáo reviewer đầy đủ trong checkpoint, phát hiện chặn đã sửa hoặc nêu lý do không sửa; mỗi dòng kiểm tay có kết quả thật |

Mỗi ⏸ báo cáo theo "Change workflow" rule 4 (tệp đã sửa, kết quả lệnh thật, cách kiểm tay, `[ASSUMPTION]`, câu commit đề xuất kèm ID task + ID spec); thêm dòng vào `docs/LESSONS.md` nếu có lỗi phải làm lại; cập nhật `docs/change-account-directory/PROGRESS.md` trước mỗi báo cáo. Ước lượng: BE 4 tệp mới + 1 sửa, FE 5 tệp mới + 3 sửa + 4 test cũ, ~22 khóa i18n, **0 migration**.

## 8. Rủi ro

- **Lộ dữ liệu cá nhân.** Đây là một endpoint mới trả SĐT, email, Gmail của **người khác**. Rủi ro chính: `where` phạm vi bị thiếu ở một nhánh (quản lý chưa có tòa, `buildingId` lọc không được AND với phạm vi — đúng lỗi đã xảy ra BE-P2-17). Giảm: test khẳng định chính lời gọi `findMany`, ca "manager không có tòa", ca "tenant hai tòa", reviewer ở CP-4.
- **Trường lọt ra ngoài.** Trả thẳng dòng Prisma sẽ lọt `passwordHash`/`googleSub`. Bắt buộc: `select` tường minh + một test so khớp **đúng** danh sách khóa (như `ME_KEYS`).
- **Dò tài khoản bằng tìm kiếm.** Tìm theo tên cho phép lướt danh sách; nếu chủ dự án lo, chọn OQ-3b (chỉ tìm chính xác SĐT/email).
- **Test menu/route cũ đỏ.** 4 tệp FE đã nêu chắc chắn đỏ; grep trước lần chạy đầu (bài học FE-P3-01, FE-EX-03, FE-LP-01).
- **Hiệu năng.** `contains` trên `full_name` + hai subquery quan hệ; dev DB chậm (~0,8 s/query). Nếu danh sách chậm, giới hạn `limit` (mặc định 20) trước khi nghĩ tới index.
- **Trượt phạm vi sang hành động.** Nếu chủ dự án chọn OQ-6b/c thì đó là luật nghiệp vụ mới (khóa tài khoản khách hiện **không** thuộc spec, AUTH-07) → phải sửa spec và làm ở checkpoint riêng, không nhét vào CP-2/CP-3.
