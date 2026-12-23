# Phase 7 · Chat with the manager – progress

## 02/12/2026 · CP-1 spec + schema (SPEC-CHAT-50, BE-CHAT-50)

- Owner answers: first round 1c 2a 3a 4 socket.io 5b 6 (90-day purge per conversation) 7 private images 8 email at first contact / first message of a later session; planner Q1..Q12 "theo đề xuất" (recorded in `plans/CHAT-50/PLAN.md` §3). Q11 had no ★: socket.io kept as the owner first chose; packages not installed (ask at CP-4).
- Spec: D-53, CHAT-50..62 in `docs/spec/21-chatbot.md`, A-36..A-40, G-05 exception (also in root `CLAUDE.md`), `CHAT_MESSAGE` in 19-notifications, 2 tables in 02-database. No new error code.
- Schema: `ChatConversation`, `ChatMessage`, enum `ChatMessageKind`, `NotificationKind.CHAT_MESSAGE`; migration `20261202000000_manager_chat` written by hand (matches `prisma migrate diff` from HEAD) + 2 CHECKs in `constraints.sql`. **Not applied to any database.**
- Checks: `prisma validate` OK; DB checker 153/153 (15 new CHAT scenarios); backend lint 0 errors (4 old warnings); `tsc --noEmit -p tsconfig.build.json` pass; `npm run test` 3243/3246 — the same 3 tests fail on HEAD without these changes (`app.setup.spec.ts` error-code count 38 vs 39 ×2, `contracts.service.spec.ts` rollback fixture).
- Migration applied to the dev database with the owner's OK (02/12/2026): `prisma migrate status` listed only `20261202000000_manager_chat` pending; `prisma migrate deploy` applied it; status now "Database schema is up to date!". Read-only check: both tables exist with PK, 3 FKs and the CHECKs `chat_messages_body_not_blank`, `chat_messages_kind_shape`; `NotificationKind` ends with `CHAT_MESSAGE`; 0 rows in each table.
- Next: owner commits CP-1; then CP-2 (tenant REST).

## 02/12/2026 · CP-2 tenant REST (BE-CHAT-51..53) · ready for owner verification

- Implemented tenant-only message history and marking messages read. History uses the tenant's ownership, newest-first paging by `beforeId` (up to 50), and omits Cloudinary asset IDs. Read marks can only move forward. The manager-chat error log omits raw exceptions (CHAT-62).
- Implemented state, opening, text sending and handoff. The account has one visible conversation. The service replays move-in and contract-end events to hold the current building throughout an overlap and same-building renewals. Once the account transfers, old tenant routes return `NOT_FOUND`. Expired threads also become inaccessible and cannot be revived by a new message.
- Opening and sending serialize on an account advisory lock. A locking SQL read supplies the contract rows used for each write. Concurrent sends compete for the 60th hourly slot inside the transaction.
- Scoped backend tests: 25/25 (manager-chat and exception filter), followed by 82/82 over seven related files (including the existing assistant services and AppModule metadata). Backend lint: 0 errors, 4 pre-existing warnings. Backend type check: pass. Embedded PostgreSQL checker: 153/153. No migration or dev DB write was run.
- Existing backend failures reproduced individually: two error catalog assertions expect 38 entries and receive 39, and the contracts rollback fixture fails on audit error. The full run started before code edits and finished after them (1,675 passed, 1,573 failed, 9 unhandled errors); socket-based HTTP tests reported `connect EACCES 127.0.0.1`, and the two new filter cases failed in that mixed run but passed in both fresh runs. The new chat HTTP tests use the in-process Nest/Express fixture.

### Owner revision to D-53 during CP-2

- Tenant chat follows the account and routes to the manager of the current rented building. A transfer to a different rented building removes the old building's conversation and history.
- A HOLD at a new building does not count as a transfer. While the new contract is on HOLD, chat stays with the old building.
- Owner chose to wait for the old tenancy to end even if the contract at the new building is already ACTIVE. With an ended tenancy and only a HOLD at the new building, the old conversation is read only. When the old tenancy has ended and the new one is ACTIVE, purge the old conversation, messages and images.
- Updated D-53, CHAT-50, CHAT-56, CHAT-62, A-36, the tenant state/open route, the G-05 exception, and the checkpoint scenarios. The account receives a single conversation state; the open request no longer supplies a building.
- Owner confirmed all four remaining decisions: a tenant who has never moved in uses the earliest scheduled move-in among HOLD contracts, reopening preserves the 90-day clock, each handoff adds one SYSTEM message, and the send payload omits `clientMsgId`.

### CP-2 verification after the owner revision

- Seven related backend test files passed, 93/93 cases. Lint: 0 errors and 4 pre-existing warnings. `tsc --noEmit -p tsconfig.build.json`: exit 0. Embedded DB checker: 153/153. Embedded PostgreSQL also ran the advisory-lock and contract-row SQL with tenant-scoped fixtures. The parallel HTTP test uses a Prisma fixture to reproduce competition for the last slot.
- Manual QA: use a tenant JWT on `GET /api/v1/me/chat/manager`, open with `POST` and `{"source":"DIRECT"}`, and send text through `POST /api/v1/me/chat/manager/<id>/messages`. Check that A stays current while both A and B are ACTIVE. After A ends, open chat B and verify A's former routes return 404.
- Assumptions applied: A-36, A-37, A-39. Deterministic ordering uses the earlier move-in among next ACTIVE candidates and contract ID as the tie-breaker for identical times. Image upload, staff inbox, notices and sockets are later checkpoints. CP-7 owns physical deletion; an expired or retired conversation still awaiting deletion can temporarily block a fresh conversation at the same building.
- No schema, migration or real database write. CP-7 must preserve the hourly account quota across message deletion before transfer purge is enabled.
- Suggested commit: `feat(chat): complete tenant manager chat REST (CP-2, BE-CHAT-51..53, D-53, CHAT-50/52/53/56/58/59)`.

### Báo cáo rà soát độc lập trước khi sửa

**KẾT LUẬN · CHẶN**

Phạm vi tại thời điểm rà soát gồm 15 tệp chưa commit, +865/−22 dòng, ngoài `PLAN.md`. Đây là đánh giá tĩnh của CP-2 Tenant REST.

#### Lỗi chặn

1. `Source/backend/src/modules/chatbot/manager-chat.service.ts:61–64,150–171` · Hội thoại đến hạn vẫn đọc và ghi được khi bản ghi còn trong DB. Một tin nhắn gửi sau `purgeAt` cập nhật `lastExchangeAt` và giữ lại toàn bộ lịch sử thêm 90 ngày. Điều này sai CHAT-56, nhất là khi job chưa chạy hoặc Cloudinary chưa xóa được ảnh. Cần áp dụng cùng một điều kiện hết hạn cho state, mở, lịch sử, gửi và đánh dấu đã đọc. Việc mở hội thoại mới phải phối hợp với purge và ràng buộc duy nhất theo tài khoản/tòa.
2. `Source/backend/src/modules/chatbot/manager-chat-building.ts:48–60` và `docs/spec/21-chatbot.md:67` · Bản đặc tả lúc rà soát ghi “On first contact” cho trường hợp chỉ còn HOLD ở nhiều tòa. Với tài khoản chưa từng chat, từng thuê A đã `ENDED`, hiện có HOLD ở B và C, mã giữ A và từ chối mở. Đã xác nhận lại rằng chủ dự án dùng nghĩa **người thuê lần đầu**. Theo quyết định đó, cần sửa câu đặc tả và bổ sung ca hồi quy phân biệt tài khoản thực sự thuê lần đầu với tài khoản từng thuê A.

#### Nên sửa

1. `Source/backend/src/modules/chatbot/manager-chat.service.ts:46–61,74–77` · `FOR SHARE` khóa các hợp đồng có sẵn lúc chạy câu lệnh. Một HOLD mới có thể commit trước lượt `findMany` tiếp theo và được chọn dù hàng đó chưa khóa. Cần đọc phạm vi ghi từ tập hợp đồng đã khóa và đọc lại khi tập thay đổi, hoặc phối hợp với các luồng tạo hợp đồng bằng một khóa chung. `manager-chat.http.spec.ts:155–167` chỉ mô phỏng advisory lock nên chưa kiểm chứng tình huống này.
2. `Source/backend/src/modules/chatbot/manager-chat.service.ts:158–160` và `Source/backend/prisma/schema.prisma:848` · Khi triển khai purge do chuyển tòa, xóa hội thoại cũng xóa số tin dùng để tính giới hạn CHAT-59. Một tài khoản đã gửi 60 tin ở A có thể gửi tiếp ở B trong cùng cửa sổ một giờ sau purge. Cần duy trì số lượt gửi theo tài khoản độc lập với nội dung hội thoại trước khi bật purge.

#### Ghi chú

- Controller lấy ID từ phiên xác thực. Đọc lịch sử và đánh dấu đã đọc giới hạn theo tài khoản sở hữu. Các ca HTTP kiểm tra 404 cho hội thoại của người khác và xác nhận API lịch sử không trả mã tài sản Cloudinary.
- Các luồng move-in, settlement và renewal khóa những hàng hợp đồng đã có. Thứ tự khóa theo ID trong chat tương thích với renewal. HTTP spec hiện kiểm tra hai lượt gửi tranh lượt cuối bằng khóa giả lập.
- `git diff --check` qua cho các tệp theo dõi đã rà soát. Không chạy lại bộ kiểm thử hoặc truy cập DB.

#### Đã kiểm

Năm tệp mới của manager chat, đăng ký module, bộ lọc lỗi và bài kiểm thử, bản dịch trường xác thực, thay đổi trong đặc tả và nhật ký tiến độ. Đối chiếu D-53, CHAT-50..62, API-01..07, SCOPE-03/04, schema Prisma và các luồng move-in, settlement, renewal.

#### Xử lý sau rà soát

Đã khóa truy cập và gửi tin khi hội thoại quá hạn, ghi rõ điều kiện người thuê lần đầu, và lấy dữ liệu định tuyến trong cùng câu SQL khóa hợp đồng. Ba ca hồi quy mới kiểm tra các sửa đổi này. Hạng mục giữ hạn mức theo tài khoản xuyên suốt quá trình xoá tin được đưa vào điều kiện CP-7.

## 02/12/2026 · CP-3 staff REST, notices and photos (BE-CHAT-54..57) · ready for owner verification

- Implemented staff inbox paging, building and unread filters, shared read marks, replies, and current/former-manager and Boss scope. Expired and transferred chats are excluded. Staff mutations take the existing shared assignment lock before checking current role and active status. Active former managers who participated retain access.
- Replies merge a tenant's unread CHAT_MESSAGE notification per conversation and never include chat text in that notification. Staff chat uses the inbox badge and email (CHAT-57, A-38). The current responsible person receives a Vietnamese, link-only email on first open or first tenant send after seven days of silence. Provider failure is logged after commit without message details.
- Tenant and staff can sign an authenticated JPG/PNG/WebP upload after permission checks. The server selects the signed folder parameter using Cloudinary's product configuration and caches the folder mode for ten minutes. It checks metadata by immutable ID and verifies scope, uploader, delivery type, format and bytes before attaching. The 20-photo cap is enforced in the write transaction. History returns an image marker and authorized image reads return a signed link for at most five minutes. Upload signatures turn off backup and bind a conversation tag for CP-7 discovery.
- Verification: 205/205 backend tests in 11 files (manager-chat, files, mailer, exception filter and AppModule metadata). Lint exit 0 with four existing warnings, TypeScript build type-check exit 0, DB checker 153/153, embedded PostgreSQL unread-count smoke passed. The first scoped run had six loopback `EACCES` failures in the existing file-sign DTO tests; those tests now use the existing in-process Nest/Express harness with the same assertions.
- Manual QA: with test JWTs for the tenant, building manager, an unrelated manager and Boss, call `GET /api/v1/staff/chat/conversations?unread=true`, post a staff reply and check the tenant's notice and shared staff read mark. Verify the unrelated manager receives 404 on the thread and image route. Upload a test file using the signed fields in the plan, send its metadata, and check the authorized image link, five-minute expiry and the absence of an asset ID in history. Cloudinary upload/download/destroy and real email were not exercised on provider accounts.
- Assumptions applied: A-36, A-37, A-38, A-39, A-40. Chat assets that reached Cloudinary without being attached are not yet swept by a job. CP-7 must sweep signed chat tags, including late uploads after deletion, and verify live provider cleanup before enabling purge. No schema, migration, dependency, production or real database write.
- Suggested commit: `feat(chat): add staff inbox, notices and private photos (CP-3, BE-CHAT-54..57, D-53, CHAT-52/53/55/57/59/61/62)`.

### Báo cáo rà soát độc lập CP-3 trước khi sửa

**KẾT LUẬN · CHẶN**

Phạm vi rà soát là thay đổi CP-3 chưa commit trên `910b8e9`, gồm 14 tệp và +791/−100 dòng tại thời điểm kiểm tra.

#### Lỗi chặn

1. `Source/backend/src/modules/files/files.service.ts:259–300`, `Source/backend/src/modules/chatbot/manager-chat.service.ts:200–215,303–308` · Ảnh tải thẳng lên Cloudinary có thể tồn tại sau khi người dùng bỏ dở, gửi quá 5 MB hoặc mất lượt cuối trong giới hạn 20 ảnh. Backend chỉ lưu `assetId` khi tin nhắn được ghi thành công, nên purge dựa vào `chat_messages` bỏ sót các ảnh này. CHAT-55/56 cần cơ chế dọn cả ảnh chưa gắn, gồm upload hoàn tất sau thời điểm chuyển tòa. Chữ ký upload của Cloudinary có hiệu lực một giờ. [Upload API](https://cloudinary.com/documentation/image_upload_api_reference)
2. `Source/backend/src/modules/chatbot/manager-chat.service.ts:98–108`, `Source/backend/src/modules/chatbot/manager-chat.visibility.ts:13–20` · Sau khi bổ sung khóa chung với luồng đổi phân công, vẫn còn đường ghi của quản lý đã từng gửi tin. Nếu JWT guard đọc tài khoản khi còn active, rồi thao tác khóa tài khoản commit trước khi request lấy khóa chung, điều kiện `messages.some` vẫn cấp quyền ghi. Cần kiểm tra lại trạng thái active và role trong giao dịch, sau khi lấy khóa, và kiểm thử riêng quản lý cũ còn active và quản lý cũ vừa bị khóa. CHAT-53, AUTH-08.
3. `Source/backend/src/modules/chatbot/manager-chat.http.spec.ts:115–124`, `Source/backend/src/modules/chatbot/manager-chat.service.ts:290–297` · Fixture tự ngăn lùi mốc đã đọc dựa trên `data`, kể cả khi truy vấn thực tế mất điều kiện `where.OR`. Ca hồi quy tab cũ vì thế vẫn xanh khi bỏ điều kiện cần kiểm thử. Cần để fixture thực thi điều kiện `where` hoặc xác nhận trực tiếp điều kiện truy vấn.

#### Nên sửa

- `Source/backend/src/modules/files/files.service.ts:259–295` · Xác nhận chế độ thư mục của Cloudinary triển khai. `folder` là tham số của chế độ fixed folders cũ. Ở chế độ dynamic, Cloudinary hướng dẫn dùng `asset_folder` cùng cơ chế thêm tiền tố public ID. Fixture mô phỏng sẵn cả hai giá trị khớp nhau. [Folder modes](https://cloudinary.com/documentation/dam_folder_modes)
- `Source/backend/src/modules/files/files.service.ts:304–322`, `Source/backend/src/modules/files/files.service.spec.ts:50–65` · Trước khi bật purge, cần xác nhận thao tác xóa theo `asset_id` trên Cloudinary dev. Ví dụ cURL trong tài liệu dùng `/image/destroy`, còn collection Postman chính thức dùng `/asset/destroy`. Unit test hiện chỉ xác nhận URL do ứng dụng tạo và phản hồi giả lập. [Upload API](https://cloudinary.com/documentation/image_upload_api_reference) · [Postman](https://www.postman.com/cloudinaryteam/programmable-media/request/u8w5hjn/destroy-file-by-asset-id)

#### Ghi chú

Rà soát tĩnh xác nhận các lượt trả lời của nhân viên cùng đi qua khóa theo người thuê trước khi cập nhật thông báo, giữ một dòng chưa đọc cho mỗi hội thoại. Email được gọi sau commit và chỉ chứa lời báo cùng liên kết. Đường đọc ảnh kiểm tra quyền hội thoại và ID tin nhắn trước khi ký URL. Cloudinary xác nhận `/asset/download` hỗ trợ asset `authenticated` và `expires_at`. [Upload API](https://cloudinary.com/documentation/image_upload_api_reference)

`git diff --check HEAD` qua. Chưa chạy lại bộ kiểm thử hoặc gọi Cloudinary bằng tài khoản triển khai.

#### Đã kiểm

Diff CP-3, toàn bộ ba tệp mới, JWT guard, khóa phân công/quản lý, service gửi mail, notification, schema Prisma và tài liệu Cloudinary. Đối chiếu D-53, CHAT-50..62, SCOPE-04, AUTH-08, FILE-01/02 và NOTI-07.

#### Xử lý sau rà soát

Đã kiểm tra role và active trong cả nhánh người đang quản lý và nhánh đã tham gia, sau khi lấy khóa chung. Fixture mốc đã đọc giờ thực thi `where.OR`. Cả fixed và dynamic đều có ca kiểm tra chữ ký. Tag upload được ký và jobs dọn ảnh chưa gắn thuộc CP-7. Việc nghiệm thu nhà cung cấp thật còn ở checklist CP-7.

## 02/12/2026 · CP-4 Socket.IO gateway (BE-CHAT-58, CHAT-54) · ready for owner verification

- Owner approved and installed `@nestjs/websockets@12.0.1`, `@nestjs/platform-socket.io@12.1.3`, `socket.io@4.8.4`, `socket.io-client@4.8.4`. The backend adapter resolves the same installed Socket.IO version. The frontend lock added seven entries and left existing package versions, tarball URLs and integrity hashes intact. The owner's install output reported 11 backend and 13 frontend audit findings, with one critical in each app; the output did not identify the affected packages.
- The backend exposes namespace `/chat` on `/socket.io`. HTTP and socket authentication share the JWT and database account verifier. The gateway checks active status, credential version, role and password-change requirement, then checks scope again before joining and delivering content. Polling sends `Cache-Control: no-store`. Production browser origin comes from `APP_URL`; non-production also allows HTTP loopback origins.
- REST sends, handoffs, opening and read marks publish after successful transactions through an in-process event stream. Delivery is ordered per conversation; join/leave are ordered per connection. The inbox snapshot is sent individually to staff with current CHAT-53 access, including eligible staff who have not opened the thread. A sender's `mine` flag is computed per recipient. Scope loss removes an existing thread subscription.
- Backend verification: 302/302 across 17 related test files, including 9/9 in `npm run test -- manager-chat.gateway`. Tests use Nest, Engine.IO polling and the actual Socket.IO namespace in-process without listening on a real port. They cover authorization, outgoing payloads, credential revocation, reconnect, racing room changes, event ordering and failed-transaction suppression. Backend lint passed with 4 existing warnings and `tsc --noEmit -p tsconfig.build.json` passed. Browser WebSocket upgrade and deployment routing were not exercised.
- Frontend build and lint passed; Vite reported chunks exceeding 500 kB. The focused auth API, schema and components tests passed 71/71. The full `test:components` command reported layout and sign-in failures and ran out of memory before printing totals. Two isolated failures were reproduced against a source snapshot of the CP-3 commit `9b6110c`: the PublicLayout fixture rejects the `DisplayPreferences` import and the tenant homepage fixture misses “Tổng quan”. The tracked frontend source and tests match CP-3.
- Manual QA: on a local backend point a Socket.IO client to namespace `/chat`, provide `auth.token` and send `join { conversationId }`. Send a message over existing REST and check that a participant receives `message`, staff receive the inbox update, and a nonparticipant receives neither. Mark read and check that the socket receives `read`. CP-5/6 will wire application reconnect, REST polling, and local and deployed browser routing. Scope or lease changes without a chat write still need UI cache invalidation when the corresponding flow is wired.
- Existing decisions applied: D-53, AUTH-T1/AUTH-T3, CHAT-52/53/54/62. The realtime bus is local to the backend instance. Suggested commit `feat(chat): wire authenticated Socket.IO delivery (CP-4, BE-CHAT-58, D-53, CHAT-54)`.

### Báo cáo rà soát độc lập CP-4

**KẾT LUẬN · DUYỆT CP-4 backend**

Phạm vi rà soát là thay đổi chưa commit trên `9b6110c`, gồm 14 tệp và +918/−51 dòng.

#### Lỗi chặn

Không còn lỗi chặn trong gateway đã rà soát. Bản hiện tại xếp hàng phát sự kiện theo hội thoại, xử lý `join` và `leave` theo thứ tự, chặn namespace mặc định và đặt `Cache-Control: no-store` trên phản hồi polling. Các ca hồi quy có điểm chờ điều khiển được để kiểm tra hai tình huống tranh chấp.

#### Nên sửa trước khi nối giao diện

1. `Source/frontend/vite.config.ts:13`, `Source/frontend/vercel.json:3–4`, `Source/backend/src/modules/chatbot/manager-chat.gateway.ts:43–49` · `/socket.io` chưa được chuyển tiếp từ origin giao diện. Vite chỉ proxy `/api`. Vercel chỉ chuyển tiếp `/api` và đưa đường dẫn còn lại về SPA. Cần kiểm tra kết nối qua URL giao diện thực tế trước khi nghiệm thu CHAT-54.
2. `Source/backend/src/modules/chatbot/manager-chat.gateway.ts:171–184` · Khi một quản lý mất quyền, gateway loại socket khỏi phòng và không gửi nội dung mới. Giao diện đang kết nối vẫn cần tín hiệu làm mới danh sách hoặc đường refetch để bỏ hội thoại cũ. Khi server chủ động ngắt socket hoặc từ chối middleware xác thực, client cần kết nối lại với JWT mới để đáp ứng CHAT-54. [Socket.IO client socket](https://socket.io/docs/v4/client-socket-instance/)
3. `Source/backend/src/modules/chatbot/manager-chat.gateway.spec.ts:73–79,179–189` · Fixture tự đóng các phiên Engine.IO trước `app.close()` và dùng polling trong tiến trình. Nên có ca nghiệm thu với WebSocket upgrade thật và đóng ứng dụng khi client còn kết nối.

#### Ghi chú

Đã đối chiếu xác thực REST và socket cùng dùng kiểm tra JWT, trạng thái tài khoản và phiên bản mật khẩu. Gateway kiểm tra lại quyền trước khi phát. REST phát sau khi giao dịch trả về thành công, và ca mô phỏng commit thất bại xác nhận sự kiện không được phát. `git diff --check HEAD` qua. Tôi chưa chạy lại bộ kiểm thử hoặc kiểm tra qua proxy triển khai.

#### Đã kiểm

Diff backend và manifest hai app, toàn bộ gateway và bài kiểm thử mới, JWT guard, phân quyền hội thoại, lifecycle của adapter Nest/Socket.IO, cấu hình Vite/Vercel và D-53, CHAT-53/54/62, AUTH-T1/T3, DEP-01.

## 02/12/2026 · CP-5 giao diện chat người thuê (FE-CHAT-50..52)

- `ManagerChatPanel.tsx`, `manager-chat.ts` và `use-manager-chat-socket.ts` nối hội thoại duy nhất của người thuê với REST và Socket.IO. Lịch sử phân trang 50 tin, hiển thị từ cũ đến mới. Panel chỉ đọc khi BE trả `canChat: false`, ẩn dữ liệu cũ khi mất quyền hoặc đến hạn xóa. Tin và ảnh gửi qua REST. Ảnh đi qua upload `authenticated` bằng chữ ký BE và chỉ lấy URL ký khi mở ảnh.
- `ChatWidget.tsx`, `chat-widget.css`, `AppChatLayout.tsx` và `TenantHomePage.tsx` nối hành động liên hệ trực tiếp, handoff và link thông báo `/thue?chat=<id>`. Handoff giữ câu hỏi cuối ở bản nháp, chỉ POST nguồn handoff. `vi.ts` và `en.ts` thêm bản dịch. `upload.ts` dùng chung helper upload, `shared/api.ts` chia sẻ access JWT trong bộ nhớ với socket.
- Socket xuống thì lịch sử polling mỗi 15 giây và kết nối lại bằng JWT của phiên hiện tại. Trạng thái hội thoại được kiểm tra lại mỗi 15 giây khi panel mở để cập nhật hợp đồng đổi tòa kể cả khi socket chưa nhận tin mới. `vite.config.ts` chuyển tiếp `/socket.io` qua BE localhost trong dev và preview. Build chạy trên Vercel (`VERCEL=1`) lấy origin từ đích rewrite REST trong `vercel.json`.
- Kiểm tra phạm vi chat qua `node --test --test-concurrency=1 tests/p6/manager-chat.test.mjs tests/p6/chat-widget.test.mjs` đạt 47/47, gồm 14 ca CP-5. `npm run lint` thoát 0. Kiểm tra cấu hình Vite trả về `ws: true` cho dev và preview, origin trống ở build local và `https://rooms-demo-api.onrender.com` ở build Vercel mô phỏng.
- Kiểm tra tay với tài khoản dev của người thuê. Mở `/thue` và thử cả nút liên hệ lẫn nút trong bubble. Hỏi trợ lý rồi bấm “Chuyển cho quản lý”, sửa bản nháp, tự bấm gửi. Gửi JPG/PNG/WebP hợp lệ và mở ảnh từ lịch sử. Chặn riêng `/socket.io` trong DevTools, giữ `/api` thông suốt, xác nhận gửi được và tải lịch sử mỗi 15 giây. Bỏ chặn để xem kết nối lại. Thử đổi VI/EN và nhấn Escape. Với tài khoản hết hợp đồng hoặc link thông báo thuộc tòa cũ, lần lượt kiểm tra chế độ chỉ đọc và mất quyền truy cập lịch sử cũ.
- `[ASSUMPTION]` dùng A-36, A-37, A-38, A-39 đã ghi trong spec. Giới hạn 2.000 ký tự được kiểm theo Unicode sau khi trim vì `maxlength` gốc của HTML sẽ cắt emoji theo UTF-16. Chưa kiểm tra phiên Vercel/Render hoặc Cloudinary bằng tài khoản thật. Không thay đổi schema, migration, `.env*` hoặc dependency.
- Commit đề xuất `feat(chat): add tenant manager chat UI (CP-5, FE-CHAT-50..52, D-53, CHAT-50/52/54–58/62)`.

### Báo cáo rà soát độc lập CP-5 trước khi sửa

**KẾT LUẬN · CHẶN**

Phạm vi CP-5 giao diện người thuê trên `b934196` gồm 13 tệp chưa commit, +839/−16 dòng tại thời điểm rà soát.

#### Lỗi chặn

1. `Source/frontend/src/features/public/ManagerChatPanel.tsx:166,217` · Giao diện đếm UTF-16 bằng `body.length` và `maxLength={2000}`, nên 1.001 emoji đơn đã bị cắt hoặc chặn gửi. BE dùng `@Length` đếm cặp surrogate là một ký tự, và PostgreSQL chấp nhận nội dung này. CHAT-52 yêu cầu tối đa 2.000 ký tự sau khi trim. Cần bỏ giới hạn UTF-16 của input, đếm ký tự Unicode phù hợp với cột lưu trữ và thêm ca kiểm thử emoji.
2. `Source/frontend/tests/p6/manager-chat.test.mjs:23`, `Source/frontend/src/features/public/ManagerChatPanel.tsx:50–75` · Fixture dùng hạn cố định `2027-03-02T13:30:00.000Z`. Sau mốc đó, bộ test sẽ ẩn hội thoại trước khi kiểm tra gửi tin, ảnh và reconnect. Cần kiểm soát đồng hồ của fixture và thêm ca CHAT-56 cho tab mở qua hạn khi REST mất kết nối.

#### Nên sửa

- `Source/frontend/tests/p6/manager-chat.test.mjs:266–310`, `Source/frontend/src/features/public/use-manager-chat-socket.ts:39–49` · Test gọi `app.edge.connect()` trực tiếp. Nó xác nhận tải bù sau khi kết nối lại, nhưng vẫn qua nếu bỏ nhịp reconnect 15 giây của hook. Nên kiểm thử một lần ngắt chủ động từ server và kích hoạt đúng timer của hook.

#### Ghi chú

- Bản rà soát cuối đã chặn hiển thị lịch sử khi API trả lỗi quyền, khóa chat khi tài khoản phải đổi mật khẩu và ẩn lịch sử đã tới hạn ngay cả khi chưa tải lại được dữ liệu.
- Bản build Vercel lấy socket origin từ chính đích rewrite API. Build thường dùng proxy cùng origin, khắc phục trường hợp Vite preview nhận JWT từ localhost nhưng gửi sang Render. Vite preview kế thừa proxy của dev server theo mặc định. [Vite Preview Options](https://vite.dev/config/preview-options#preview-proxy)
- `git diff --check HEAD` qua. Reviewer không chạy lại bộ test hay kiểm tra trình duyệt qua Vercel/Render.

#### Đã kiểm

Diff frontend, toàn bộ bốn tệp mới, luồng refresh JWT, API gửi/đọc tin và ảnh, query cache, cấu hình proxy, D-53, CHAT-50/52/54–58/62, LOC-01 và KIT-05.

#### Xử lý sau rà soát

- Đã kiểm tin sau trim theo ký tự Unicode, từ chối 2.001 ký tự hoặc NUL và kiểm tra payload giữ nguyên 2.000 emoji. Fixture đặt hạn tương đối và có ca mất REST lúc qua hạn. Ca reconnect kích hoạt timer 15 giây thật của hook, kiểm tra REST refresh JWT sau lỗi 401 rồi xác nhận socket dùng token mới khi join và tải bù.

## 02/12/2026 · CP-6 hộp thư nhân viên (FE-CHAT-53..54)

- CP-5 đã được chủ nhà commit ở `ad8cd14`. CP-6 thêm `/ql/tin-nhan` và huy hiệu vào điều hướng của Boss và quản lý. Trang dùng tiếng Việt. Danh sách hiển thị tên, tòa, phòng, tin cuối và số tin chưa đọc. Bộ lọc tòa và “Chưa đọc” gửi trực tiếp qua API.
- `StaffChatInboxPage.tsx`, `staff-chat.css`, `StaffLayout.tsx`, `StaffQuickNav.tsx`, `Navigation.tsx`, `routes.tsx` và `vi.ts` nối giao diện. `staff-chat.ts`, `use-staff-chat.ts`, `ManagerChatPanel.tsx`, `manager-chat.ts`, `use-manager-chat-socket.ts`, `use-manager-chat-expiry.ts` và `api.ts` nối REST, socket, ảnh ký và hạn lưu. Test mới ở `tests/p6/staff-chat.test.mjs`, test menu và route ở `tests/p2`, `tests/p3` và `tests/auth-guards.test.mjs`.
- Link email `?c=<id>` xác minh metadata qua danh sách không lọc trong phạm vi BE trả về. Dữ liệu này độc lập với trang đang xem, nên mở được hội thoại ở trang sau, giữ hội thoại sau khi dòng rời bộ lọc “Chưa đọc” và đưa cả tòa cũ còn quyền vào bộ lọc. API hiện tại cung cấp metadata qua phân trang, giao diện lấy tối đa 100 dòng mỗi lượt cho phần này và giữ riêng danh sách hiển thị 20 dòng mỗi trang.
- Socket nhận cập nhật huy hiệu cả khi staff đang ở trang khác. REST đánh dấu đã đọc rồi làm mới danh sách và huy hiệu. Nếu `join` phòng tạm lỗi, thử lại sau 15 giây trong khi vẫn nhận sự kiện inbox. Dữ liệu hội thoại đã biết hạn được ẩn khi hết hạn kể cả lúc REST mất mạng. Tin và ảnh gửi qua REST và Cloudinary ký sẵn như CP-5.
- Test nhóm chat, route và menu đạt 82/82 sau rà soát, gồm 11 ca mới của inbox. Test `CHAT-61/AUTH-05/06` trong `tests/p3/fe01-skeleton.test.mjs` cũng đạt. Các ca mới bao phủ link ngoài trang đầu và tòa cũ, thread giữ nguyên sau khi rời bộ lọc chưa đọc, hết hạn offline, ký ảnh theo từng thread và retry `join` riêng.
- `npm run build` thoát 0, Vite xử lý 1.444 module và build trong 12,08 giây, có cảnh báo chunk lớn hơn 500 kB. `npm run lint` thoát 0. `git diff --check` thoát 0.
- Kiểm tra tay với Boss, quản lý đang phụ trách, quản lý đã tham gia hội thoại và một tài khoản không có quyền. Vào `/ql/tin-nhan`, thử lọc tòa và “Chưa đọc”, mở link email và trả lời bằng chữ và ảnh. Mở cùng hội thoại ở hai tài khoản staff có quyền, đánh dấu đọc ở một bên rồi kiểm tra huy hiệu bên kia. Ngắt riêng `/socket.io` nhưng vẫn giữ REST, gửi thêm tin, xác nhận làm mới sau 15 giây và tự kết nối lại. Chưa xác minh luồng này trên Vercel/Render hay Cloudinary dev thật.
- `[ASSUMPTION]` áp dụng A-37 về độ dài tin, A-38 về link email và A-40 về mốc đã đọc chung. Không có lựa chọn nghiệp vụ mới. Không đụng schema, migration, `.env*` hoặc dependency.
- Commit đề xuất `feat(chat): add staff inbox and shared unread badges (CP-6, FE-CHAT-53..54, D-53, CHAT-52/53/54/55/56/57/61/62)`.

### Báo cáo rà soát độc lập CP-6 trước khi sửa

**KẾT LUẬN · CHẶN**

Phạm vi CP-6 trên `ad8cd14` gồm 20 tệp chưa commit, +549/−104 dòng tại thời điểm rà soát.

#### Lỗi chặn

1. `Source/frontend/src/pages/staff/StaffChatInboxPage.tsx:34–36,84–87` · Metadata của hội thoại đang mở phụ thuộc vào trang inbox đã lọc. Khi mở từ email một hội thoại ngoài trang đầu, đổi bộ lọc hoặc đánh dấu đã đọc khiến dòng biến khỏi bộ lọc “Chưa đọc”, giao diện mất `purgeAt`, tên, tòa và phòng, rồi mặc định `canChat: true`. Hội thoại chỉ đọc có thể hiện ô gửi, còn lịch sử ngoài trang không có mốc để ẩn khi offline. Cần tải metadata theo ID, độc lập với trang và bộ lọc. CHAT-50/56/61.
2. `Source/frontend/src/pages/staff/StaffChatInboxPage.tsx:34,67–74` · Danh sách hiện nội dung tin cuối từ cache mà không kiểm hạn của từng hội thoại. Nếu trình duyệt offline và refetch tạm dừng, dòng cũ vẫn có thể hiện sau `purgeAt`. Cần áp dụng mốc hết hạn cho cả danh sách và kiểm thử khi refetch chưa trả kết quả. CHAT-56.
3. `Source/frontend/src/pages/staff/StaffChatInboxPage.tsx:37–42` · Bộ lọc tòa chỉ biết các tòa đang phân công và các tòa có mặt ở trang hiện tại. Quản lý cũ vẫn được xem hội thoại đã tham gia, nhưng không lọc được theo tòa cũ nếu hội thoại nằm ở trang sau. Cần lấy danh sách tòa có hội thoại trong toàn bộ phạm vi được phép, trước khi phân trang và áp dụng bộ lọc. CHAT-53/61.
4. `Source/frontend/src/features/public/use-manager-chat-socket.ts:40–46,59–61` · Khi staff `join` timeout hoặc lỗi tạm thời, socket vẫn kết nối để nhận cập nhật badge. Timer chỉ gọi `connect()` khi socket không còn active, nên không thử lại thao tác `join` cho hội thoại. History rơi về polling cho đến khi đổi route hoặc đứt kết nối. Cần thử lại `join` riêng và kiểm thử hồi phục sau timeout. CHAT-54.

#### Nên sửa

- `Source/frontend/tests/p6/staff-chat.test.mjs:71–75` · Fixture luôn trả trang 1 và chỉ có hai hội thoại, nên không bắt được các lỗi phân trang trên. Bổ sung ca deep link ngoài trang đầu, hội thoại rời bộ lọc sau khi đọc, và đổi `c=` trong lúc tải ảnh.
- `Source/frontend/src/shared/i18n/vi.ts:985` · `git diff --check HEAD` báo dòng trắng thừa cuối tệp.

#### Ghi chú

Đã kiểm tra khóa cache theo tài khoản, role và tòa được phân công. Đổi scope remount inbox và tách cache lịch sử. Ca kiểm thử hiện có xác nhận phản hồi `NOT_FOUND` ẩn ô gửi, gửi tin qua REST và sự kiện inbox làm mới badge ở trang staff khác. Reviewer chưa chạy lại test hoặc kiểm tra socket qua trình duyệt thật.

#### Đã kiểm

Diff frontend, toàn bộ năm tệp mới, route guard, cache xác thực, đường REST và Socket.IO dùng chung, hợp đồng API staff và CHAT-50/52–57/61–62.

#### Xử lý sau rà soát

- Đã tách metadata và bộ lọc tòa khỏi trang đang chọn, trì hoãn mở thread đến khi BE xác nhận trong danh sách có quyền, chuyển timer hết hạn thành hook dùng chung cho hàng inbox và cuộc hội thoại, và thử lại `join` khi namespace vẫn còn kết nối. Đã thêm ca trang 2, đổi thread khi chờ URL ký, lọc chưa đọc và hết hạn khi offline. Đã bỏ dòng trắng cuối `vi.ts`.

## 03/12/2026 — CP-7, dọn lịch sử chat và ảnh riêng tư

Chủ dự án yêu cầu làm xong CP-6 và CP-7 trước khi test tay. Hai phần nằm trong cùng working tree, chờ chủ dự án nghiệm thu và commit.

- `chat-purge.job.ts` và `app.module.ts` đăng ký cron 03:30 giờ Hà Nội và một lượt khi khởi động. Luồng nhận phòng và quyết toán kiểm tra lại chat sau khi giao dịch thành công. Khi mở lại hội thoại cùng tòa đã quá hạn, backend cũng thử dọn và mở lại ngay nếu thành công.
- `manager-chat-locks.ts`, `manager-chat.visibility.ts` và `manager-chat.service.ts` dùng chung khóa, quy tắc chuyển tòa và mốc 90 ngày. `manager-chat-quota.ts` giữ các thời điểm gửi còn hiệu lực trong `settings` của từng người gửi và hội thoại cũ, cùng giao dịch xóa. Bộ đếm bỏ qua bản trùng nếu việc dọn vừa diễn ra trong lúc đọc. Job dọn các khóa tạm.
- `files.service.ts` lấy đủ các trang ảnh theo tag đã ký, đối chiếu thư mục và loại ảnh, rồi xóa theo asset ID. Lỗi dịch vụ giữ bản ghi để thử lại. Sau khi xóa, một lượt kiểm kê sau ít nhất 24 giờ thu hồi ảnh tải muộn. Hội thoại mới lưu dấu chưa từng cấp chữ ký và có thể xóa hoàn toàn ngoại tuyến nếu chỉ nhắn chữ. Hội thoại cũ thiếu dấu này cần Cloudinary để kiểm kê. Không thay schema hoặc cài gói.
- `chat-purge.job.spec.ts` và `manager-chat.http.spec.ts` kiểm tra các nhánh mới. Hai cấu hình Vitest đặt cờ dọn dữ liệu thật ở trạng thái tắt. Tệp nghiệm thu là `p7-qa-checklist.md`.
- Kết quả cuối cho 5 tệp backend liên quan gồm chat, ảnh và quyết toán là **100/100**. Backend lint 0 lỗi, 4 cảnh báo có sẵn. Kiểm tra kiểu production `tsc --noEmit -p tsconfig.build.json` đạt. Frontend lint đạt. `git diff --check` đạt.
- Lượt toàn backend trước khi bổ sung các ca CP-7 kết thúc với 1.724/3.290 đạt, 1.566 lỗi và 9 lỗi bất đồng bộ. Các ca HTTP gặp `connect EACCES 127.0.0.1`; kết quả này không xác nhận toàn bộ backend đạt. Kiểm tra kiểu mở rộng gồm cả test cũng báo lỗi ở các fixture dự án. Bộ frontend toàn dự án bị kẹt ở ca kiểm tra tiêu điểm trang chi tiết phòng UI-23. Lượt đầu ghi nhận 882 ca đạt và 28 lỗi đến UI-22. Lượt riêng cho các tệp còn lại sau UI-23 đạt 276/280, 4 lỗi thuộc kích thước chữ điều hướng, tiêu đề hợp đồng và form tạo hợp đồng. Hai tệp test UI chat người thuê và quản lý đã đạt 25/25.
- Cờ vận hành `CHAT_PURGE_ENABLED=true` thuộc môi trường backend. Chủ dự án bật trong dev để kiểm tra bằng ảnh dùng thử, sau đó mới bật ở môi trường thật. Chưa thao tác xóa trên DB hay Cloudinary thật. Các quyết định nghiệp vụ theo D-53 và A-36 đến A-40. Không thêm giả định nghiệp vụ.
- Commit đề xuất cho nhóm đã gộp: `feat(chat): finish staff inbox and chat retention (CP-6/7, FE-CHAT-53/54, BE-CHAT-59, CHAT-50/55/56/59/61)`.

### Báo cáo reviewer trước sửa và kết quả xử lý

**Kết luận ban đầu: CHẶN.** Reviewer rà soát backend CP-7, 11 tệp tại thời điểm đọc, +352/−28 dòng. Rà soát chỉ đọc, chưa chạy thao tác trên DB hoặc Cloudinary thật.

1. **Lỗi chặn, CHAT-56 / FILE-01.** `chat-purge.job.ts:27,38` luôn gọi Cloudinary cho cả hội thoại chỉ có chữ. Khi chưa cấu hình dịch vụ, bản ghi không được xóa và lần mở mới tại cùng tòa gặp xung đột. Reviewer yêu cầu theo dõi bền vững khả năng đã cấp chữ ký. Đã sửa bằng dấu chưa từng cấp chữ ký, được ghi lúc tạo và gỡ trong giao dịch có khóa trước khi trả chữ ký thành công. Với hội thoại cũ hoặc có ảnh, job vẫn kiểm kê; khi mất kết nối, giữ bản ghi để thử lại. Test đã xác nhận dấu được giữ khi ký thất bại, được gỡ khi ký thành công và chat mới chỉ có chữ được dọn khi không cấu hình Cloudinary.
2. **Nên sửa.** Fixture chỉ trả một trang Cloudinary. Đã thêm ca trang thứ hai trả lỗi rồi phục hồi, kiểm tra không xóa tài sản nào trước khi kiểm kê xong và xóa đủ sau khi thử lại.
3. **Ghi chú.** Reviewer rút nhận định ban đầu về cú pháp sau khi xác minh dấu nháy Unicode trong tên test. Đã đổi cách viết tên test cho dễ đọc. Cờ kích hoạt purge thật chờ nghiệm thu ảnh dev theo các checkpoint trước.
4. **Đã kiểm.** Diff backend, bốn tệp mới tại thời điểm review, luồng chuyển vào và quyết toán, quy tắc chọn hội thoại và phân quyền dùng chung REST/socket, quota sau xóa, cấu trúc Setting và đặc tả CHAT-50..62.

### Đối chiếu cuối

Frontend build thoát 0. Chạy lại đúng hai tệp UI chat đạt 25/25. Kiểm tra độc lập trên bản nguồn của commit `ad8cd14` tái hiện 10 ca frontend lỗi sẵn: sáu ca PublicLayout và bốn ca kích thước chữ, tiêu đề hợp đồng và tạo hợp đồng đã nêu ở trên. Các lỗi còn lại của toàn dự án chưa được phân loại hết. Không đánh dấu phần kiểm tra tay hoặc môi trường thật là đã đạt.

## 03/12/2026 — FE-CHAT-55, trang trò chuyện

- Nút Phóng to trên chatbox mở `/tro-chuyen`. Trang dùng header và footer công khai, cột chọn kênh và khung chat bên phải. Trên điện thoại danh sách kênh nằm phía trên. Người thuê chọn trợ lý hoặc quản lý tòa. Khách chưa đăng nhập có đường vào cổng người thuê. Nhân viên có liên kết giữa trợ lý và hộp thư thật.
- Thay đổi chính ở `AppChatLayout.tsx`, `chat-host.ts`, `routes.tsx`, `ChatWidget.tsx`, `chat-page.css`, `chat-widget.css`, `StaffChatInboxPage.tsx`, CSS hộp thư, hai từ điển VI/EN và đặc tả CHAT-09. Test cập nhật ở `tests/p6`, bộ mô phỏng DOM và các fixture định tuyến.
- Đã kiểm tra bằng trình duyệt ở localhost: từ chatbox nổi gõ bản nháp rồi bấm Phóng to, URL sang trang mới và bản nháp giữ nguyên. Tìm “quan ly” lọc được kênh quản lý. Ca tích hợp người thuê kiểm tra bản nháp đã sửa sau handoff còn nguyên khi mở rộng, backend chỉ nhận một lần mở từ trợ lý.
- Nhóm frontend chat và route đạt 63/63. Frontend lint và build đạt. Lượt này chưa gửi tin qua hai tài khoản thật. Nội dung dùng hai kênh thực có trong hệ thống; phòng, giờ phản hồi và các phòng ban minh họa trong ảnh mẫu không được đưa vào bằng dữ liệu giả.
- Kiểm tra tay: vào `/tro-chuyen` bằng tài khoản người thuê, chọn từng kênh, sau đó từ một trang khác mở chatbox, gõ tin nháp và thử Phóng to / Thu nhỏ. Commit đề xuất `feat(chat): open conversations in a full-page workspace (FE-CHAT-55, CHAT-09/50/58)`.
- FE-CHAT-55 / CHAT-09 (03/12/2026) — Reused the ROOMS favicon in ChatWidget.tsx and chat-widget.css for the launcher and assistant avatars. Chat tests passed 58/58 and frontend lint passed. Both expanded assistant avatars loaded at 22 px in the browser.
- FE-CHAT-55 / CHAT-09 follow-up: Restored chat-assistant.png on the floating widget and used it for both expanded assistant avatars in ChatWidget.tsx and chat-page.css. Verified in the local browser that both loaded at about 32 px.
- CHAT-09 / FE-CHAT-55: Styled the floating header in chat-widget.css and ChatWidget.tsx with the ROOMS green, original assistant avatar and visible conversation title. Browser check on /timphong confirmed the dark green header and white title and controls. Widget and manager-chat tests passed 47/47.

- FE-CHAT-55 / CHAT-50: anonymous visitors see the configured hotline in the floating widget and expanded page; missing phone falls back to the contact section. Added a regression test on both surfaces. Widget 34/34, frontend lint passed.
- BE-CHAT-50 / CHAT-51 schema checkpoint: prepared 20261203000000_boss_chat, the nullable building and optional archive timestamp, two partial unique indexes and checker scenarios. Approved continuity: on renting, the same Boss conversation and its retained messages/photos become available to the responsible building manager. Runtime routing, authorization and the two-account walkthrough are pending. Prisma compiled model to PostgreSQL DDL. The embedded DB checker lacks @electric-sql/pglite locally. No project DB migration applied.
- CHAT-50/56 Render build fix: reproduced 12 TypeScript errors on c648780 after regenerating the default Prisma client. Updated manager-chat.visibility.ts, manager-chat.service.ts and chat-purge.job.ts to handle nullable building IDs. Added a chat-purge.job.spec.ts regression for a private conversation before and after retention. Local backend build passed, 45/45 targeted tests passed, lint reported 0 errors and 4 warnings in unrelated test files. Live Render logs and deployment status were not verified.
- CHAT-52: manager-chat.service.ts now selects only the conversation ID on the last-exchange update. The HTTP fixture in manager-chat.http.spec.ts models a pre-Boss schema without archived_at. Before the fix a valid send returned 500, after the fix the send returned 201 and 45/45 targeted backend tests passed. Backend build passed, lint 0 errors and 4 existing warnings. Production cause and deployment remain unverified.
- FE-CHAT-55 / CHAT-61: Updated StaffChatInboxPage.tsx and staff-chat.css so managers and Boss share the tenant-style split panel, scrollable history and bottom composer. Staff and manager chat tests passed 25/25. Frontend lint and production build passed. Browser preview unavailable for visual confirmation.

## 03/12/2026: BE-CHAT-60 / FE-CHAT-56, any account can message the manager (CP-3 of plans/CHAT-50-boss)

- Owner decisions: before renting only Boss receives the messages. The thread moves to the building manager on a HOLD (A-36). After the tenancy ends the tenant no longer sees the old building thread, and staff keep it read-only. Recorded in `docs/spec/21-chatbot.md`.
- Backend: `manager-chat.visibility.ts` now chooses the writable thread and the threads staff may still read, and `syncTenantChat` performs the handoff under the tenant lock. `manager-chat.service.ts` uses it for open, send, read and photo signature. The tenant routes accept GUEST. In the gateway and service only BOSS/MANAGER count as staff. Notices and mail handle a Boss thread. The purge deletes every thread outside the visible set. `contracts.service.ts` runs the handoff after a contract is created, and move-in or settlement run it through the existing hook.
- Frontend: `AppChatLayout`/`ChatWidget` give GUEST accounts the manager channel. Buildings are nullable in `manager-chat.ts`, and the staff inbox labels Boss threads.
- Database: the owner approved applying `20261203000000_boss_chat` to the Supabase DB that Render also uses. `prisma migrate deploy` applied it. The DB checker did not run: `@electric-sql/pglite` is missing locally.
- Checks: backend chatbot/jobs/contracts/billing 900/901. The one failure, the contract rollback test, also fails on HEAD. Backend lint 0 errors / 4 existing warnings, `tsc -p tsconfig.build.json` passes. Frontend chat/staff/guard tests pass 95/95 and 12/12, lint and build pass.
- The owner committed BE-CHAT-60 / FE-CHAT-56 and reported that the manual walk passed (03/12/2026).

- 09/12/2026 · CHAT-61: widened the staff conversation pane and added building-aware All, Unread, Read and Prospective customer filters. The staff shell and narrow-screen thread navigation are shared with the existing inbox.
- CHAT-61: added accent-insensitive name search above the building filter, across all authorized inbox pages.

2026-12-13 | CHAT-52/56 · CP-5 schema checkpoint | Owner approved editing the Prisma schema and creating migration 20261213000000_manager_chat_replies. No migration was applied to a project database. The nullable reply_to_message_id and composite foreign key only reference a source from the same conversation. A CHECK rejects self-replies. Conversation purge still removes the entire thread. Prisma validate passed. The offline schema-to-schema diff matched the column, indexes and foreign key in the migration file. The embedded schema checker passed 251/251, including four new scenarios.

Independent review: DUYỆT. No blocking findings and no additional recommendations for the schema step. Reviewed the Prisma model, migration, constraints.sql, checker cases, the existing conversation deletion path and CHAT-52/56. The optional column keeps earlier messages readable; the composite FK rejects cross-conversation references; the existing conversation cascade and the new purge test cover deleting the source and reply together. Review was static and used no database connection.
- Backend regression: 4119/4119 across 201 files. Lint: 0 errors and 3 existing pricing test warnings.

### 13/12/2026 · CP-5 API and CP-6 inbox replies (CHAT-52/53/54/55/56)

- Both send routes accept a source message ID. Inside the write transaction, the API checks conversation access and requires the source to belong to that conversation. Send, history and realtime responses use the same quote view, including when the source is outside the requested history page.
- The tenant and staff inboxes share the ↩ action and cancellable preview. Text and photo replies support Vietnamese and English. A failed send keeps the selection for retry.
- Manager chat HTTP tests passed 33/33, including two-way replies, pagination, event payloads, private images, archived threads and cross-conversation rejection.
- Full suites passed: backend 4122/4122, frontend 1427/1427. Both builds passed. Frontend lint passed; backend lint reported three existing pricing warnings and zero errors. The frontend chat suite passed 72/72. Desktop Edge with a mock API verified hover, focus, Enter, sending in both directions and the quote after reload.
- Independent review: DUYỆT. No blocking findings or required changes. The reviewer checked source scoping and the existing composite FK, HTTP and socket payloads, the shared reply action, read-only threads, retry state, translations and UI tests. Review was static.
- Migration `20261213000000_manager_chat_replies` remains pending for the project database. The live two-account walkthrough follows migration deployment.

### 13/12/2026 · Reply deployment

With owner approval, Prisma applied `20261213000000_manager_chat_replies` to the Rooms Supabase database and confirmed all 30 migrations were up to date. Vercel and Render both reported successful deployment of `3be9685`. The public chat page returned 200 and served the manager reply UI. The health endpoint returned 200 both directly on Render and through Vercel. A two-account message exchange on the live site is unverified.

### 14/12/2026 — FE-CHAT-58 (CHAT-09, KIT-05)

- Drag either floating button with a mouse or touch to move the pair. The open panel uses its original anchor. Closing restores the position until the widget unmounts or the page reloads.
- Frontend chat tests passed 73/73. Frontend lint and the production build passed. The browser could not open the local preview. Manual check on `/timphong`: scroll, drag either button, open and close chat, then click the arrow to return to the top.

### 23/12/2026 · Renewal no longer transfers the chat (CHAT-50, BIL-06)

- Bug: a tenant renting in two buildings could be moved to the other building's chat when a renewal switched at 00:05 on its start date. `moved_in_at` is stored as a plain date (07:00 in Hanoi when read as an instant), after `ended_at` of the old contract.
- Fix: `currentChatBuilding` reads a date-only start as 00:00 in Hanoi. No schema or data change; contracts renewed earlier are also resolved correctly.
- The new regression test failed before the fix. Backend 4150/4150 across 203 files, build passed, lint 0 errors and 4 warnings in other files. No e2e run; the project database was not checked for affected tenants.
