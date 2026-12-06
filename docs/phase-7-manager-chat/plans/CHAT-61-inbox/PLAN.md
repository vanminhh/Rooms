# Trang Tin nhắn của Boss và quản lý

## Mục tiêu và phạm vi

Áp dụng ảnh mẫu cho `/ql/tin-nhan` theo FE-CHAT-53/54/56, CHAT-50..57, CHAT-61, UI-13 và KIT-16. Dùng thanh điều hướng của Tổng quan, bộ lọc hội thoại, khung trao đổi và nút Trợ lý ROOMS. Với hội thoại đang gắn với hợp đồng thuộc phạm vi quản lý, nhân viên xem được kỳ hạn, mở hợp đồng và xem chi tiết phòng.

## Dữ liệu và thành phần

```mermaid
flowchart TD
  Inbox["Hộp thư theo quyền CHAT-53"] --> Thread["Hội thoại được chọn"]
  Thread --> History["Lịch sử và khung soạn"]
  Thread --> Lease{"Hợp đồng đang gắn với hội thoại và thuộc phạm vi tòa?"}
  Lease -->|Có| Actions["Kỳ hạn, hợp đồng và phòng"]
  Lease -->|Không| Context["Hiển thị thông tin hội thoại hiện có"]
```

| Khu vực | Tệp chính | Thay đổi |
|---|---|---|
| API | `Source/backend/src/modules/chatbot/manager-chat.service.ts` | Bổ sung thông tin hợp đồng cho người đọc đã được cấp quyền. Dùng chung kết quả cho danh sách và sự kiện socket. |
| Dữ liệu phía trình duyệt | `Source/frontend/src/features/public/staff-chat.ts` | Đưa dữ liệu mới vào kiểu hàng và danh mục dùng cho liên kết trực tiếp tới hội thoại. |
| Hộp thư | `Source/frontend/src/pages/staff/StaffChatInboxPage.tsx`, `staff-chat.css`, `Source/frontend/src/shared/i18n/vi.ts` | Danh sách có tổng kết quả, giờ tin mới, số chưa đọc. Đầu hội thoại hiện tên, phòng, tòa và các thao tác được cấp quyền. Điện thoại mở từng khung và có nút quay lại. |
| Nội dung | `Source/frontend/src/features/public/ManagerChatPanel.tsx` | Dùng lại lịch sử, trạng thái kết nối, ảnh riêng tư và biểu mẫu gửi. Kiểu trình bày riêng cho hộp thư nhân viên. |
| Kiểm chứng | `Source/backend/src/modules/chatbot/manager-chat.http.spec.ts`, `Source/frontend/tests/p6/staff-chat.test.mjs` | Kiểm tra quyền, ID liên kết, điều hướng và nội dung hiển thị. |

**API.** `GET /api/v1/staff/chat/conversations?page&limit&buildingId&unread` trả từng hàng kèm một đối tượng hợp đồng khả dụng hoặc `null`. Đối tượng chứa ID hợp đồng, ID phòng, trạng thái `HOLD | ACTIVE`, `termMonths` và `endDate` theo dạng `YYYY-MM-DD`. Dữ liệu lấy từ `contracts.id`, `room_id`, `status`, `term_months`, `end_date`. Tòa và mã phòng tiếp tục lấy từ các quan hệ hiện có. Frontend cũng chấp nhận hàng từ phiên bản API cũ thiếu trường bổ sung.

Dùng hợp đồng mà `currentThread` xác định cho đúng người thuê. Chỉ bổ sung dữ liệu khi đây là hội thoại hiện hành, có `buildingId` trùng với tòa của hợp đồng và người đọc có quyền SCOPE-02. Boss có quyền toàn hệ thống. Với quản lý, dùng phạm vi tòa đang hoạt động và đang được giao theo `allowedBuildingIds`. Truy vấn trong cùng giao dịch với danh sách. Có thể đọc thêm các cột tại phép chọn Prisma hoặc truy vấn gộp theo ID của trang. `staffConversationUpdate` cũng đi qua `staffInbox` và gateway kiểm tra riêng cho từng người nhận trên socket.

**Thao tác xem.** Nút hợp đồng mở `/ql/hop-dong/:id`. Nút phòng mở hộp thoại chỉ đọc, dùng `getRoom(roomId)` trên `GET /api/v1/rooms/:id` sau khi bấm. Có thể dùng `EditDialog` của kit. Nếu quản lý vừa mất quyền hoặc bản ghi đã bị gỡ, hiển thị lỗi `OUT_OF_SCOPE` hoặc `NOT_FOUND` của API. Ẩn thông tin của hồ sơ cũ khi đổi hội thoại hay hết thời hạn xem. Cuộc trò chuyện của khách gửi thẳng cho Boss hiện “Khách chưa thuê”. Việc xem được lịch sử theo CHAT-53 tiếp tục độc lập với phạm vi hồ sơ.

## Quyết định đã có

CHAT-52/55 xác định luồng gửi văn bản và tối đa một ảnh JPG, PNG hoặc WebP cho mỗi tin. CHAT-61 và LOC-01 xác định tiếng Việt cho hộp thư nhân viên. CHAT-57 và FE-CHAT-53 xác định thao tác mở hội thoại để đánh dấu đã đọc. Các trường hợp này đã có quy tắc và không cần quyết định mới.

## CP-1 · Hộp thư và hồ sơ thuê

Một checkpoint cho thay đổi giao diện và dữ liệu đi kèm, gồm FE-CHAT-53/54/56 và phần mở rộng phép đọc của BE-CHAT-60. Chủ dự án có thể kiểm tra cả hai nút trên cùng bản chạy.

- **CHAT-50/53, SCOPE-02.** Kiểm Boss, quản lý hiện tại, quản lý cũ từng nhắn, khách chưa thuê, phòng trùng mã giữa hai tòa, hợp đồng giữ chỗ và đang thuê. Dữ liệu hồ sơ chỉ xuất hiện cho đúng hội thoại và quyền đọc. Luồng REST và sự kiện socket trả kết quả theo từng người nhận.
- **CHAT-52/54/55/56.** Gửi văn bản, chọn và bỏ ảnh, nhận tin mới, tải thêm tin cũ, xem lịch sử chỉ đọc và dừng hiển thị khi hết hạn. Trạng thái kết nối và thông báo từ API vẫn đọc được.
- **CHAT-57/61, UI-13.** Chuyển bộ lọc tòa và chưa đọc, mở liên kết `?c=` hợp lệ lẫn không hợp lệ, sau đó trở lại danh sách trên điện thoại. Kiểm đầu và cuối tháng theo giờ Hà Nội, danh sách rỗng, tên dài và ít nhất hai tin cùng ngày. Số chưa đọc trong menu đếm hội thoại, từng dòng đếm tin của hội thoại đó.
- **Kiểm tra.** Từ backend chạy `npm run test -- src/modules/chatbot/manager-chat.http.spec.ts src/modules/chatbot/manager-chat.gateway.spec.ts`, lint và build. Từ frontend chạy `node --test --test-concurrency=1 tests/p6/staff-chat.test.mjs tests/p6/manager-chat.test.mjs`, lint và build. Các ca liên quan cần đạt. Kiểm thêm bố cục hai cột và một cột bằng trình duyệt với dữ liệu thử.
