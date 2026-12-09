# Giá thuê thỏa thuận khi lập hợp đồng

## Mục tiêu

CON-01/02/03 cho phép quản lý trong phạm vi tòa và Boss nhập giá cao hoặc thấp hơn giá phòng khi tạo hợp đồng. Giá ban đầu lấy từ phòng. Giá thỏa thuận áp dụng cho hợp đồng vừa tạo. Lưu thông tin để tra cứu người đổi, thời điểm, giá gốc và giá chốt. Phạm vi là thao tác tạo, bao gồm tạo từ lịch xem.

## Kiến trúc

```mermaid
flowchart TD
  F["Form tạo hợp đồng"] --> A["POST /contracts"]
  A --> V["Kiểm tra phạm vi và khóa phòng"]
  V --> C["contracts.rent"]
  V --> J["audit_logs"]
  J --> H["Lịch sử giá"]
```

| Đường dẫn | Thay đổi |
|---|---|
| docs/spec/14-contracts.md | Cập nhật CON-01/03 theo quyết định của chủ dự án |
| Source/backend/src/modules/contracts/dto/create-contract.dto.ts | Thêm `rent?: number`, đồng nguyên dương vừa PostgreSQL Int |
| Source/backend/src/modules/contracts/contracts.service.ts | Dùng giá đề nghị hoặc giá phòng đang khóa. Duy trì mặc định tiền cọc bằng giá phòng theo CON-01. Ghi hai giá, người tạo và thời điểm trong cùng giao dịch |
| Source/frontend/src/features/contracts/api.ts và form tại Source/frontend/src/pages/staff/ContractCreatePage.tsx | Khai báo trường tùy chọn, hiển thị giá phòng và giá thực tế, giá thực tế xuất hiện trong phần xác nhận. Bản dịch Việt/Anh theo LOC-01 |
| Source/frontend/src/features/accounts/audit-labels.ts | Hiển thị nhãn giá trong nhật ký nếu dùng giao diện nhật ký |

API trả về hợp đồng theo cấu trúc cũ với giá đã lưu. Vẫn kiểm tra CON-02, từ chối phòng thiếu giá được duyệt. Vi phạm kiểu hoặc giới hạn tiền trả VALIDATION_FAILED. Ghi giá gốc từ máy chủ tại lúc chốt. Dùng bảng audit và trường rent hiện có. Với yêu cầu cũ thiếu rent, API áp dụng giá phòng. Khi người dùng giữ nguyên lựa chọn giá mặc định, form có thể bỏ trường rent để dùng giá phòng như trước.

## Câu hỏi cho chủ dự án

CP-1 cần xác định ai xem được lịch sử. A: Boss xem trong Nhật ký hiện có. B: thêm lịch sử trong chi tiết hợp đồng để cả Boss và quản lý có quyền với tòa xem. API Nhật ký chung hiện giới hạn cho Boss. Nếu chọn B, đọc dữ liệu theo phạm vi hợp đồng.

## Checkpoint

**CP-1 • CON-01/02/03, LOC-01**. Triển khai thay đổi backend và frontend cùng nhau. Cập nhật PROGRESS.md. Kiểm tra tạo hợp đồng trực tiếp và từ lịch xem với giá gốc, giá tăng, giá giảm; mở lại chi tiết để đối chiếu với nhật ký. Giá phòng và tiền cọc nhập riêng được bảo toàn. Kiểm tra gửi thiếu giá, giá 0, âm, lẻ, vượt 2147483647; kiểm tra quyền ngoài tòa và rollback nếu không tạo được hợp đồng. Kiểm tra quyền xem theo phương án đã chọn. Chạy lint và test của hai app, build frontend; kết quả mong đợi là thành công. Reviewer kiểm tra thay đổi liên quan đến tiền trước báo cáo.

Owner decision (2026-12-09): show price changes on the contract detail to Boss and the manager responsible for its building. Always submit the agreed rent displayed on the staff form.
