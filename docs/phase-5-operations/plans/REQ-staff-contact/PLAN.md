# Thông tin liên hệ trên thẻ yêu cầu

## Mục tiêu và phạm vi

REQ-staff-contact bổ sung thông tin ngay trên thẻ thu gọn tại /ql/yeu-cau cho Boss và quản lý trong phạm vi hiện có. Áp dụng đặc tả 18-requests, INQ-01/02, SVC-01..06 và LOC-01.

## Kiến trúc

```mermaid
flowchart TD
  A["GET /requests"] --> B["Danh sách theo phạm vi"]
  C["Hợp đồng, tòa, phòng"] --> B
  D["Người tạo yêu cầu"] --> B
  B --> E["Thẻ yêu cầu cư dân"]
```

| Tệp | Thay đổi |
| --- | --- |
| Source/backend/src/modules/requests/requests.service.ts | Truy vấn quan hệ của yêu cầu hiện có trong danh sách nhân viên, lấy tên và mã tòa, mã phòng từ hợp đồng, họ tên và số điện thoại từ người tạo. |
| Source/frontend/src/features/requests/api.ts và RequestCard.tsx | Mở rộng kiểu dữ liệu danh sách và hiển thị các trường ngay trên thẻ đóng, cho phép bấm số điện thoại. |
| Source/frontend/src/features/requests/PublicInquiriesPanel.tsx | Hiển thị trạng thái chưa chọn phòng cùng thông tin tòa, khách và số điện thoại đã có. |
| Source/frontend/src/features/requests/ServiceInquiriesPanel.tsx | Kiểm tra thông tin dịch vụ đã hiển thị từ bản ghi đăng ký. |

Giữ hợp đồng phân trang, bộ lọc, xử lý lỗi, cảnh báo trả phòng và phạm vi truy cập của GET /requests. Phản hồi nhân viên bổ sung thông tin hiển thị. Chế độ cư dân chỉ trả dữ liệu dành cho chính cư dân. Tận dụng quan hệ Request.createdBy, Request.contract và Contract.room/building.

## Câu hỏi và giả định

Chủ dự án đã chấp thuận hiển thị “Chưa chọn phòng” khi khách chỉ chọn tòa. Tên và số điện thoại cư dân lấy theo người gửi, kể cả khi yêu cầu đề cập một người ở cùng. Không còn lựa chọn nghiệp vụ cần xác nhận.

## CP-1 · REQ-staff-contact

Hoàn tất cả API và ba tab trong cùng checkpoint. Chạy lint, test và build hai ứng dụng. Kiểm tra Boss xem đúng các phòng cùng mã ở hai tòa khác nhau, quản lý chỉ thấy yêu cầu trong phạm vi, cư dân chỉ thấy yêu cầu của mình. Kiểm tra yêu cầu trả phòng đang chờ vẫn hiển thị cảnh báo. Kiểm tra INQ-01/02 với khách đã chọn và chưa chọn tòa, SVC-01..06 với yêu cầu dịch vụ có đủ bốn trường. Kiểm tra bản tiếng Việt, tiếng Anh và liên kết gọi điện theo LOC-01.
