# Phòng của người thuê, gửi xe và chuông thông báo

## Mục tiêu và phạm vi

- NOTI-01/11, UI-07, KIT-16: tại cổng người thuê, thay mục chữ Thông báo trên thanh điều hướng bằng chuông cạnh biểu tượng tài khoản. Hiện số chưa đọc từ API, mở danh sách gần nhất và giữ đường vào toàn bộ hộp thư.
- CON-13/14/15, ROOM-11, SCOPE-02/03/04: hiển thị thông tin phòng riêng của người thuê, cho thêm người ở cùng và đăng ký xe trực tiếp. Đồng bộ danh sách thành viên với thao tác xem/thêm ngay từ chi tiết phòng quản lý. Gửi thông báo nội bộ đúng quản lý tòa hoặc Boss khi người thuê thêm người ở hay xe.
- BIL-07, RATE-04, D-41: lập hóa đơn dựa trên người ở và xe đã lưu, kỳ tính và đơn giá theo quy tắc hiện hành. Không cần migration.

## Kiến trúc

```mermaid
flowchart LR
    Tenant["Người thuê xem phòng và đăng ký"] --> Contracts["API hợp đồng của chính mình"]
    Contracts --> Records["Người ở và xe theo hợp đồng"]
    Contracts --> Notice["Thông báo cho quản lý tòa"]
    Records --> Staff["Chi tiết phòng và hợp đồng quản lý"]
    Records --> Billing["Tính hóa đơn theo kỳ"]
```

| Vị trí | Thay đổi |
|---|---|
| `Source/backend/src/modules/contracts/` | Mở rộng dữ liệu phòng của `getMine`. `POST /me/contracts/:id/vehicles` nhận `{ plate, type, serviceId }`, trả `VehicleView` no-store; tái dùng chuẩn hóa, ghi nhật ký và giới hạn của CON-14. Dịch vụ phải hoạt động, thuộc tòa và thuộc loại `VEHICLE`. |
| `Source/backend/src/modules/contracts/contract-occupants.service.ts`, `contract-vehicles.service.ts` | Tạo bản ghi và `notifyBuildingStaff(...)` chung giao dịch, lấy tòa và phòng từ hợp đồng. `REQUEST_UPDATED` là loại thông báo nội bộ sẵn có. Đường dẫn mở `/ql/hop-dong/:id`. Dùng row lock hiện có khi kiểm tra lại quyền, trạng thái và sức chứa. |
| `Source/backend/src/modules/rooms/rooms.service.ts`, `rooms.types.ts` | Đưa `occupancy.contractId` vào kết quả dành cho quản lý, chọn ACTIVE trước HOLD theo ROOM-11. Không đưa số CCCD vào lưới phòng. |
| `Source/backend/src/common/money/invoice-calc.ts` | Đếm số xe theo kỳ trước khi tra bảng giá. Không tra giá cho một dịch vụ xe có số lượng bằng 0. Giữ `RATE_PLAN_MISSING` cho khoản có số lượng dương mà thiếu giá. |
| `Source/frontend/src/layouts/TenantLayout.tsx`, `features/notifications/` | Dùng lại chuông và API `/me/notifications`, chia sẻ cache theo người dùng, đếm theo `unreadCount`, có thể tới `/thue/thong-bao`. Chuông có nhãn truy cập, Esc, giữ menu trong màn 360 px. |
| `Source/frontend/src/features/contracts/`, `features/rooms/RoomInspector.tsx` | Đưa mã phòng, tòa, tầng, diện tích, giới hạn người và thao tác cạnh thông tin hợp đồng hiện tại. Dùng lại form người ở và mẫu đăng ký xe quản lý với dịch vụ đúng tòa. Dialog “Thành viên phòng” tải danh sách qua endpoint đã có, có thể thêm qua form quản lý. Các nhãn mới có VI/EN. |
| `docs/spec/14-contracts.md`, `18-requests.md`, `19-notifications.md`, `30-frontend.md` | Ghi quyết định tự đăng ký xe, điểm truy cập thành viên và thông báo. Giữ lịch sử/yêu cầu cập nhật, sửa hoặc ngừng gửi hiện có. |

Đăng ký xe do máy chủ ghi ngày Hà Nội hôm nay theo A-27, kể cả khi HOLD. Kỳ đầu có xe bắt đầu từ ngày lớn hơn giữa ngày đăng ký và ngày bắt đầu hợp đồng. Chọn `periodStart` của kỳ chứa ngày đó, kể cả kỳ đầu là tháng lẻ. Chỉ cho chọn dịch vụ có giá APPROVED hiệu lực vào đầu kỳ, kiểm tra lại trên POST cùng giao dịch. Nếu hợp đồng đã qua kỳ cuối thì báo trạng thái không còn kỳ được tính phí. Không nhận giá, tòa, người thuê hoặc ngày hiệu lực từ form đăng ký của người thuê. Hợp đồng của người khác hoặc không tồn tại trả 404. Sai vai trò trả 403. Trạng thái không thể ghi trả 409. Biển số trùng hoặc dịch vụ sai trả lỗi trường hợp lệ theo API-03/04.

Hệ thống lập hóa đơn từ các bản ghi theo tháng vào ở/đăng ký và đơn giá của kỳ. Phí theo người tăng theo số người thuộc kỳ, giá thuê và phí theo phòng giữ số lượng một. Phí gửi xe chỉ tăng cho xe giao kỳ của đúng dịch vụ. Hóa đơn đã phát hành giữ số tiền đã chốt.

## Quyết định và giả định

- Chủ yêu cầu tự lưu và báo quản lý, nên chỉ mở quyền thêm. Sửa, xóa và ngừng gửi vẫn theo luồng xử lý hiện hành.
- [ASSUMPTION] Giữ A-25/26 cho người ở và A-27 cho ngày đăng ký xe. HOLD/ACTIVE áp dụng theo luồng quản lý, với kiểm tra có kỳ để lập hóa đơn. Người thuê chọn loại xe và dịch vụ cấu hình tại tòa như mẫu quản lý, vì dữ liệu hiện tại không cấu hình ánh xạ giữa hai trường.
- [ASSUMPTION] Thông báo nội bộ cho cả thao tác thêm người ở và thêm xe, chỉ khi bản ghi lưu thành công. Dùng quản lý đang hoạt động của tòa, dự phòng Boss theo SCOPE-04.

## CP-1 · Kiểm tra và bàn giao cả nhóm

- NOTI-01/11, UI-07: chạy test frontend của chuông cho tenant và staff, số thật dùng dữ liệu API, 0 ẩn chấm, đánh dấu đã đọc cập nhật cả hai màn. Kiểm tra 360 px, vị trí cạnh tài khoản và VI/EN.
- CON-13/14/15, SCOPE-02/03/04: chạy HTTP tests contracts/rooms. Đăng ký hợp lệ lưu bản ghi, audit và đúng một thông báo. Kiểm thiếu giá đầu kỳ, nhầm dịch vụ/tòa, sai vai trò, hợp đồng người khác, hết hạn, xe trùng, sức chứa, lỗi giao dịch và Boss dự phòng. Tenant xem đúng phòng của từng hợp đồng. Quản lý mở phòng đang thuê rồi xem/thêm thành viên.
- BIL-07, RATE-04: chạy tests `invoice-calc`, `issue-monthly` và hồi quy thanh lý. Người ở cùng vào tháng tính phí được cộng vào phí theo người. Xe tháng sau không làm thiếu giá hay tính phí cho kỳ cũ. Xe có mặt trong kỳ đúng loại dịch vụ mới vào dòng gửi xe. Kỳ đầu HOLD dùng đơn giá hiệu lực tại ngày bắt đầu của kỳ lẻ. Khoản thực sự áp dụng nhưng thiếu giá vẫn bị chặn.
- Lint frontend/backend, type-check backend không xóa `dist`, build frontend và rà lỗi khoảng trắng. Bàn giao kết quả sau một checkpoint, không commit thay chủ dự án.
