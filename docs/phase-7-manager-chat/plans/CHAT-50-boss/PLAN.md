# Tin nhắn của khách đến Boss

## Mục tiêu và phạm vi

Theo quyết định ngày 03/12/2026, khách đã đăng nhập chưa thuê và người thuê đã hết hợp đồng được nhắn riêng với Boss. Người thuê có hợp đồng đủ điều kiện dùng luồng quản lý hiện tại. Boss và quản lý dùng hộp thư nhân viên. Khách chưa đăng nhập được hỏi chatbot và thấy “Liên hệ hotline”. Áp dụng cho CHAT-09, CHAT-50..62 và LOC-01.

## Kiến trúc

```mermaid
flowchart TD
    A["Chatbox hoặc trang trò chuyện"] --> B{"Phiên đăng nhập"}
    B -->|Chưa đăng nhập| C["Hotline công khai"]
    B -->|Khách hoặc người thuê| D{"Backend xét hợp đồng"}
    B -->|Nhân viên| E["Hộp thư theo quyền"]
    D -->|Đủ điều kiện CHAT-50| F["Cuộc chat của tòa"]
    D -->|Chưa thuê hoặc hết hợp đồng| G["Cuộc chat riêng với Boss"]
    G -->|Bắt đầu thuê| F
    F --> E
    G --> H["Chỉ Boss trong hộp thư"]
```

| Đường dẫn | Trách nhiệm |
|---|---|
| `Source/backend/prisma/schema.prisma`, `prisma/migrations/`, `prisma/check-constraints.mjs` trong backend | Cho phép một cuộc trò chuyện với Boss cho từng tài khoản và giữ khóa ngoại của các cuộc chat theo tòa. |
| `Source/backend/src/modules/chatbot/tenant-manager-chat.controller.ts`, `manager-chat.service.ts`, `manager-chat.visibility.ts`, `manager-chat-locks.ts` | Mở nhóm endpoint chat trực tiếp cho GUEST và TENANT, xác định người nhận ở BE, phân biệt phạm vi đọc và quyền gửi. |
| `Source/backend/src/modules/chatbot/manager-chat.gateway.ts`, `manager-chat-notices.ts`, `Source/backend/src/jobs/chat-purge.job.ts` | Kiểm tra giống REST cho socket, email cho đúng người, giữ quy tắc hết hạn. |
| `Source/frontend/src/app/AppChatLayout.tsx`, `features/public/ChatWidget.tsx`, `ManagerChatPanel.tsx`, `manager-chat.ts`, `use-manager-chat-socket.ts`, `shared/i18n/{vi,en}.ts` trong frontend | Phân biệt đăng nhập với quyền thuê, giữ chatbot đúng vai trò, mở đúng hội thoại, gọi hotline từ cấu hình. |
| `Source/frontend/src/features/public/staff-chat.ts`, `Source/frontend/src/pages/staff/StaffChatInboxPage.tsx` | Hiển thị yêu cầu trực tiếp với Boss khi thiếu tên tòa/phòng. |
| `docs/spec/21-chatbot.md`, các file `feature_chatbot.md`, `PROGRESS.md` | Ghi quyết định, kiểm thử và checkpoint. |

### Dữ liệu và giao thức

Đề xuất `chat_conversations.building_id` cho phép NULL để biểu diễn cuộc chat riêng với Boss. `tenant_id` đã trỏ tới `users.id`. Chỉ mục duy nhất có điều kiện trên `tenant_id WHERE building_id IS NULL` bảo vệ hai lượt mở đồng thời. Giữ khóa ngoại của tòa. Với phương án lưu trữ ở dưới, thay chỉ mục duy nhất theo tài khoản/tòa bằng chỉ mục duy nhất cho luồng hiện hành của cặp đó. Tất cả dòng hiện có tiếp tục thuộc tòa ban đầu. Phải có xác nhận trước khi sửa schema và trước khi chạy migration trên cơ sở dữ liệu cụ thể.

Tiếp tục dùng GET/POST `/api/v1/me/chat/manager` và các endpoint messages/read/photo-sign/image gắn với ID theo CHAT-52/55. POST nhận `{ source: 'DIRECT' | 'BOT_HANDOFF' }`. BE quyết định đích nhận từ tài khoản và hợp đồng mỗi lần mở/gửi. Bảo vệ nguyên trạng endpoint trợ lý người thuê `POST /me/chat`. Trạng thái và bản tóm tắt hội thoại cần phân biệt `'BOSS' | 'BUILDING'`; đích BOSS trả `buildingId`, `buildingName`, `roomCode` là null. Bộ lọc theo tòa chỉ khớp hội thoại có đúng mã tòa. Truy cập sai đối tượng trả `NOT_FOUND`, thiếu JWT trả `UNAUTHORIZED`, gửi vào lịch sử chỉ đọc trả `CONFLICT_STATE`.

Truy vấn nhân viên, bộ đếm chưa đọc, kiểm tra nhận sự kiện, ký ảnh và gửi email phải cùng dùng quy tắc riêng với Boss. Không suy quyền tham gia từ việc quản lý từng gửi tin ở cuộc hội thoại khác. Liên kết thông báo phải mở được đối với khách đăng nhập, ví dụ trang hội thoại có ID thay cho đường dẫn bắt buộc quyền thuê. Ảnh và thời gian giữ 90 ngày áp dụng CHAT-55/56. Tách lọc chuyển tòa khỏi lọc hết hạn cho cuộc chat Boss trong job dọn và khi mở lại. Tránh lấy dòng Boss làm tòa cũ khi GUEST chuyển thành TENANT trên cùng tài khoản.

### Khi bắt đầu thuê hoặc thuê lại

Chủ dự án đã chốt: khi khách bắt đầu thuê, người thuê giữ lịch sử đã trao đổi với Boss, quản lý phụ trách tòa được thấy lịch sử này và nhận các tin mới. Nếu tòa chưa có quản lý hoạt động, Boss phụ trách theo SCOPE-04. Với hợp đồng hết hạn, người dùng mở luồng Boss riêng để gửi tin tiếp theo.

1. BE xác định hợp đồng đủ điều kiện bằng cùng quy tắc CHAT-50 và A-36. Khi có hợp đồng đó, khóa theo tài khoản, đọc lại hợp đồng và luồng Boss trong một giao dịch, rồi gán luồng Boss còn hạn cho tòa. Chuyển một lần cả khi nhiều tab gửi đồng thời hoặc phía khách chưa mở lại chat. Áp dụng tại thay đổi hợp đồng/role, khi truy cập REST, khi kiểm tra socket và từ hộp thư quản lý; hoàn tất giao dịch trước khi thông báo hoặc gửi sự kiện.
2. Giữ ID cuộc chat, ID và tác giả của từng tin, thư mục ảnh riêng tư, mốc đã đọc của khách và thời điểm trao đổi thật. Việc bàn giao không kéo dài thời hạn 90 ngày. Lịch sử đã hết hạn không được khôi phục bằng thao tác thuê phòng. Xét lại quyền và dấu đã đọc của bên nhận để lượt đọc trước đó của Boss không che bộ đếm tin chưa đọc của quản lý. Nội dung tư vấn chỉ hiện với khách, Boss và nhân viên được phép theo CHAT-53, ở đúng tòa sau bàn giao.
3. Nếu khách thuê lại cùng tòa và đã có một hội thoại tòa còn hạn, vẫn giữ được cả hai lịch sử bằng ID cũ. Phương án mô hình là thêm trạng thái lưu trữ trên cuộc chat, duy nhất theo tài khoản/tòa cho các dòng hiện hành qua chỉ mục có điều kiện. Đổi hội thoại tòa cũ sang chỉ đọc trước, rồi giao luồng Boss hiện hành cho quản lý trong cùng giao dịch. Trang chat có thể đặt “Xem trao đổi trước đó” trong cùng màn hình và lấy từng phần theo ID mà backend cho phép; tin gửi mới đi vào luồng được bàn giao. Mỗi luồng giữ nguyên thời hạn và phân trang riêng. Cập nhật hợp đồng DTO cho phép lấy các liên kết lịch sử đã phân quyền. Cần phản ánh thay đổi chỉ mục/field bổ sung trong phạm vi duyệt schema.
4. Khi khách rời tòa, các tin tiếp theo vào một luồng Boss riêng; quản lý cũ tiếp tục đọc lịch sử theo quyền CHAT-53 và quy định lưu trữ có sẵn. Khi chuyển sang một tòa khác, chỉ luồng Boss riêng trong khoảng chưa thuê được bàn giao; lịch sử của tòa trước xử lý theo CHAT-56. Job dọn nhận diện riêng luồng đã lưu trữ cùng tòa còn hạn, luồng hết hạn, và luồng thật sự phải xóa vì chuyển tòa. Bảo vệ phần dọn Cloudinary trước trường hợp purge chạy đồng thời với bàn giao.

## Phê duyệt và giả định

- CP-2 cần quyết định của chủ dự án cho phép sửa schema và tạo file migration, sau đó xác nhận riêng khi áp dụng trên database.
- Quyết định bàn giao khi bắt đầu thuê đã được xác nhận. CP-3 kiểm thử cả GUEST chuyển thành TENANT và tài khoản đã có role TENANT ký lại sau thời gian ngừng thuê.
- [ASSUMPTION] Áp dụng A-36 cho hợp đồng HOLD tại tòa đủ điều kiện. Tài khoản staff tiếp tục dùng hộp thư theo CHAT-61.

## Checkpoints

1. **CP-1 · FE-CHAT-55, CHAT-09**. ChatWidget, host, bản dịch, test widget/route. Khách chưa đăng nhập thấy “Liên hệ hotline” ở cả hai giao diện, mở số được cấu hình, chatbot công khai vẫn gửi được câu hỏi. Kiểm tra deep link kênh quản lý và lúc tải/lỗi cấu hình liên hệ. Từ frontend chạy `npm run lint` và test widget, dự kiến đạt.
2. **CP-2 · CHAT-50/51, DB-03**. Sau xác nhận schema, thêm migration và kiểm tra ràng buộc. Hai lần mở đồng thời cho cùng khách chỉ tạo một cuộc chat với Boss, hai khách được hai dòng riêng. ID và tin nhắn cũ giữ nguyên. Sau xác nhận database, chạy `node prisma/check-constraints.mjs . prisma` từ backend trên DB kiểm thử và đối chiếu dữ liệu trước/sau.
3. **CP-3 · BE/FE-CHAT-50..54, CHAT-52..62**. Sửa REST, socket, dọn lịch sử, thông báo, tài khoản khách và hộp thư Boss. Kiểm thử riêng với khách, tenant hết hợp đồng, tenant HOLD/ACTIVE, staff từng tham gia tòa, Boss. Kiểm tra cả gửi/đọc/ký ảnh, lịch sử bằng ID, danh sách, đếm tin mới, email, chuyển vai trò và truy cập chéo. Khóa gửi vào cuộc trò chuyện đã đổi phạm vi. Từ backend chạy `npm run lint`, `npm run test`, `npm run build`; từ frontend chạy `npm run lint`, `npm run test:components`, `npm run build`; ghi kết quả thực.
4. **CP-4 · QA-CHAT-50**. Dùng phiên khách, Boss và quản lý. Trước khi khách thuê, chỉ khách và Boss đọc được tin và ảnh. Sau khi khách có hợp đồng đủ điều kiện, đúng quản lý thấy tin cũ, khách thấy nguyên lịch sử và hai bên gửi nhận tiếp được. Kiểm tra cả thuê lại cùng tòa khi đã có tin từ lần trước, ký hợp đồng trong lúc hai tab đang gửi tin, truy cập của quản lý tòa khác, chuyển tòa và mốc hết hạn 90 ngày. Khi hết hợp đồng, chỉ khách và Boss thấy luồng tư vấn mới. Kiểm tra hotline khi đăng xuất, mở rộng/thu nhỏ và kết nối lại sau bàn giao. Mời reviewer rà soát phân quyền trước khi báo chủ dự án.
