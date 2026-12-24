# Phase 8 · Nhóm nội bộ, bot giao việc và nhắc việc – progress

## 09/12/2026 · TEAM-08/15/20 · Nới trí nhớ tạm của Rio

- Rio đọc tối đa 20 lượt hỏi–đáp từ 12 giờ gần nhất của người hỏi trong cùng hội thoại, áp dụng cho chat nhóm và chat riêng. Lệnh “Lưu cái đó vào memory” dùng cùng mốc 12 giờ để tìm tin được nhắc tới.
- Bộ test backend Nội bộ đạt 502/502. Lint có kiểm tra kiểu trên các file mã nguồn đã sửa đạt.
- Commit đề xuất `TEAM-08 TEAM-15 widen Rio context to 20 exchanges over 12 hours`.

## 09/12/2026 · TEAM-18 · Tự hiển thị ảnh

- Ảnh trong nhóm và tin nhắn riêng tự tải khi mở lịch sử. Ảnh lỗi có nút thử lại, ảnh hết hạn vẫn hiện thông báo.


## 09/12/2026 · TEAM-22/23 · Tiêu đề chat riêng

- Mở chat riêng với bot để thấy tên, nhãn Bot và nút Sửa dành cho Boss. Chat với quản lý hiện từng tòa đang hoạt động do người đó phụ trách.
- Test Nội bộ frontend đạt 49/49, các test backend về HTTP nhóm và hướng dẫn trang đạt 40/40. Lint các file mã nguồn đã sửa đạt.
- Commit đề xuất `TEAM-22 TEAM-23 show bot and building labels in private chats`.

## 09/12/2026 · TEAM-15/22 · Mở chat riêng từ tên bot

- Trong Nhóm Rooms, bấm tên bot trên một tin nhắn sẽ chọn khung bot riêng đã có của tài khoản đang xem. Tên hiển thị dùng tên bot chung hiện tại, kể cả với tin cũ.
- Kiểm tra cả Boss và quản lý mở chat riêng từ tên bot sau khi đổi tên. Test Nội bộ đạt **48/48**. Lint các tệp giao diện sửa, kiểm tra kiểu ứng dụng và build frontend đều đạt.
- Thử bằng cách bấm tên **Rio** hoặc tên bot đang dùng trên một tin nhắn nhóm và kiểm tra tab bot được chọn. Commit đề xuất `TEAM-15 TEAM-22 open the private bot chat from its group byline`.

## 09/12/2026 · TEAM-23 · Nhắn riêng nội bộ và gửi nhiều ảnh

- Boss và quản lý mở hội thoại từ tên người gửi, tên được gắn thẻ hoặc danh sách **Thành viên**. API giữ một hội thoại cho mỗi cặp. Nhân sự đang hoạt động đã rời nhóm vẫn có danh bạ để mở chat. Danh sách và thao tác quản lý Nhóm Rooms vẫn dùng quyền TEAM-19.
- Khi tin riêng đầu tiên đến, trang tự thêm tab kèm chấm đỏ mà vẫn giữ tab hiện tại và bản nháp. Mốc đọc tiến theo ID tin đã xem. Một tin chứa tối đa 5 ảnh, mỗi ảnh tối đa 5 MB. Tin giữ thứ tự ảnh và được tính một lần vào số chưa đọc. Hệ thống giữ các ảnh đã tải thành công khi người dùng thử lại sau lỗi tải ảnh.
- Backend có kiểm tra quyền theo cặp cho danh sách, lịch sử, gửi, đọc, ký ảnh và socket. Khi một tài khoản bị khóa, người còn hoạt động vẫn xem được lịch sử của cặp theo giả định đã ghi trong kế hoạch. Tin riêng không đi qua bot. Job TEAM-18 dọn từng ảnh và thử lại ảnh lỗi trong lần chạy sau.
- Các ca liên quan đạt **75/75 backend** và **48/48 frontend**. Lint các tệp liên quan ở cả hai phía và kiểm tra kiểu backend đạt. PostgreSQL nhúng áp dụng 27 migration và chạy được SQL của các thao tác mở cặp, liệt kê và đánh dấu đã đọc. Chưa có kiểm tra tranh chấp trên hai kết nối PostgreSQL độc lập. Môi trường tự động chặn lượt build frontend và bộ kiểm thử toàn repo do kết nối telemetry ngoài bị phát hiện.
- Đã sửa phần chính ở `team-chat.service.ts`, `staff-direct.ts`, `team-membership.ts`, `team-members.service.ts`, `team-photo-purge.job.ts`, `TeamGroupPage.tsx`, `TeamMembersDialog.tsx`, `TeamThread.tsx`, `TeamComposer.tsx` và `TeamMessageItem.tsx`. Chặng này không sửa SQL đã chuẩn bị. Commit đề xuất `TEAM-23 BE-TEAM-18 FE-TEAM-12 enable private staff chat with up to five photos`.
- Nghiệm thu QA-TEAM-03 còn chờ bản triển khai. Kiểm tra bằng hai phiên quản lý hoặc Boss và quản lý ở **Nội bộ → Thành viên**, chọn tên, gửi một tin kèm 5 ảnh và đọc ở phiên nhận. Phiên nhận cần thấy tab cùng chấm đỏ trước khi mở. Phiên thứ ba không được thấy hội thoại hoặc ảnh.

<details>
<summary>Rà soát độc lập sau khi sửa · DUYỆT</summary>

- Lần đầu chặn ở `TeamGroupPage.tsx` và `team-members.service.ts`. Quản lý đã rời nhóm không còn điểm chọn tên để bắt đầu hội thoại riêng. Bản cuối mở **Thành viên** từ cả tab bot và tab riêng, dùng `GET /staff/team/contacts` để lấy ID, tên và vai trò của nhân sự đang hoạt động. Người ngoài nhóm không nhận được danh sách thành viên Nhóm Rooms tại `GET /staff/team/members`.
- Đã đối chiếu quyền HTTP và socket, mốc đọc theo ID, thứ tự ghi ảnh trong giao dịch, phát sự kiện sau commit và dọn ảnh riêng lẻ. Đặc tả API đã được cập nhật. Ca kiểm thử danh bạ bao quát cả hai phía trong và ngoài nhóm.
- Người rà soát chỉ kiểm tra mã và test. Không còn phát hiện chặn. Kết quả chạy tự động do phiên triển khai ghi riêng ở trên.

</details>

## 09/12/2026 · TEAM-23 · Schema hội thoại riêng và tối đa năm ảnh

- Chủ dự án duyệt tạo migration trong repo và thử trên PostgreSQL nhúng. Boss và quản lý còn hoạt động có quyền nhắn riêng sau khi rời Nhóm Rooms. Một tin có thể gửi chữ, từ một tới năm ảnh hoặc cả hai. Mỗi ảnh dùng giới hạn 5 MB và thời hạn lưu 90 ngày của TEAM-18.
- Migration `20261209020000_staff_direct_messages` lưu cặp tài khoản duy nhất, mốc đã đọc thuộc đúng hội thoại và thứ tự ảnh trong cùng một tin. Nó đưa cả ảnh cũ đã hết hạn vào bảng ảnh. Trường ảnh đầu tiên vẫn nhận được các lần ghi và đánh dấu hết hạn từ phiên bản hiện hành.
- Prisma validate, generate và build backend đều đạt. `node prisma/check-constraints.mjs . prisma` đạt **240/240**. `node prisma/check-staff-direct-migration.mjs` chạy lại 26 migration trước đó, kiểm tra dữ liệu cũ và so cấu trúc sau nâng cấp với schema tạo mới. Ca gửi sáu ảnh hủy toàn bộ tin. Ca gửi năm ảnh ghi một tin chưa đọc, đọc đến tin đó thì số chưa đọc còn 0. Hai giao dịch trên cùng kết nối PostgreSQL nhúng dùng lại một ảnh cho hai tin, chỉ một tin được lưu.
- Hai ID của hội thoại riêng được bảo vệ từ lúc tạo. PostgreSQL từ chối đổi người nhận, đổi loại hội thoại, chuyển tin sang hội thoại khác và ghi vào DM với người gửi ngoài cặp. Các ca hồi quy kiểm tra cả tin chỉ có chữ và tin kèm ảnh.
- Backend Nội bộ và job dọn ảnh đạt **483/483**. Bộ test backend toàn phần đạt **3932/3933**. Ca đỏ là CON-02 về giá phòng trong `contracts.service.spec.ts`, đã ghi nhận ở checkpoint trước. Lint backend có 0 lỗi và 4 cảnh báo cũ.
- Các bài kiểm thử giao diện Nội bộ dùng API và socket giả lập đạt **42/42**, gồm tab của tin đầu tiên và chấm đỏ. Chặng tiếp theo nối API, kiểm tra quyền qua HTTP/socket và hỗ trợ gửi, xem, dọn nhiều ảnh. SQL đang chờ duyệt trước khi triển khai lên DB thật.

SQL cần duyệt nằm trong [migration.sql](../../Source/backend/prisma/migrations/20261209020000_staff_direct_messages/migration.sql). Có thể kiểm tra lại từ `Source/backend` bằng `node prisma/check-staff-direct-migration.mjs`. Commit đề xuất `BE-TEAM-18 TEAM-23 store private staff pairs and up to five photos per message`.

<details>
<summary>Rà soát độc lập lần đầu · CHẶN</summary>

Phạm vi tại thời điểm rà là 17 file chưa commit, +441/-24 dòng, gồm hai file mới. Reviewer loại `PLAN.md` khỏi phạm vi. Số dòng bên dưới tính theo phiên bản trước khi sửa.

1. **Lỗi chặn.** Ở `Source/backend/prisma/migrations/20261209020000_staff_direct_messages/migration.sql:16`, CHECK chỉ xét hình dạng hiện tại của thread. Có thể cập nhật một DM có năm ảnh thành BOT_DM của người thứ ba, hoặc thay một ID của cặp. Trigger ảnh tại dòng 80 chỉ chạy khi ghi bảng ảnh. Lúc đó bốn ảnh phụ có thể thuộc BOT_DM, trái `docs/spec/02-database.md:47`. Theo `Source/backend/src/modules/team-chat/team-membership.ts:56`, chủ BOT_DM có thể đọc lịch sử đó. Reviewer yêu cầu khóa loại và danh tính cặp ở cả migration và `Source/backend/prisma/constraints.sql:220`, thêm ca đổi loại và đổi người sau khi có tin.
2. **Nên sửa.** Tại `Source/backend/prisma/check-staff-direct-migration.mjs:94`, hai lần gửi dùng chung instance PGlite tạo ở dòng 40. Ca này kiểm tra được asset trùng bị từ chối và giao dịch thua được rollback. Thông báo dòng 105 cần nói rõ muốn thử tranh chấp giữa hai phiên PostgreSQL phải có hai kết nối độc lập.
3. **Ghi chú.** Migration giữ timestamp của mốc đọc cũ. Cả ảnh còn hiệu lực và ảnh đã hết hạn được đưa vào vị trí đầu tiên. Đây là rà tĩnh. Triển khai DB và kiểm chứng HTTP/socket thuộc checkpoint sau.
4. **Đã kiểm.** Hai file SQL, `schema.prisma`, hai script kiểm tra, migration tạo bảng chat, `team-chat.service.ts`, `team-membership.ts`, giao diện danh sách thành viên và kiểm thử frontend. Đã đối chiếu với DB-03, TEAM-02/05/18/19/23 và đặc tả `/ql/nhom`.

</details>

<details>
<summary>Rà soát lại · DUYỆT schema TEAM-23</summary>

Phạm vi tại thời điểm rà là 17 file chưa commit, +526/-24 dòng, gồm hai file mới và loại `PLAN.md`. Reviewer duyệt schema và khả năng tương thích dữ liệu.

1. **Lỗi chặn.** Không còn lỗi chặn. Trigger từ chối thay người trong cặp, đổi STAFF_DM thành loại khác hoặc biến hội thoại cũ thành STAFF_DM. Trigger tin nhắn chặn cả việc chuyển một tin chỉ có chữ sang hội thoại khác. Reviewer đối chiếu tại `prisma/migrations/20261209020000_staff_direct_messages/migration.sql:52`, dòng 61, `prisma/constraints.sql:250` và dòng 260 trong backend.
2. **Nên sửa.** Không có đề nghị bổ sung cho checkpoint schema.
3. **Ghi chú.** `prisma/check-staff-direct-migration.mjs:95` và dòng 106 đã mô tả đúng phạm vi kiểm tra trùng asset. Hai giao dịch dùng một kết nối PGlite. Kiểm tra trên hai kết nối PostgreSQL độc lập vẫn nằm ngoài kết quả này.
4. **Đã kiểm.** Schema Prisma, migration và `constraints.sql` khớp DB-03, TEAM-02/05/18/23 (`docs/spec/02-database.md:45`, `docs/spec/22-team-chat.md:35`). Các ca đổi người, đổi loại, từ chối người gửi ngoài cặp và chuyển tin chỉ có chữ nằm ở `prisma/check-constraints.mjs:363` và dòng 383. Tại `prisma/check-staff-direct-migration.mjs:57`, dòng 68, 76 và 116, reviewer đối chiếu các phép kiểm tra lịch sử, ảnh cũ, cách ghi ảnh của phiên bản cũ, rollback khi gửi sáu ảnh và cấu trúc sau nâng cấp.

Reviewer chỉ đọc mã. Kết quả thực thi phía trên do phiên triển khai chạy trên PostgreSQL nhúng.

</details>

## 09/12/2026 · TEAM-23 · Tab trò chuyện giữa hai nhân sự

- Đã nối giao diện với hợp đồng API dự kiến. Bấm tên người gửi hoặc một thẻ `@` có ID mở tab đúng tài khoản. Tin đầu tiên từ người khác thêm tab có chấm đỏ, đồng thời giữ bản nháp và hội thoại đang xem. Mốc đọc của tab riêng là ID tin cuối đã hiển thị khi người dùng ở cuối khung.
- Phần kiểm tra giao diện dùng API và socket giả lập. Phiên bản API hiện hành chưa công bố hỗ trợ mở tab riêng. Backend đã trả thêm ID người gửi và từ chối loại hội thoại lạ khi phân quyền. Việc lưu cặp tài khoản, gửi tin thật và kiểm tra hai phiên còn chờ phần schema cùng quyết định về quyền và ảnh.
- Rà soát phần chuẩn bị đã duyệt sau khi bổ sung tình huống API cũ, tin đến trong lúc soạn và tin đến khi đang đọc lịch sử. Phạm vi kiểm tra quyền giữa hai tài khoản sẽ được nghiệm thu ở checkpoint backend.
- Kiểm thử `tests/team` của frontend đạt 39/39, bộ hồi quy frontend chạy với hai worker kết thúc mã 0. Kiểm thử `src/modules/team-chat` của backend đạt 480/480. Build và kiểm tra kiểu của hai ứng dụng đều đạt. Lint frontend đạt và lint backend ghi 4 cảnh báo đã có ở các bộ kiểm thử dashboard và giá phòng.
- Danh sách **Thành viên** cũng mở được tab riêng khi API hỗ trợ. Boss và quản lý chạm tên hoặc ảnh đại diện của người khác ngay cả khi người đó chưa từng viết trong nhóm. Chọn lại cùng người mở tab đã có. Đã kiểm tra cả ba chiều Boss → quản lý, quản lý → Boss và quản lý → quản lý bằng API giả lập. Giao diện Nội bộ đạt 42/42 test, toàn frontend đạt 1322/1322. Lint và build frontend đều đạt.
- Phần giao diện thay đổi ở `TeamMembersDialog.tsx`, `TeamGroupPage.tsx` và `team.css`. Kiểm thử nằm trong `team-pages.test.mjs`. Sau khi backend hỗ trợ, mở **Thành viên** bằng tài khoản Boss, chọn tên quản lý và gửi một tin. Kiểm tra tab mới cùng chấm đỏ ở phiên quản lý. Commit đề xuất `FE-TEAM-12 TEAM-23 open staff chats from the member list`.

## 09/12/2026 · INQ-03 · Trạng thái tài khoản trong tin nhóm

- Khi tiếp nhận đăng ký xem phòng nhanh hoặc yêu cầu tư vấn, Rooms đối chiếu số điện thoại với tài khoản hiện có. Tin nhóm mới ghi “Đã có tài khoản” hoặc “Chưa có tài khoản” ngay cạnh số điện thoại. Trạng thái chỉ xuất hiện trong thông báo nội bộ.
- Hồi quy hai mô-đun `requests` và `team-chat` đạt 534/534. Build backend đạt. Lint có 0 lỗi và 4 cảnh báo cũ ở kiểm thử dashboard và giá phòng.

## 09/12/2026 · TEAM-20/22 · Bộ nhớ và tên bot dùng chung

- Quản lý thêm ghi nhớ chung từ khung chat riêng. Boss sửa, xóa và đặt tên bot. Cả hai vai trò dùng cùng ghi nhớ khi hỏi trong nhóm hoặc khung riêng. Bot lấy tối đa 10 lượt trong 60 phút của người hỏi ở hội thoại hiện tại.
- Tên hiện tại cập nhật ở tab, gợi ý @ và phần tên người gửi trên tin bot cũ lẫn mới. Phiên quản lý đang mở nhận sự kiện cập nhật sau khi xác nhận đổi tên.
- Bộ nhớ chung dùng khóa `team_bot_memory` trong bảng `settings` hiện có. Tên Boss từng đặt được dùng khi chưa có cấu hình chung. Các ghi chú riêng cũ vẫn nằm trong dữ liệu cũ và bộ nhớ chung bắt đầu trống.
- Ghi nhớ thêm song song được tuần tự hóa. Khi Boss sửa, xóa hoặc đổi tên trong lúc bot đang xử lý, bot kiểm tra lại trước khi đăng câu trả lời hoặc ghi thay đổi công việc.
- Bộ hồi quy backend cho chat nội bộ, chatbot, lịch hẹn, jobs và Prisma đạt 894/894. Riêng HTTP của bộ nhớ và khung riêng đạt 79/79. Toàn bộ frontend đạt 1.312/1.312, gồm ca đổi tên trên phiên quản lý đang xem nhóm. Build hai phần và lint frontend đều đạt. Lint backend có 4 cảnh báo sẵn có trong các test dashboard và giá phòng, không có lỗi.
- Rà soát độc lập đạt. Bản kiểm tra cuối đã xác nhận quyền ghi theo vai trò, khóa đồng thời, câu trả lời dùng tên hiện tại và việc cập nhật tên trên tin cũ và tin mới.

## 09/12/2026 · TEAM-20 · Bản lưu riêng trước bộ nhớ chung

- Mỗi Boss hoặc quản lý có bộ nhớ riêng trong PostgreSQL. Lệnh lưu, sửa, xem và quên dùng được ngay trong khung chat hiện có. Số mục đã cấp luôn gắn với cùng một ghi chú. Tin xác nhận và thay đổi dữ liệu cùng commit trước khi phát sự kiện.
- Khi trả lời câu hỏi riêng, bot đọc các mục còn hiệu lực cùng mạch trò chuyện gần đây. Sửa hoặc quên sẽ bắt đầu một mạch mới, tránh dùng lại tên cũ. Trong lúc chờ mô hình, nếu người hỏi quên thông tin thì câu hỏi nhận một thông báo riêng và bản nháp dùng dữ liệu cũ bị loại.
- Migration `20261209000000_team_dm_memory` đã chạy được trên PostgreSQL nhúng sau toàn bộ migration trước đó, kể cả khi đã có nhóm và khung riêng. Kiểm tra mặc định, ghi dữ liệu và ràng buộc riêng tư đều đạt. Chủ dự án sẽ chạy `npx prisma migrate deploy` từ `Source/backend` trên DB đích trước khi triển khai backend.
- Bộ hồi quy team-chat, chatbot, jobs và Prisma đạt 649/649. Chạy riêng bộ HTTP của khung bot sau khi bổ sung ca chờ xóa bộ nhớ đạt 72/72. Bộ kiểm tra ràng buộc PostgreSQL đạt 205/205. Prisma validate, build và TypeScript của bản triển khai đều đạt. Lint còn 4 cảnh báo cũ. Khi tính cả seed và tệp test, 71 chẩn đoán TypeScript trùng với bản trước thay đổi (`327016f`) theo tệp, mã lỗi và nội dung.

**Kết quả rà soát độc lập — DUYỆT**

Phạm vi rà soát gồm 16 tệp TEAM-20 với 428 dòng thêm và 24 dòng bỏ tại thời điểm rà. Hai trường hợp từng lưu nhầm đã được sửa. “Lưu vào memory có tốn phí không” là câu hỏi thông thường. Sau “Bạn tên gì”, nếu chỉ nhắn “Lưu vào memory” thì bot hỏi lại nội dung. Bộ nhận diện xử lý cả dấu `？`. Bộ kiểm thử HTTP có cả hai tình huống.

Đã rà quyền riêng theo tài khoản, số mục sau khi xóa, sửa biệt danh, phản hồi đang chờ lúc người dùng yêu cầu quên, và mặc định cho dữ liệu hiện hữu trong migration. `git diff --check` đạt. Theo góp ý cuối, ca lưu nguyên văn dùng “Ghi nhớ: Hôm nay bạn thế nào?” để kiểm tra trực tiếp việc giữ dấu hỏi ở cuối.

## 08/12/2026 · CP-1 spec (SPEC-TEAM-01) · ready for owner verification

- Owner answers (08/12/2026), from the feasibility review:
  - Q1: AI reads `@bot` messages and proposes a card that the sender confirms.
  - Q2: tasks are one-time with a deadline or repeated daily. The Boss assigns to anyone; a manager assigns only to themself.
  - Q3: the reminder is an in-app bot message.
  - Q4: the viewing post shows the guest's full phone.
- With the plan, the owner confirmed: one group for the chain; only the sender confirms a card and a card expires after 24 h; no retention purge; manual viewings are posted too; no reminder for the Boss, and none for a manager with no task.
- Spec:
  - New `docs/spec/22-team-chat.md` (TEAM-01..17).
  - New decision D-55 and A-43..A-49 in `00-overview.md`.
  - Notes in CHAT-25 and CHAT-62 (the exception applies to the team group only) and VIEW-19 (the email is unchanged).
  - Five tables in `02-database.md` with a Phase 8 planned-change row; the 08:00 job in the `01-architecture.md` cron table; routes `/ql/nhom` and `/ql/viec` in `30-frontend.md`; README file table.
- Task files: `Source/backend/src/modules/team-chat/feature_team-chat.md` and `Source/frontend/src/features/team/feature_team-chat.md`.
- No code, schema or database change. Docs only, so no lint or test run.
- Proposed assumptions for the owner to confirm: A-44 (text only), A-46 (separate 60/h counter), A-48 (no audit row for tasks), A-49 (the reminder thread is read-only).
### Second owner round (08/12/2026)

- A-44 replaced: the group takes photos (one per message). `@bot` reads a photo only to understand a task; any other photo question gets the short refusal. Photos are destroyed after 90 days and the message stays, as new rule TEAM-18.
- A-46 replaced: no message limit (TEAM-06).
- A-48 confirmed: no audit row.
- A-49 confirmed: the reminder thread is read-only. Changes and "done" go through `@bot` in the group or the "Việc" page.
- Through `@bot`, "done" applies at once with "Hoàn tác", while a change or a stop is a card that the sender confirms. The "Việc" page keeps its buttons, and each change made there is posted to the group by the bot (TEAM-09, TEAM-10, TEAM-13).
- Updated: `22-team-chat.md` (TEAM-01..18), D-55, A-44/A-46/A-48/A-49, `02-database.md` (`team_messages` image columns, payload on BOT messages), `01-architecture.md` (image purge job), `30-frontend.md`, both task files (BE-TEAM-12 for images).

- Owner committed CP-1 (`be77d49`).

## 08/12/2026 · Plan (PLAN-TEAM) · ready for owner verification

- The planner wrote `plans/TEAM/PLAN.md`, with checkpoints CP-2..CP-7, the exact schema and migration `20261208000000_team_chat_tasks`, 11 DB-checker scenarios and 12 technical assumptions (§7). No new dependency, no new error code.
- Owner answers (08/12/2026):
  - Q1: the image purge runs at 03:50.
  - Q2: open tasks of a deactivated, locked or deleted manager stay; the Boss sees them labelled "(tài khoản đã khóa)".
  - Q3: the "Việc" badge counts tasks that are overdue plus those due today and not done.
- These answers are written into TEAM-03 (image reference, plan A2), TEAM-13, TEAM-14 and TEAM-18 and into the cron table.
- Docs only: no code, no lint or test run.
- Next: CP-2, the schema, migration, constraints, checker and seed. The migration is applied only after the owner says OK.

## 08/12/2026 · CP-2 schema (BE-TEAM-01) · ready for owner verification

- `schema.prisma`:
  - New enums `TeamThreadKind`, `TeamMessageKind`, `TeamProposalState`, `TaskRepeat`.
  - New models `TeamThread`, `TeamMessage`, `TeamReadMark`, `Task`, `TaskCompletion`, with back-relations on `User` and `Building`.
  - Edited by hand, without `prisma format`.
- `constraints.sql`:
  - Partial unique indexes `team_threads_one_group` and `team_threads_one_bot_dm`.
  - CHECKs `team_threads_shape`, `team_messages_body_not_blank`, `team_messages_image_deleted`, `team_messages_kind_shape`, `tasks_title_not_blank`, `tasks_daily_not_done_once`.
- Migration `20261208010000_team_chat_tasks`:
  - Contains the `prisma migrate diff` output from HEAD's schema (new objects only), plus the same constraints and one `INSERT` of the GROUP row.
  - Deviation from plan §3: the plan put the GROUP row in the seed. The migration also creates it on production, where the seed does not run. `seed.ts` and `seed.spec.ts` are unchanged.
- Checks:
  - `prisma validate`: valid.
  - DB checker `node prisma/check-constraints.mjs . prisma`: **200/200**, 32 new TEAM scenarios.
  - The migration applied in PGlite on HEAD's schema plus constraints: 1 GROUP row; a second GROUP is refused (`team_threads_one_group`).
  - `seed.spec.ts` 40/40; `src/common/errors` 63/63.
- **Not applied to any database.** `prisma generate` is not run yet; it runs at the start of CP-3.
- Next: with the owner's OK, run `prisma migrate deploy` on the dev DB, then CP-3.

### Dev DB (08/12/2026, owner OK)

- `prisma migrate status` listed 2 pending migrations: `20261208000000_room_type_labels` (owner commit 38b8f56, another task) and `20261208010000_team_chat_tasks`. The owner chose to apply both.
- `prisma migrate deploy` applied both; status is now "Database schema is up to date!".
- Read-only check:
  - All 5 tables exist, with the 6 CHECKs and both partial indexes.
  - `team_threads` holds exactly 1 GROUP row with `user_id` null.
  - `team_messages` and `tasks` have 0 rows.
  - `rooms.room_types` is filled on all 65 rooms that have a `room_type`.

## 08/12/2026 · CP-3 backend core (BE-TEAM-02, 03, 12, 04) · ready for owner verification

- New module `src/modules/team-chat/`:
  - `team-membership.ts` derives the members (TEAM-01) and rechecks them inside every transaction; also thread access (TEAM-15).
  - `team-chat.service.ts` and `team-chat.controller.ts` serve the routes under `staff/team`: threads, history, send, read, photo-sign, image.
  - `team-chat.gateway.ts` is the socket on namespace `/team`.
  - `team-chat.events.ts` and `dto/team-chat.dto.ts`.
- `files.service.ts`: chat photo helpers take a scope (`'chat' | 'team'`). The default `'chat'` keeps existing callers unchanged.
- `jobs/team-photo-purge.job.ts`: runs at 03:50 Asia/Ho_Chi_Minh, with a catch-up at start-up. It needs no job state because it is idempotent.
- `app.module.ts` registers `TeamChatModule` and `TeamPhotoPurgeJob`.
- TEAM-01 for a tenant or guest: every route answers NOT_FOUND, not FORBIDDEN. The controller lets all 4 roles through and the service decides.
- Not done: an orphan-upload inventory for team photos (a photo signed but never sent). The spec does not require it.
- Checks:
  - New specs:
    - `team-chat.http.spec.ts`: 11/11.
    - `team-chat.gateway.spec.ts`: 6/6.
    - `team-photo-purge.job.spec.ts`: 3/3.
    - `files.service.spec.ts`: 51/51.
    - `prisma.service.spec.ts`: 7/7.
  - Lint: 0 errors. The 4 warnings are in older spec files, not in this change.
  - `tsc --noEmit -p tsconfig.build.json`: clean.
  - Full unit suite: 3418/3419. The 1 failure is `contracts.service.spec.ts` "CON-02: null price…". It is pre-existing and unrelated to this change: the room `where` gained the sample-room `NOT` clause in commit 3c0a6ae (07/12), and the spec's exact `where` was not updated.

### Manual walk on the dev DB (08/12/2026)

- Ran `npm run start:dev` with the owner's Boss and manager dev accounts, then a script calling the real API and the `/team` socket (`socket.io-client`).
- Result: **24/24**:
  - threads: Boss sees GROUP only; the manager also sees BOT_DM;
  - both sockets receive the message, with `mine` set correctly for each;
  - unread +1 for the Boss and not for the sender;
  - history;
  - the read mark is pushed only to the Boss;
  - 5 invalid bodies are refused with 400;
  - no token gives 401; the Boss gets 404 on the manager's BOT_DM;
  - photo-sign returns `team/1`;
  - the image of a text message gives 404.
- The guest case was not run because there was no guest account; the HTTP spec covers it.
- A token-less socket is refused (`UNAUTHENTICATED`).
- Latency against the remote dev DB:
  - POST takes about 3.3 s;
  - the socket push arrives about 1.8 s after the POST returns, because every delivery rereads the token and membership.
  - The first run waited only 3 s and reported 3 false FAILs.
- Rows written to the dev DB: 2 GROUP messages starting with "[CP-3 test]", 1 BOT_DM thread for the manager, and the Boss's read mark.

## 08/12/2026 · CP-4 viewing post (BE-TEAM-05, TEAM-07) · ready for owner verification

- Scope: the viewing post only. BE-TEAM-06, BE-TEAM-07 and BE-TEAM-08 remain pending.
- Implementation:
  - `TeamBotService.postToGroup(body)` resolves the GROUP and inserts one BOT message in one transaction, with `senderId: null` and no image. It publishes one message event only after commit, through the existing message projection.
  - After the viewing transaction, `ViewingsService.book()` runs `notifyNew()` and `postViewingToTeam()` concurrently with `Promise.all`; `create()` posts after its viewing transaction. Both include the full guest phone, room, building, Hanoi date/hour, optional note, responsible person's name and `/ql/lich-hen?id=<id>`.
  - The active manager is mentioned even without an email. With no active manager, the name comes from the active Boss (SCOPE-04). The whole lookup, formatting and post are in one try/catch: a failure logs only the requirement and viewing id and preserves the viewing.
  - `notifyNew()` is unchanged (VIEW-19). No viewing content goes to Claude.
  - `TeamChatModule` provides and exports the bot; `ViewingsModule` imports the team module. `VIEWING_INCLUDE` now selects the manager's `fullName`.
  - `TeamChatEvent.senderId` already allowed null in CP-3, so its source needed no edit. A new gateway case verifies `mine: false` for both Boss and manager on a BOT event.
  - The helper placement and the text labels follow the owner's BE-TEAM-05 instructions: `ViewingsService.postViewingToTeam()` builds the text and delegates persistence to `TeamBotService`, replacing plan section 4's `TeamChatService.postViewing()` sketch.
- Changed files:
  - `Source/backend/src/modules/team-chat/team-bot.service.ts` (new).
  - `Source/backend/src/modules/team-chat/team-bot.service.spec.ts` (new).
  - `Source/backend/src/modules/team-chat/team-chat.module.ts`.
  - `Source/backend/src/modules/team-chat/team-chat.gateway.spec.ts`.
  - `Source/backend/src/modules/viewings/viewings.module.ts`.
  - `Source/backend/src/modules/viewings/viewings.service.ts`.
  - `Source/backend/src/modules/viewings/viewings.service.spec.ts`.
  - `Source/backend/test/fixtures/viewing-prisma.ts`.
  - `Source/backend/src/modules/team-chat/feature_team-chat.md`.
  - `docs/LESSONS.md`.
  - This `PROGRESS.md`.
- Verification (all commands from `Source/backend` unless stated otherwise):
  - Related regression: **239 tests passed**, using the latest count supplied by the owner. Standard test command: `npm run test`.
  - Initial new cases, before the concurrent-mail follow-up: 8 viewing cases, 4 bot service cases and 1 gateway case. They cover exact text, optional note, active-manager versus Boss routing, VIEW-19 delivery, retained bookings and private logs on failure, no event on write/commit failure, and BOT delivery with `mine: false`.
  - Full backend rerun command: `npm run test`. The previous full run, before the concurrent-mail follow-up, recorded **175 files passed, 1 failed; 3431 tests passed, 1 failed (3432 total)**. Duration: **341.52 s**. These full-suite figures are historical, not a new run of the current version.
  - The only failure is `contracts.service.spec.ts:211`, "CON-02: null price is distinguished from room ineligibility": the old exact `where` expectation omits the existing sample-room `NOT` clause. This is the same failure recorded at CP-3, and both the contract implementation and test are unchanged from HEAD.
  - The initial native-transport scoped run reported **165 passed, 45 failed**; all 45 HTTP cases stopped at `connect EACCES 127.0.0.1` before reaching Nest. The cached virtual HTTP transport was then used for scoped and full regression. It keeps Supertest, the HTTP parsers, Nest, validation and service code active; TCP transport is simulated. These are offline checks, not a live dev DB walk.
  - `npm run lint` → **4 warnings, 0 errors**, exit 0. The warnings remain in `dashboard.service.spec.ts` and `pricing.list.spec.ts`.
  - `node ./node_modules/typescript/bin/tsc --noEmit --incremental false -p tsconfig.build.json` → exit 0, no diagnostics; `dist` is not rebuilt.
  - Scoped TypeScript including both new/changed service specs, the gateway spec and the viewing fixture → exit 0, no diagnostics. The first scoped check exposed TS2352 on method-only bot doubles; their explicit test-only casts were corrected and a lesson was recorded.
  - `git diff --check` (repo root) → exit 0, no whitespace errors.
- Manual verification for the owner:
  1. Sign in as a guest and book a free viewing hour; verify the saved result and the VIEW-19 email.
  2. Sign in as staff and add a manual viewing at another free hour.
  3. Get the GROUP id from `GET /api/v1/staff/team/threads`, then read `GET /api/v1/staff/team/threads/<groupId>/messages`: each new viewing should have exactly one BOT post with the correct full phone, responsible person and viewing link.
  4. With Boss and manager sessions on `/team`, both should receive each BOT message with `mine: false`. Allow at least 10 seconds for the remote DB's delivery checks, as in CP-3.
  5. For a building that already has no active manager, verify the mention names the Boss.
- Assumptions: no new business assumptions; the confirmed A-47 covers manual viewing posts.
- No schema, migration, dependency or dev DB change in this checkpoint. Manual verification remains for the owner.
- Suggested commit: `feat(team): post new viewings to group (CP-4, BE-TEAM-05, TEAM-07)`.

### Concurrent mail and group post follow-up (08/12/2026) · awaiting owner checks

- `viewings.service.ts`: `book()` starts VIEW-19 mail and the TEAM-07 group post together after commit, so a slow mail retry does not delay the group post. Both helpers retain their own error handling.
- `viewings.service.spec.ts`: removed the assertion requiring mail before the group post. Added the owner's slow-mail regression case, checking that both the pending mail and the group post have started before releasing the mail. A `finally` releases the mail and awaits the booking even if an assertion fails.
- Only Date is faked in this file; the added case uses `vi.waitFor` as proposed. Its runtime behavior has not been verified in this follow-up.
- Per the owner's division of work, test, lint and TypeScript reruns are left to the owner before review. The latest related regression count is **239/239**, per the owner's correction; the 3431/3432 full-suite result above describes the version before this follow-up. Use `npm run test` for reruns.
- BE-TEAM-05 was left in progress pending those checks; the owner subsequently confirmed review and commit `096cb48`. Its feature status is now complete. No new assumptions.
- Manual check: delay VIEW-19 mail and verify the committed viewing's group post appears while the mail is still pending; the added test exercises this sequence.
- Suggested commit remains `feat(team): post new viewings to group (CP-4, BE-TEAM-05, TEAM-07)`.

## 08/12/2026 · CP-4 tasks REST part A (BE-TEAM-08, TEAM-11..14, TEAM-17) · code prepared, owner checks pending

- Scope: `POST /staff/tasks` and `GET /staff/tasks`. Editing, done/undone, stopping, proposals and bot tools remain for later parts. The owner's uncommitted TEAM-14 grouping clarification is preserved.
- New files:
  - `Source/backend/src/modules/team-chat/dto/tasks.dto.ts`: strict body identifiers, trimmed title (1–200 characters, no NUL), NONE/DAILY repeat, optional date, assignee/group query filters and rejection of unknown fields through the existing ValidationPipe.
  - `Source/backend/src/modules/team-chat/tasks.service.ts`: task creation and listing; public `TaskView` includes `group` and action flags.
  - `Source/backend/src/modules/team-chat/tasks.controller.ts`: GET/POST with all four signed-in roles reaching the membership check, so tenant/guest requests receive NOT_FOUND.
  - `Source/backend/src/modules/team-chat/tasks.http.spec.ts`: real Nest guards, DTO validation, service and response/error filters over `inProcessHttp`. Only Prisma and the group-post dependency are faked; the fake has no `auditLog` delegate.
- Creation first takes the existing shared responsibility-mapping lock, then rechecks current membership, enforces TEAM-11 using the role reread from the DB, takes the assignee's `FOR SHARE` lock, rechecks active membership, validates due date and active building/recipient scope, and creates within one transaction. The shared mapping lock excludes building reassignment/locking and account deactivation writers in their existing mapping-before-row order. A single group line is sent after commit; its failure preserves the task and logs only the task id, as explicitly requested by the owner.
- Listing uses a read-only flow in a RepeatableRead transaction, manager-only ownership or the Boss's assignee filter, today's filtered completions and the TEAM-14 Hanoi-date groups. Locked assignees keep their tasks and show the required suffix.
- Response envelopes follow the existing plan's API contract: POST returns `{ data: { task } }`, GET returns `{ data: { tasks } }`, without pagination.
- Existing files updated:
  - `team-chat.module.ts` provides/exports TasksService and registers TasksController.
  - `common/prisma/prisma.service.spec.ts` checks TeamChatModule's controller list alongside the AppModule checks.
  - `common/date/today.ts` now exports the unchanged `hanoiMidnight` calculation formerly local to ViewingsService. Both tasks and viewings import this shared helper; no viewing behavior change is intended.
  - `common/errors/all-exceptions.filter.ts` redacts unexpected errors for `/staff/team` and `/staff/tasks`, because raw Prisma errors can contain task titles or internal message text (TEAM-17). The HTTP spec includes a database error containing a private task title.
  - `feature_team-chat.md` marks BE-TEAM-08 in progress, with part A awaiting checks; this progress file records the checkpoint.
  - `docs/LESSONS.md` records the mapping-before-row lock requirement found during review.
- Test coverage written: Boss/self/manager assignments; invalid and locked recipients; assignee deactivation while waiting for the lock; mapping-before-row ordering and a reassignment committed before the mapping lock is acquired; tenant/guest exclusion and in-transaction access checks; title/date/identifier/building validation; unknown fields; group/query/ownership filtering; 23:59 and midnight at Hanoi New Year; today's completion and action flags; locked-assignee labels; post-commit delivery; retained tasks and private logs after a bot or DB failure; no audit write. The in-memory lock traces do not prove real PostgreSQL lock scheduling.
- Verification status: test, lint and TypeScript commands have **not been run** in this checkpoint, following the agreed division of work. The owner runs `npm run test`, `npm run lint` and the TypeScript checks before final review. Previously recorded BE-TEAM-05 counts do not describe these changes. `git diff --check` is the only command check performed so far.
- No new business assumptions. No schema, migration, dependency or dev DB change.
- Manual verification: create tasks as Boss and as a manager, verify the assignee restrictions and exactly one group line, then list each view and the Boss's assignee filter; around midnight Hanoi, a one-time task done yesterday and an expired daily task must disappear.
- Suggested commit: `feat(team): add task creation and grouped lists (BE-TEAM-08 part A, TEAM-11..14, TEAM-17)`.

### Independent read-only review

The reviewer's original report below predates the mapping-lock correction. The subsequent addendum confirms both findings were fixed. Final recommendation: **DUYỆT về rà tĩnh**; runtime checks remain with the owner.

#### Original report

KẾT LUẬN: **CHẶN**

Phạm vi: thay đổi chưa commit · **12 file · +655/-12 dòng**. Rà tĩnh BE-TEAM-08 phần A; không chạy test, lint, build hoặc type check.

##### Lỗi chặn

1. **`Source/backend/src/modules/team-chat/tasks.service.ts:75` — Kiểm tra tòa chưa được bảo vệ trước cập nhật đồng thời.** Service đọc `isActive`/`managerId`, rồi tạo task ở dòng 82. Trong khoảng này, `BuildingsService.update()` có thể khóa hoặc chuyển tòa cho người khác: đường ghi hiện có lấy mapping lock độc quyền tại `Source/backend/src/modules/buildings/buildings.service.ts:152`, khóa dòng tòa tại dòng 153, ghi `managerId` tại dòng 191 hoặc `isActive` tại dòng 203. Transaction tạo task vẫn có thể commit cho tòa đã khóa hoặc ngoài scope người nhận, trái TEAM-12. **Hướng sửa:** lấy `lockViewingMapping(tx, false)` ngay đầu transaction tạo task, trước kiểm tra membership và khóa người nhận; giữ đến commit để tương thích thứ tự mapping → row đang dùng. Chỉ thêm khóa tòa sau khóa người nhận có nguy cơ đảo thứ tự với đường cập nhật tòa.

##### Nên sửa

1. **`Source/backend/src/modules/team-chat/tasks.http.spec.ts:84` — Fake khóa bỏ qua câu SQL.** `lockAssignee()` chỉ ghi nhận ID; ca dòng 242 kiểm tra việc đọc lại người nhận nhưng vẫn qua nếu câu SQL mất `FOR SHARE`. Nên kiểm tra cả SQL template và tham số, đồng thời phân biệt mapping lock với khóa người nhận khi sửa lỗi trên. Đây là giới hạn kiểm chứng khóa, không làm mất giá trị các ca HTTP về validation, phân quyền và nhóm việc.

##### Ghi chú

- Theo yêu cầu trực tiếp của chủ dự án được bổ sung trong lượt review, bot đăng lỗi vẫn trả 201 và controller dùng đủ bốn role là hành vi đã được chỉ định; **không coi hai điểm này là lỗi chặn**.
- Pattern kiểm tra membership trong service vẫn có giới hạn: tenant/guest gửi DTO hoặc query sai có thể nhận 400 trước khi đến kiểm tra 404 (`tasks.controller.ts:7`, `app.setup.ts:33`). Đây là giới hạn của pattern được yêu cầu, chưa thấy dữ liệu task bị trả ra.
- Khóa `FOR SHARE` người nhận rồi đọc lại membership tại `tasks.service.ts:63` bảo vệ trước đường khóa/xóa tài khoản sử dụng `FOR UPDATE`.
- Logic nhóm việc, mốc nửa đêm Hà Nội và lọc completion hiện khớp TEAM-12/14. Nhãn tài khoản khóa và quyền người nhận/người tạo khớp TEAM-13.
- Log lỗi tạo task và lỗi bot không chứa tiêu đề; filter mới che lỗi bất ngờ của `/staff/team` và `/staff/tasks` theo TEAM-17.
- HTTP spec chạy controller, guard, DTO, service và filter thật; không mock `TasksService`. Fake Prisma có áp dụng các predicate được dùng. Chưa xác nhận kết quả thực thi.
- Không sửa tệp và không mở `PLAN.md`.

##### Đã kiểm

- Diff của toàn bộ 8 file đã theo dõi; toàn văn 4 file mới: DTO, controller, service và HTTP spec của tasks.
- Dependency: membership, bot service, events/gateway, cấu hình HTTP, guards, Prisma, date helper, error mapping/filter, HTTP transport fake; các đường cập nhật tòa và khóa tài khoản.
- Schema/constraints liên quan `Task` và `TaskCompletion`.
- Hướng dẫn reviewer, AGENTS/CLAUDE của dự án và backend, `docs/LESSONS.md`.
- Spec: README, overview/D-55/A-43..49, architecture; toàn bộ TEAM-01..18; các phần liên quan SCOPE-02, VIEW-19, CHAT-21/54/62.

#### Addendum after correction

Phụ lục xác nhận bản sửa BE-TEAM-08 phần A

**KẾT LUẬN SAU SỬA: DUYỆT về rà tĩnh.** Finding chặn và đề xuất về assertion SQL đã được xử lý.

- `Source/backend/src/modules/team-chat/tasks.service.ts:62`: lấy shared mapping lock ngay đầu transaction, trước membership và khóa người nhận tại dòng 66. Khóa được giữ đến commit, cùng thứ tự với đường cập nhật tòa; đóng khoảng trống TEAM-12 đã nêu.
- `Source/backend/src/modules/team-chat/tasks.http.spec.ts:224`: kiểm tra thứ tự mapping → membership → khóa người nhận → INSERT → commit. Dòng 225–226 kiểm tra chính xác SQL `SELECT id FROM users WHERE id = ? FOR SHARE` và ID bind trong cả ba happy cases.
- `Source/backend/src/modules/team-chat/tasks.http.spec.ts:261`: bổ sung tình huống tòa chuyển quản lý trước khi lấy được mapping lock; kiểm tra đọc lại scope, trả 400 và không tạo task hay đăng bot.

Chỉ xác nhận bản sửa các finding trước đó; không rà lại toàn bộ, không sửa tệp và không chạy test/lint/type check.

### Owner review corrections before commit (08/12/2026)

- `tasks.http.spec.ts`: changed the membership trace to `JSON.stringify(where.id)` and retained typed `warnSpy`/`errorSpy` handles when creating logger spies, replacing direct prototype-method references in assertions. These address the three new lint warnings reported by the owner.
- `feature_team-chat.md`: BE-TEAM-05 is complete, as the owner confirmed review and commit `096cb48`; removed its stale rerun note.
- `tasks.dto.ts`: malformed/non-string due dates now report `Hạn không hợp lệ`. HTTP cases for format errors have their own expected message; service checks for invalid calendar days/past dates retain the existing wording and rules.
- Checks in this follow-up: `git diff --check` only. Test, lint and TypeScript reruns remain with the owner; no new pass result is claimed. No new business assumptions; no commit made.

## 08/12/2026 · CP-4 tasks REST part B (BE-TEAM-08, TEAM-13, TEAM-17, A-48) · owner checks pending

- Starting point: part A is committed as `d0cab53`; git was clean before this task.
- Changed files:
  - `Source/backend/src/modules/team-chat/dto/tasks.dto.ts`: UpdateTaskDto allows a trimmed optional title and nullable building/deadline fields; assignee and repeat remain immutable through the whitelist.
  - `Source/backend/src/modules/team-chat/tasks.service.ts`: update, stop, done and undone; shared `lockVisibleTask` and `postLine`; create now uses `postLine` too. The internal assignee projection includes role for building-scope checks on update; TaskView is unchanged.
  - `Source/backend/src/modules/team-chat/tasks.controller.ts`: PATCH `:id`, POST `:id/done`, `:id/undone`, `:id/stop`, all returning 200 for success. No DELETE route.
  - `Source/backend/src/modules/team-chat/tasks.http.spec.ts`: task/ completion read-write delegates, task FOR UPDATE traces, duplicate P2002 simulation and rollback snapshots of both tasks and completions, with the real service/guards/pipes/filters.
  - `Source/backend/src/modules/team-chat/feature_team-chat.md`: BE-TEAM-08 remains in progress pending the owner's checks.
  - `docs/spec/22-team-chat.md`: records the three assumptions explicitly supplied for this part.
  - `docs/LESSONS.md`: records that account removal without buildings bypasses the mapping lock and requires an actor user-row lock.
  - This `PROGRESS.md`.
- Every mutation takes the existing shared responsibility-mapping lock first, then the actor's user row FOR SHARE, rereads membership, and locks the task FOR UPDATE. Mapping protects building scope; the actor row also synchronizes with account removal that does not take the mapping lock. Both locks are held until commit. The Hanoi date is computed after acquiring the task row lock and reused for the write and final projection.
- Visibility and rights: Boss, assignee and creator may resolve a task id; nobody else learns its existence. The creator/Boss can edit or stop; the assignee/Boss can mark done or undone. Stopped tasks reject further mutations with CONFLICT_STATE.
- DAILY creates a completion for today's Hanoi date and maps duplicate P2002 to CONFLICT_STATE; undo deletes only today's completion. Expired DAILY tasks cannot be completed. NONE conditionally sets doneAt once, and undo requires doneAt on or after today's Hanoi midnight. A zero-row write is a conflict.
- A PAGE mutation posts exactly one line after commit with the specified verb. A BOT-origin done/undone posts no page line. The HTTP caller cannot choose the internal origin. Bot failures preserve the mutation and warn with only the task id; no audit row is written.
- Tests written cover: action permissions and concealed ids; authentication and membership rechecks, including account removal committed while waiting for the actor lock; repeated done/undo; both task kinds across the Hanoi year boundary; a task-lock wait crossing midnight; editable/clearable patch fields; invalid/immutable/empty patches; stopped tasks and no DELETE; zero-row conflicts; exact post-commit verbs; BOT-origin suppression; private logs on bot/DB failure; no audit delegate. The fake asserts SQL and predicates but does not simulate real PostgreSQL row-lock scheduling.
- **[ASSUMPTION]s applied from the owner's instructions:** empty PATCH returns the title field error; inaccessible/nonexistent mutation ids return NOT_FOUND; an already-completed NONE task can still have its deadline edited. These remain explicitly labelled in the spec.
- Verification: `git diff --check` passes. Test, lint and TypeScript checks have **not been run** in this checkpoint, following the agreed division of work. The owner runs `npm run test`, `npm run lint` and type checks before final review; no previous count is relabelled as a part B run.
- Manual check: with Boss and manager sessions, mark done/undo/done, edit then clear a deadline/building, stop a task and verify further writes conflict. Confirm exactly one group line per successful page action. Check a previous-day undo is refused and an unrelated manager receives 404.
- No schema, migration, dependency or dev DB change. Only today's DAILY completion is removed on undo, as explicitly instructed; task rows/history are retained.
- Suggested commit: `feat(team): add task edit, completion, undo and stop (BE-TEAM-08 part B, TEAM-13, TEAM-17, A-48)`.

### Independent read-only review for part B

The original report below was issued before the actor-lock correction. The addendum confirms the finding was fixed. Final recommendation: **DUYỆT qua rà tĩnh**; runtime checks remain with the owner.

#### Original report (before actor-lock correction)

KẾT LUẬN: **CHẶN**

Phạm vi: thay đổi chưa commit BE-TEAM-08 phần B · 7 file · +556/-12 dòng tại thời điểm review.

##### Lỗi chặn

1. **[P1] Mutation vẫn có thể ghi sau khi manager đã bị xóa tài khoản.**
   `Source/backend/src/modules/team-chat/tasks.service.ts:173` kiểm tra thành viên trước khi đợi khóa task ở `:174`; cùng thứ tự này xuất hiện tại `:118`, `:158`, `:199`. Khóa mapping dùng chung không bảo vệ được mọi nhánh xóa tài khoản: `Source/backend/src/modules/auth/accounts.service.ts:283` gọi `lockedAccount()` và `eraseAccount()` mà không lấy khóa mapping; `Source/backend/src/modules/auth/account-erasure.ts:36` đặt `isActive = false`.

   Tình huống hợp lệ: manager không có tòa/hợp đồng nhưng còn task vượt qua `assertTeamMember`, rồi chờ task `FOR UPDATE`. Boss xóa manager và commit; request cũ lấy được task lock, tiếp tục sửa/dừng/xong/hoàn tác và trả 200. Vi phạm **TEAM-01**: tài khoản bị xóa phải mất quyền ngay.

   **Hướng sửa:** đồng bộ việc xóa tài khoản với mutation, chẳng hạn khóa user của actor `FOR SHARE` trước khi kiểm tra thành viên và trước task lock, hoặc cho nhánh `remove()` lấy mapping lock độc quyền trước user lock; bổ sung regression cho thứ tự giao dịch trên.

##### Nên sửa

Không có finding riêng khác.

##### Ghi chú

- Cả bốn thao tác đều gọi helper khóa task `FOR UPDATE`; kiểm tra quyền creator/Boss và assignee/Boss đúng theo yêu cầu.
- DTO PATCH chỉ cho phép `title`, `buildingId`, `dueDate`; phân biệt bỏ qua và `null`; assignee/repeat bị whitelist từ chối.
- DAILY undone giới hạn `taskId + today`; NONE undone dùng `doneAt >= hanoiMidnight(today)`; 0 dòng và duplicate P2002 trả `CONFLICT_STATE`.
- Ngày Hà Nội được tính sau khi đợi task lock. PAGE đăng dòng sau commit; BOT done/undone không đăng dòng PAGE. Lỗi đăng nhóm được giữ khỏi response và log chỉ chứa task ID; không thấy ghi audit.
- Ba `[ASSUMPTION]` được giao trong yêu cầu đã được triển khai.
- Fake HTTP không mô phỏng khóa PostgreSQL thực; case kiểm tra thành viên ở `Source/backend/src/modules/team-chat/tasks.http.spec.ts:585` không bao phủ việc tài khoản bị xóa trong lúc chờ task lock.
- Không sửa file, không đọc `PLAN.md`, không chạy test, lint, build hay type check theo phân công.

##### Đã kiểm

- Toàn bộ diff DTO, controller, service, HTTP fake/tests, feature file và hai tài liệu thay đổi.
- Dependency: `team-membership.ts`, `team-bot.service.ts`, `team-chat.module.ts`, DTO tham số, helper ngày và mapping lock, Prisma service/schema/constraints, guards, cấu hình validation và exception filter.
- Đối chiếu các nhánh đổi trạng thái/xóa tài khoản và đổi manager/tòa trong auth/buildings.
- Spec: `README.md`, `00-overview.md`, phần API của `01-architecture.md`, `22-team-chat.md`, trọng tâm TEAM-01, TEAM-12, TEAM-13, TEAM-17 và A-48.

#### Addendum after actor-lock correction

KẾT LUẬN SAU SỬA: **DUYỆT — finding P1 đã được khắc phục.**

Phạm vi: chỉ xác nhận bản sửa P1; không review lại toàn bộ thay đổi.

- `Source/backend/src/modules/team-chat/tasks.service.ts:118`, `:159`, `:175`, `:202`: cả update, stop, done và undone đều khóa user của actor `FOR SHARE`, sau mapping lock và trước `assertTeamMember` cùng task lock. Khóa nằm trong transaction nên giữ đến commit/rollback. Nhánh xóa tài khoản phải đợi mutation kết thúc; nếu xóa đã commit trước khi lấy được user lock, lần đọc lại membership sẽ từ chối.
- `Source/backend/src/modules/team-chat/tasks.http.spec.ts:596`: bốn case tương ứng mô phỏng tài khoản bị xóa khi chờ actor lock, kiểm tra 404 `NOT_FOUND`, rollback, không đọc/ghi task hoặc completion và không đăng nhóm.
- `Source/backend/src/modules/team-chat/tasks.http.spec.ts:516`: kiểm tra thứ tự mapping → user lock → membership → task lock → update → commit; `:517` và `:519` kiểm tra chính xác SQL hai row lock. Trace update được cập nhật tại `:718`.
- `docs/LESSONS.md:67` và `docs/phase-8-team-chat/PROGRESS.md:259`: đã ghi đúng nguyên nhân và cách bảo vệ bổ sung.

Không còn lỗi chặn từ finding P1. Đây là xác nhận qua đọc mã và assertions; tôi không chạy test, lint, build hay type check.

## 08/12/2026 · CP-4 team assistant part A (BE-TEAM-06, TEAM-01, TEAM-08, TEAM-09, TEAM-17) · owner checks pending

- Starting point: task REST part B is committed as `0e0c31d`; git was clean before this task.
- Changed files:
  - `Source/backend/src/modules/chatbot/chatbot.module.ts`: exports the existing ChatbotService.
  - `Source/backend/src/modules/chatbot/chatbot.service.ts`: widens only the shared ask() tools type to the SDK's BetaRunnableTool; the model loop, timeouts and error mapping are unchanged.
  - `Source/backend/src/modules/team-chat/team-bot-prompt.ts`: Vietnamese task-only instructions, Hanoi date and sender role, command boundary, exact capability and unavailable replies.
  - `Source/backend/src/modules/team-chat/team-bot-tools.ts`: read-only find_assignee/find_task, active membership checks, minimal result projections, candidate deduplication and limits, active-manager/Boss fallback, and private error logging.
  - `Source/backend/src/modules/team-chat/team-assistant.service.ts`: asynchronous reply orchestration, a single current user message, optional bounded private-image download, six model iterations/25 seconds, unavailable response, membership rechecks and absorbed failures.
  - `Source/backend/src/modules/team-chat/team-chat.service.ts`: invokes answerLater after the human message commits and its event is published, only for a command at the start of the trimmed body.
  - `Source/backend/src/modules/team-chat/team-message-view.ts` and `team-bot.service.ts`: move the existing message projection unchanged into a shared file. This avoids a runtime import cycle between TeamChatService, TeamAssistantService and TeamBotService; the former exports remain available.
  - `Source/backend/src/modules/team-chat/team-chat.module.ts`: imports ChatbotModule and registers TeamAssistantService.
  - `Source/backend/src/modules/team-chat/team-chat.http.spec.ts`: overrides ANTHROPIC_CLIENT with null in the existing full-module tests.
  - `Source/backend/src/modules/team-chat/team-assistant.service.spec.ts`: real ChatbotService, assistant, lookup tools, bot persistence, team send flow and HTTP routes, with only the persistence/Anthropic/fetch edges faked.
  - `docs/spec/22-team-chat.md`: records the building id in the allowed candidate projection, explicitly supplied by the owner in this part's instructions.
  - `docs/LESSONS.md`: records the model token budget versus the stored message character/NUL boundary found during review.
  - `Source/backend/src/modules/team-chat/feature_team-chat.md` and this progress file.
- Claude receives exactly one current command and its optional image, plus the system date/role and allowed tool results. No group history, viewing post, contact phone or email is loaded into the request. The assistant also verifies message ownership, TEXT kind and GROUP thread before forwarding it.
- Images use the existing signed private URL and a five-second fetch signal. Only JPEG, PNG and WebP are accepted; both declared length and streamed byte count enforce 5 MB. Missing/deleted/failed/oversized images fall back to command text without logging asset ids. Membership is rechecked after image I/O, by each lookup tool, and before posting a reply.
- Lookup tools return at most 10 unique assignees or 20 open tasks. Boss task lookup covers all assignees; a manager's lookup uses their current identity and role and returns only their assigned tasks. Tools do not change tasks or write audit rows.
- Review correction: model output containing NUL or more than the DB's 2000 characters is treated as an invalid provider reply and replaced with the existing unavailable sentence. The test persistence edge rejects both invalid shapes, and regression cases require one stored busy reply with the human command retained; the shared ChatbotService logic is unchanged.
- Tests written cover: the exact one-message Claude input and absence of history/viewing data; command case/trim/boundary recognition through send(); model limits; missing client/provider failure and retained 201 message; a pending model call that does not hold the route; revoked membership before/during processing; valid image base64 and failure/expiry/size fallbacks; assignee name/building/district matching and Boss fallback; minimal private projections; task scopes/statuses/limits; and logs without command contents.
- Verification so far: `git diff --check` exits 0 with no output. Tests, lint, build and TypeScript checks have **not been run**, following the agreed division of work; the owner runs `npm run test`, `npm run lint` and type checks before final review. No earlier test count is claimed as a result of this checkpoint.
- Manual check after the owner configures a fresh key: send `@BOT tìm việc`, `@bot` and an image with a task request in the group; the human message should return immediately and one reply should follow. `xin chào @bot` and `@botx` should not trigger the assistant. General image questions should receive the capability sentence. Missing key/provider failure should produce the exact busy sentence while retaining the human message.
- Part A exposes only lookup tools. Proposals, task mutations and confirmation/undo cards remain for the later BE-TEAM-06/07 steps. No new business assumptions were introduced.
- No schema, migration, dependency, database or .env changes; no live Anthropic request. The credential pasted in chat was not saved or used; the owner must revoke it and configure its replacement privately.
- Suggested commit: `feat(team): add team assistant and lookup tools (BE-TEAM-06 part A, TEAM-08, TEAM-09, TEAM-17)`.

### Independent read-only review for part A

Full report issued after the invalid-reply correction; runtime checks remain with the owner.

KẾT LUẬN: **DUYỆT**

Phạm vi: thay đổi chưa commit của **BE-TEAM-06 phần A** · **15 file** · **+694/-23 dòng**, gồm 5 file mới.

#### Lỗi chặn

Không còn lỗi chặn sau bản sửa trong lượt review.

Finding đã xử lý: phản hồi Claude vượt giới hạn `VARCHAR(2000)` hoặc chứa NUL từng làm mất câu trả lời vì lỗi ghi DB bị hấp thụ. `Source/backend/src/modules/team-chat/team-assistant.service.ts:51` hiện thay hai dạng phản hồi này bằng đúng `TEAM_BOT_BUSY`. Fake persistence tại `team-assistant.service.spec.ts:97` từ chối dữ liệu không hợp lệ; regression tại `team-assistant.service.spec.ts:224` yêu cầu lưu đúng một câu báo bận và giữ nguyên tin người gửi.

#### Nên sửa

Không có đề xuất bổ sung cần xử lý trước checkpoint này.

#### Ghi chú

- `team-chat.service.ts:80` kích hoạt assistant sau khi lưu tin; `answerLater()` tại `team-assistant.service.ts:21` không giữ REST chờ Claude. Bộ test HTTP có trường hợp provider còn pending và route vẫn trả 201.
- Assistant chỉ đọc một tin TEXT thuộc GROUP, kiểm tra đúng người gửi và đúng tiền tố lệnh (`team-assistant.service.ts:27`). Request Claude chứa lệnh hiện tại, ảnh hợp lệ nếu có, ngày Hà Nội và vai trò; không tải lịch sử hoặc lịch hẹn.
- Prompt tiếng Việt giới hạn phạm vi task, yêu cầu hỏi lại khi không xác định được kết quả, và không nhận đã ghi khi chưa có tool ghi (`team-bot-prompt.ts:7`).
- Hai tool chỉ đọc; kiểm tra lại membership trong transaction, giới hạn kết quả và chiếu các trường được phép (`team-bot-tools.ts:39`, `team-bot-tools.ts:89`). `buildings[].id` khớp chỉ dẫn trực tiếp của chủ và đã được ghi vào TEAM-09.
- Ảnh kiểm tra MIME, kích thước khai báo và kích thước stream, với tín hiệu timeout 5 giây (`team-assistant.service.ts:59`). Giới hạn model truyền qua shared `ChatbotService.ask()` là 6 lượt/25 giây.
- Phần A chưa có proposal hay thao tác ghi task, đúng phạm vi được giao.
- Tôi **không chạy test, lint, build hoặc typecheck**, không đọc `.env`, không dùng key/API thật và không đọc `PLAN.md`. Kết luận dựa trên review mã và assertions; kết quả runtime còn do chủ dự án kiểm tra.

#### Đã kiểm

**Toàn bộ file thay đổi:**

- `Source/backend/src/modules/chatbot/chatbot.module.ts:1`, `chatbot.service.ts:1`.
- `Source/backend/src/modules/team-chat/team-assistant.service.ts:1`, `team-assistant.service.spec.ts:1`, `team-bot-prompt.ts:1`, `team-bot-tools.ts:1`, `team-message-view.ts:1`.
- `Source/backend/src/modules/team-chat/team-bot.service.ts:1`, `team-chat.service.ts:1`, `team-chat.module.ts:1`, `team-chat.http.spec.ts:1`, `feature_team-chat.md:1`.
- `docs/spec/22-team-chat.md:30`, phần bổ sung `docs/LESSONS.md:289` và `docs/phase-8-team-chat/PROGRESS.md:323`.

**Callers và dependencies:** DTO/controller team chat, membership, events, bot persistence và test cũ; shared Claude provider/service; staff limits; module graph liên quan; helper ký/xác minh ảnh; helper ngày Hà Nội; schema và constraints của tin nhắn/task.

**Spec và quy tắc:** hướng dẫn dự án, cấu hình reviewer, backend instructions, spec README/overview; TEAM-01, TEAM-08, TEAM-09, TEAM-11, TEAM-17 và các quy tắc task/ảnh liên quan; CHAT-21, CHAT-54, CHAT-62, VIEW-19.

Đây là khuyến nghị review; **chủ dự án quyết định cuối cùng**.

### Owner rerun corrections before commit (BE-TEAM-06 part A, TEAM-08, 08/12/2026)

- The owner reported 12 failures from the synchronous teamMessage.create double, one incorrect BOT-count expectation, and two no-misused-spread warnings. These are owner-reported results, not a local rerun.
- `team-assistant.service.spec.ts`: teamMessage.create is now async, so its normal return and thrown validation errors follow Prisma's Promise contract. The ignored-message cases capture the existing BOT count before answer() and require it to remain unchanged, including when the fixture itself is a BOT message.
- `team-assistant.service.ts` and its spec: use Array.from(text).length instead of spreading strings. Both still count Unicode code points for the PostgreSQL VARCHAR(2000) boundary.
- `docs/LESSONS.md`: records the Promise-contract and existing-BOT fixture mistakes that required this retry.
- Verification: `git diff --check` passes. Tests, lint and type checks remain for the owner's rerun; the earlier static review is not a runtime pass. No new business assumptions or commit.
- Verify with the assistant spec/related test suite, then `npm run lint` and the agreed noEmit type check. The ignored-message case must add no reply, and send() must consume the fake create Promise without a `.catch is not a function` failure.
- Suggested commit: `fix(team): correct assistant test doubles and Unicode count (BE-TEAM-06, TEAM-08)`.

## 08/12/2026 · CP-4 team bot write tools (BE-TEAM-06 part B, TEAM-09/10/11/12/13/17, A-48) · owner checks pending

- Starting point: Part A is committed as `fdff708`; the current head is `aa224ef` with the owner's expanded specifications. Git was clean before this task.
- Scope confirmed by the owner in chat: only BE-TEAM-06 part B in this checkpoint. TEAM-19/group membership is a separate checkpoint (BE-TEAM-14), so this change needs no schema or migration. No DB migration was applied.
- Changed files:
  - `Source/backend/src/modules/team-chat/tasks.service.ts`: public transaction-aware checkCreate/checkChange/lockVisibleTaskFor helpers shared by the existing REST mutations and bot proposals. Mutation SQL order, existing rights and page post behavior are retained. Actor authorization comes from a database reread, never the captured role/name. BOT-origin done includes the committed DAILY date for its notice; PAGE responses remain unchanged.
  - `team-bot.service.ts`: optional BOT payload, transaction-aware postProposal and a publisher called only after the caller's transaction commits.
  - `team-message-view.ts`: exports the existing projected row type for the shared publisher; response fields are unchanged.
  - `team-text.ts`: typed CREATE/CHANGE/task_done payloads and Vietnamese card/done text. A change keeps both its display snapshot and only the requested patch, so a later confirm can avoid overwriting fields the sender did not ask to change. Ownership is the database-checked senderId in the payload; message senderId remains null.
  - `dto/team-task-tools.dto.ts`: numeric task-id DTO and change-tool DTO reusing the REST update validators, including nullable deadline/building and immutable assignee/repeat.
  - `team-bot-tools.ts`: propose_task, propose_task_change and mark_task_done. Tools revalidate DTOs with whitelist/forbidNonWhitelisted, call the common task service, and map validation/permission/conflict failures to Vietnamese responses. Unexpected errors log only their name. Proposal transactions create one PENDING TASK_PROPOSAL, no task/update/completion/audit row.
  - `team-assistant.service.ts` and `team-bot-prompt.ts`: inject the real TasksService and explain proposal confirmation versus immediate done. A successfully posted tool card/notice is already the reply, so no duplicate model line (or misleading busy line after a later provider failure) is appended.
  - `team-bot-tools.spec.ts`: real services/tools/DTOs/event bus/ChatbotService with persistence and Anthropic edges faked; rollback snapshots, lock traces and post-commit event assertions.
  - `team-bot.service.spec.ts` and `team-assistant.service.spec.ts`: payload/proposal publisher cases and the new real TasksService dependency/all five tool names in the existing assistant tests.
  - `feature_team-chat.md` and this progress file.
- mark_task_done calls the real markDone(actor, id, 'BOT'), then posts exactly one `Đã xong: <việc> (@<tên>)` BOT notice with task_done payload. It never posts the PAGE line. If notification storage fails after completion committed, completion stays saved and the tool reports done=true/groupPosted=false, without logging task content. DAILY notices use the date computed after the task row lock, not a later wall-clock date during posting.
- Tests written cover: one CREATE or CHANGE/STOP card and no task mutation; minimum/maximum/trimmed/NUL titles; invalid date formats/calendar/past dates; inactive/missing/out-of-scope buildings; ineligible assignees; extra/immutable fields; manager self-assignment, creator/assignee/Boss rights, concealed or stopped task ids, actor deactivation and stale captured roles; commit/insert failures and private logs; NONE/DAILY completion and duplicates; Hanoi midnight during locking and posting; exact one-line payload/event behavior; and real assistant/model-loop integration that suppresses duplicate replies after a tool post. Test doubles return Promises for Prisma writes. There is deliberately no auditLog delegate.
- **[ASSUMPTION]** A stop proposal is a separate action: stop=true together with title/buildingId/dueDate is rejected as invalid input, rather than silently discarding those edits. Empty changes follow REST's existing validation rule.
- Verification: `git diff --check` exits 0. Tests, lint, build and TypeScript checks have **not been run**, per the agreed division of work; the owner reruns `npm run test`, `npm run lint` and the noEmit type check. No previous review or test count is relabelled as a runtime result for part B.
- Owner verification: run the new tool spec, existing team/assistant/task HTTP specs and viewing regressions; check all five tools are offered, valid proposals store one PENDING card without changing a task, unauthorized/invalid proposals write nothing, and mark_task_done records one completion and one notice with payload. Confirmation/cancellation/expiry and UI action flags are BE-TEAM-07, not this checkpoint; GROUP history/context/DM additions are BE-TEAM-13. TEAM-07 viewing posts remain unchanged.
- No schema, dependency, .env or live database change; no real Anthropic request, commit or push.
- Suggested commit: `feat(team): add task proposal and completion tools (BE-TEAM-06 part B, TEAM-09/10/11/13/17)`.

### Owner review corrections before commit (BE-TEAM-06 part B, TEAM-09/10, 08/12/2026)

- `team-text.ts` and `team-bot-tools.ts`: task_done payloads now require reportedById (the command sender) and assigneeId (the saved task's assignee), providing the separate identities needed for notice-specific undo in BE-TEAM-07. NONE and DAILY tool assertions cover both fields; the NONE cases include the Boss reporting a manager's task.
- `team-assistant.service.spec.ts`: added the two requested direct assistant regressions using real ChatbotService, task tools, TasksService, TeamBotService and events. A successful propose_task must persist exactly one TASK_PROPOSAL and no extra BOT text. When the done notice insert rejects, completion stays saved, the tool returns done=true/groupPosted=false, and the assistant persists exactly one model-text BOT reply and publishes once.
- The existing persistence fake now supports proposal payload/state and the task reads/writes/raw-lock calls needed by those real tools. Its writes return Promises; the first notice failure is injected at teamMessage.create, without mocking a business service. The previous group viewing post is excluded from counts of new replies.
- `docs/LESSONS.md`: records why an undo notice must distinguish reporter from assignee.
- Verification (Claude review run, 08/12/2026, after these corrections): `npx vitest run src/modules/team-chat src/modules/viewings` 476/476; full backend `npx vitest run` 3678/3679, the one red case is the earlier unrelated `contracts.service.spec.ts` "CON-02: null price…" (from `3c0a6ae`); `npm run lint` 0 errors, 4 warnings in untouched spec files; `npm run build` passes. `tsc --noEmit -p tsconfig.json` reports 71 errors, all in spec/e2e/seed files this change does not touch (one is the committed `team-chat.http.spec.ts:179`). No schema/DB change or commit.
- Suggested commit: `fix(team): include completion identities and cover tool replies (BE-TEAM-06, TEAM-09/10)`.

## 08/12/2026 · CP-4 proposal confirmation, cancellation and expiry (BE-TEAM-07, TEAM-04/10/11/13/17, A-43) · owner checks pending

- Starting point: BE-TEAM-06 part B is committed as `bac0dec`. The owner's uncommitted updates to feature_team-chat.md (BE-TEAM-06 accepted, 476/476 related checks) and TEAM-10 (stop wording, no bot line on cancellation/expiry) were present at the start and retained. Those are prior-checkpoint results, not a BE-TEAM-07 rerun.
- Changed files:
  - `team-proposals.service.ts`: readCard rechecks team/thread access and the payload sender, including NOT_FOUND for a different Boss; strict 24-hour expiry; conditional claim; CREATE with sourceMessageId; CHANGE/STOP using the shared task checks and only the requested changes. A source_message_id P2002 is a conflict and rolls the claim back.
  - `team-chat.events.ts`, `team-bot.service.ts`, `team-chat.gateway.ts`: proposal events carry the updated message; publication follows commit; delivery rechecks assertCanSee and always uses mine=false.
  - `team-chat.service.ts`: history authenticates thread access before the expiry write, expires stale PENDING proposal rows in a separate statement outside the RepeatableRead snapshot, and rechecks access inside that snapshot before reading messages. This keeps a denied history request from changing cards and avoids a write inside the RR transaction.
  - `team-chat.controller.ts`, `team-chat.module.ts`: POST proposals/:id/confirm and /cancel return 200 on success through the new provider. No new undo route or dependency cycle.
  - `team-proposals.http.spec.ts`: real in-process HTTP app/guards/DTO params/services/events with Promise-returning database fakes and a null Anthropic client. Fake transactions snapshot/rollback card/task rows and serialize parallel requests; event assertions require a committed message state, so another concurrent transaction does not create a false publication failure.
  - `team-chat.gateway.spec.ts`: proposal event delivery with mine=false for Boss/manager, suppressed for a connected account that lost access.
  - `team-chat.http.spec.ts`: a Promise-returning zero-row expiry stub for its existing fixture, which contains no pending proposal rows.
  - `feature_team-chat.md` and this progress file.
- Confirm rechecks assignment/building/task rights before claiming the card; mapping/user/task locks precede the conditional card update. Task creation/update and CONFIRMED commit together. Completion/undo rights from the existing task endpoint are unchanged; reportedById/assigneeId/onDate remain FE visibility metadata, as clarified by the owner.
- An expired confirm or cancel first commits EXPIRED, publishes the proposal event, then returns CONFLICT_STATE. At exactly 24 hours the card remains valid. Cancellation and expiry commands create no group line. Successful confirmations publish the card before posting the specified group line; a failed post preserves the confirmed task and logs only card id/error name.
- Tests written cover CREATE/source link/current assignee name, repeated and parallel confirms, another member/Boss ownership denial, lock/building reassignment checks, CHANGE preserving newer unrequested fields (with different card/task ids), STOP, a task stopped meanwhile, zero-row update rollback, unique-source rollback, cancellation/non-pending conflicts, expired confirm/cancel persistence and event, exact TTL boundary, lazy history expiry outside RR, denied history without side effects, private post-failure logs, invalid ids/message/payload/thread kinds, and the socket event/access check. The fake does not establish real PostgreSQL lock scheduling or serialization behavior.
- Verification (Claude review run, 08/12/2026): `npx vitest run src/modules/team-chat src/modules/viewings` 501/501; `npm run lint` 0 errors, 5 warnings (one new: `require-array-sort-compare` at `team-proposals.http.spec.ts:267`, the rest in older spec files); `npm run build` passes; `tsc --noEmit -p tsconfig.json` still 71 errors, all in spec/e2e/seed files outside this change (the team one is the older `team-chat.http.spec.ts` fixture line, now 181).
- Owner verification: confirm one new card and try again; confirm a change after editing a different task field; cancel a pending card; check another session cannot act on its sender's card. With a controlled clock, check exactly 24 h succeeds and 24 h + 1 ms returns 409 while the card stays EXPIRED. Read history to observe lazy expiry. Check the proposal socket event has mine=false and no delivery after access is lost.
- No new business assumptions, schema, migration, dependency, .env or live DB change. TEAM-19 and bot conversation additions remain separate checkpoints. No real Anthropic request, commit or push.
- Suggested commit: `feat(team): confirm, cancel and expire task proposals (BE-TEAM-07, TEAM-04/10/11/13, A-43)`.

### Owner review corrections before commit (BE-TEAM-07, TEAM-10/13, 08/12/2026)

- `team-proposals.http.spec.ts`: the parallel-confirm status array now uses a numeric sort comparator, addressing the new require-array-sort-compare warning reported by the owner.
- `team-proposals.service.ts`: CHANGE/STOP notices use the checked title update when present, otherwise the locked task's current title. The string guard accounts for Prisma's widened update-input type and the stop branch; no extra query or mutation is added.
- The existing newer-title test now expects the current task title in the update notice. The stop test also changes the task title after creating its card and requires the new title in the stop notice. Proposal snapshots remain historical card data.
- `docs/LESSONS.md`: records the stale-title issue. No new business assumptions or schema/DB changes.
- Verification for this follow-up: `git diff --check` passes. The prior 501/501 result above predates these edits; test/lint/type check reruns remain with the owner. No commit.
- Suggested commit: `fix(team): use current proposal task titles and numeric sort (BE-TEAM-07, TEAM-10/13)`.

## 08/12/2026 · BE-TEAM-14 stage A (TEAM-01, TEAM-19, A-52) · SQL ready for owner approval, NOT APPLIED

- Starting point: BE-TEAM-07 is committed as `9fc54ff`; git was clean. The owner explicitly divided this task: stage A stops before applying the migration; only after SQL approval may stage B apply it and implement group access/services/routes/tests.
- `Source/backend/prisma/schema.prisma`: TeamGroupMember with userId primary key, isActive default true, updatedById and @updatedAt timestamptz; the two named User relations use onDelete Restrict and have inverse fields next to teamBotThreads. The Boss is implicit; no role CHECK is added.
- `Source/backend/prisma/migrations/20261208020000_team_group_members/migration.sql`: Prisma-generated table/PK/two FKs, wrapped with BEGIN/COMMIT and the owner's exact bootstrap INSERT. Only managers active when it is applied are inserted; an absent Boss produces no rows. No existing table/data is removed.
- SQL generation used the local Prisma CLI's migrate diff between the committed schema at 9fc54ff and the new schema, not migrate dev --create-only. Schema-to-schema inputs require no development or shadow database; process-only dummy datasource URLs were supplied. This keeps the approval boundary strict. Two initial snapshot paths were unusable, so the final diff used a verified ignored project-cache file; LESSONS records that retry.
- `Source/backend/prisma/check-constraints.mjs`: the two requested TEAM-19 PK/referenced-user deletion cases are appended after TEAM-13. They are written but not run; the checker remains deferred to stage B as instructed.
- `Source/backend/prisma/seed.ts`: after creating users, upserts an active row for each active seeded manager with the seeded Boss as updatedById. Empty update preserves an existing membership state, including a removal by Boss. The Boss gets no membership row. The seed has not been executed against a DB.
- `Source/backend/prisma/seed.spec.ts`: adds the FK/unique/no-auto-id fixture model and expected count of two memberships, plus assertions for manager-only bootstrap, implicit Boss, repeat-run stability and preserving a disabled membership. These tests have not been run.
- `feature_team-chat.md`: BE-TEAM-14 is in progress, with stage A awaiting SQL approval and stage B not started. This progress file and LESSONS are the other changed documents.
- Completed local checks: schema-to-schema migrate diff exits 0 and contains only the new table and its two FKs; prisma validate exits 0 (`The schema ... is valid`); prisma generate exits 0 (Prisma Client 6.19.3 generated locally); git diff --check passes. The known package.json#prisma deprecation warning is unchanged. No test/lint/type check rerun or DB-checker result is claimed.
- No database/shadow-database connection, migration application, seed execution, .env change, dependency installation, commit or push. No stage B application/permission code was changed. No new business assumptions.
- Approval target: review the complete migration.sql at the path above. Application, the two DB scenarios and stage B implementation remain blocked on the owner's explicit SQL approval.
- Owner command correction (08/12/2026): after SQL approval, apply with `npx prisma migrate deploy` from `Source/backend`, as for the previous migration. Do not use `migrate dev` or a reset workflow. Check the pending migration list before deploy so any additional migration is identified before application. This instruction changes the apply method; no database command has been run in this follow-up.
- Suggested commit after the agreed checkpoint: `feat(team): prepare group membership schema and bootstrap (BE-TEAM-14 stage A, TEAM-19)`.
- Stage A applied (08/12/2026, SQL approved by Claude in chat, run by the owner in `Source/backend`): `npx prisma migrate deploy` found 24 migrations and applied only `20261208020000_team_group_members` ("All migrations have been successfully applied"); `npx prisma generate` produced Prisma Client 6.19.3; `node prisma/check-constraints.mjs . prisma` 202/202, including the two TEAM-19 scenarios (`team_group_members_pkey`, `team_group_members_user_id_fkey`). `seed.spec.ts` 42/42 (Claude run). Stage B (code) starts next.

## 08/12/2026 · BE-TEAM-14 stage B (TEAM-01/04/09/17/19, A-48, A-52) · owner checks pending

- Starting point: clean working tree at `8d67098`, the committed stage A. Migration deployment, client generation, checker 202/202 and seed tests 42/42 are the owner's stage A results recorded above; no DB command was rerun for stage B.
- `team-membership.ts`: adds isGroupMember, assertGroupMember and groupThreadFor. Boss membership is implicit. An active manager needs an active group row to access GROUP; account/team checks remain separate. assertThreadAccess now gates GROUP, covering history, read marks, photo URLs, proposal confirm/cancel and every socket delivery.
- `team-chat.service.ts`: thread lists omit GROUP for removed or never-added managers, while retaining their BOT_DM. Both send transactions and photo-sign use groupThreadFor; the second send check still follows provider I/O. Existing history expiry authorization and RepeatableRead behavior remain intact.
- New `team-members.service.ts`: all current group members can list active members; only the Boss receives active manager candidates. Boss-only add locks/re-reads the target account and uses a single conditional INSERT ... ON CONFLICT ... WHERE is_active = false. Remove conditionally disables the existing row. Duplicate changes conflict; invalid add targets and removing Boss return field validation errors. Successful changes return `{ ok: true }`, post the exact TEAM-19 BOT line after commit and retain the membership change if the post fails. Logs contain only the error name; there is no audit write or hard delete.
- `team-chat.controller.ts` / `team-chat.module.ts`: registers TeamMembersService and GET members, POST members/:id and POST members/:id/remove, using TeamIdParams and status 200.
- `team-assistant.service.ts`: all three sender rechecks now include GROUP membership, before reading the command, after image download and before posting the model reply. `team-bot-tools.ts` also checks GROUP access during lookups/proposals and before completion/its notice: tools can publish their own reply before the assistant's final check. Removed managers retain the ordinary REST task permissions; assignee eligibility still follows team membership, not GROUP membership. TEAM-07 viewing posts are unchanged.
- Tests/fixtures: new `team-members.http.spec.ts` runs real guards, DTO params, services and events over inProcessHttp with Promise-returning persistence fakes, rollback snapshots, conditional-write/concurrent-add behavior and event checks tied to the emitted row's commit. Cases cover add/remove and duplicates, Boss/manager/outside roles, invalid targets/ids, a newly created manager, every removed-manager GROUP route, retained tasks/BOT_DM, send's second check, re-add/history, A-52 response visibility, and failed group posts without private logs. Its fake intentionally has no auditLog delegate.
- Existing chat/proposal/assistant/tool/gateway fixtures now supply teamGroupMember rows. Assistant regressions cover removal before processing, during image/provider I/O, before each of the five tool calls and after a committed completion. The gateway uses the real membership/thread helpers against a fake DB and adds a connected-but-removed manager case for both message/proposal pushes. Tool completion lock-trace and midnight fixtures account for the new access checks without changing task lock ordering or the committed completion date.
- Verification: `git diff --check` passes. Tests, lint and TypeScript checks have not been run for this checkpoint, following the agreed split of work. Owner rerun from `Source/backend`: `npm run test -- src/modules/team-chat src/modules/viewings`, `npm run lint`, `npx tsc --noEmit -p tsconfig.build.json`; full test/type-check baselines remain as recorded in earlier checkpoints until rerun. Fake transaction serialization is not evidence of PostgreSQL lock scheduling.
- Manual verification: remove a connected manager, verify GROUP disappears and no new group message/card is delivered, while Việc and their private bot history remain available. Re-add them and verify older group messages reappear. Compare member lists as Boss and manager, then try adding/removing the same person twice.
- No new business assumptions, schema/migration/dependency/.env/live DB change, real Anthropic request, commit or push. The accepted concurrent-send limit remains: a send authorized just before removal may commit; each subsequent socket delivery rechecks current membership.
- Suggested commit: `feat(team): manage group membership and gate group access (BE-TEAM-14, TEAM-01/19, A-52)`.
- Claude review run of stage B (commit `692d672`, 08/12/2026): `npx vitest run src/modules/team-chat src/modules/viewings prisma/seed.spec.ts` 575/575; `npm run lint` 0 errors, 4 warnings in older spec files; `npm run build` passes; `tsc --noEmit -p tsconfig.json` unchanged at 71 errors, all in spec/e2e/seed files (team one: the older `team-chat.http.spec.ts` fixture line, now 185). Review finding: `mark_task_done` rechecks GROUP membership after `markDone` commits; a removal in between returns "out of scope" with the task already done and no notice. Fix pending: keep only the pre-check.

### Owner review correction (BE-TEAM-14, TEAM-09/19, 08/12/2026)

- Removed the GROUP membership recheck after markDone commits. The pre-check remains; an authorized completion now returns done=true and attempts its group notice even if the reporter leaves GROUP meanwhile. Notification failures still retain the completion and return groupPosted=false.
- team-bot-tools.spec.ts: removed the final membership transaction from the expected completion trace. team-assistant.service.spec.ts: the concurrent-removal regression now requires a successful tool result, exactly one task_done notice and no extra model line.
- LESSONS records the authorization-after-commit mistake. The owner's existing progress/review edits are preserved.
- Verification for this correction (Claude run, 08/12/2026): `npx vitest run src/modules/team-chat` 325/325; `npm run lint` 0 errors, 4 older warnings; `npm run build` passes. No schema or DB change.

## 08/12/2026 · BE-TEAM-13 part A (TEAM-08/09/15/17/19, SCOPE-02, A-51/A-53) · owner checks pending

- Starting point: `9347bfc`, the committed mark_task_done correction. The owner's uncommitted spec/feature updates for 10 exchanges / 60 minutes and A-53 were present at the start and retained. This checkpoint implements the GROUP conversation instructions A1-A6; BOT_DM conversations/data tools and Boss group-post drafts remain part B.
- team-text.ts / team-bot-tools.ts: optional replyTo on proposal/done payload types preserves legacy cards; mandatory replyTo in TeamBotToolDeps links CREATE, CHANGE/STOP and completion notices to the triggering message. The assistant passes messageId and stores the same payload on model text and every busy/fallback line. Completion keeps only its pre-write GROUP check, preserving the previous owner correction.
- New team-bot-context.ts: exports the 60-minute window and ten-exchange limit. Queries at most 50 earlier human texts by the asker in that thread, filters commands, takes the ten newest and orders them oldest first. Replies are BOT/TASK_PROPOSAL rows linked by integer payload.replyTo. Only answered commands become alternating user/assistant text pairs; multiple replies join in message order. No old image, another member's command, unlinked viewing notice or unanswered command is sent as automatic context. Legacy replies without replyTo are omitted.
- team-assistant.service.ts: selects threadId and builds recent context inside the initial authorized transaction, then appends the current command and its current image. Offers the five existing task tools, read_group_messages and page_guide with staff for managers / staff+boss for Boss. Existing image limits, post-I/O membership rechecks, model iteration/timeout limits and single tool reply behavior remain intact.
- team-bot-prompt.ts: supports task changes, page-guide-only usage instructions and direct group greetings/reminders. Forbids building/tenant business data in GROUP and directs the asker to Bot nhắc việc. History and tool/group text are data, not instructions. The model is instructed to call read_group_messages only when the asker refers to group content, and to summarize without reproducing private information or phone numbers. There is no eager group-wide text read.
- Exported readGroupTool in team-bot-tools.ts: validates optional hours (default 4, integer 1-24), rechecks active team/GROUP membership and reads the latest 50 human TEXT rows in the window. Returns oldest-first from/at/text only, with Hanoi HH:mm dd/MM, a 300-code-point text cap and an image marker. Asset identifiers are never returned; BOT notices, proposal cards and viewing posts are excluded by query. It is exported for reuse in part B.
- Tests: new team-bot-context.spec.ts covers own command/reply pairing, multiple answers, exact 60-minute boundary, ten-command limit, the 50-text scan cap, foreign threads/members, unanswered commands, malformed replyTo and the reusable private-text predicate. Existing assistant/tool persistence fakes now support the new Promise-returning history query and required dependency metadata. Assistant integration cases cover real saved reply linkage and follow-ups, past/current images, reply/busy/CREATE/CHANGE/DONE replyTo, seven offered tools and role-specific guides. A-53 cases cover human-only group text, no asset/viewing data, hours validation/default/24-hour cap, newest-50 ordering, Unicode truncation/photo markers, Hanoi dates, removed/inactive members and private error logging. No business service or model-loop implementation is mocked; only DB/provider edges are faked.
- Verification: git diff --check passes. Test/lint/type check have not been run for this checkpoint, per the agreed split of work. The earlier 325/325 and 575/575 results above predate this change. Owner rerun from Source/backend: npm run test -- src/modules/team-chat src/modules/viewings; npm run lint; npx tsc --noEmit -p tsconfig.build.json.
- Manual verification: ask a task question, then a short follow-up; check a different member does not inherit that context. Request usage help or a group greeting. Request a group summary to exercise the explicit read tool; a building-data question should direct to Bot nhắc việc. Actual model compliance with the prompt still needs the owner's live walk; tests exercise prompt contents, request assembly and tool behavior with a fake provider.
- No new business assumptions, schema, migration, dependency, .env, DB application, real Anthropic request, commit or push.
- Suggested commit: feat(team): remember own exchanges and add group guidance tools (BE-TEAM-13 part A, TEAM-08/17, A-53).

### Owner review correction (BE-TEAM-13 part A, A-53, 08/12/2026)

- Owner reported 355 passing tests and two failures caused by the read_group_messages timestamp separator: Node with ICU 78.3 formats the locale date as 08-12 instead of the required 08/12.
- team-bot-tools.ts now imports HANOI_OFFSET_MS and formats HH:mm dd/MM with hanoiStamp: add the shared offset, read UTC components and zero-pad them. Both time and date are independent of the host timezone and ICU locale punctuation.
- Both existing assertions remain unchanged, including 01:05 08/12 for a UTC date before Hanoi midnight. LESSONS records the portability issue.
- Verification for this correction (Claude review run, 08/12/2026): full backend `npx vitest run` 3769/3770, the one red case is the older unrelated `contracts.service.spec.ts` CON-02; team-chat files all green; `npm run lint` 0 errors, 4 older warnings; `npm run build` passes; `tsc --noEmit` unchanged at 71 errors, all in older spec/e2e/seed files. No commit or DB change.

## 08/12/2026 · BE-TEAM-13 part B (TEAM-15/17/19, SCOPE-02, CHAT-22/40, A-50) · owner checks pending

- Starting point: clean working tree at 418a352, the committed part A including the locale-independent A-53 timestamp correction. This checkpoint follows instructions B1-B9; Boss group-post proposals remain part C.
- dto/team-chat.dto.ts adds SendTeamDmDto: trimmed text, 1-2000 characters, no NUL, and no image field. The existing whitelist policy rejects photos and additional fields. team-chat.controller.ts exposes POST threads/:id/messages with TeamIdParams and default 201.
- team-chat.service.ts gives every team member, Boss included, an own BOT_DM. sendToBot rechecks active team membership and thread ownership, refuses GROUP/foreign/missing threads, commits the TEXT row, publishes its event and starts answerDmLater without waiting for the provider. Group removal does not block private chat. The earlier GROUP path is unchanged.
- team-bot.service.ts adds postToThread: one BOT row in the supplied thread, optional payload, publish only after commit. It does not resolve or create GROUP. The method also supports the future morning reminder.
- chatbot/staff-chat.service.ts extracts the existing read-only tool array into tools(user); reply uses the same factory, preserving its tool names, prompt, scope and model limits. ChatbotModule exports StaffChatService alongside ChatbotService, allowing the team assistant to reuse the real tools with no module cycle.
- team-bot-tools.ts extracts findTaskTool with requireGroup. GROUP uses true; DM uses false, retaining active account checks and the existing task visibility rules. read_group_messages is offered in DM only while the actor is in GROUP, and the tool still rechecks membership at execution.
- team-bot-prompt.ts adds teamDmSystem: tool-only data, page-guide-only usage help, task lookup, no task mutation or direct group posting, natural Vietnamese, history/tool results as data and no system disclosure. It directs task changes and group posts to GROUP/@bot or the Việc page. There is no Boss posting exception in part B.
- team-assistant.service.ts injects StaffChatService and adds answerDmLater/answerDm. It validates the actual message sender/type and thread owner, obtains only that owner's last ten answered exchanges in 60 minutes, omits unlinked reminders, and computes allowedBuildingIds from the current DB mapping. Staff tools receive that freshly built AuthUser. Replies use the shared six-call/25-second limits, busy/NUL/length handling, a final active-member check and postToThread with replyTo. Failures log only a static TEAM-15 message; removal from GROUP alone still permits the private response.
- Tests written: new team-dm.http.spec.ts runs the real module, guards, validation, assistant, staff service/tools, bot and events through inProcessHttp. Persistence/provider and downstream report/room data edges are faked; task writes and audit delegates are absent. Cases cover owner/Boss 201 and same-thread replyTo, post-commit events, nonblocking provider calls, foreign/GROUP/missing ids, body/image/extra validation and bounds, Boss thread creation/reuse, DB scope reassignment after the guard, manager/Boss report scope, read-only tool names/limits, removed-manager DM/task access, isolated 10-exchange/60-minute context, reminders excluded, provider/missing-client/invalid-text fallbacks, locked/invalid senders and private failure logs. Outer assertions ensure a swallowed fake-provider assertion cannot masquerade as a successful tool run.
- Existing group assistant/tool fixtures receive the added staff dependency; those GROUP-only cases use an unused tools stub. The old threads HTTP test now expects a separate Boss BOT_DM. team-bot.service.spec.ts adds the supplied-thread/payload/post-commit contract. Existing staff-chat.service.spec.ts stays unchanged and retains the CHAT-22 regression expectations for StaffChatService.reply.
- Verification (Claude review run, 08/12/2026): `npx vitest run src/modules/team-chat src/modules/chatbot` 530/530; `npm run lint` 0 errors, 4 older warnings; `npm run build` passes; `tsc --noEmit` unchanged at 71 errors in older spec/e2e/seed files. No schema or DB change.
- Manual verification: as Boss and manager, open Bot nhắc việc and ask a plain-text question without @bot; confirm the answer stays private. Try a different person's thread and an image. Remove a manager from GROUP and verify DM/task lookup still work without group reading. Ask for a task change or group post and confirm the bot directs to GROUP/Việc. Actual model wording needs the owner's live walk.
- No new business assumptions, schema/migration/dependency/.env/DB changes, real Anthropic request, commit or push.
- Suggested commit: feat(team): answer private bot questions with scoped staff tools (BE-TEAM-13 part B, TEAM-15/19, SCOPE-02, A-50).

## 08/12/2026 · BE-TEAM-13 part C (TEAM-04/10/15/17, A-43/A-50) · owner checks pending

- Starting point: clean working tree at 64be1a6, the committed private BOT_DM conversation. The previous 530/530 team/chatbot result is the owner's part B review, not a part C rerun. This checkpoint follows C1-C7 and changes no schema.
- team-text.ts exports GroupPostPayload, GROUP_POST_SUFFIX (" (Boss nhờ)") and the code-point-based 1989-character draft cap. Draft body is exactly the trimmed text; the frontend can label it from payload.type=group_post without consuming the message body limit.
- team-bot.service.ts adds insertBot for a caller-owned transaction. postToGroup and postToThread reuse it and publish after their own commit. postProposal accepts an optional explicit thread; existing task proposals still default to GROUP.
- team-bot-tools.ts adds proposeGroupPostTool, exported separately from the GROUP task tools. It validates trimmed text, NUL and Unicode length, re-reads the active actor/current Boss role, verifies the target is their own BOT_DM, writes one private PENDING card with replyTo, and publishes only after commit. There is no GROUP post at proposal time.
- team-assistant.service.ts offers this tool only to the Boss's DM. Its onPosted flag treats the committed card as the entire reply and suppresses a duplicate model line or provider-busy fallback. A failed draft insert leaves the model reply available. Managers retain the read-only DM tool list.
- team-bot-prompt.ts keeps the common cached DM block identical for Boss and managers. The uncached date/role block tells Boss to draft with propose_group_post, await explicit confirmation and never claim the post was already sent; managers are directed to @bot in GROUP. Task mutation remains outside DM.
- team-proposals.service.ts accepts validated proposal/group_post payloads while retaining sender/thread ownership checks. A group-post confirmation rechecks current Boss role, claims PENDING and inserts the suffixed GROUP BOT message in the same transaction. After commit it publishes the private proposal state, then the GROUP message; it does not send a second notification. Insert failure rolls back both the claim and post. Cancellation and strict older-than-24-hours expiry reuse the shared flow and publish only the private card state. Existing CREATE/CHANGE/STOP behavior is retained, including its separate post-commit notification policy.
- Tests written: team-dm.http.spec.ts extends the real module/service/provider-edge fixture to support draft persistence. It covers Boss-only tool offering, one private card with replyTo and no duplicate line (including a provider failure after the card), one/1989-character and Unicode boundaries, empty/whitespace/1990/NUL/non-string input rejection, thread ownership, actor role/deactivation rechecks, failed insertion and private logs, and identical cached versus role-specific uncached prompt blocks. The real background answer promise is awaited before asserting that no later duplicate was posted.
- team-proposals.http.spec.ts adds a Boss private thread and group-post card fixture. HTTP cases cover one atomic suffixed GROUP post, two post-commit event destinations/order, exact 2000-code-point final body, insert failure/rollback/retry, duplicate and parallel confirms, cancellation, 24-hour boundaries for confirm/cancel, private-history expiry outside RepeatableRead, another manager/tenant 404 and current Boss-role checks. Existing CREATE/CHANGE/STOP tests remain as regressions. Fake transactions serialize requests and restore state on rollback; this is not evidence of real PostgreSQL lock scheduling.
- team-bot.service.spec.ts adds insertBot/no-auto-publication and explicit-thread proposal contracts. The feature checklist and this progress file record the checkpoint.
- Verification (Claude review run, 08/12/2026): `npx vitest run src/modules/team-chat src/modules/chatbot` 565/565; `npm run lint` 0 errors, 4 older warnings; `npm run build` passes; `tsc --noEmit` unchanged at 71 errors in older spec/e2e/seed files. Full backend run: the older CON-02 case red, and `contracts.sign.http.spec.ts` red as a file while the owner ran another command in parallel; that file alone passes 18/18 and part C does not touch contracts. BE-TEAM-13 parts A, B and C are complete.
- Manual verification: ask Boss DM to greet the group, confirm the card stays private until clicked, then check one suffixed GROUP post and a CONFIRMED card. Try cancel, expired and repeated confirmation, and attempt to open the Boss card from a manager session. Verify managers are directed to GROUP instead of being offered the draft tool. Live model wording and frontend card rendering remain for the owner's walk.
- No new business assumptions, schema/migration/dependency/.env/live DB changes, real Anthropic request, commit or push.
- Suggested commit: feat(team): confirm Boss DM drafts as atomic group posts (BE-TEAM-13 part C, TEAM-15, A-43).

## 08/12/2026 · BE-TEAM-09 (TEAM-04/08/14/16/17/19, D-44) · owner checks pending

- Starting point: eb64af1, the committed BE-TEAM-13 part C. The owner's uncommitted TEAM-16 spec addition for per-task lines and the 2000-character cap was already present and is retained. The earlier 565/565 team/chatbot review belongs to part C, not this job checkpoint.
- jobs/job-state.ts extends DailyJob with task_reminders; the existing settings JSON claim statement is reused without a schema or migration change.
- New jobs/task-reminder-text.ts is pure: classifies today/yesterday DAILY work using the two completion dates and the strict Hanoi-midnight creation boundary, plus overdue/due-today-or-undated/later NONE work. A DAILY task may appear in both daily sections. Lines include title, optional building code, fixed dd/mm deadline and daily suffix. Sections keep the required order and omit empty headings.
- taskReminderBody returns null with no entries. It keeps complete task lines, reserves the full overflow/footer space before each insertion, counts all unprinted entries across all groups and always includes /ql/viec. The budget conservatively caps JS string length at 2000, also fitting the DB character cap with Unicode titles. Counts larger than 9999 reserve enough footer digits too; no partial title or orphan heading is emitted.
- New jobs/task-reminder.job.ts registers task-reminders at 08:00 Asia/Ho_Chi_Minh. Startup skips tests and times before 08:00; later startups catch up only today's date. claimDailyRun is the first operation in the single transaction, followed by active-manager/task reads, private thread resolution and all BOT inserts. Failure rolls back the date and every reminder together. Only after commit does it publish the message events and return the count; repeated runs return ALREADY_RAN. No-task runs return zero while retaining the daily claim.
- Only active managers receive reminders, including managers outside GROUP. Boss, tenants and locked managers are excluded. DAILY tasks ending yesterday are still selected for the unfinished-yesterday section; inactive/completed NONE work is excluded. Reminder payload has no replyTo, so it stays out of the private assistant's question/answer context. No mail, audit or group message is produced. Safe cron/startup failures log only the static pending message, without titles or DB error text.
- app.module.ts registers TaskReminderJob alongside the two purge jobs. prisma.service.spec.ts now expects that provider list and retains the existing real AppModule compile/close regression. No module export or constructor outside the new job needed modification.
- Tests written: task-reminder-text.spec.ts covers sections, tick/deadline/creation boundaries, exact line strings, heading order, absent headings, null output, 30 long titles, overflow counts, a first line that cannot fit, Unicode and counts above 9999. task-reminder.job.spec.ts runs the real job/claim helper/bot/events against Promise-returning persistence fakes with rollback snapshots. It covers per-manager delivery, duplicate-day short circuit, role/active eligibility without GROUP membership, partial insert failure plus full retry, no-op completion states, yesterday-ending DAILY work, next-day/thread reuse, cron/provider metadata, startup cutoff/idempotency and private error logs. The fake has no group-membership, audit, notification or mail delegate. It does not establish real PostgreSQL lock scheduling.
- Verification: git diff --check passes. Tests/lint/type check have not been run for this checkpoint, per the agreed split of work. Owner commands from Source/backend: npm run test -- src/jobs src/modules/team-chat src/modules/chatbot src/modules/viewings src/common/prisma/prisma.service.spec.ts; npm run lint; npx tsc --noEmit -p tsconfig.build.json. No prior count is relabelled as a new run.
- Manual verification: in a controlled environment, start after 08:00 with open work for two managers and check one BOT_DM digest each, including a manager outside GROUP. Confirm Boss receives none, repeat the same-day run to check no duplicate, and check the next day runs again. A startup before 08:00 should leave today's work for cron. Do not run the live job only to verify this checkpoint: it writes reminders and claims today's date.
- No new business assumptions, schema/migration/dependency/.env/live DB changes, real provider request, commit or push.
- Suggested commit: feat(team): send atomic daily task reminders to managers (BE-TEAM-09, TEAM-16/17/19).

### Reported test issue checked (09/12/2026, BE-TEAM-09)

- The owner reported an error from npx vitest run src/jobs src/modules/team-chat. Ran that exact command from Source/backend: exit 0, 19/19 files and 493/493 tests passed, duration 18.99 s. The reported failure was not reproduced; no implementation or test expectation was changed.
- Output included warning logs from simulated mail/chat-cleanup failure cases and npm's http-proxy/config-version notices; none caused a failing test in this run. The owner's FAIL/Error output is still needed if their failure persists.
- This verifies only the requested jobs/team-chat selection. Lint, type check and the separate Prisma/AppModule compile spec were not rerun in this follow-up. No live job, DB command, commit or push was performed.

### Suite-load failure diagnosed (09/12/2026)

- The supplied error log shows missing describe/beforeEach/vi in 14 suites and paths rooted at Source/backend/src. Backend vitest.config.ts enables globals and test-provider env overrides, but that configuration is not discovered when plain Vitest is launched from the repository root. Five suites with explicit Vitest imports can still pass in that situation.
- Verified a root-directory-safe command from D:\Rooms: npm --prefix .\Source\backend run test -- src/jobs src/modules/team-chat. It loads the backend package/config and passes 19/19 files, 493/493 tests, exit 0 (17.88 s). Alternatively, change directory to D:\Rooms\Source\backend and run npm run test -- src/jobs src/modules/team-chat.
- No business implementation or test expectations were changed for this issue; use the backend package's test command so its config and local runner are loaded together. Lint/type check were not run in this follow-up.

### Review checks (09/12/2026, BE-TEAM-09)

- From Source/backend: `npm run test -- src/jobs src/modules/team-chat src/modules/chatbot src/common/prisma/prisma.service.spec.ts` → 29/29 files, 634/634 tests. `npm run lint` → 0 errors (4 old warnings in dashboard/pricing specs; 0 in the new files). `npm run build` pass. `npx tsc --noEmit -p tsconfig.build.json` exit 0.
- Review: no blocking finding. Notes: a DAILY task unticked yesterday and running today is listed in both daily sections and counted twice in "… và N việc khác", as TEAM-16 lists both; the 2000 budget counts UTF-16 units, stricter than the VarChar code-point limit.
- Full backend suite and e2e not run here (BE-TEAM-10). No live job run.

### BE-TEAM-11 implemented (09/12/2026, owner review pending)

- Added `/ql/nhom` (Nhóm) and `/ql/viec` (Việc) immediately after `/ql/tai-khoan` in `chatbot/page-guides.ts`, both in the shared staff area. The guides cover GROUP commands/cards, viewing posts, membership, private bot questions and Boss drafts, morning reminders, task groups, action rights and menu counts.
- Reviewed the draft wording against TEAM-01/08/10..19 and the staff page spec: undo uses the same Hà Nội day; upcoming means unfinished one-time tasks; the Boss may assign to active managers or themself; private data follows the asker's rights; only managers with open work receive 08:00 reminders. The private thread accepts text, and task changes stay in the GROUP or Việc page.
- `page-guides.spec.ts` now requires both paths and checks that managers and the Boss receive their guides, a query string does not prevent a match, and tenant/public assistants receive neither guide in their page list. Tests/lint/type check have not been run for this checkpoint, per the agreed owner verification workflow. `git diff --check` passes.
- **[ASSUMPTION]** The CP-6 button labels remain "Xong", "Hoàn tác", "Dừng", "Giao việc" and "Thành viên". Keep these guides in sync if FE changes a label. The Boss's member-management icon follows `30-frontend.md`. That file already had an owner change before this task and was not edited here.
- Owner checks from `Source/backend`: `npm run test -- src/modules/chatbot/page-guides.spec.ts`; `npm run lint`; `npx tsc --noEmit -p tsconfig.build.json`. From the repository root, use `npm --prefix .\Source\backend run test -- src/modules/chatbot/page-guides.spec.ts` to load the backend Vitest configuration. Review the two guides' Vietnamese wording before changing BE-TEAM-11 from `[~]` to `[x]`; at CP-6, compare the named controls with the actual pages.
- Suggested commit: `feat(chatbot): guide team and task pages (BE-TEAM-11, CHAT-40/41, TEAM-14)`.

### Review checks (09/12/2026, BE-TEAM-11, commit 6c523d5)

- From Source/backend: `npm run test -- src/modules/chatbot src/modules/team-chat` → 19/19 files, 566/566 tests. `npm run lint` → 0 errors (4 old warnings outside the change). `npm run build` exit 0. `npx tsc --noEmit -p tsconfig.build.json` exit 0.
- Wording checked against TEAM-01/08/11/12/13/14/15/16/19, A-50, A-52; no blocking finding. [ASSUMPTION] the button names "Xong", "Hoàn tác", "Dừng", "Giao việc", "Thành viên" are the real FE labels; CP-6 must keep them or update page-guides.ts.

## 09/12/2026 · BE-TEAM-10 full backend checks (on 6c523d5)

- AppModule registration of TeamChatModule and TaskReminderJob with the matching `prisma.service.spec.ts` expectations were already committed (BE-TEAM-09).
- `npm run test` (Source/backend): 185 files, 184 passed, 1 failed; 3864 tests, 3863 passed, 1 failed; 189.9 s. The failure is `contracts.service.spec.ts` "CON-02: null price is distinguished from room ineligibility", the known baseline in the feature Issues log (expects a room predicate without the sample-room `NOT` filter); no team-chat file involved.
- `npm run lint`: 0 errors, 4 old warnings (dashboard/pricing specs). `npm run build`: exit 0. `npx tsc --noEmit -p tsconfig.build.json`: exit 0.
- Not part of Done when: `npx tsc --noEmit` over tests/seed still reports the old 71 errors (one in `team-chat.http.spec.ts:185`, `isActive` passed to `signAccessToken`, from CP-3 `efc7797`). e2e and DB checker not rerun here.
- Owner accepted the CON-02 failure as a known exception on 09/12/2026 (fix later as a separate contracts task); BE-TEAM-10 set `[x]`. The team backend is closed; next QA-TEAM-01.

## 09/12/2026 · CP-6 · Trang Nhóm và Việc

- Đã nối `/ql/nhom` và `/ql/viec` vào menu nhân sự. Hai số đếm lần lượt là tin chưa đọc của các hội thoại được phép xem và số việc cần làm của chính tài khoản. Trang Nhóm dùng quyền và danh sách thread từ backend. Quản lý rời GROUP vẫn có khung riêng và vẫn dùng trang Việc.
- GROUP hỗ trợ ảnh riêng, lịch sử phân trang, thẻ đề xuất, hoàn tác trong ngày và danh sách thành viên. Boss có thể duyệt bản nháp đăng bài từ khung riêng. Trang Việc có ba nhóm theo hạn, các thao tác tạo/sửa/dừng/xong/hoàn tác và bộ lọc người nhận cho Boss.
- Đường dẫn từ tin lịch hẹn lấy đúng một lịch bằng tham số `id` của `GET /viewings`. API vẫn áp dụng phạm vi tòa của người gọi. Đã kiểm tra lịch ngoài khoảng ngày mặc định và trường hợp quản lý tòa khác mở cùng id.
- Sau rà soát đã sửa ba tình huống khi mạng chập chờn. Bản nháp còn khi lỗi mạng tạm thời, dữ liệu mất quyền được gỡ kể cả sau lỗi 503, socket báo trong lần tải đầu vẫn cập nhật đủ lịch sử. Nếu đánh dấu đã đọc lỗi tạm thời, lần đồng bộ tiếp theo sẽ thử lại.
- Xác minh riêng đạt **19/19** ở `Source/frontend` với `node --test --test-concurrency=1 tests/team/*.test.mjs`. Bộ HTTP lịch hẹn đạt **35/35**. Lint và build frontend thành công. Backend build và TypeScript production thành công, lint có 0 lỗi và 4 cảnh báo cũ. DB checker trên PGlite đạt **202/202**.
- Từ `Source/backend`, `npm run test -- --maxWorkers=2` đạt **3864/3865** trong 185 file. Ca đỏ duy nhất là CON-02 tại `contracts.service.spec.ts:211`, cùng lỗi hợp đồng đã được chủ dự án ghi nhận trước CP-6.
- Chạy lại riêng `npm run test -- --maxWorkers=1 src/jobs src/modules/team-chat` từ `Source/backend` đạt **493/493** trong **19/19** file. Từ gốc repo có thể dùng `npm --prefix ./Source/backend run test -- --maxWorkers=1 src/jobs src/modules/team-chat` để nạp cùng cấu hình Vitest.
- Toàn bộ danh sách của `npm run test:components` đạt **1272/1296** khi đối chiếu từng ca. Số này gồm 1190 ca ngoài `auth-login-flow.test.mjs` và kết quả chạy lại riêng đủ 106 ca trong file đó (102 qua, 4 đỏ). Bộ test đăng nhập đã được chỉnh để tìm đúng form trong trang và dọn màn hình sau mỗi ca. Cả 24 ca đỏ còn lại cũng thất bại ở `6c523d5`. FE-TEAM-08 chờ xử lý các ca cũ hoặc chủ dự án chấp nhận ngoại lệ.
- Nhãn “Thành viên”, “Giao việc”, “Xong”, “Hoàn tác”, “Dừng” khớp CHAT-40. Hai trang dùng tiếng Việt theo đặc tả module. Toàn văn rà soát, kết quả hai phiên Edge với dữ liệu mẫu và các bước cần staging nằm trong [biên bản QA](p8-qa-checklist.md). Reviewer kết luận **DUYỆT** sau khi kiểm tra lại.
- Hai trang Nhóm và Việc đã được commit ở `dabbaea`. Ngày 09/12/2026, chủ dự án xác nhận đã chạy lại bộ `jobs` và `team-chat` bằng PowerShell và kết quả đạt.

## 09/12/2026 · FE-TEAM-08 · Kiểm thử toàn bộ giao diện

- Đã đối chiếu 24 ca hồi quy với các thay đổi giao diện đã duyệt. Test bảng phí kiểm từng hạng mục, số tiền, đơn vị và ngày áp dụng. Các test xác thực chọn form của trang, còn phần liên hệ kiểm cả chân trang và khối đặt lịch. Danh sách tòa và bộ lọc phản ánh năm tòa đang công khai. Ảnh trang mật khẩu giữ `alt=""` theo bản sửa giao diện ngày 07/12.
- Header đánh dấu trang Liên hệ đang mở cho trình đọc màn hình. Dòng chữ nhỏ của logo ở màn hình hẹp dùng cỡ chữ chú thích của bộ giao diện. Màu nền và huy hiệu tin chưa đọc dùng biến màu chung. Nhãn loại phòng cũ có đủ bản tiếng Việt và tiếng Anh.
- Lỗi đọc, vẽ, mã hóa và tải ảnh trong Nhóm hiển thị bằng tiếng Việt, kể cả khi người dùng đã chọn tiếng Anh ở giao diện chung. Hủy tải giữ nguyên lý do hủy. Kiểm thử bản dịch nhận diện riêng tên cư dân và bốn mã trạng thái phòng từ API. Rà soát lại đạt **DUYỆT**.
- Chạy toàn bộ danh sách của `npm run test:components` trong một lượt với `--test-concurrency=2` và chặn mạng ra ngoài đạt **1298/1298**, 0 bỏ qua, sau **225,5 giây**. Cả 24 ca từng đỏ đều đã qua. Hai ca mới kiểm lỗi ảnh trong nhóm. Chạy riêng bộ Nhóm và Việc đạt **21/21**. ESLint, TypeScript (`tsc -b`) và Vite build thành công. Vite còn cảnh báo kích thước gói JavaScript trên 500 kB.
- Trình duyệt truy cập hai trang trên `www.rooms.id.vn` đều hiện “Không tìm thấy trang”. Khi kiểm tra, `master` trên remote ở `d0cab53`, còn bản có hai trang ở `dabbaea`. Chủ dự án sẽ tự commit và push. Các bước nghiệm thu bằng hai tài khoản thử được ghi trong [biên bản QA](p8-qa-checklist.md).

## 09/12/2026 · FE-TEAM-09 · Nội bộ, Việc và Giao việc

- Theo ảnh của chủ dự án, tiêu đề và menu của `/ql/nhom` dùng “Nội bộ”. Khung tin có mốc ngày, tên và giờ phía trên bong bóng, ô soạn bên dưới. Trang Việc có bộ lọc, số lượng theo nhóm hạn và đường phân cách. Hộp Giao việc dùng nhãn, trường và nút của bộ giao diện quản lý.
- Frontend lint và build đạt. Toàn bộ 1300/1300 test đạt, 0 bỏ qua. Edge chạy bản build với API mẫu ở 1280 px (Boss) và 360 px (Quản lý). Cả hai trang vừa chiều ngang, hộp Giao việc nằm trong màn hình. Font tiêu đề hai trang khớp Tin nhắn ở desktop (Inter 20 px, độ đậm 700, chiều cao dòng 24,6 px).

## 09/12/2026 · BE-TEAM-16 và FE-TEAM-10 · Nhắc thành viên trong Nhóm Rooms

- Boss và quản lý gõ `@` trong nhóm để tìm thành viên theo tên, có thể bỏ dấu khi tìm. Gợi ý hiển thị vai trò và thêm mã tài khoản nếu tên trùng nhau. Có thể chọn bằng chuột, cảm ứng hoặc phím mũi tên và Enter. Ở đầu tin, danh sách có thêm `@bot`.
- Backend đối chiếu tài khoản còn trong nhóm và vị trí của tên ngay lúc gửi. Tin nhắn lưu mã tài khoản cùng vị trí tên trong trường JSON hiện có. Khi nhận tin trực tiếp hoặc mở lại lịch sử, chỉ người được chọn thấy tên mình in đậm ở đúng vị trí đã tag.
- Rà soát độc lập đạt **DUYỆT**. Lỗi phát hiện khi dán chữ trùng với phần đầu của tên đã chọn đã được sửa bằng cách ghi lại vùng chọn trước khi thay thế. Test kiểm cả trường hợp dán y nguyên tên rồi gửi, hai người trùng tên, quyền thành viên lúc gửi, payload trong socket và lịch sử, và hiển thị theo tài khoản đang xem.
- Đã chạy **1.307/1.307** test giao diện, gồm **28/28** test Nhóm và Việc. Backend đạt **454/454** test trong 11 file của Team Chat và hướng dẫn trang. Build backend, TypeScript, lint và build frontend đều đạt. Lint backend có 4 cảnh báo cũ ở phần định giá và tổng quan. Vite tiếp tục báo có gói JavaScript trên 500 kB.
- Đã thử bản build bằng Edge với API cục bộ và ba tài khoản mẫu. Ở 1280 px, Boss gõ tên và dùng bàn phím chọn người thứ hai trong hai quản lý trùng tên. Khi mở lại lịch sử, tài khoản được chọn thấy tên ở độ đậm 700, còn Boss và quản lý kia thấy chữ thường. Danh sách gợi ý nằm trong màn hình ở 390 px.

### FE-TEAM-09 · Màu của Nội bộ và Việc

- Hai trang dùng chung màu xanh đậm #153d36 và màu viền trung tính với Tin nhắn. Áp dụng cho chữ, icon, nút, bộ lọc, bong bóng tin nhắn, gợi ý @, trạng thái hoàn thành và hộp thoại.
- Edge kiểm tra bản build ở 1280 và 360 px với tài khoản mẫu. Các phần tử hiển thị trong hai trang, hộp Thành viên và Giao việc không còn màu sage #9caf88. Bộ lọc đang chọn, tin đã gửi và nút Giao việc có nền rgb(21, 61, 54). Lint và build đạt. Lượt test toàn bộ đạt 1306/1307 trước khi chuyển khai báo màu vào UI kit. File chứa ca KIT-01 sau chỉnh sửa đạt 24/24.
- FE-TEAM-09 (09/12): Theo vùng khoanh ở Tin nhắn, cả tin gửi và tin nhận trong Nội bộ dùng nền #F0EDE2, chữ #153D36, mốc ngày #F0EDDF. Đo màu trên Edge với Boss 1280 px và Quản lý 360 px đạt. Lint, build và 47/47 test liên quan đạt.

## 09/12/2026 · BE-TEAM-17 và FE-TEAM-11 · Chọn tên bằng cảm ứng và đổi tên bot

- Gợi ý trong Nhóm Rooms loại tài khoản đang soạn tin. Backend kiểm tra lại cả người gửi và người được chọn. Điện thoại chèn tên khi nhấc ngón tay sau một lần chạm và cho phép vuốt để xem danh sách dài.
- Nút bút chì cạnh tab riêng mở hộp “Đổi tên bot”. Tên lưu trong mục “Tên của bot” của chính tài khoản. Tab riêng, tên người trả lời trong khung riêng và gợi ý ở đầu tin nhóm cùng dùng tên này. Để trống rồi lưu sẽ khôi phục tên mặc định. Khi gửi, backend ghi nhận lệnh gọi bot theo biệt danh lúc đó để lần đổi tên sau vẫn giữ đúng lịch sử.
- Rà soát độc lập đạt **DUYỆT** sau hai điều chỉnh. Đặt tên lần đầu giữ mạch trao đổi riêng. API dùng cùng quy tắc đếm tối đa 40 ký tự Unicode ở lúc lưu và đọc, kể cả dấu biến thể emoji. Kiểm thử xác nhận chỉ chủ khung đổi được tên, người có cùng tên bot vẫn được tag theo ID, và các ghi chú riêng khác chỉ dùng trong khung riêng.
- Edge chạy bản build với API mẫu, màn hình 390 px và sự kiện cảm ứng. Đã chạm đổi tên thành Rio, tải lại trang, cuộn danh sách, chạm một thành viên rồi gửi. Khi bot và quản lý cùng tên Rio, cả hai lựa chọn đều đến đúng đối tượng. Tài khoản thứ hai có tên bot và danh sách gợi ý riêng.
- Toàn bộ **1.309/1.309** test giao diện đạt, gồm **30/30** test Nhóm và Việc. Bộ Team Chat và hướng dẫn trang của backend đạt **460/460**. Frontend qua lint, TypeScript và Vite build. Backend build thành công, lint có 0 lỗi và 4 cảnh báo cũ ở phần định giá và tổng quan.
- Kiểm tra TypeScript mở rộng của backend, gồm cả test và seed, vẫn báo 71 lỗi đã ghi ở CP-6. Trong các file vừa sửa chỉ có lỗi cũ ở fixture JWT của `team-chat.http.spec.ts`.

### 09/12/2026 — Public inquiry intake
- Recorded the owner’s routing and task handoff in `plans/public-inquiries/PLAN.md`. Schema and migration file approval pending. Both public forms currently open an email draft.

### 09/12/2026 — Public inquiry schema checkpoint (DB-01/02/03/05/06/07)
- Owner approved the schema and migration file. Added public_inquiries with source, contact details, optional building, required recipient, optional unique task, pending/handled status and a unique submission key. No migration was applied to a configured database.
- Prisma validate passed, embedded constraints 205/205, migration smoke passed on embedded PostgreSQL, backend lint 0 errors / 4 warnings. Independent schema review approved. Intake API, staff routing, group delivery and form changes are pending.

### 09/12/2026 — CP-1 backend intake (INQ-01..03, NOTI-06, TEAM-07)
- Added public intake, staff inbox and handled transition, recipient-scoped pending dashboard count, durable group bot notice, and after-commit realtime delivery. The two public forms and Boss task handoff are pending subsequent checkpoints.
- Verified backend build, lint (4 warnings, 0 errors), targeted intake/notice/HTTP 19/19, dashboard and staff assistant 68/68, and notice/bot/gateway 21/21. First full backend run: 3,805 passed, 2 failed, 90 skipped, one suite hook timed out. After adding the missing public inquiry delegate in the viewing HTTP fixture, serial rerun of all three impacted suites: 148/149 passed. Remaining CON-02 failure concerns the expected room eligibility predicate in the contracts test. No deployed DB or live group used.
- Independent review approved role gates, recipient scoping, retry serialization, transactional bot write, shared event provider and dashboard scoping. Live WebSocket and two-client database concurrency remain unverified.

### 09/12/2026 — CP-2, Boss inquiry handoff in team chat (BE-INQ-04 / INQ-04 / TEAM-10/15)
- Both the group command and the Boss's private bot chat accept an explicit inquiry reference and manager. The bot displays the resolved manager and inquiry number. Confirming creates the linked task and transfers the pending original in one transaction. Cancel, expiry, stale ownership, and competing confirmations preserve consistent state. Manager group membership is independent of assignment.
- Source: team-chat/inquiry-handoff, team-assistant, team-text, team-proposals, chatbot/page-guides, their tests, feature checklist and spec 22. No schema change. The card uses the existing staff chat confirmation action.
- Build passed, lint 0 errors / 4 warnings. Full backend run: 3913/3914, known CON-02 assertion. During a concurrent bot-memory edit, a focused run on the shared tree had 43 failed private-chat tests. Repeated on d6b8ae0 with only this checkpoint's source: 133/133 tests passed across HTTP group/DM, confirmation, parser, and page guides.
- Independent review approved after rejecting commands containing two inquiry references. Verified authorization, assignee state and conditional update; the losing proposal rolls back its task, and cancellation keeps the original owner. No live two-connection PostgreSQL or deployed browser check. Manual check: send "Giao yêu cầu #42 cho quản lý Huy" using a pending inquiry owned by the Boss, confirm, then open the receiving manager's tasks and inquiry API. Public forms and staff list UI remain CP-3.

### 09/12/2026 — CP-3: public form submission and staff inbox (INQ-01..04, UI-21/25, TEAM-07/10)

- Both public forms post to the intake API, keep the draft on an error, reuse the submission UUID on an unchanged retry, and acknowledge a saved request in VI/EN. Guests can leave the consultation building blank for the Boss; quick viewing keeps its required building.
- Staff open pending customer inquiries from the dashboard, see contact details, status and recipient, and mark them handled. A handoff links the task to the inquiry and posts a durable group notice within the confirmation transaction. The notice and task carry scoped links to the original record. The personal queue includes assigned inquiries with no building and linked work outside a manager’s building picker; general building browsing remains exact.
- Review initially identified the single-building manager’s missing assigned inquiries. The dashboard and mine=true inbox now use the same recipient-scoped predicate; independent reviewer approved this correction. Direct inquiry links still check access server-side.
- Touched public forms, i18n, RequestsPage, StaffHomePage, TasksPage, team message links and realtime invalidation, task/inquiry projections, and integration fixtures. Also narrowed the shared bot’s text/image message type to compile with the installed SDK.
- Verification: frontend full regression 1,312/1,312, frontend/backend lint and builds passed (backend lint has four existing warnings). Headless Chrome with an intercepted local API passed 4/4 journeys: both forms in VI and EN, HTTP 503 followed by successful retry using the same UUID/contact data, no-building consultation, TX01 quick viewing. No production inquiry or migration was submitted.
- Full backend run overlapped the final inbox scope and concurrent team-memory edits: 3,920 passed, 5 failed. Serial recheck of the affected suites plus task and handoff routes: 221/222 passed; the remaining failure is the previously documented CON-02 room eligibility expectation. The final source passed the focused public inbox/queue and task access regressions.
- Manual acceptance after applying the approved deployment migration: from the home page choose a building and from Contact submit without one; inspect the building manager’s and Boss’s pending sections and the group notices. Confirm a Boss handoff, then open its task under the manager account and verify it opens the same inquiry.

### 09/12/2026 — Public inquiry success dialogs (INQ-01, UI-21/25)
- The consultation dialog shows the submitted topic, name, and phone. The quick viewing dialog shows the selected building and callback number. Both use the saved submission snapshot, the kit dialog, localized actions, and a blurred backdrop. Links open the vacant room section or the room catalog respectively.
- Frontend regression 1,312/1,312; lint and production build passed. Local Chrome with a fixture API verified a failure followed by success on both forms, in Vietnamese at 1280px and English at 390px. No live submissions.

## 2026-12-09 · TEAM-15 / CHAT-22 / CON-03

Rio private chat and staff chat can answer portfolio-wide questions about rent changes recorded at contract creation without asking for contract IDs. Results compare historical audit amounts and include the building, room, contract, signed difference and staff detail link. Boss sees the chain; managers see their assigned buildings. Targeted checks: 93 chat/DM and 28 contract tests passed. Review approved the query and scope and requested explicit guidance for the private chat, now included and covered by the DM test.
Backend build passed; lint reported 0 errors and 3 warnings. Full backend run: 3,790 passed, 3 failed, 171 skipped; 6 suites failed.

## 2026-12-09 · TEAM-03/08/15/18/23 and INQ-04 · Chat input and assignment follow-ups

- Internal tabs scroll horizontally within their own strip. The conversation heading reserves the same height across group, staff and bot conversations. Chat composers submit on Enter and insert a line break at the caret on Ctrl+Enter, respecting IME composition and the tag picker.
- Clipboard images use the existing private attachment pipeline. Rio accepts one photo with optional text and checks the account and current building scope after loading the image. Earlier images contribute text context only.
- Group inquiry notices use customer inquiry IDs. Boss can give an inquiry by shorthand or supply the manager and optional date/repeat on the next turn. The confirmation card retains the inquiry ID. Rio receives the current state of earlier proposal cards. In private chat, explicit contract references use the scoped contract tool.
- A minute job sends one group reminder for each pending, unlinked inquiry aged at least two hours. The query and message insert share one transaction. The PostgreSQL query passed a local in-memory run covering the exact threshold, already handled and assigned rows, and duplicate suppression.
- Review flagged two issues before acceptance: stale building scope while loading a photo, and losing the inquiry ID or its date/repeat on a follow-up. Both fixes have regression tests. Production deployment and owner smoke check remain pending.
- Verified locally: 573/573 backend jobs and team-chat tests, 115/115 frontend chat tests, and successful production builds for both apps. Frontend lint passed; backend lint has three pricing test warnings. The broader backend type-check including tests still reports errors in test fixtures and seed imports.
2026-12-10 | BE-TEAM-09 / TEAM-15/16 | Include the Boss in the private 08:00 reminder for their own unfinished tasks.
2026-12-10 | TEAM-09/11 | Resolve self-assignment in group chat using the authenticated sender.
2026-12-10 | TEAM-15/20 | Manager BOT_DM is a reminder inbox. Group members can explicitly save shared notes by addressing the bot.

2026-12-13 | BE-TEAM-19 · Desktop replies CP-1 (TEAM-03/08/15/19/23) | Group, Boss bot thread and staff direct sends accept an optional same-thread source ID. Replies include a server-derived 160-character excerpt and author in history and socket events. Missing and out-of-thread sources both return 404. No schema change in CP-1. Team suites 516/516, Nest build passed, lint 0 errors and 3 existing pricing test warnings.

Independent review of CP-1 — DUYỆT after corrections.
- Scope reviewed: send DTOs, service, HTTP fixture and tests, TEAM-03/15/23 API spec and message shape constraint.
- Blocking findings resolved: group removal returns 404. The bot text case and staff image case now use valid database row shapes. The API contract lists the reply field in every writable thread.
- Follow-up suggestion implemented: the Boss's private reply to Rio has a named quote and still invokes the assistant with the new message ID.
- No remaining findings within the persistence checkpoint. Reviewer inspected source independently. Runtime test results above come from the primary session.
- Backend regression: 201/201 files, 4115/4115 tests (208.59 s).

2026-12-13 | FE-TEAM-13 · Desktop replies CP-2 (TEAM-03/15/23, LOC-01) | Added reply selection, composer preview and cancel, and quoted history in writable internal conversations. Implemented in TeamThread, TeamMessageItem, TeamComposer and team-api with kit ChatReplyAction/ChatReplyQuote, styles, VI/EN labels and a gallery sample. Tests cover private endpoints, read-only threads, retry and tab isolation. Team tests 54/54; frontend 1423/1423; lint and build passed. Edge at 1440 px with simulated staff/API data verified desktop hover, keyboard activation, composer focus, cancel, submitted source ID and quote after reload. Live socket delivery was outside this browser check.

2026-12-13 | BE-TEAM-20 / FE-TEAM-14 · CP-4 (TEAM-08/20/21/22) | The group picker offers the bot and members at the caret throughout the message. Group sends resolve the explicit bot tag outside selected account spans and store its position and handle. The assistant receives the complete question. Memory and inquiry commands accept a tag in the middle or at the end. Old commands remain readable after rename. Updated the assistant page guide and TEAM spec. Edge with a simulated API verified inserting Rio in the middle, selecting a member at the end by keyboard, the submitted text and account offset, and an email address. Full frontend 1425/1425 and backend 4118/4118; final focused backend run including the additional collision/repetition case and page guides 522/522. Both builds and frontend lint passed. Backend lint had 0 errors and 3 existing pricing warnings.

2026-12-20 | FE-CHAT-UX-01 · Chat workspace layout (TEAM-14/23, CHAT-07/09/61, UI-13) | /ql/nhom and /ql/tin-nhan fill the screen, vertical conversation list, Messenger-style runs, launcher dock; floating chat 408 px; /tro-chuyen as one screen with scroll kept on expand and shrink. Reading areas at 1491x703: Nội bộ 472 px, Tin nhắn 454 px, mini 415 px, expanded 491 px (before 270 / 204 / 324 / 268). Awaiting the owner's check.

2026-12-20 | FE-CHAT-UX-02 · Follow the owner's Stitch designs (TEAM-14/23, CHAT-07/09) | /ql/nhom goes back from the vertical list to one row of chips with the chat card filling the rest of the screen (Stitch "Nội bộ" x2); floating chat gets the online line, hotline band with round phone, "Hôm nay" chip, thinking bubble and room card with two actions (Stitch "Trợ lý ROOMS" x4). Frontend lint, build, test:components 1436/1436 pass. Awaiting the owner's check.

2026-12-25 | BE-TEAM-21 · Open questions for the internal bot (TEAM-24, D-73, CHAT-23) | In the Boss BOT_DM the bot chooses criteria and concludes; new Boss-only read tool `manager_performance`; medium effort and 4096 max tokens there only; no tables. `revenue_report` told the model its default was 6 months while it is 12 (D-45 (13)); description fixed. Backend 4168/4168, lint 0 errors, build types pass. Not yet asked with the real key. Awaiting the owner check.
