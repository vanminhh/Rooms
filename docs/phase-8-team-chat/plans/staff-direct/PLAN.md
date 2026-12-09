# Tin nhắn riêng giữa nhân viên trên trang Nội bộ

## Mục tiêu

**TEAM-23** bổ sung hội thoại riêng cho Boss với quản lý và cho hai quản lý, kể cả khi phụ trách các tòa khác nhau. Trên `/ql/nhom`, người dùng chạm tên một nhân viên khác để mở hoặc chọn lại tab mang tên người đó. Tab nằm sau Nhóm Rooms và tab bot mang tên hiện tại, ví dụ Rio (TEAM-14/22). Điểm mở là tên người trong chat, không cần nút soạn mới. Phạm vi là module `team-chat` của nhân viên.

Người mở thấy tab ngay. Người nhận chưa từng mở sẽ thấy tab mang tên người gửi và chấm đỏ ngay khi có tin đầu. Tab đang xem giữ nguyên. Chấm đỏ dựa trên số tin chưa đọc của chính người xem, đồng bộ khi tải lại hoặc trở lại sau khi mất mạng. Chỉ hai tài khoản của cặp được thấy tin, tab và số chưa đọc, kể cả khi người thứ ba là Boss.

## Kiến trúc và hợp đồng

```mermaid
flowchart TD
    N["Chạm tên nhân viên"] --> O["Mở đúng cặp tài khoản"]
    O --> S["Chọn tab của người vừa chạm"]
    S --> W["Gửi riêng qua REST"]
    W --> T["Lưu tin trong team_messages"]
    T --> E["Phát sự kiện sau commit"]
    E --> P["Kiểm tra từng người nhận"]
    P --> A["Cập nhật tab trên thiết bị của hai người"]
    T --> L["Danh sách, lịch sử và mốc đọc"]
    L --> A
```

Các đường dẫn dưới đây tính từ `/api/v1/staff/team`. Dùng JWT, `Cache-Control: no-store`, cấu trúc JSON `{data}` và các mã lỗi hiện có (API-01..04, TEAM-01/03..05).

| Đường dẫn | Dữ liệu và kết quả |
| --- | --- |
| `POST /threads/direct/:id` | `:id` là ID người đối thoại, không có body. Trả 200 `{data:{thread}}` cho cả lần mở đầu và mở lại. ID ngoài khoảng 1..2147483647 hoặc chính mình trả 400 `VALIDATION_FAILED`. Người không đủ điều kiện hoặc không tồn tại trả 404 `NOT_FOUND`. |
| `GET /threads` | Trả 200 `{data:{threads}}`. Lời gọi của giao diện cũ chỉ nhận GROUP và BOT_DM mà người dùng được phép xem. |
| `GET /threads?includeDirect=true` | Giao diện mới yêu cầu tab riêng. Máy chủ hỗ trợ trả 200 `{data:{threads,directMessaging:true}}`, kể cả khi người dùng chưa có hội thoại riêng. Sau các tab GROUP/BOT_DM hiện có, mỗi STAFF_DM trả `id, kind, title, peer:{userId,fullName}, canSend, unread, lastMessageAt`. `title` là tên hiện tại của đối phương. |
| `GET /threads/:id/messages?beforeId=` | 200 `{data:{messages,hasMore}}`, 50 tin mới nhất trước. Thêm `senderId: number \| null` vào `TeamMessageView` dùng chung REST/socket, dùng ID để mở đúng người ngay cả khi trùng tên. |
| `POST /threads/:id/messages` | 201 `{data:{message}}`. Với STAFF_DM, ghi `TEXT` có `senderId` từ JWT. Văn bản được trim, dài 1–2000 ký tự Unicode, cấm NUL. Tệp ảnh theo quyết định bên dưới. Máy chủ chọn nhánh xử lý theo loại hội thoại đã xác thực. |
| `POST /threads/:id/read` | STAFF_DM nhận `{throughMessageId}` là ID tin mới nhất đã hiển thị trong tab đang xem, trả 200 `{data:{ok:true}}`. Mốc của người gọi chỉ tăng trong đúng hội thoại này. ID tin thuộc hội thoại khác hoặc không tồn tại trả 404. GROUP/BOT_DM tiếp tục nhận lời gọi hiện tại. |
| Ảnh, nếu được duyệt | `POST /threads/:id/photo-sign` trả 200 chữ ký tải lên cho cặp có quyền gửi. `GET /messages/:id/image` trả 200 `{data:{url,expiresAt}}` cho người có quyền đọc tin đó. Dùng cấu trúc metadata ảnh hiện có của TEAM-18. |

**Dữ liệu.** Thêm `STAFF_DM` vào `TeamThreadKind` và hai cột `participant_low_id`, `participant_high_id` vào `team_threads`, FK tới `users.id` với `ON DELETE RESTRICT`. CHECK quy định GROUP có ba ID rỗng, BOT_DM chỉ có `user_id`, STAFF_DM có hai participant khác null với `low < high` và `user_id` rỗng. Tạo unique index cho cặp và index cho phía high. Giữ hai unique index GROUP/BOT_DM và CHECK bộ nhớ bot. Thêm `team_read_marks.last_read_message_id` kiểu Int nullable, tham chiếu `team_messages.id`. Giá trị null hợp lệ cho toàn bộ dữ liệu cũ. Migration commit việc thêm giá trị enum trước khi dùng nó trong CHECK hoặc index PostgreSQL.

**Mở và gửi.** Trong giao dịch, khóa hai dòng tài khoản theo thứ tự ID rồi kiểm tra vai trò, `is_active` và điều kiện thành viên đã chốt. Ghi cặp chuẩn bằng unique index với xử lý xung đột rồi đọc lại cùng ID. Tạo dòng `team_read_marks` cho người vừa mở nếu còn thiếu. Mốc ID ban đầu là null, mọi tin chưa đọc vẫn được tính. Khi gửi, khóa dòng hội thoại trước khi cấp ID tin để các tin cùng hội thoại có thứ tự ID trùng thứ tự commit.

**Truy vấn.** Với STAFF_DM, áp dụng tại DB `kind = STAFF_DM AND (participant_low_id = me OR participant_high_id = me)` trước khi lấy tên, lịch sử hoặc số lượng. Danh sách thêm điều kiện “đã có tin **hoặc** có dòng mốc đọc của tôi”. Đếm tin chưa đọc theo `thread_id`, `sender_id <> me`, `id > COALESCE(last_read_message_id,0)` tại mốc của `(thread_id, me)`. Lịch sử lọc theo `thread_id` đã cấp quyền và `id < beforeId`. Ghi mốc đọc kiểm tra đúng `(thread_id, throughMessageId)` và người gọi trong cùng giao dịch. Truy vấn ảnh kiểm tra thread của tin chứa ảnh. `assertThreadAccess` xử lý tường minh ba loại, mặc định 404. Người ngoài cặp truy cập bằng ID nhận cùng 404 như ID không tồn tại.

**Socket và quyền riêng tư.** Gateway `/team` xác thực lại JWT, tài khoản và quyền trên đúng thread trước từng lần phát `message` sau commit. Sự kiện `read` chỉ tới các phiên của người đọc. Mở tab trống chỉ cập nhật cho người mở. Khi kết nối lại hoặc sau 15 giây polling, danh sách và lịch sử được làm mới theo `authScopeKey` và `thread.id`. Gửi `@bot`, `@Rio` hay lệnh ghi nhớ trong STAFF_DM chỉ tạo tin của người gửi. Bộ nhớ, công cụ đọc nhóm, Claude, log và audit đều nằm ngoài luồng dữ liệu tin riêng (TEAM-17). Trước lần tạo STAFF_DM đầu tiên, mọi bản API đang phục vụ và bản dùng khi quay lui phải có kiểm tra quyền tường minh.

**Hiển thị.** `TeamGroupPage` lưu `selectedThreadId`. Giao diện mới chỉ cho bấm tên khi phản hồi danh sách có `directMessaging === true`. Nếu máy chủ cũ chỉ trả `{data:{threads}}`, tên người hiển thị dưới dạng văn bản và giao diện chỉ cho gửi vào các tab được hỗ trợ. Khi có cờ, `TeamThread` truyền `onOpenDirect(peerUserId: number)` tới `TeamMessageItem` để mở từ tên tác giả TEXT của người khác. Tên trong danh sách thành viên sẵn có cũng dùng ID. «Bạn» và tác giả bot là nhãn. Gợi ý khi gõ @ vẫn chèn thẻ nhắc tên (TEAM-21).

`FilterChip` mang chấm đỏ và nhãn đọc màn hình cho số tin chưa đọc. Sau khi ghi mốc đến tin mới nhất đã hiển thị, chỉ chấm của tab vừa đọc biến mất nếu hội thoại đó đã hết tin chưa đọc. Tab khác tiếp tục hiện chấm. Tin của cùng hội thoại đến sau mốc vẫn được tính. Tên của Rio và tên người thật được phân biệt bằng loại và ID hội thoại. Khi chuyển tài khoản hoặc bị từ chối quyền, bỏ dữ liệu cũ theo phạm vi tài khoản.

| Tệp dự kiến | Mục đích |
| --- | --- |
| `docs/spec/{02-database,22-team-chat,30-frontend}.md`, `feature_team-chat.md` ở hai ứng dụng | Ghi TEAM-23, giao diện, ràng buộc và mã công việc mới. |
| `Source/backend/prisma/{schema.prisma,constraints.sql,check-constraints.mjs,migrations/}` | Lưu cặp, mốc đọc, kiểm tra schema mới và dữ liệu cũ. |
| `Source/backend/src/modules/team-chat/{team-membership,team-chat.controller,team-chat.service,team-chat.events,team-message-view,dto/team-chat.dto}.ts` | Mở cặp, quyền, REST, mốc đọc và dữ liệu hiển thị. Rà `team-chat.gateway.ts` và các lần gọi bot. |
| `Source/frontend/src/pages/staff/TeamGroupPage.tsx`, `Source/frontend/src/features/team/{team-api.ts,use-team-workspace.ts,TeamThread.tsx,TeamComposer.tsx,TeamMessageItem.tsx,TeamMembersDialog.tsx,team.css}` | Mở từ tên, nhiều tab theo ID, chấm đỏ, gửi và đồng bộ. |
| `Source/backend/src/modules/team-chat/*spec.ts`, `Source/frontend/tests/team/*test.mjs`, `docs/phase-8-team-chat/{PROGRESS.md,p8-qa-checklist.md}` | Kiểm tra API, socket, UI và ghi kết quả ở từng checkpoint. |

## Quyết định cần chốt

1. **Thành viên rời Nhóm (CP-2/3).** A. Mọi Boss/quản lý còn hoạt động tiếp tục mở và gửi tin riêng. B. Cần cả hai còn trong Nhóm để mở/gửi. Theo TEAM-01/19, tài khoản bị khóa/xóa mất quyền truy cập và socket của chính mình. **[ASSUMPTION]** Người còn hoạt động vẫn được đọc lịch sử đã tham gia và thấy `canSend:false` khi đối phương bị khóa/xóa. Gửi tới hội thoại chỉ đọc trả 409 `CONFLICT_STATE` sau khi xác nhận người gọi là người tham gia.
2. **Nội dung tin (CP-2/3).** A. Chỉ văn bản, gửi ảnh hoặc trường thừa trả 400. B. Văn bản, một ảnh hoặc cả hai theo TEAM-18. Với B, dùng `signChatPhoto` và `verifyChatPhoto` thẩm định ảnh authenticated đúng thread/người gửi, kiểm lại quyền trước khi ghi sau I/O Cloudinary. Áp dụng JPG/PNG/WebP tối đa 5 MB, URL xem tối đa 5 phút, lệnh dọn ảnh 90 ngày hiện có. Route ký ảnh hiện tại của Nhóm luôn gắn với GROUP.
3. **Quy tắc 7 (CP-1).** Xin duyệt trước khi sửa schema/tạo migration. Việc áp dụng vào từng database cần phê duyệt riêng, có đích cụ thể. Các ID công việc dưới đây là ID mới dành cho TEAM-23.

## Checkpoints

| Mốc | Hoàn tất khi | Kịch bản kiểm chứng |
| --- | --- | --- |
| **CP-1 · SPEC-TEAM-02, BE-TEAM-18** — đặc tả và dữ liệu | Sau duyệt schema, chạy `npx --no-install prisma validate` và `node prisma/check-constraints.mjs . prisma` tại `Source/backend`. Tất cả ca đạt. Kiểm tra migration trên PostgreSQL nhúng từ cấu trúc ngay trước thay đổi. | Theo TEAM-02/05/15/20/23, GROUP/BOT_DM cũ và hai dạng cặp hợp lệ đều được chấp nhận. Thiếu ID, chính mình, cặp đảo/lặp và FK sai bị chặn. Mốc đọc cũ hợp lệ. Dừng báo cáo trước khi áp dụng lên DB được chỉ định. |
| **CP-2 · BE-TEAM-18** — HTTP, quyền và socket | Tại `Source/backend` chạy `npm run test -- src/modules/team-chat`, `npm run lint` và `npm run build`. Các test mới có mã TEAM-23 và đều đạt. | Theo TEAM-01/03..05/15/17..19/23, A và B mở cùng lúc được một ID. Kiểm tra ba trạng thái tab trống, có tin, đã đọc. Kiểm tra từ chối REST/socket của Boss hoặc quản lý thứ ba, tenant/guest, tài khoản vừa bị khóa. Kiểm tra quyền sau khi rời Nhóm. Thử độ dài 0/1/2000/2001, emoji, NUL và `@Rio` không gọi bot. Nếu có ảnh, thử ảnh sai cặp/người gửi và đã hết hạn. Tin cùng thời gian, tin đến khi đang ghi mốc và mốc cũ của thiết bị thứ hai đều giữ đúng số chưa đọc. |
| **CP-3 · FE-TEAM-12, QA-TEAM-03** — tab, chấm đỏ và nghiệm thu | Tại `Source/frontend` chạy `npm run test:components`, `npm run lint`, `npm run build`. Chạy `npm run test` tại backend và ghi kết quả vào PROGRESS. | Theo TEAM-04/05/14/21..23 và KIT-05, dùng ba phiên Boss, quản lý A và B trên desktop/360 px. A bấm tên B hai lần chỉ có một tab. B đang ở Rio nhận tab tên A có chấm, vẫn ở Rio. B rời mạng nhận thêm tin, vào lại còn chấm. Chấm trên tab của A hết khi B đọc. Boss chỉ thấy các cuộc của mình. Thử hai người trùng tên, tên người trùng Rio, nhiều tab và mốc nửa đêm Hà Nội. |

Ở CP-2/3, kiểm tra thêm TEAM-23 khi triển khai lệch phiên bản. Máy chủ mới trả đúng danh sách cũ nếu thiếu `includeDirect=true`, kể cả tài khoản đã có tin riêng. Giao diện mới gặp phản hồi thiếu cờ sẽ hiển thị tên dạng văn bản. Khi cả hai bên hỗ trợ, tạo hai tab cùng có tin chưa đọc, mở một tab và xác nhận chỉ chấm trên tab đó hết.
