# Nghiệm thu Nhóm và Việc · CP-6 và CP-7

Ngày 09/12/2026. Bản kiểm tra dùng mã đang làm trên nền `6c523d5`. Hai tài khoản thử là Boss và quản lý. Các số liệu tổng hợp của frontend và backend được ghi trong PROGRESS.md.

## Hành vi đã kiểm tra

| Luồng | Cách kiểm tra | Kết quả |
|---|---|---|
| TEAM-01/04/19 · Thành viên | Boss gỡ rồi thêm lại quản lý. Trong lúc ở ngoài, quản lý nhắn vào DM. | Hai phiên Edge nhận đúng thay đổi. Tab GROUP và lịch sử biến mất khi gỡ. Khung riêng vẫn dùng được. Lịch sử cũ xuất hiện sau khi thêm lại. |
| TEAM-04/05 · Gửi và đọc | Gửi từ màn hình 360 px sang phiên Boss, ngắt socket, gửi tiếp qua REST và chờ kết nối lại. | Tin xuất hiện đúng một lần. Đã kiểm tra thêm bằng test trường hợp có push lúc GET đầu chưa xong, lỗi đánh dấu đã đọc và lỗi 503 khi soạn tin. |
| TEAM-07 · Lịch hẹn | Bấm liên kết trong một tin bot. Test giao diện để lịch ngoài khoảng ngày đang lọc. Test HTTP với hai quản lý ở hai phạm vi khác nhau. | Trang hiển thị đúng lịch theo id. API trả danh sách rỗng cho người ngoài phạm vi tòa. |
| TEAM-09/10/15 · Thẻ | Mở thẻ người khác, thẻ hết hạn, thẻ vừa được phiên khác xử lý và thẻ nháp đăng bài của Boss. | Chỉ chủ thẻ có nút khi còn hạn. Xung đột làm mới trạng thái. Trong Edge, xác nhận bản nháp trong DM của Boss làm xuất hiện một tin có hậu tố “(Boss nhờ)” ở GROUP. |
| TEAM-11..14 · Việc | Thử bằng cả hai vai trò. Boss lọc một người rồi kiểm tra số trên menu. Quản lý tạo, đánh dấu xong, hoàn tác và dừng. | Boss giao được cho quản lý đang hoạt động ngoài GROUP. Quản lý tự giao cho mình. Bộ lọc của Boss giữ số việc của chính Boss. Kiểm thử phân biệt việc đã xong hôm nay với việc sắp tới. |
| TEAM-15/18 · Chữ và ảnh | Dùng API và thành phần thật với HTTP giả lập để kiểm tra giới hạn chữ, resize JPEG, chữ ký upload và mở ảnh riêng. | DM chỉ gửi chữ về thread của chủ khung. Ảnh dọc 1200 × 2400 được gửi ở 784 × 1568. Ảnh quá cỡ có thông báo. Tin có ảnh hết hạn vẫn trong lịch sử. |
| KIT-05 · Thiết bị và bàn phím | Mở bản build trong hai phiên Edge độc lập ở 1280 × 800 và 360 × 800. Dùng Escape đóng danh sách thành viên. | Hai trang vừa bề ngang ở kích thước đã thử. Focus về nút “Thành viên” khi đóng. |

Trình duyệt dùng ứng dụng đã build, Socket.IO thật và một máy chủ HTTP cục bộ có dữ liệu mẫu. Câu trả lời của bot và các thay đổi lưu trữ trong lần chạy trình duyệt được mô phỏng. Các test backend dùng service, guard và quy tắc giao dịch của dự án.

Lượt thử bổ sung để gửi và mở ảnh trực tiếp trên Edge ở 360 px hết thời gian chờ trước khi máy chủ thử nhận được yêu cầu. Resize, chữ ký và URL đọc ảnh đã được kiểm tra ở tầng API và thành phần. Bước Cloudinary trên staging bên dưới sẽ xác minh luồng ảnh đầu cuối.

## Kiểm tra trên môi trường nghiệm thu

Ngày 09/12/2026, mở trực tiếp `https://www.rooms.id.vn/ql/nhom` và `https://www.rooms.id.vn/ql/viec` đều thấy “Không tìm thấy trang”. Cả hai URL trả HTTP 200 cho trang HTML của SPA. Tệp `main-BQ0jw-mB.js` đang phục vụ thiếu hai đường dẫn. Cùng lúc đó, `origin/master` ở `d0cab53`, cách commit chứa hai trang (`dabbaea`) 14 commit. Chủ dự án sẽ tự commit các bản sửa và push. Các bước dưới đây cần bản đã phát hành có hai trang và hai phiên thử của Boss và quản lý.

| Mã | Thao tác trên staging | Điều kiện đạt |
|---|---|---|
| QA-TEAM-01 · Anthropic | Với một tài khoản Boss và một quản lý, gửi ảnh công việc vào GROUP, hỏi tiếp, xác nhận hoặc hủy thẻ. Hỏi số liệu lần lượt trong GROUP và DM. Thử nhờ đăng bài từ DM của từng người. | Trợ lý dùng đúng mạch của người hỏi, số liệu chỉ trả trong DM theo phạm vi tòa. Bản nháp của Boss chỉ lên nhóm sau xác nhận. |
| QA-TEAM-01 · Cloudinary và lịch hẹn | Gửi một ảnh thử qua dịch vụ thật. Tạo một lịch từ phía khách và một lịch do nhân viên tạo, mở liên kết bằng hai vai trò. | Ảnh chỉ mở bằng URL riêng còn hạn. Hai lịch đều có một dòng thông báo, số liên hệ và đúng người phụ trách. |
| QA-TEAM-01 · Nhắc việc | Dùng quản lý có việc và quản lý đã xong hết việc. Kiểm tra khung riêng sau mốc 08:00 giờ Hà Nội và sau khi khởi động lại trong ngày. | Chỉ quản lý có việc nhận nhắc đúng một lần. |
| QA-TEAM-02 · Phê duyệt giao diện | Chủ dự án đi thử hai phiên trên môi trường nghiệm thu, gồm thêm/gỡ thành viên và hoàn tác. | Xác nhận câu chữ, bố cục và nhãn nút theo CHAT-40. |

### QA-TEAM-03 · Nhắn riêng nội bộ

- [ ] Trong hai phiên đăng nhập, bấm tên từ danh sách **Thành viên** và từ lịch sử nhóm. Mở lại cùng người chọn đúng tab cũ. Thử cả quản lý đang hoạt động đã rời nhóm.
- [ ] Gửi một tin kèm 5 ảnh. Phiên nhận đang soạn ở tab khác giữ bản nháp và thấy tab mới cùng chấm đỏ. Mở và xem tin mới nhất thì chỉ tab đó hết chấm đỏ. Ảnh hiển thị đúng thứ tự.
- [ ] Dùng tài khoản thứ ba kiểm tra hội thoại và ảnh vẫn thuộc riêng cặp người gửi và người nhận.

## Nhận xét rà soát độc lập

**Lần đầu — CHẶN CP-6.** Phạm vi lúc bắt đầu rà soát gồm 31 tệp chưa commit, +1.247/−131 dòng, kể cả tệp mới.

| Mức | Vị trí lúc rà soát | Phát hiện |
|---|---|---|
| Cao | `Source/frontend/src/pages/staff/TeamGroupPage.tsx:25` | Một lần tải lại danh sách hội thoại gặp lỗi mạng hoặc HTTP 503 làm gỡ `TeamThread`. Văn bản và ảnh người dùng đang soạn bị mất. Cần giữ bản nháp khi lỗi tạm thời và vẫn gỡ hội thoại ngay khi máy chủ xác nhận mất quyền. |
| Cao | `Source/frontend/src/features/team/use-team-workspace.ts:41`, `Source/frontend/src/features/team/TeamThread.tsx:20` | Nếu sự kiện socket tới khi lần tải lịch sử đầu tiên chưa trả về, TanStack Query dùng lại yêu cầu đang chạy. Kết quả cũ có thể bỏ sót tin mới hoặc trạng thái thẻ mới. Khi socket đang kết nối, trang không tự tải lại lịch sử. Cần đồng bộ lại sau khi yêu cầu đang chạy kết thúc. TEAM-04/05. |
| Vừa | `Source/frontend/src/features/team/TeamThread.tsx:46` | Khi `POST /read` lỗi tạm thời, trang đặt lại biến theo dõi nhưng không lên lịch thử lại. Nếu người dùng tiếp tục xem và không có tin mới, huy hiệu vẫn báo chưa đọc. Cần thử lại có giới hạn và dừng ngay khi mất quyền. TEAM-05. |

Đã đối chiếu trang Nhóm, Việc, quyền thành viên, xử lý ảnh, socket, API và các kiểm thử thành phần với FE-TEAM-01..08. Liên kết lịch hẹn giữ điều kiện phạm vi tòa cùng với `id` tại `Source/backend/src/modules/viewings/viewings.service.ts:126`. Kết luận trên dựa vào mã nguồn tại thời điểm rà soát. Chưa xác minh bản sửa hoặc chạy hai phiên trình duyệt.

**DUYỆT CP-6.** Ba lỗi đã được sửa. Bản nháp được giữ khi mạng lỗi tạm thời. Khi máy chủ thu hồi quyền, lịch sử và bộ soạn tin vẫn ẩn qua lỗi 503 tiếp theo. Tin nhắn và thay đổi trạng thái thẻ đến trong lúc tải lịch sử được đồng bộ lại. Dấu đã đọc được thử lại khi danh sách hội thoại làm mới.

Đã đối chiếu mã và các ca hồi quy tại `Source/frontend/tests/team/team-pages.test.mjs:279`, `:312`, `:333` và `:353`. Không còn phát hiện chặn trong phạm vi rà soát lại. Lượt này chỉ kiểm tra mã và ca kiểm thử.

### Rà soát ngày 09/12/2026 khi đóng bộ kiểm thử frontend

**Lần đầu — CHẶN FE-TEAM-08.** Người rà soát tái hiện hai lỗi ảnh bằng dữ liệu trong bộ nhớ khi giao diện chung dùng tiếng Anh.

| Mức | Vị trí | Phát hiện |
|---|---|---|
| Vừa · TEAM-18/LOC-01 | `features/public/chat.ts`, `features/team/TeamComposer.tsx`, `tests/team/team-api.test.mjs` | Ảnh hỏng làm trình duyệt báo lỗi giải mã bằng tiếng Anh. Khi thiếu ngữ cảnh vẽ 2D, canvas trống vẫn có thể được mã hóa. Ca hồi quy mới chỉ kiểm tra trường hợp bộ mã hóa trả về null. |
| Vừa · TEAM-18/LOC-01 | `features/team/team-api.ts`, `features/rooms/upload.ts` | Nếu dịch vụ tải ảnh báo lỗi, trang Nhóm hiển thị “Document upload failed. Please try again.” theo ngôn ngữ chung của trình duyệt. |
| Nên sửa · UI-12 | `tests/ex/ex3-i18n.test.mjs`, `features/public/RoomCard.tsx` | Kiểm thử bản dịch miễn mọi khóa object, dù chỉ bốn mã trạng thái phòng từ API cần ngoại lệ. |

Các ca xác thực và bảng phí vẫn kiểm tra trường, số tiền, đơn vị và ngày áp dụng. Hai trang thuộc nhóm route của Boss và quản lý. Người rà soát đối chiếu router và cấu hình SPA trong mã nguồn.

**Rà soát lại — DUYỆT FE-TEAM-08.** Người rà soát chạy riêng ba ca hồi quy, **3/3 đạt**. Lỗi giải mã, vẽ, mã hóa hoặc tải ảnh lên đều hiển thị bằng tiếng Việt trong Nhóm khi ngôn ngữ đã lưu là tiếng Anh. Hủy tải giữ nguyên lý do hủy. Ngoại lệ khóa của kiểm thử bản dịch chỉ áp dụng cho bốn trạng thái của `unavailableBadges`. Hai route vẫn dành cho Boss và quản lý. Các phát hiện chặn đã được xử lý.
