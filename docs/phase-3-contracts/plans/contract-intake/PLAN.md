# Danh sách và tạo hợp đồng · 01/12/2026

## Phạm vi đã chốt

FE-P3-03/04 và CON-01/02/14. Mỗi hợp đồng một dòng trên desktop. Chọn phòng theo tòa, tầng, trạng thái và giá. Khi tích **Có gửi xe**, quản lý nhập loại xe, biển số và dịch vụ gửi xe cho từng chiếc trước khi lưu hợp đồng. Tiếng Anh dùng cùng bố cục (LOC-01).

## Luồng dữ liệu

```mermaid
flowchart TD
  A["Chọn phòng theo tòa và tầng"] --> B["Điền thông tin hợp đồng"]
  B --> C{"Có gửi xe?"}
  C -->|Có| D["Nhập từng xe và dịch vụ của tòa"]
  C -->|Không| E["Gửi yêu cầu tạo hợp đồng"]
  D --> E
  E --> F["Kiểm tra phòng, người ký và lưu trong một giao dịch"]
  F -->|Thành công| G["Mở chi tiết hợp đồng"]
  F -->|Có lỗi| H["Giữ biểu mẫu để sửa"]
```

| Vị trí | Thay đổi |
| --- | --- |
| `Source/backend/src/modules/contracts/dto/create-contract.dto.ts`, `contracts.service.ts` | `POST /contracts` nhận thêm `vehicles?: CreateVehicleDto[]`. Trả về bản tóm tắt hợp đồng như hiện tại. |
| `Source/backend/src/modules/contracts/contract-vehicles.service.ts` | Tái sử dụng `create(actor, contractId, dto, ip, tx)` đã có. Mỗi xe ghi vào `vehicles` và `audit_logs` trong giao dịch của hợp đồng. |
| `Source/frontend/src/pages/staff/ContractCreatePage.tsx`, `features/contracts/{forms,types}.ts` | Danh sách phòng theo phạm vi tòa đang chọn, giữ định danh phòng khi trùng mã. Ô gửi xe điều khiển danh sách `{plate,type,serviceId}`; bỏ tích sẽ gửi hợp đồng không kèm xe. |
| `Source/frontend/src/pages/staff/ContractsPage.tsx`, `features/contracts/contracts.css` | Mỗi dòng có mã hợp đồng mở được, tòa/phòng, người thuê, trạng thái, thời hạn, tiền thuê và cọc. Giữ bộ lọc, tìm kiếm và phân trang. |

Phòng phải đủ điều kiện `publicRoomWhere(todayHanoi())` (ROOM-05), kể cả đơn giá điện và nước của tòa. Hiển thị lý do cho lựa chọn bị khóa. Lúc gửi, máy chủ kiểm lại trong khóa phòng và trả `PRICE_NOT_APPROVED`, `ROOM_NOT_AVAILABLE` hoặc `OUT_OF_SCOPE` như hiện tại. Khi đổi phòng, áp dụng đúng danh mục dịch vụ của tòa mới.

Biển số được chuẩn hóa và kiểm tra bởi `CreateVehicleDto`. Máy chủ xác nhận dịch vụ đang hoạt động, đơn vị VEHICLE, cùng tòa. Mỗi xe đăng ký có một dòng riêng để tính phí theo D-07. Nếu một xe lỗi, mọi thay đổi trong giao dịch cùng hoàn tác, gồm đăng ký xe, hợp đồng, người ký và liên kết lịch xem. Cả hai bước xác nhận người ký/lịch xem phải giữ nguyên danh sách xe.

## Nghiệm thu

| Mốc | Chủ dự án kiểm tra |
| --- | --- |
| CP-1 · CON-01/02/14, AUD-01 | Tạo hợp đồng với 0, 1 và 2 xe. Với biển trùng sau chuẩn hóa hoặc dịch vụ khác tòa ở dòng sau, xác nhận BE trả lỗi và không có bản ghi mới. Kiểm tra phòng vừa được người khác ký và quyền quản lý ở tòa khác. |
| CP-2 · FE-P3-03/04, UI-03, KIT-16, LOC-01 | Mở `/ql/hop-dong` và `/ql/hop-dong/moi` trên desktop/điện thoại. So sánh hai phòng trùng mã giữa hai tòa, phòng chưa có giá và phòng đã cọc. Thử chọn xe, bỏ tích, chọn lại, xác nhận người ký và xem xe trong hợp đồng đã lưu. |

Chủ dự án nhận chạy kiểm thử. Lệnh chuẩn cho backend là `npm run test`, cho frontend là `npm run test:components`. Kỳ vọng cả bộ đạt. Quy tắc ngày đăng ký dùng A-27 đã có, mặc định ngày Hà Nội lúc đăng ký dù ngày vào ở trong tương lai. Không còn câu hỏi nghiệp vụ mở cho thay đổi này.
