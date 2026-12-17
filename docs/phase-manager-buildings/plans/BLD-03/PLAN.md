# BLD-03 · Phân công nhiều tòa

## Mục tiêu và phạm vi

Theo quyết định ngày 16/12/2026, cập nhật D-18, BLD-03 và ACC-13. Một Quản lý phụ trách từ 0 đến bất kỳ số tòa nào. Mỗi tòa có 0 hoặc 1 Quản lý. Giữ nguyên dữ liệu và quyền phân công của Boss. Chỉ thử migration trên PostgreSQL nhúng.

## Kiến trúc

    AccountDetail → listBuildings → GET /buildings?page=…&limit=100
    AccountDetail / biểu mẫu tòa → POST /buildings hoặc PATCH /buildings/:id
        → BuildingsService → assertAssignableManager → buildings.manager_id → users.id

Giữ DTO hiện tại với `managerId?: number | null`. POST trả 201, PATCH trả 200 kèm dữ liệu tòa. GET trả danh sách và `meta.page, limit, total`. Bỏ kiểm tra số lượng, giữ khóa giao dịch, kiểm tra vai trò và trạng thái, nhật ký `building.manager_change` và phạm vi SCOPE-02.

| Tệp | Thay đổi |
|---|---|
| `docs/spec/{00-overview,01-architecture,02-database,10-auth,11-buildings-rooms}.md` | Đồng bộ quyết định, mã lỗi và tiêu chí nghiệm thu. |
| `Source/backend/prisma/{constraints.sql,migrations/<timestamp>_unlimited_manager_buildings/migration.sql,check-constraints.mjs,seed*.ts}` | Thay thân hàm `check_building_manager()` bằng CREATE OR REPLACE, giữ khóa và kiểm tra MANAGER hoạt động. Giữ cột nullable, trigger và migration cũ. |
| `Source/backend/src/modules/buildings/{manager-assignment.ts,buildings.service*.ts}`, `src/common/{errors,i18n}`, `src/app.setup.spec.ts`, `test/buildings.e2e-spec.ts` | Bỏ truy vấn đếm, tham số loại trừ và lỗi giới hạn. Cập nhật kiểm thử. |
| `Source/frontend/src/features/accounts/AccountDetail.tsx`, `tests/{ad/accounts,p2/cp5-buildings-services}.test.mjs` | Tải đủ trang cho ô giao tòa, giữ cảnh báo chuyển tòa và kiểm tra lỗi API hợp lệ. |

## Câu hỏi bỏ ngỏ

Không còn câu hỏi nghiệp vụ hoặc giả định mới. Áp dụng lên DB đang dùng nằm ngoài CP-1.

## CP-1 · BLD-03, ACC-13, D-18

Toàn bộ tệp trên thuộc một checkpoint. Chạy `npm run lint` và `npm run test` ở hai ứng dụng, `node prisma/check-constraints.mjs . prisma` ở backend. Kiểm tra migration trên DB nhúng có trigger cũ và phân công sẵn. Các kiểm thử liên quan phải đạt, báo riêng lỗi ngoài phạm vi.

- BLD-03, ACC-13. Boss tạo và giao tòa thứ 3 trở đi thành công, kể cả lựa chọn ở trang 2. Bỏ giao trả về null. Chuyển tòa sau xác nhận chỉ giữ người mới và ghi lịch sử.
- BLD-03. Người nhận không tồn tại, sai vai trò hoặc bị khóa trả 400 VALIDATION_FAILED. DB từ chối người nhận sai vai trò hoặc bị khóa.
- BLD-02, BLD-06, SCOPE-02. Quản lý không được tự giao tòa hoặc sửa tòa ngoài phạm vi (403). Giao tòa vẫn đang khóa trả 409 CONFLICT_STATE. Sau khi chuyển, Quản lý cũ mất quyền trên tòa đó.
