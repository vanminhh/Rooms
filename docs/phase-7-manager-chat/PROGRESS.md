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
