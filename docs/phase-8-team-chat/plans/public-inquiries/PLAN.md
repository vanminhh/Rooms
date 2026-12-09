# Yêu cầu tư vấn và đăng ký xem nhanh

## Phạm vi

Hai form gửi thông tin trực tiếp vào Rooms. Khách chọn tòa thì quản lý đang phụ trách nhận yêu cầu. Khách chưa chọn tòa hoặc tòa thiếu quản lý đủ điều kiện thì Boss nhận (quyết định của chủ dự án, SCOPE-02). Bot báo nhóm ngay khi tiếp nhận. Boss giao việc trong chat để chuyển yêu cầu gốc tới quản lý chỉ định. Giữ phân quyền nhóm TEAM-19, xác nhận giao việc TEAM-10 và hai ngôn ngữ LOC-01.

## Kiến trúc

```mermaid
flowchart TD
    F["Hai form công khai"] --> I["Yêu cầu liên hệ"]
    I --> G["Tin bot trong nhóm"]
    I --> R{"Có quản lý phụ trách?"}
    R -->|Có| M["Danh sách của quản lý"]
    R -->|Chưa có| B["Danh sách của Boss"]
    B --> T["Boss giao việc trong chat"]
    T --> M
```

| Tệp hoặc thư mục | Thay đổi dự kiến |
| --- | --- |
| Source/backend/prisma/schema.prisma và prisma/migrations | Thêm bảng public_inquiries lưu nguồn, họ tên, điện thoại, email, nhu cầu, nội dung, building_id tùy chọn, recipient_id, task_id tùy chọn duy nhất, thời điểm tạo và xử lý. Khóa ngoại đến tòa, người nhận và việc. Thêm khóa chống gửi lặp. |
| Source/backend/src/modules/requests | API công khai tiếp nhận, truy vấn danh sách nội bộ và kiểm tra quyền theo người nhận. Request của người thuê giữ quy tắc hợp đồng REQ-01. |
| Source/backend/src/modules/notifications/dashboard.service.ts | Đếm thêm yêu cầu công khai còn chờ đúng phạm vi. |
| Source/backend/src/modules/team-chat | Tạo tin BOT theo TEAM-07, phát socket sau commit. Khi Boss xác nhận giao việc, khóa yêu cầu, tạo task và đổi người nhận trong cùng giao dịch TEAM-10. |
| Source/frontend/src/features/public/HomeViewingInvitation.tsx và src/pages/public/PublicContactPage.tsx | Gửi API với nút “Gửi cho Rooms”, xác nhận thành công sau phản hồi, giữ bản nhập khi lỗi. |
| Source/frontend/src/pages/staff/RequestsPage.tsx và src/features/team | Hiện thông tin liên hệ, liên kết yêu cầu theo mã, cho Boss giao việc cho quản lý đang hoạt động. |

Giao diện API đề xuất (dưới tiền tố API hiện có)

- `POST /public/inquiries {submissionKey, source, name, phone, buildingId?, email?, interest?, message?} → {received:true}`. Kiểm tra kiểu dữ liệu, giới hạn trường, tòa hoạt động và tần suất ở backend. Retry cùng nội dung/khóa chỉ sinh một yêu cầu và một thông báo.
- `GET /staff/inquiries → {items,total}`. Boss xem toàn bộ, quản lý xem các yêu cầu giao cho mình. Việc là thành viên nhóm độc lập với việc được giao xử lý.
- Thẻ giao việc lưu mã yêu cầu tường minh. `POST /staff/team/proposals/:id/confirm` theo TEAM-10, từ chối mã ngoài phạm vi, người nhận bị khóa hoặc yêu cầu đã được giao đồng thời. Đọc trạng thái hiện tại khi xác nhận. Không suy ra mã từ tên khách.

## Phê duyệt

CP-1 cần chủ dự án duyệt sửa schema và tạo migration. Chạy migration lên một database cụ thể là một bước xin phép riêng. Đề xuất dùng hành vi xác nhận hiện có trong nhóm cho thao tác giao việc; nếu Boss muốn ra lệnh từ BOT_DM thì phải hỗ trợ riêng thao tác này cho Boss theo TEAM-15.

## Checkpoint

1. **CP-1 — Dữ liệu và tiếp nhận.** Prisma, API requests, tin bot và dashboard. Chạy kiểm tra schema/constraint và test backend có tên yêu cầu; kiểm tra hai nguồn, khách chưa chọn tòa, quản lý bị khóa, nhập sai, retry đồng thời và phân quyền.
2. **CP-2 — Giao việc và chuyển người nhận.** Team-chat và API danh sách. Test Boss xác nhận tạo đúng một task gắn yêu cầu, quản lý đích đọc được kể cả khi ngoài nhóm, quản lý khác không đọc được yêu cầu trực tiếp, hủy thẻ giữ nguyên người nhận, hai lượt xác nhận không nhân đôi task. Kiểm tra hồ sơ xử lý tách khỏi các hợp đồng.
3. **CP-3 — Giao diện.** Hai form, bản dịch, dashboard, danh sách và chat. Chạy lint, build và test ứng dụng đã sửa. Kiểm tra thủ công ở hai ngôn ngữ, thử gửi lỗi rồi gửi lại, mở danh sách từ số yêu cầu và kiểm tra tin nhóm xuất hiện qua socket.
