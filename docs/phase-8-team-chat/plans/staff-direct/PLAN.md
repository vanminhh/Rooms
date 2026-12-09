# TEAM-23 · Tin nhắn riêng giữa nhân viên trên trang Nội bộ

## Mục tiêu và phạm vi

Trên `/ql/nhom`, Boss và quản lý, hoặc hai quản lý, mở hội thoại riêng bằng cách bấm tên người kia trong danh sách «Thành viên» hoặc trong tin chat. Mỗi cặp có đúng một tab mang tên đối phương, cạnh Nhóm Rooms và bot (ví dụ Rio). Mở lại từ bất kỳ điểm nào sẽ chọn đúng tab cũ. Chỉ người mở thấy tab trống. Khi có tin đầu, người nhận thấy tab mới và chấm đỏ, vẫn ở tab hiện tại và giữ nguyên bản nháp. Chỉ hai tài khoản của cặp được xem tab, lịch sử, số chưa đọc và ảnh.

Hai người còn hoạt động có thể mở và gửi riêng dù phụ trách hai tòa khác nhau hoặc đã rời Nhóm Rooms. Một tin riêng chứa chữ, từ một đến năm ảnh theo thứ tự chọn, hoặc cả chữ và ảnh. Tin nhiều ảnh có một ID, một thời điểm và được tính là một tin chưa đọc. GROUP, BOT_DM, quản lý thành viên và danh sách công việc giữ hợp đồng hiện tại (TEAM-01..05/14/15/18/19/21/22).

## Kiến trúc và hợp đồng

```mermaid
flowchart TD
    N["Tên trong danh sách hoặc chat"] --> O["Mở cặp theo ID"]
    O --> A["Tab của người mở"]
    A --> G["Kiểm tra quyền gửi"]
    G --> I["Xác minh các ảnh đã tải"]
    I --> T["Ghi một tin và các vị trí ảnh"]
    G --> T
    T --> S["Phát sau commit cho hai người"]
    T --> H["Lịch sử và mốc đọc theo người"]
    S --> B["Tab và chấm đỏ người nhận"]
    H --> B
```

Các route tính từ `/api/v1/staff/team`, dùng JWT, `Cache-Control: no-store`, JSON `{data}` và lỗi API-01..04.

| Route | Dữ liệu và kết quả |
| --- | --- |
| `POST /threads/direct/:id` | ID đối phương, không có body. Trả 200 `{data:{thread}}` cho cả lần đầu và mở lại. Chính mình hoặc ID ngoài 1..2147483647 trả 400 `VALIDATION_FAILED`; không tồn tại hoặc không đủ quyền mở trả 404 `NOT_FOUND`. |
| `GET /threads` | 200 `{data:{threads}}` chứa GROUP/BOT_DM theo quyền và thứ tự hiện có. |
| `GET /threads?includeDirect=true` | 200 `{data:{threads,directMessaging:true}}`. Sau các tab mặc định, mỗi STAFF_DM có `id, kind, title, peer:{userId,fullName}, canSend, unread, lastMessageId, lastMessageAt`. Lấy tên hiện tại theo ID đối phương. Chỉ liệt kê nếu đã có tin hoặc có dòng mốc đọc của chính người gọi. |
| `GET /contacts` | 200 `{data:{contacts}}`. Trả ID, tên và vai trò của Boss và quản lý đang hoạt động khác người gọi, kể cả khi người gọi không ở trong Nhóm Rooms. |
| `GET /threads/:id/messages?beforeId=` | 200 `{data:{messages,hasMore}}`. Tối đa 50 tin mới nhất trước, dùng `id < beforeId`. Dùng `senderId` hiện có cho REST và socket. Với tin riêng, thêm `images: {position:number, expired:boolean}[]` theo thứ tự. Giữ `hasImage/imageExpired` mô tả ảnh đầu, không gửi asset ID hoặc URL đã ký qua socket/lịch sử. |
| `POST /threads/:id/messages` | 201 `{data:{message}}`. STAFF_DM nhận `{body?:string, images?:ManagerChatPhotoDto[]}`, tạo một TEXT với `senderId` từ JWT. Nếu có chữ, trim còn 1–2000 ký tự Unicode, cấm NUL. Tối đa 5 ảnh. Rỗng cả chữ lẫn ảnh, ảnh lặp, trường thừa hoặc sai kiểu trả 400 `VALIDATION_FAILED`. Xác thực loại thread trước khi chọn nhánh DTO: BOT_DM tiếp tục chỉ nhận chữ; GROUP gửi qua `POST /messages` với trường `image?` đơn. |
| `POST /threads/:id/read` | STAFF_DM nhận `{throughMessageId}` là ID tin mới nhất đã hiển thị trong tab đang xem. Trả 200 `{data:{ok:true}}`; tin thuộc thread khác/không tồn tại trả 404. GROUP/BOT_DM tiếp tục nhận lời gọi hiện tại. |
| `POST /threads/:id/photo-sign` | 200, chữ ký tải từng ảnh riêng, theo quyền gửi của cặp. `POST /photo-sign` hiện tại vẫn ký cho GROUP theo TEAM-19. |
| `GET /messages/:id/image` và `GET /messages/:id/images/:position` | Route cũ lấy ảnh 1; route theo vị trí lấy 1..5. Trả 200 `{data:{url,expiresAt}}`, URL ký tối đa 5 phút. Kiểm tra quyền đọc thread chứa tin trước khi trả URL. Ảnh thiếu, đã hủy hoặc người ngoài cặp nhận 404. |

### Dữ liệu và giao dịch

- Thêm `STAFF_DM` vào `TeamThreadKind`; commit giá trị enum trước khi dùng nó trong CHECK/index PostgreSQL. Thêm hai FK nullable `team_threads.participant_low_id`, `participant_high_id` tới `users.id` với RESTRICT. CHECK: GROUP có cả ba ID null; BOT_DM chỉ có `user_id`; STAFF_DM có `user_id` null và đủ hai ID với `low < high`. UNIQUE trên cặp, index cho phía high. Giữ unique GROUP, chủ BOT_DM và CHECK bộ nhớ bot.
- Thêm `team_read_marks.last_read_message_id` nullable, UNIQUE trên `team_messages(thread_id,id)` để làm đích của FK ghép `(thread_id,last_read_message_id)`. Dữ liệu mốc cũ với ID null hợp lệ. Mở tab ghi dòng mốc rỗng chỉ cho người vừa mở, giữ nguyên mốc nếu đã có. Đếm tin của đối phương sau ID mốc. Khi đọc, ghi giá trị lớn nhất giữa mốc đã lưu và ID đã hiển thị, chỉ cho cặp `(thread_id, me)`.
- Thêm `team_message_photos(message_id, position, asset_id, deleted_at)`. FK tới tin, khóa chính `(message_id,position)`, CHECK `position BETWEEN 1 AND 5`, UNIQUE toàn bảng trên `asset_id` (varchar 64). Dùng lại `team_messages.image_asset_id/image_deleted_at` cho ảnh số 1 để giữ CHECK nội dung TEXT và hỗ trợ ứng dụng/dữ liệu hiện có. Trong migration, backfill vị trí 1 cho mọi ảnh cũ, gồm cả ảnh đã hủy; thiết lập trigger trong cùng giao dịch để mọi lần ghi cột chính đều tạo/cập nhật vị trí 1, kể cả từ phiên bản cũ. Khi cập nhật ngày hủy, chỉ cập nhật hàng cùng tin/asset; xung đột quyền sở hữu asset làm thất bại giao dịch. Giữ asset ID trên hàng đã hủy.
- Backend ghi ảnh đầu qua cột cũ và ghi các vị trí liên tiếp 2..N trong cùng giao dịch. Chỉ thêm vị trí phụ vào tin riêng TEXT có ảnh đầu. Mỗi asset ở tất cả vị trí và mọi tin đều chiếm khóa duy nhất trong cùng bảng. Kiểm tra trùng cả trong request và tại DB để xử lý hai yêu cầu đồng thời; lỗi một ảnh hoàn tác toàn tin. Sau khi ghi đủ mới dựng message view và phát một sự kiện.
- Khi mở hoặc gửi, khóa các dòng tài khoản theo thứ tự ID và kiểm lại vai trò, trạng thái hoạt động. Chuẩn hóa cặp, xử lý xung đột UNIQUE khi A và B mở đồng thời. Khóa dòng thread trước khi cấp ID tin để thứ tự commit trong cùng thread khớp thứ tự mốc đọc.
- TEAM-18 áp dụng cho từng ảnh: JPG/PNG/WebP, mỗi ảnh tối đa 5 MB, trình duyệt thu cạnh dài về tối đa 1568 px. Dùng `signChatPhoto` và `verifyChatPhoto` với asset Cloudinary `authenticated` theo đúng thread và tài khoản. Xác minh toàn bộ ảnh trước giao dịch ghi; kiểm lại quyền sau I/O. Job 03:50 giờ Hà Nội và chạy bù khi khởi động, hủy từng ảnh sau 90 ngày kể từ lúc gửi; đánh dấu ảnh đầu qua cột cũ để trigger đồng bộ, các ảnh khác qua hàng tương ứng. Lỗi hủy một ảnh được thử lại ở lần chạy sau. Tin và chữ còn nguyên; từng vị trí đã hủy hiển thị «Ảnh đã hết hạn».

### Phân quyền, socket và giao diện

Mọi truy vấn cá nhân giới hạn tại DB theo `kind = STAFF_DM` và một trong hai participant bằng người gọi. `assertThreadAccess` xử lý tường minh từng loại, mặc định 404. Chỉ kiểm tra thành viên Nhóm cho GROUP. Người ngoài cặp, kể cả Boss, nhận cùng 404 như khi ID không tồn tại. Tài khoản bị khóa/xóa mất quyền đọc, gửi và nhận socket. **[ASSUMPTION]** Người còn hoạt động được xem lịch sử của mình khi đối phương bị khóa/xóa; hiển thị `canSend:false`. Gửi vào hội thoại chỉ đọc trả 409 `CONFLICT_STATE` sau khi đã kiểm tra người gọi là thành viên của cặp.

Gateway `/team` kiểm lại JWT, tài khoản và quyền trên đúng thread trước từng lần phát sự kiện sau commit. Sự kiện đọc chỉ đến các phiên của người đọc. Mở tab trống chỉ cập nhật cho người mở. Tin có `@bot`, tên Rio hoặc lệnh ghi nhớ trong STAFF_DM chỉ là tin của người gửi. Công cụ nhóm, bộ nhớ, Claude, log và audit không nhận nội dung/asset riêng (TEAM-17). Trước khi bật tạo STAFF_DM, mọi bản API phục vụ và bản dùng quay lui phải có kiểm tra quyền tường minh.

Dùng `TeamGroupPage` và `onOpenPerson(peerUserId)` đang có cho tên tác giả, tên được gắn thẻ trong tin và danh sách «Thành viên». Chỉ bật khi danh sách trả `directMessaging === true`; trên API cũ vẫn xem và gửi vào tab được hỗ trợ. Tra theo ID để phân biệt tên trùng, kể cả trùng tên bot. «Bạn» và bot là nhãn. Chọn gợi ý khi soạn @ vẫn chèn thẻ theo TEAM-21. `FilterChip` có chấm đỏ và nhãn đọc màn hình. Khi nhận tin, mất/kết nối lại hoặc đến lượt polling 15 giây, đồng bộ danh sách và lịch sử theo `authScopeKey` và `thread.id`. Chỉ gửi mốc cho tab đang xem đến tin mới nhất đã hiển thị; các tab khác và tin đến sau mốc vẫn còn chấm.

Composer riêng cho phép chọn và bỏ từng ảnh, báo số ảnh, giữ thứ tự và từ chối ảnh thứ sáu trước khi upload. Giữ bản nháp và báo lỗi ảnh cần thử lại nếu có upload thất bại; tin chỉ được gửi sau khi đủ ảnh. Hủy/bỏ kết quả tải sai tab hoặc tài khoản. Tin đến không làm mất bản nháp. Giao diện cũ thấy được ảnh đầu qua các trường hiện có.

| Tệp theo checkpoint | Mục đích |
| --- | --- |
| CP-1 · `docs/spec/{02-database,22-team-chat,30-frontend}.md` và hai `feature_team-chat.md` | Đồng bộ TEAM-23, quy tắc ảnh riêng và đầu việc. |
| CP-1 · `Source/backend/prisma/{schema.prisma,constraints.sql,check-constraints.mjs,migrations/}` | Cặp, mốc đọc đúng thread, ảnh có thứ tự, trigger/backfill và đối chiếu schema từ migration. |
| CP-2 · `Source/backend/src/modules/team-chat/{team-membership,team-chat.controller,team-chat.service,team-chat.events,team-chat.gateway,team-message-view,dto/team-chat.dto}.ts` và các spec liên quan | Quyền, HTTP, socket, biểu diễn ảnh và đọc. Rà các điểm gọi bot. |
| CP-2 · `Source/backend/src/jobs/team-photo-purge.job{,.spec}.ts` | Hủy ảnh, giữ trạng thái từng vị trí, xử lý lỗi và chạy bù. |
| CP-3 · `Source/frontend/src/pages/staff/TeamGroupPage.tsx`, `Source/frontend/src/features/team/{team-api.ts,use-team-workspace.ts,TeamThread.tsx,TeamComposer.tsx,TeamMessageItem.tsx,TeamMembersDialog.tsx,team.css}` và `Source/frontend/tests/team/` | Hoàn thiện luồng đang có, tải/hiển thị nhiều ảnh, mốc đọc và tương thích phiên bản. |
| CP-3 · `docs/phase-8-team-chat/{PROGRESS.md,p8-qa-checklist.md}` | Ghi kết quả tự động, kiểm tra giao diện và tình trạng triển khai riêng biệt. |

## Quyết định đã chốt

Chủ dự án đã duyệt viết schema/migration trong repo và thử bằng PostgreSQL nhúng. Chỉ áp dụng lên DB thật sau khi chủ dự án xem và duyệt riêng bản SQL cho DB đích. Việc hoàn thiện các checkpoint trong repo và thử trên PostgreSQL nhúng có thể tiến hành ngay.

## Checkpoints

| Mốc | Kiểm tra hoàn thành | Kịch bản và kết quả mong đợi |
| --- | --- | --- |
| **CP-1 · SPEC-TEAM-02, BE-TEAM-18** — đặc tả và dữ liệu | Tại `Source/backend` chạy `npx --no-install prisma validate` và `node prisma/check-constraints.mjs . prisma`; tất cả ca đạt. Thử riêng migration trên PostgreSQL nhúng từ cấu trúc ngay trước thay đổi với dữ liệu cũ. | TEAM-02/05/15/18/20/23: GROUP/BOT_DM và mốc cũ hợp lệ; ảnh cũ còn hạn/hết hạn giữ trạng thái. Chặn cặp thiếu ID, tự nhắn, cặp đảo/lặp và mốc sai thread. Vị trí 1..5 hợp lệ, 0/6/lặp bị chặn. Ảnh chính/phụ và hai transaction tranh cùng asset chỉ có một tin sở hữu. Thử cả cách ghi ảnh đơn và cập nhật ngày hủy của phiên bản cũ sau migration. |
| **CP-2 · BE-TEAM-18** — HTTP, quyền và socket | Tại `Source/backend` chạy `npm run test -- src/modules/team-chat src/jobs/team-photo-purge.job.spec.ts`, `npm run lint`, `npm run build`; các ca TEAM-23 đạt. | TEAM-01/03..05/15/17..19/23: mở từ hai phía cùng ID, tab trống chỉ thuộc người mở. Tin đầu hiện cho người nhận, tài khoản đã rời Nhóm gửi/đọc được; Boss thứ ba, tenant, guest và tài khoản khóa không đọc/nhận ảnh hoặc socket. Chữ 0/1/2000/2001, emoji, NUL; 0/1/5/6 ảnh, chữ kèm ảnh, sai định dạng/kích thước/cặp/người gửi, asset đã dùng và bị khóa trong lúc xác minh. Một ảnh lỗi không để lại tin hoặc sự kiện; tin có 5 ảnh tăng chưa đọc một. Kiểm tra hủy ảnh từng phần, thử lại, và mốc đọc đồng thời từ hai thiết bị. `@Rio` không gọi bot. |
| **CP-3 · FE-TEAM-12, QA-TEAM-03** — giao diện và nghiệm thu | Tại `Source/frontend` chạy `npm run test:components`, `npm run lint`, `npm run build`; tại backend chạy `npm run test`; ghi kết quả thực tế vào PROGRESS. | TEAM-04/05/14/18/21..23 và KIT-05: ba phiên Boss, quản lý A/B, desktop và 360 px. A chọn tên B từ Thành viên, rồi từ tin chat, đều mở cùng tab. B đang soạn ở Rio thấy tab A và chấm đỏ khi tin đầu đến, giữ nguyên bản nháp. Đọc một trong hai tab có chấm chỉ xóa chấm của tab đó; thử mất mạng, tải lại, chuyển tài khoản, tên trùng và nửa đêm Hà Nội. Gửi 5 ảnh theo thứ tự kèm chữ trong một bong bóng; bỏ/chọn lại, thử lỗi ảnh thứ 3, ảnh thứ 6, ảnh hết hạn và chuyển tab trong khi tải. Kiểm tra cả client cũ/API mới (danh sách mặc định và ảnh đơn) và client mới/API cũ (thiếu cờ khả năng). |
