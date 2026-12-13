# Trả lời một tin nhắn trên máy tính

## Mục tiêu và phạm vi

Cho người dùng rê chuột hoặc đưa tiêu điểm bàn phím vào một tin, chọn ↩ Trả lời, xem trích dẫn cạnh ô nhập, hủy lựa chọn hoặc gửi phản hồi. Phạm vi chủ dự án đã duyệt gồm hộp thư khách/người thuê ↔ quản lý hoặc Boss (CHAT-50..62), Nội bộ (TEAM-03/08/15/19/23, FE-TEAM-12) và Trợ lý ROOMS dạng nổi hoặc toàn trang (CHAT-01/07/09/20/30, FE-CHAT-55). Dùng nhãn tiếng Việt và tiếng Anh theo LOC-01. Quyền gửi vẫn do backend kiểm tra.

## Kiến trúc

```mermaid
flowchart LR
  M[Tin gốc] --> Q[Chọn tin và hiện trích dẫn ở ô nhập]
  Q --> T[API gửi tin nội bộ]
  T --> A[Kiểm tra quyền gửi và tin gốc cùng luồng]
  A --> P[TeamMessage.payload.quote]
  P --> H[Lịch sử REST và socket]
  Q --> C[API trợ lý với ngữ cảnh trích dẫn]
  C --> B[Trợ lý nhận câu hỏi cùng ngữ cảnh]
```

| Tệp trong Source | Thay đổi |
|---|---|
| backend/src/modules/team-chat/dto/team-chat.dto.ts, team-chat.service.ts | Mở rộng SendTeamMessageDto, SendTeamDmDto và SendStaffDirectDto. Lấy tin gốc trong giao dịch đang gửi. |
| frontend/src/features/team/team-api.ts, TeamMessageItem.tsx, TeamComposer.tsx, frontend/src/pages/staff/TeamGroupPage.tsx | Hiện thao tác, lưu đích theo luồng, ghép trích dẫn vào lịch sử. |
| backend/src/modules/chatbot/dto/chat.dto.ts, chatbot.service.ts, staff-chat.service.ts, tenant-chat.service.ts | Chuyển trích dẫn thành ngữ cảnh cho đúng lượt của trợ lý. |
| frontend/src/features/public/chat.ts, ChatWidget.tsx, chat-widget.css, chat-page.css | Chia sẻ đích trả lời giữa hai cách hiển thị, phục hồi khi gửi lỗi, xóa khi đổi tài khoản. |
| frontend/src/components/, frontend/src/shared/i18n/ | Thành phần dùng chung cho nút và đoạn trích, bản dịch và chỉ báo focus. |

Hợp đồng đề xuất:

- Nội bộ: `POST /api/v1/staff/team/messages` và `POST /api/v1/staff/team/threads/:id/messages` nhận thêm `replyToMessageId?: number` (số nguyên dương). Sau khi kiểm tra quyền và tìm nguồn bằng cả `id` lẫn `threadId`, backend tự tạo `quote: { messageId: number; author: string; excerpt: string }` trong payload hiện tại. Không lấy tên, nội dung hay URL ảnh do client cung cấp. Lịch sử, response và socket trả cùng quote. Tin cũ không có quote vẫn hiển thị. Sai kiểu: `VALIDATION_FAILED`; đã có quyền gửi nhưng id nguồn không tìm được trong luồng: `NOT_FOUND` cho cả id sai luồng và id không tồn tại. Quyền truy cập tiếp tục theo TEAM-19/23. Không đổi đường dẫn ảnh hoặc gọi lại hành động của thẻ nguồn.
- Trợ lý: `POST /api/v1/{public,staff,me}/chat` nhận thêm ngữ cảnh văn bản tùy chọn `quote?: { role: 'assistant' | 'user'; excerpt: string }` cho lượt gửi hiện tại. Lời chào ban đầu cũng chọn được. Trích dẫn được xử lý như dữ liệu do người gửi cung cấp. Giữ nguyên giới hạn nội dung CHAT-01, số lượt, ảnh CHAT-11 và response `{ data: { reply: string } }`. Lịch sử giao diện theo CHAT-07 nằm trong tab.
- UI: `ReplyAction({ label, onSelect })`, `ReplyPreview({ author, excerpt, onCancel?, cancelLabel? })`. Thu nhỏ/phóng to và gửi lỗi giữ nội dung đang soạn. Đổi luồng không mang theo liên kết của luồng cũ. Đề xuất tối đa 160 ký tự cho đoạn trích, dùng nhãn loại tin khi chỉ có ảnh.

## Quyết định của chủ dự án

- Áp dụng thao tác trả lời cho cả hội thoại khách/người thuê với quản lý hoặc Boss, từ hai phía của hộp thư.
- Trong nhóm, người gửi phải chủ động gắn thẻ bot để gọi Rio. Có thể đặt thẻ ở đầu, giữa hoặc cuối phần người gửi đang nhập. Nội dung được trích dẫn và việc chọn một tin Rio làm nguồn đều không tự gọi bot. Tab riêng Rio tiếp tục theo TEAM-15.
- [ASSUMPTION] Hỗ trợ tin đang hiển thị ở luồng có quyền gửi, gồm lời chào, tin ảnh và thẻ Rio. Thẻ có đoạn tóm tắt; trích dẫn tối đa 160 ký tự hiển thị và được tính riêng với giới hạn nội dung người dùng nhập.

## Checkpoints

### CP-1 · Nội bộ lưu và trả lại trích dẫn

BE-TEAM-18, TEAM-03/08/15/19/23. Sửa DTO, service gửi tin và các test module team-chat. Done when: tại Source/backend, `npm run test -- src/modules/team-chat` qua; gửi, tải lại và sự kiện socket trả cùng nguồn. Test TEAM-03: tin chữ/tin ảnh/tin cũ, 0, số âm, số thập phân, sai luồng và id không tồn tại; giữ payload mentions. TEAM-19/23: thành viên bị bỏ khỏi nhóm và người thứ ba không đọc hoặc gửi được qua reply. TEAM-15: quản lý không gửi ở BOT_DM. TEAM-08: thêm quote vào payload vẫn giữ nguyên metadata mentions/botCommand và cơ chế ghép lệnh hiện tại. CP-1 chỉ triển khai lưu trích dẫn nội bộ. CP-4 chịu trách nhiệm đổi vị trí thẻ.

### CP-2 · Trả lời từ màn hình Nội bộ

FE-TEAM-12, TEAM-03/15/23, LOC-01. Sửa thành phần dùng chung, TeamMessageItem, TeamComposer, TeamGroupPage, team-api, CSS và bản dịch. Done when: `node --test tests/team/*.test.mjs` tại Source/frontend qua. Thử hover và Tab chọn tin, bỏ chọn, đổi tab giữa lúc soạn, lỗi gửi rồi thử lại, tin đến qua socket, đổi thread khi chờ gửi. Khi tải lại, tin trả lời vẫn có trích dẫn mà không cần trang lịch sử chứa tin gốc. Tab chỉ đọc không hiển thị nút gửi/trả lời.

### CP-3 · Trả lời trong Trợ lý ROOMS

FE-CHAT-55, CHAT-01/07/09/11/20/30, LOC-01. Sửa ChatWidget, API FE/BE và các service trợ lý, cập nhật spec và PROGRESS. Done when: `node --test tests/p6/*.test.mjs` tại Source/frontend và `npm run test -- src/modules/chatbot` tại Source/backend qua. Kiểm tra lời chào đầu tiên, reply tin cũ hơn cửa sổ lịch sử, lời nhắn ở độ dài tối đa, ảnh chỉ gửi trong lượt hiện tại, phóng to/thu nhỏ khi đang chọn, refresh và đổi tài khoản xóa trạng thái. Xác nhận model nhận nội dung nguồn và tin nhắn mới trong đúng vai trò. Kết thúc chạy lint và bộ test từng app, kiểm tra desktop bằng chuột và bàn phím.

### CP-4 · Gắn thẻ bot ở bất kỳ vị trí nào trong nội dung mới

TEAM-08/19/21. Cập nhật team-mentions.ts của cả hai app, TeamComposer, parser lệnh và các nơi chuẩn bị ngữ cảnh/lịch sử cho Rio; cập nhật docs/spec/22-team-chat.md. Đối chiếu cả thẻ bot đang hiển thị theo tên riêng và cách gõ @bot. FE gợi ý theo vị trí con trỏ; BE kiểm tra ranh giới từ và phân biệt thẻ người thật có tên trùng. Phần câu hỏi ở trước và sau thẻ đều tới Rio. Mỗi tin kích hoạt nhiều nhất một lần. Các phép dò chỉ đọc thân tin mới. Cùng kiểm tra luồng lệnh hiện có và lịch sử để tin trước khi nâng cấp tiếp tục khớp với phản hồi cũ.

Chạy các bài TEAM-08/21 trong bộ test team-chat của BE và tests/team của FE. Kiểm tra thẻ đầu/giữa/cuối, quanh dấu câu và emoji, mention người + bot, tên bot đã đổi, tên người trùng, lặp thẻ, email chứa @bot, trích dẫn chứa thẻ. Gửi reply chỉ trích dẫn Rio phải tạo đúng một tin do người dùng gửi và không kích hoạt Rio.

### CP-5 · Lưu liên kết của hộp thư khách/người thuê ↔ quản lý

CHAT-50/52/53/54/55/56/62. chat_messages hiện có body, imageAssetId và conversationId. Đề xuất thêm cột nullable reply_to_message_id liên kết với nguồn cùng hội thoại; các bản ghi hiện có nhận null. Trước khi sửa schema hoặc tạo migration, trình thiết kế cột, ràng buộc và hành vi khi xóa nguồn để chủ dự án duyệt theo quy tắc 7. Trước khi áp migration lên một DB, xin phép riêng với tên môi trường và lệnh cụ thể. Không chạy migrate trên DB trong checkpoint trước khi được phép.

Tệp liên quan gồm Source/backend/prisma/schema.prisma, migrations, kiểm tra ràng buộc, modules/chatbot/dto/manager-chat.dto.ts, manager-chat.service.ts, manager-chat.events.ts và manager-chat.http.spec.ts. Hai route POST gửi tin của khách và staff trong CHAT-52 nhận replyToMessageId?: number; kiểm tra quyền gửi và id nguồn cùng conversationId trong giao dịch. GET lịch sử, kết quả POST và sự kiện socket có cùng đoạn trích từ nguồn được phép đọc. Loại bỏ URL, id asset và nội dung nhạy cảm khỏi log; không sao chép ảnh hoặc gửi tin sang model. Hành vi của luồng lưu trữ, chuyển tòa hoặc chuyển hội thoại Boss sang quản lý tiếp tục theo CHAT-53/56.

Done when: npm run test -- src/modules/chatbot và node prisma/check-constraints.mjs . prisma (ở DB được phép) qua. Bao phủ id thuộc hội thoại khác, người thuê khác, quản lý tòa khác, hội thoại lưu trữ chỉ đọc, nguồn cũ trước migration, lịch sử phân trang. Kiểm tra gửi reply thực sự tính là lượt trao đổi mới theo CHAT-56; chỉ chọn/xem trích dẫn giữ nguyên thời hạn. Sau khi purge do đủ 90 ngày hoặc chuyển tòa, mọi liên kết và trích dẫn liên quan biến mất cùng tin gốc. Socket và thông báo theo các quyền, nhịp đếm hiện có.

### CP-6 · Trích dẫn ở cả hai đầu hộp thư

CHAT-50/52/53/56/58/62, FE-CHAT-55/56, LOC-01. Áp dụng nút/đoạn trích của CP-2 cho ManagerChatPanel.tsx và StaffChatInboxPage.tsx. Mở rộng manager-chat.ts, staff-chat.ts, bản dịch, các test trong tests/p6 và tài liệu tiến độ. Chạy node --test tests/p6/*.test.mjs, lint, build và test frontend; kiểm tra thủ công hai tài khoản thuộc đúng hội thoại.

Xác nhận reply chữ/ảnh gửi được theo hai chiều, tải lại và lịch sử cũ hiển thị đúng, chuyển hội thoại hoặc đóng phiên loại bỏ bản nháp sai nguồn, đổi quyền trước lúc gửi báo lỗi và không đăng tin. Khi luồng hết hạn, đã lưu trữ hoặc chuyển tòa, FE xóa trích dẫn không còn được phép và tuân theo trạng thái đóng/đọc của CHAT-53/56. Kiểm tra thao tác gửi bằng bàn phím và rê chuột với cả hai ngôn ngữ.