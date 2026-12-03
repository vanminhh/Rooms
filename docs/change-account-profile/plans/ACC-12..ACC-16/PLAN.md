# PLAN · Tòa/phòng và thông tin cá nhân trong trang Tài khoản của Boss (ACC-12..ACC-16)

Yêu cầu chủ dự án: trên `/ql/tai-khoan-nguoi-dung` (1) tài khoản quản lý thiếu **tòa phụ trách** trong danh sách, và Boss muốn **sửa tòa phụ trách ngay ở đây**; (2) tài khoản cần lưu **giới tính, ngày sinh** và **tòa (quản lý) / tòa + phòng hiện tại (người thuê)**.

Nền đã có (đã kiểm): `GET /accounts` chỉ trả `{ id, phone, email, emailVerified, fullName }` (ACC-02); `GET /accounts/:id` **đã** trả `buildings` (managedBuildings) và `contracts` (code, status, buildingName, roomCode); `PATCH /accounts/:id` sửa fullName/phone/email/isActive + audit `user.update`; gán quản lý cho tòa hiện chỉ làm ở `PATCH /buildings/:id` (`assertAssignableManager`: BLD-03 tối đa 2 tòa, audit `building.manager_change`, `lockViewingMapping`); `users` **chưa có** `gender`, `date_of_birth`; `occupants.date_of_birth` đã có (người ký khai lúc tạo hợp đồng, CON-23).

## 1. Mục tiêu và phạm vi

**Trong phạm vi**

| ID spec mới | Việc |
|---|---|
| **ACC-12** | Danh sách `/accounts` thêm cột **"Tòa / Phòng"** (+ bộ lọc theo tòa). Giá trị **suy ra**, không lưu trong `users` |
| **ACC-13** | Ở chi tiết một tài khoản `MANAGER`, Boss **sửa được tòa phụ trách**, dùng đúng luật BLD-01/03/06 có sẵn (không viết lại logic, không endpoint mới) |
| **ACC-14** | `users.gender` (nullable) và `users.date_of_birth` (date, nullable) — schema + constraints + scenario của `check-constraints.mjs` |
| **ACC-15** | Boss xem và sửa giới tính / ngày sinh trong chi tiết + biểu mẫu sửa (ACC-04), audit trong `user.update` |
| **ACC-16** | Nguyên tắc: tòa/phòng của một tài khoản **luôn suy ra** từ `buildings.manager_id` và hợp đồng `HOLD`/`ACTIVE`; không có cột bản sao trong `users` |

**Ngoài phạm vi:** đổi vai; tạo tài khoản (ACC-08); CCCD; sửa giới tính/ngày sinh của `occupants` (bản sao lúc ký, CON-23 — không đổi theo `users`, đúng ACC-04); trang `/ql/nhan-su` (AUTH-08) giữ nguyên; tenant/guest tự sửa giới tính–ngày sinh ở `/thue/tai-khoan` (→ OQ-2); backfill dữ liệu cũ (→ OQ-4).

### Vì sao tòa/phòng là dữ liệu **suy ra**, không phải cột trong `users` (ACC-16)

- Đã có nguồn sự thật duy nhất: `buildings.manager_id` (D-18, BLD-03, tối đa 2 tòa) và `contracts` (tenant_id, building_id, room_id, status).
- Nếu copy vào `users`, mọi luồng đang có phải cập nhật thêm một chỗ, nếu quên là lệch: gán/gỡ quản lý (BLD-01/03), **khóa tòa đặt `manager_id = null`** (BLD-06), khóa/mở quản lý (AUTH-08 giữ `manager_id`), ký hợp đồng (CON-07), chuyển phòng, hết hạn / hủy HOLD (CON-12), người thuê **nhiều phòng** (D-01 cho phép), chuyển tòa (CHAT-56). Cột bản sao sẽ lệch ở lần đầu tiên bỏ sót, và không có migration nào sửa lại được lịch sử.
- `gender` và `date_of_birth` thì ngược lại: không suy ra được từ đâu (occupants chỉ có người đã ký) → đúng là cột mới trên `users`.

## 2. Kiến trúc

```
FE /ql/tai-khoan-nguoi-dung
   AccountsPage.tsx ── bảng: [☑] STT SĐT Email Đã xác minh Họ tên │ **Tòa / Phòng** │ Chi tiết
   │                   bộ lọc thêm 1 select "Tòa"  ───────────────► GET /accounts?buildingId=
   └ features/accounts/AccountDetail.tsx
        ├ dl chi tiết  + 2 dòng mới: Giới tính, Ngày sinh          ──► GET /accounts/:id
        ├ EditForm     + 2 ô mới: Giới tính (select), Ngày sinh    ──► PATCH /accounts/:id
        └ ManagedBuildings (mới, chỉ khi role = MANAGER)
             danh sách tòa đang phụ trách + nút "Bỏ gán"
             select "Thêm tòa" (tòa đang hoạt động, chưa đủ 2)     ──► PATCH /buildings/:id { managerId }
                                                                        (features/buildings/api.updateBuilding — ĐÃ CÓ)
BE modules/auth/accounts.service.ts
     list()   + managedBuildings/contracts trong cùng findMany → place  (ACC-12)
              + buildingId vào where cùng mảnh lọc cũ (bài học BE-P2-17)
     detail() + gender, dateOfBirth                                     (ACC-15)
     update() + gender, dateOfBirth vào data/before/after               (ACC-15)
   modules/buildings/* : KHÔNG SỬA — ACC-13 dùng lại PATCH /buildings/:id
   prisma/schema.prisma + constraints.sql + check-constraints.mjs       (ACC-14)
```

### 2.1 Tệp

| Tệp | Việc |
|---|---|
| `Source/backend/src/modules/auth/accounts.service.ts` | `ROW_SELECT`/`list` thêm quan hệ + `place`; `DETAIL_INCLUDE` không đổi; `toDetail` + 2 khóa; `update` + 2 trường |
| `Source/backend/src/modules/auth/dto/accounts.dto.ts` | `AccountsQueryDto.buildingId?`; `UpdateAccountDto.gender?`, `dateOfBirth?` |
| `Source/backend/src/modules/auth/accounts.service.spec.ts` | sửa 2 test khóa chính xác (`ROW_SELECT`, `DETAIL_KEYS`) + ca mới ACC-12 |
| `Source/backend/src/modules/auth/accounts.update.spec.ts` | ca mới ACC-15 |
| `Source/backend/src/modules/auth/accounts.http.spec.ts` | `?buildingId=` sai → `VALIDATION_FAILED`; body có khóa mới |
| `Source/backend/prisma/schema.prisma` | `enum Gender` + 2 cột trên `User` (sửa tay, **không** `prisma format` — bài học BE-GG-03) |
| `Source/backend/prisma/constraints.sql` + `migrations/<ts>_user_profile/migration.sql` | CHECK ngày sinh; DB-07 giữ mọi ràng buộc cũ |
| `Source/backend/prisma/check-constraints.mjs` | 2–3 scenario mới (số tổng sẽ tăng từ 132) |
| `Source/frontend/src/features/accounts/api.ts` | `AccountRow.place`, `AccountListQuery.buildingId`, `AccountDetail.gender/dateOfBirth`, body `updateAccount` |
| `Source/frontend/src/features/accounts/schemas.ts` | `accountEditSchema` + `gender`, `dateOfBirth` |
| `Source/frontend/src/features/accounts/AccountDetail.tsx` | 2 dòng chi tiết, 2 ô form, thành phần `ManagedBuildings` |
| `Source/frontend/src/pages/staff/AccountsPage.tsx` | cột mới + select "Tòa" |
| `Source/frontend/src/shared/i18n/staff.ts` | ~18 cặp vi→en mới (grep trước khi thêm) |
| `Source/frontend/tests/ad/accounts.test.mjs` | cột lệch 1, ca mới ACC-12/13/15 |
| `docs/spec/10-auth.md`, `00-overview.md`, `11-buildings-rooms.md`, `30-frontend.md`, `02-database.md`, `20-reports-audit-settings.md` | §3 |

**Dùng lại, không viết mới:** `assertAssignableManager`, `BuildingsService.update` (audit + lock + BLD-03/06), `listBuildings`/`updateBuilding` của `features/buildings/api`, `SelectField` (`features/buildings/fields`), `ConfirmDialog`, `TextField`, `useStaffText`, `pageParams/paginated`, `parseDateOnly` + helper ngày `Asia/Ho_Chi_Minh` của `common/dates`, mẫu "làm lần lượt rồi báo cái bị bỏ qua" của ACC-11.

### 2.2 Hợp đồng API

| Method | Path | Thay đổi | Lỗi |
|---|---|---|---|
| GET | `/accounts` | query **thêm** `buildingId?: number` (1..2147483647). Mỗi dòng **thêm đúng 1 khóa**: `place: string \| null` | `VALIDATION_FAILED` (buildingId sai dạng), `FORBIDDEN` |
| GET | `/accounts/:id` | **thêm** `gender: 'MALE' \| 'FEMALE' \| 'OTHER' \| null`, `dateOfBirth: string \| null` (`YYYY-MM-DD`) | như cũ |
| PATCH | `/accounts/:id` | body **thêm** `gender?: 'MALE' \| 'FEMALE' \| 'OTHER' \| null`, `dateOfBirth?: string \| null` (`YYYY-MM-DD`) | `VALIDATION_FAILED` (`fields.dateOfBirth` khi sai dạng / tương lai / trước 1900-01-01; `fields.gender` khi ngoài danh sách), còn lại như cũ |
| PATCH | `/buildings/:id` | **không đổi**, FE gọi lại cho ACC-13: `{ managerId: <userId> \| null }` | `VALIDATION_FAILED` `fields.managerId` (không phải quản lý đang hoạt động), `MANAGER_MAX_2_BUILDINGS` 409 (BLD-03), `CONFLICT_STATE` (tòa đã khóa, BLD-06), `FORBIDDEN` |

**Không có mã lỗi mới** → `src/app.setup.spec.ts` không đổi (bài học BE-P2-02).

```ts
// accounts.service.ts – chữ ký, không thân hàm
export interface AccountRow { id: number; phone: string; email: string | null; emailVerified: boolean; fullName: string;
  /** ACC-12: suy ra. MANAGER: 'A1, A2' (mã tòa). TENANT: 'A1 · 101' mỗi hợp đồng HOLD/ACTIVE, nối ', '. Khác: null */
  place: string | null }
export interface AccountDetailView extends AccountRow { /* … như cũ … */
  gender: Gender | null; dateOfBirth: string | null }   // 'YYYY-MM-DD', date-only, Asia/Ho_Chi_Minh

const ROW_SELECT = { id: true, phone: true, email: true, emailVerifiedAt: true, fullName: true, role: true,
  managedBuildings: { select: { code: true }, orderBy: { code: 'asc' } },
  contracts: { where: { status: { in: ['HOLD', 'ACTIVE'] } },
    select: { building: { select: { code: true } }, room: { select: { code: true } } }, orderBy: { id: 'desc' } },
} satisfies Prisma.UserSelect;                 // `role` chỉ dùng để dựng `place`, không trả ra ngoài

// where của ACC-12 (cùng mảnh lọc cũ, bài học BE-P2-17)
// buildingId → { OR: [ { managedBuildings: { some: { id } } },
//                      { contracts: { some: { buildingId: id, status: { in: ['HOLD','ACTIVE'] } } } } ] }
```

```prisma
// schema.prisma (ACC-14) – sửa tay, kiểm bằng `prisma validate`
enum Gender { MALE FEMALE OTHER }            // @@map? không cần: enum Postgres tên "Gender" như các enum khác
model User {
  gender      Gender?   // ACC-14, null = chưa khai
  dateOfBirth DateTime? @map("date_of_birth") @db.Date   // ACC-14, CHECK users_dob_range
}
```

```sql
-- constraints.sql (DB-07): lưới an toàn, BE vẫn kiểm trước theo ngày Asia/Ho_Chi_Minh
ALTER TABLE users ADD CONSTRAINT users_dob_range
  CHECK (date_of_birth IS NULL OR (date_of_birth >= DATE '1900-01-01' AND date_of_birth <= CURRENT_DATE + 1));
```
`CURRENT_DATE + 1` vì `CURRENT_DATE` của Postgres tính theo UTC, lệch tối đa 1 ngày với `Asia/Ho_Chi_Minh`; chặn "ngày sinh tương lai" chính xác là việc của BE (G-01, DB-05).

### 2.3 ACC-13 — sửa tòa phụ trách mà không viết logic mới

FE, trong `AccountDetail` khi `role === 'MANAGER'` và `canEdit`:
- Hiện các tòa đang phụ trách (đã có `a.buildings`), mỗi tòa một nút **"Bỏ gán"** → `updateBuilding(b.id, { managerId: null })`.
- Select **"Thêm tòa phụ trách"**: `listBuildings({ limit: 100 })`, chỉ tòa `isActive` và chưa thuộc quản lý này → `updateBuilding(selected, { managerId: a.id })`.
- Mỗi lệnh có `ConfirmDialog` nêu rõ hệ quả (BLD-04/SCOPE-04: tòa không có quản lý dùng liên hệ Boss), rồi `invalidateQueries` cả `accountKeys.all` và `['buildings']`.
- Lỗi của BE hiện nguyên văn `error.message` (UI-05): quá 2 tòa (BLD-03), tòa đã khóa (BLD-06), quản lý đang bị khóa (`assertAssignableManager` đòi `isActive`).
- Mỗi tòa là **một** `PATCH` riêng, nguyên tử trong transaction của `BuildingsService.update`; không có lệnh "đổi cả danh sách" để không phải nhân bản luật BLD-03 ra một endpoint thứ hai. Đổi 2 tòa = 2 lệnh, cái nào lỗi thì báo cái đó (mẫu ACC-11).

**Hệ quả cần chủ dự án quyết:** `PATCH /buildings/:id { managerId }` hiện tại **ghi đè** quản lý cũ của tòa đó mà không cảnh báo → OQ-3.

## 3. Sửa spec (làm trong chính checkpoint tương ứng, trước khi code phần đó)

| Tệp | Thêm |
|---|---|
| `docs/spec/10-auth.md` | **ACC-12** cột "Tòa / Phòng" + bộ lọc tòa, định nghĩa suy ra · **ACC-13** sửa tòa phụ trách ở chi tiết, dùng `PATCH /buildings/:id`, luật BLD-01/03/06 không đổi · **ACC-14** hai cột mới, giá trị cho phép, nullable, kiểm tra · **ACC-15** ai đọc / ai sửa, audit `user.update` · **ACC-16** không copy tòa/phòng vào `users`; cập nhật 3 hàng bảng API và thêm 4 dòng Acceptance |
| `docs/spec/00-overview.md` | quyết định **D-54** (số kế tiếp sau D-53 — grep lại trước khi đặt): tài khoản lưu giới tính + ngày sinh, tòa/phòng suy ra, Boss sửa tòa phụ trách ở trang Tài khoản; thêm `A-40`.. cho các `[ASSUMPTION]` §4 còn lại |
| `docs/spec/11-buildings-rooms.md` | một câu ở BLD-03: việc gán cũng khởi động được từ `/ql/tai-khoan-nguoi-dung` (ACC-13), luật và audit **y nguyên** |
| `docs/spec/30-frontend.md` | sửa hàng `/ql/tai-khoan-nguoi-dung` (cột mới, bộ lọc tòa, khối "Tòa phụ trách" sửa được, 2 trường mới) |
| `docs/spec/02-database.md` | hàng "Planned changes": `users` + `gender`, `date_of_birth`, CHECK `users_dob_range`, **hỏi chủ dự án trước khi tạo và trước khi áp migration**; cập nhật số scenario sau khi chạy |
| `docs/spec/20-reports-audit-settings.md` | AUD-01: `user.update` có thể chứa `gender`, `dateOfBirth` (ngày sinh là dữ liệu cá nhân → bị che khi xóa tài khoản, A-33) |

## 4. Câu hỏi bỏ ngỏ (spec chưa trả lời — **không tự quyết**)

**Chủ dự án đã trả lời 03/12/2026:** OQ-1 (a) Nam / Nữ / Khác, để trống được · OQ-2 **(b)** Boss **và** chính chủ (`PATCH /auth/me`) sửa được giới tính + ngày sinh; "Boss sửa được hết" các trường của form tài khoản · OQ-3 (a) cảnh báo rồi chuyển · OQ-4 (a) không chép từ hợp đồng · OQ-5 ACC-12..ACC-16 + D-54 · OQ-6 (a) chỉ HOLD/ACTIVE, còn lại `—`. Hệ quả OQ-2 (b): CP-4 thêm AUTH-09 mở rộng, `ME_KEYS` và các trang "Tài khoản của tôi".

- **OQ-1 · Giá trị `gender`.** (a) `MALE` / `FEMALE` / `OTHER`, hiển thị "Nam / Nữ / Khác" · (b) chỉ `MALE` / `FEMALE` · (c) thêm `UNSPECIFIED` để phân biệt "không muốn nói" với "chưa khai" (null). **Đề xuất (a)**. Bắt buộc hay tùy chọn: plan giả định **tùy chọn (nullable) cho mọi vai**, vì mọi tài khoản đang có đều chưa có giá trị và AUTH-11/CON-07 không hỏi. **Chặn: CP-3.**
- **OQ-2 · Ngoài Boss, ai được sửa 2 trường này?** (a) chỉ Boss ở `/ql/tai-khoan-nguoi-dung` (ít code nhất, đúng ACC-04) · (b) thêm chính chủ qua `PATCH /auth/me` (`/ql/tai-khoan`, `/thue/tai-khoan`) — phải mở rộng AUTH-09 và test của nó · (c) thêm cả form đăng ký AUTH-11 / `hoan-tat-google` AUTH-18 (sửa luồng công khai, nhiều test đỏ). **Đề xuất (a)** cho vòng này. **Chặn: CP-3, CP-4.**
- **OQ-3 · Gán cho quản lý A một tòa đang do quản lý B phụ trách.** `PATCH /buildings/:id` hiện **chuyển luôn** (ghi `building.manager_change`). (a) FE cảnh báo trong `ConfirmDialog` "Tòa A1 đang do B phụ trách, tiếp tục sẽ chuyển sang người này" rồi vẫn cho làm (0 dòng BE) · (b) chặn ở trang: chỉ chọn được tòa đang **chưa có** quản lý, muốn chuyển thì gỡ ở tòa trước · (c) chặn ở BE bằng `CONFLICT_STATE` (đổi hành vi BLD-01/03 đang dùng ở `/ql/toa-nha/:id`, sẽ làm test cũ đỏ). **Đề xuất (a)**. **Chặn: CP-2.**
- **OQ-4 · Ngày sinh của người đã có hợp đồng.** `occupants.date_of_birth` của người ký đã có (CON-23). (a) không làm gì: hai chỗ độc lập, Boss tự nhập (ít code nhất) · (b) khi tạo hợp đồng (CON-07/CON-23) nếu `users.date_of_birth` còn null thì ghi theo ngày sinh người ký · (c) (b) + một script backfill một lần cho người thuê hiện có (cần duyệt riêng vì ghi vào DB). **Đề xuất (a) cho vòng này, (b) nếu chủ dự án muốn tự điền dần.** **Chặn: CP-3 (spec), CP-4.**
- **OQ-5 · Số ID.** Dùng **ACC-12..ACC-16** như tên thư mục plan và một quyết định mới **D-54** (grep lại `docs/spec` trước khi đặt — bài học 27/11/2026), hay gộp vào D-52? **Đề xuất: ACC-12..ACC-16 + D-54.** **Chặn: CP-1.**
- **OQ-6 · Cột "Tòa / Phòng" với người thuê nhiều phòng / đã trả phòng.** Plan lấy **chỉ** hợp đồng `HOLD`/`ACTIVE` (nhiều thì nối ', '), người đã trả phòng hiện `—`. (a) như plan · (b) hiện cả hợp đồng đã kết thúc gần nhất, ghi "(đã trả)" · (c) chỉ hợp đồng `ACTIVE`. **Đề xuất (a)**. **Chặn: CP-1.**

`[ASSUMPTION]` plan đang dùng (phải nhắc lại ở mỗi checkpoint và ghi vào `00-overview.md` nếu chủ dự án đồng ý): `place` là **một chuỗi** do BE dựng từ mã tòa/mã phòng (không có chữ tiếng Việt, không cần i18n, FE không tính nghiệp vụ — UI-06) · bộ lọc tòa khớp cả quản lý và người thuê của tòa đó · 2 cột mới **nullable cho mọi vai**, không backfill · `gender` là enum Postgres (không phải varchar + CHECK) · ngày sinh gửi/nhận dạng `YYYY-MM-DD`, so với ngày hôm nay theo `Asia/Ho_Chi_Minh`, chặn trước `1900-01-01` · ACC-13 không có endpoint mới: FE gọi `PATCH /buildings/:id` từng tòa · tòa đã khóa không xuất hiện trong select "Thêm tòa" (BLD-06).

## 5. Checkpoints

Thứ tự: hai việc **không cần migration** trước (Boss dùng được ngay), schema sau cùng (phải xin duyệt trước khi áp).

### CP-1 · Cột "Tòa / Phòng" + bộ lọc tòa (ACC-12, ACC-16)
**Việc:** `BE-ACC-12` (spec ACC-12/ACC-16 + D-54, `ROW_SELECT`, `place`, `buildingId`, test) · `FE-ACC-12` (cột mới ở cuối trước nút "Chi tiết", select "Tòa", i18n, test).
**Tệp:** `docs/spec/10-auth.md`, `00-overview.md`, `30-frontend.md`; `accounts.service.ts`, `dto/accounts.dto.ts`, `accounts.service.spec.ts`, `accounts.http.spec.ts`; `features/accounts/api.ts`, `pages/staff/AccountsPage.tsx`, `shared/i18n/staff.ts`, `tests/ad/accounts.test.mjs`.
**Done when:** `cd Source/backend && npm run lint && npm run test` xanh (số thật; `accounts.service.spec.ts` có ca ACC-12 mới và 2 test khóa chính xác đã cập nhật) · `npx tsc --noEmit -p tsconfig.build.json` sạch (**không** `npm run build`: `deleteOutDir` xóa `dist` của `start:dev` — bài học ACC-11) · `cd Source/frontend && npm run lint && npm run build && npm run test:components` xanh · `node prisma/check-constraints.mjs . prisma` **giữ nguyên 132/132** (khẳng định "không migration").
**Kịch bản test**

| ID | Ca | Kỳ vọng |
|---|---|---|
| ACC-12 | quản lý phụ trách 2 tòa `A1`,`B2` | `place = 'A1, B2'` (theo mã, tăng dần) |
| ACC-12 | người thuê 1 hợp đồng ACTIVE (A1/101) | `place = 'A1 · 101'` |
| ACC-12 | người thuê 2 hợp đồng HOLD + ACTIVE (D-01) | cả hai, nối `', '` |
| ACC-12/OQ-6 | người thuê chỉ còn hợp đồng `ENDED`/`CANCELLED` | `place = null` → bảng hiện `—` |
| ACC-12 | khách, Boss, quản lý chưa có tòa, tài khoản đã xóa | `place = null` |
| ACC-12 | khóa trả về của một dòng | **đúng** `{ id, phone, email, emailVerified, fullName, place }` — không `role`, không `managedBuildings`, không `contracts` |
| ACC-12 | `?buildingId=1` | `where` chứa **cả** mảnh lọc cũ (`q`, `role`, `state`) **và** `OR` tòa (bài học BE-P2-17); trả cả quản lý của tòa 1 và người thuê HOLD/ACTIVE ở tòa 1 |
| ACC-12 | `?buildingId=abc`, `=0`, `=2147483648` | `VALIDATION_FAILED` 400, không 500 (bài học BE-P2-17) |
| ACC-02 | `page=2&limit=2` cùng `buildingId` | `meta { page, limit, total }` còn nguyên (bài học BE-P4-19) |
| ACC-01 | MANAGER gọi `GET /accounts?buildingId=<tòa của mình>` | `FORBIDDEN` 403 (fake Prisma phải có `building.findMany` cho guard — bài học BE-P4-14b) |
| ACC-10 | một lần `list` | `audit.log` không được gọi |
| FE ACC-12 | bảng ở trang 2 | cột thứ 7 là "Tòa / Phòng", STT vẫn đúng, cột checkbox không lệch |
| FE ACC-12 | chọn tòa trong select rồi "Tìm" | gọi `GET /accounts` **một lần** với `buildingId=<id>&page=1`; đổi bộ lọc xóa các dòng đã tick (ACC-11) |
| LOC-01 | đổi sang English | tiêu đề cột và nhãn select có cặp vi→en |

**Chủ dự án kiểm tay:** đăng nhập Boss → `/ql/tai-khoan-nguoi-dung`: (1) dòng của một quản lý hiện mã các tòa họ phụ trách; (2) dòng của một người thuê hiện `tòa · phòng`; (3) khách và Boss hiện `—`; (4) chọn bộ lọc "Tòa" = một tòa → chỉ còn quản lý + người thuê của tòa đó; (5) đổi tòa cho quản lý đó ở `/ql/toa-nha/:id` rồi tải lại trang → cột đổi theo ngay (bằng chứng cho ACC-16); (6) đổi sang English, cột vẫn đúng; (7) 360 px: bảng không tràn ngang.

### CP-2 · Sửa tòa phụ trách ngay ở chi tiết tài khoản (ACC-13) — **FE-only, 0 dòng BE**
**Việc:** `FE-ACC-13` (spec ACC-13 + câu ở BLD-03 + hàng `30-frontend.md`; thành phần `ManagedBuildings`; i18n; test).
**Tệp:** `docs/spec/10-auth.md`, `11-buildings-rooms.md`, `30-frontend.md`; `features/accounts/AccountDetail.tsx`, `shared/i18n/staff.ts`, `tests/ad/accounts.test.mjs` (có thể thêm `accounts.css` nếu cần vài dòng layout).
**Done when:** FE `npm run lint`, `npm run build`, `npm run test:components` xanh · `git diff --stat` **không có tệp nào trong `Source/backend/`** (bằng chứng không nhân bản luật) · ca mutation: bỏ `invalidateQueries(['buildings'])` làm 1 test đỏ.
**Kịch bản test**

| ID | Ca | Kỳ vọng |
|---|---|---|
| ACC-13 | mở chi tiết một `MANAGER` | thấy khối "Tòa phụ trách" với các tòa hiện tại + select "Thêm tòa phụ trách" |
| ACC-13 | mở chi tiết `GUEST`/`TENANT`/`BOSS`, hoặc tài khoản đã xóa / `canEdit = false` | **không** có khối sửa (UI-06) |
| ACC-13 | select "Thêm tòa" | chỉ tòa `isActive` và chưa thuộc quản lý này (BLD-06); tòa đã khóa không xuất hiện |
| ACC-13 | chọn một tòa → xác nhận | gọi `PATCH /buildings/:id` **một lần** với `{ managerId: <id tài khoản> }`; invalidate `accounts` + `buildings`; danh sách tòa làm mới |
| ACC-13/BLD-03 | quản lý đã có 2 tòa, thêm tòa thứ 3 | hiện nguyên văn lỗi API 409 (`MANAGER_MAX_2_BUILDINGS`), không gán |
| ACC-13/BLD-06 | tòa vừa bị khóa giữa lúc mở trang | API trả `CONFLICT_STATE`, trang hiện lỗi và không mất dữ liệu đang xem |
| ACC-13/AUTH-08 | quản lý đang bị khóa (`isActive = false`) | API trả `VALIDATION_FAILED` `fields.managerId`; trang hiện lỗi đó |
| ACC-13 | "Bỏ gán" một tòa | `ConfirmDialog` nêu BLD-04/SCOPE-04 (tòa sẽ dùng liên hệ Boss) rồi `PATCH { managerId: null }` |
| ACC-13 | hủy hộp thoại | **không** gọi API nào |
| ACC-13/OQ-3 | chọn tòa đang do người khác phụ trách | theo câu trả lời OQ-3 |
| LOC-01 | English | mọi nhãn mới có cặp vi→en |

**Chủ dự án kiểm tay:** (1) mở chi tiết một quản lý chưa có tòa → thêm 1 tòa → cột "Tòa / Phòng" ở bảng và `/ql/toa-nha` đều đổi; (2) `/ql/nhat-ky` có **một** dòng `building.manager_change` (không có dòng lạ); (3) thêm tòa thứ 3 → báo lỗi "tối đa 2 tòa"; (4) "Bỏ gán" một tòa → trang công khai của tòa đó hiện liên hệ Boss (BLD-04); (5) thử với một quản lý đang bị khóa; (6) 360 px + English.

### CP-3 · Schema `gender` + `date_of_birth` (ACC-14) — **cần chủ dự án duyệt trước khi tạo và trước khi áp migration**
**Việc:** `BE-ACC-14` (spec ACC-14/ACC-15/ACC-16 + D-54 + hàng `02-database.md` + dòng AUD-01; `schema.prisma`; `constraints.sql`; migration tay; scenario checker). Chưa sửa service, chưa sửa FE.
**Tệp:** `docs/spec/*`; `prisma/schema.prisma`, `prisma/constraints.sql`, `prisma/migrations/<ts>_user_profile/migration.sql`, `prisma/check-constraints.mjs`.
**Done when:** trả lời OQ-1, OQ-2, OQ-4 · `npx prisma validate` ok, **không** chạy `prisma format` (bài học BE-GG-03) · `npx prisma migrate diff --from-schema-datamodel <schema cũ> --to-schema-datamodel <schema mới> --script` cho ra **đúng** nội dung migration tay (không dùng DB dev làm shadow — bài học BE-EX-01) · `node prisma/check-constraints.mjs . prisma` xanh với **132 + số scenario mới** (báo số thật) · áp lên DB dev **chỉ sau khi chủ dự án đồng ý trong chat** (Change workflow rule 7), rồi `npx prisma migrate status` sạch.
**Kịch bản test (scenario của `check-constraints.mjs`, PGlite offline)**

| ID | Ca | Kỳ vọng |
|---|---|---|
| ACC-14 | `UPDATE users SET date_of_birth = CURRENT_DATE + 30` | lỗi `users_dob_range` |
| ACC-14 | `date_of_birth = DATE '1899-12-31'` | lỗi `users_dob_range` |
| ACC-14 | `date_of_birth = DATE '1990-05-20'`, `gender = 'FEMALE'` | `ok` |
| ACC-14 | `gender = 'X'` | lỗi enum Postgres |
| ACC-14 | mọi scenario cũ | vẫn xanh (DB-07: migration giữ nguyên mọi index/CHECK/trigger của `users`) |
| ACC-14 | áp lại chuỗi migration trên PGlite có sẵn dòng `users` | 2 cột mới `null`, không dòng nào bị đổi (bài học BE-EX-33: xóa cột làm mất index) |

**Chủ dự án kiểm tay:** sau khi áp: (1) `npx prisma migrate status` không còn migration chờ; (2) đăng nhập lại bình thường (4 vai) — không cột nào bắt buộc; (3) `/ql/tai-khoan-nguoi-dung` vẫn chạy như CP-1/CP-2 (chưa có trường mới trên UI).

### CP-4 · Boss xem và sửa giới tính / ngày sinh (ACC-15)
**Việc:** `BE-ACC-15` (`detail` + `update` + DTO + test) · `FE-ACC-15` (2 dòng chi tiết, 2 ô trong `EditForm`, zod, i18n, test).
**Tệp:** `accounts.service.ts`, `dto/accounts.dto.ts`, `accounts.service.spec.ts`, `accounts.update.spec.ts`, `accounts.http.spec.ts`; `features/accounts/api.ts`, `schemas.ts`, `AccountDetail.tsx`, `shared/i18n/staff.ts`, `tests/ad/accounts.test.mjs`.
**Done when:** BE lint/test + `tsc --noEmit` xanh, FE lint/build/test:components xanh; `DETAIL_KEYS` và danh sách `ME_KEYS`/khóa chính xác liên quan đã cập nhật trong **cùng** thay đổi (bài học BE-EX-34); checker vẫn ra số của CP-3.
**Kịch bản test**

| ID | Ca | Kỳ vọng |
|---|---|---|
| ACC-15 | chi tiết một tài khoản đã khai | `gender: 'MALE'`, `dateOfBirth: '1990-05-20'`; `Object.keys` đúng `DETAIL_KEYS` mới, vẫn không có `passwordHash`/`googleSub` |
| ACC-15 | chi tiết tài khoản chưa khai | cả hai `null` → trang hiện `—` |
| ACC-15 | `PATCH { gender: 'FEMALE', dateOfBirth: '1990-05-20' }` | cột `users` đổi; **một** audit `user.update` với before/after đúng 2 trường đó |
| ACC-15 | `PATCH { gender: null, dateOfBirth: null }` trên tài khoản đã khai | xóa được (nullable); audit ghi `null` |
| ACC-15 | gửi đúng giá trị đang có | không ghi audit, không `tx.user.update` |
| ACC-15 | `dateOfBirth = '2030-01-01'` (tương lai theo `Asia/Ho_Chi_Minh`) | `VALIDATION_FAILED` `fields.dateOfBirth`, không ghi gì |
| ACC-15 | `dateOfBirth = '1899-12-31'`, `'20-05-1990'`, `'2026-02-30'`, `'2026-13-01'` | `VALIDATION_FAILED` ×4 (dùng `parseDateOnly`, không `Date.UTC` — bài học BE-P4-24) |
| ACC-15 | ngày sinh = **đúng hôm nay** theo `Asia/Ho_Chi_Minh` (ca biên) | nhận |
| ACC-15 | `gender = 'KHAC'` / `'male'` | `VALIDATION_FAILED` `fields.gender` |
| ACC-15 | `PATCH` một tài khoản `BOSS` / đã xóa, kèm 2 trường mới | `FORBIDDEN` / `CONFLICT_STATE` như cũ, không ghi gì (ACC-04) |
| ACC-01 | MANAGER `PATCH /accounts/:id { gender }` | `FORBIDDEN` 403 |
| ACC-09/A-33 | xóa tài khoản sau khi đã sửa ngày sinh | `dateOfBirth` trong audit cũ bị che "(đã xóa)" như phone/email (A-33) |
| ACC-04 | người đã ký hợp đồng, sửa ngày sinh | `occupants.date_of_birth` **không** đổi (bản sao lúc ký, CON-23), trừ khi OQ-4 = (b) |
| FE ACC-15 | chi tiết | 2 dòng "Giới tính", "Ngày sinh" hiển thị tiếng Việt ("Nam/Nữ/Khác") và ngày `dd/MM/yyyy` theo formatter sẵn có |
| FE ACC-15 | form sửa: chỉ đổi ngày sinh | `PATCH` chỉ chứa `dateOfBirth`; ngày tương lai bị zod chặn trước khi gọi API, và `error.fields` của API vẫn map vào ô (UI-05) |
| LOC-01 | English | nhãn và các giá trị giới tính có cặp vi→en |

**Chủ dự án kiểm tay:** (1) mở chi tiết một khách → "Sửa thông tin" → chọn giới tính + nhập ngày sinh → lưu → hai dòng mới hiện đúng; (2) "Lịch sử thay đổi" có dòng `Sửa thông tin` với `(trống) → Nam` và `(trống) → 20/05/1990`; (3) nhập ngày sinh tương lai → báo lỗi ngay ở ô; (4) xóa trống hai trường → lưu được, hiện `—`; (5) mở chi tiết một quản lý: thấy cả giới tính/ngày sinh **và** khối "Tòa phụ trách" của CP-2; (6) xóa tài khoản khách đó → lịch sử che thông tin cá nhân; (7) English + 360 px.

### CP-5 · Reviewer + kiểm tay toàn phần
**Việc:** `QA-ACC-16` reviewer (Sonnet 5) trên thay đổi chưa commit (phân quyền `@Roles('BOSS')`, migration, dữ liệu cá nhân, không nhân bản luật BLD-03) · kiểm tay lại 4 danh sách trên bằng một lượt, vi + en, 360 px + desktop.
**Done when:** báo cáo reviewer đầy đủ trong checkpoint, phát hiện chặn đã sửa hoặc nêu lý do; mỗi dòng kiểm tay có kết quả thật; `docs/change-account-profile/PROGRESS.md` cập nhật; đề xuất câu commit kèm ID task + ID spec.

## 6. Rủi ro

- **Migration là việc git không cứu được.** CP-3 phải xin duyệt hai lần (tạo, áp) và kiểm offline trên PGlite trước; hai cột nullable nên rollback là `DROP COLUMN`, nhưng mất dữ liệu đã nhập.
- **Test khóa chính xác.** `place` và 2 trường mới làm đỏ các test "đúng những khóa này" (`accounts.service.spec.ts` ×2, `accounts.http.spec.ts`, `tests/ad/accounts.test.mjs` lệch cột). Sửa trong cùng thay đổi (bài học BE-EX-34, FE-P3-01).
- **Hai đường cho một việc (gán quản lý).** ACC-13 **phải** gọi `PATCH /buildings/:id`; nếu ai đó viết endpoint thứ hai thì BLD-03/BLD-06, audit `building.manager_change` và lock sẽ có hai bản luật khác nhau.
- **Dữ liệu cá nhân.** Ngày sinh vào `audit_logs` → phải nằm trong danh sách bị che khi xóa tài khoản (A-33), nếu không, "xóa tài khoản" để lại ngày sinh trong lịch sử.
- **Hiệu năng danh sách.** `ROW_SELECT` thêm 2 quan hệ → mỗi trang 20 dòng tốn thêm 2 truy vấn Prisma; DB dev ~0,8 s/query, chấp nhận ở `limit` 20. Không thêm index mới.
- **Chuỗi phụ thuộc.** CP-1 và CP-2 độc lập nhau; CP-4 cần CP-3 đã áp migration. Nếu muốn nhỏ hơn nữa: làm CP-2 trước (FE-only, không chạm BE).
