# PLAN — "Chat với quản lý" (D-53, CHAT-50..62)

Phase 7 · manager chat. Kế hoạch cho một chuỗi checkpoint; mỗi CP là một session, chủ nhà nghiệm thu và commit.

## 1. Mục tiêu và phạm vi

**Trong phạm vi**

- Hội thoại người–người giữa **tenant (role TENANT, có hợp đồng)** và **quản lý toà nhà của hợp đồng đó**; lưu DB, mở lại xem được (CHAT-50..53).
- Hai cửa vào: nút "Liên hệ trực tiếp với quản lý" trong panel chat của tenant, và handoff từ trợ lý tenant CHAT-30 ("Chuyển cho quản lý") (CHAT-58).
- Realtime bằng socket.io (push), kèm fallback REST khi socket chết (Render Free ngủ) (CHAT-54).
- Ảnh riêng tư qua luồng Cloudinary `authenticated` đã có trong `files` module; xoá cùng hội thoại (CHAT-55).
- Tự xoá khi chuyển toà theo CHAT-50 hoặc sau 90 ngày kể từ lần trao đổi người-người cuối; dòng chữ cảnh báo trong panel (CHAT-56, CHAT-62).
- Thông báo in-app mỗi tin nhắn; email chỉ lần liên hệ đầu (và đầu "phiên" sau — xem Q1) (CHAT-57).
- Màn hình: panel tenant trong bubble hiện có (link từ `/thue`), trang hộp thư nhân viên `/ql/tin-nhan` (CHAT-61).
- Sửa spec `docs/spec/21-chatbot.md` (mục mới "Chat với quản lý", D-53, CHAT-50..62) + `00-overview.md` (D-53) + `02-database.md` (2 bảng mới, ngoại lệ hard-delete) — việc của CP-1, main session làm.

**Ngoài phạm vi**

- Bot chat vẫn **không lưu** gì (CHAT-07/26/36 không đổi).
- Guest/khách lạ không có chat người–người (chỉ bot) (CHAT-50).
- Không có typing indicator, không reactions, không sửa/xoá tin nhắn, không gửi file ngoài ảnh, không push notification trình duyệt.
- Không chat nhóm, không chat manager↔manager, không chat Boss↔manager.

## 2. Kiến trúc

```mermaid
flowchart LR
  subgraph FE
    W[ChatWidget (bubble)\n+ chế độ "Quản lý"] -->|REST| A
    S[/ql/tin-nhan\nStaffChatInboxPage/] -->|REST| A
    W <-->|socket.io /chat| G
    S <-->|socket.io /chat| G
  end
  subgraph BE
    A[tenant-manager-chat.controller\nstaff-manager-chat.controller] --> SVC[manager-chat.service]
    G[manager-chat.gateway\n(push + join)] --> SVC
    SVC --> DB[(chat_conversations\nchat_messages)]
    SVC --> N[notify.ts → notifications]
    SVC --> M[MailerService\n(lần đầu)]
    SVC --> F[files.service\nauthenticated upload/sign/destroy]
    J[chat-purge.job\n@Cron 03:30 + catch-up] --> DB
    J --> F
  end
```

Nguyên tắc tiết kiệm code: **gửi tin đi bằng REST, socket chỉ để đẩy về**. Gateway không có logic nghiệp vụ — chỉ xác thực JWT, join room `conv:<id>`, và `emit` sau khi service commit. Nhờ vậy mọi kiểm tra quyền chỉ viết một lần trong `manager-chat.service.ts`, và khi socket chết app vẫn chạy đủ (poll/refetch).

### Files

| Đường dẫn | Việc |
|---|---|
| `Source/backend/prisma/schema.prisma` | 2 model mới + enum `ChatMessageKind`, thêm giá trị `CHAT_MESSAGE` vào `NotificationKind` |
| `Source/backend/prisma/migrations/<ts>_manager_chat/migration.sql` | bảng, index, enum (viết tay, không `prisma format`) |
| `Source/backend/prisma/constraints.sql` | CHECK: tin nhắn phải có `body` hoặc ảnh; `sender_id` null ⟺ `kind='SYSTEM'` |
| `Source/backend/prisma/check-constraints.mjs` | thêm scenario cho các CHECK trên |
| `Source/backend/src/modules/chatbot/manager-chat.service.ts` | toàn bộ nghiệp vụ: mở hội thoại, gửi, đọc, lịch sử, inbox, quyền |
| `…/manager-chat.visibility.ts` | helper quyền xem (manager tham gia + manager hiện tại của toà + BOSS) |
| `…/tenant-manager-chat.controller.ts` | routes `/me/chat/manager*` |
| `…/staff-manager-chat.controller.ts` | routes `/staff/chat/conversations*` |
| `…/manager-chat.gateway.ts` | namespace `/chat`, JWT handshake, join/leave, emit |
| `…/dto/manager-chat.dto.ts` | DTO vào/ra |
| `…/manager-chat.*.spec.ts` | unit + http specs |
| `Source/backend/src/modules/files/files.service.ts` | thêm `signChatPhoto` + `destroyAuthenticatedAsset` (tái dùng `signParams`, `verifyImageInFolder`) |
| `Source/backend/src/modules/mailer/email-templates.ts` | template "Tenant liên hệ quản lý" |
| `Source/backend/src/jobs/chat-purge.job.ts` (+ spec) | cron xoá 90 ngày + xoá ảnh |
| `Source/backend/src/app.module.ts` | đăng ký job/gateway (cập nhật `prisma.service.spec.ts` cùng lúc — LESSONS) |
| `Source/frontend/src/features/public/ChatWidget.tsx` | thêm chế độ "manager" trong panel + nút handoff |
| `Source/frontend/src/features/public/manager-chat.ts` | API + socket client (tenant & staff dùng chung) |
| `Source/frontend/src/features/public/ManagerChatPanel.tsx` | khung hội thoại (dùng kit, css hiện có) |
| `Source/frontend/src/pages/staff/StaffChatInboxPage.tsx` | `/ql/tin-nhan`: danh sách + thread |
| `Source/frontend/src/app/routes.tsx`, `layouts/StaffLayout` nav | route + mục menu (cập nhật test menu — LESSONS) |
| `Source/frontend/src/shared/i18n/{vi,en}.ts` | chuỗi mới (staff chỉ vi, LOC-01) |

### Bảng DB (CHAT-51)

`chat_conversations`

| cột | kiểu | ghi chú |
|---|---|---|
| `id` | Int PK | DB-01 |
| `building_id` | Int → buildings (RESTRICT) | |
| `tenant_id` | Int → users (RESTRICT) | |
| `last_exchange_at` | Timestamptz NOT NULL | chỉ tin người–người cập nhật (CHAT-56) |
| `tenant_last_read_at`, `staff_last_read_at` | Timestamptz? | badge chưa đọc |
| `created_at`, `updated_at` | Timestamptz | |

`@@unique([tenantId, buildingId])` (Q6), `@@index([buildingId, lastExchangeAt])`, `@@index([lastExchangeAt])`.

`chat_messages`

| cột | kiểu | ghi chú |
|---|---|---|
| `id` | Int PK | |
| `conversation_id` | Int → chat_conversations **ON DELETE CASCADE** | dữ liệu con thuần (DB-03) |
| `kind` | enum `ChatMessageKind` = `TEXT` \| `SYSTEM` | |
| `sender_id` | Int? → users (RESTRICT) | null ⟺ SYSTEM |
| `body` | VarChar(2000)? | |
| `image_asset_id` | VarChar(64)? | Cloudinary `authenticated` (CHAT-55) |
| `created_at` | Timestamptz | |

`@@index([conversationId, id])`.

Schema CP-1 lưu từng phiên theo (tenant, toà) và không có `contract_id`. API chỉ hiển thị một hội thoại hiện tại cho tài khoản. Backend xác định toà và quyền gửi từ trạng thái hợp đồng (CHAT-50, A-36). Việc giữ dữ liệu để thử lại xoá ảnh phải tách khỏi quyền xem hoặc gửi ở hội thoại cũ sau khi chuyển toà.

### HTTP (tất cả `Cache-Control: no-store`, bọc `{ data }`)

**Đã đổi ở CP-2:** `POST /me/chat/manager` nhận `{ source }`. Backend tự xác định toà đang thuê. GET trạng thái trả một hội thoại hoặc `null`. Các route con giữ `:id` để yêu cầu cũ từ tab đang mở không bị áp dụng vào hội thoại mới khi chuyển toà. Routes theo `docs/spec/21-chatbot.md`.

| Route | Vai | Body / Query | Trả về | Lỗi |
|---|---|---|---|---|
| `GET /api/v1/me/chat/manager` | TENANT | — | `{ conversation: ConversationView \| null; manager: { name: string; isBoss: boolean } \| null; canChat: boolean; purgeAt: string \| null }` | `UNAUTHENTICATED`, `FORBIDDEN`, `PASSWORD_CHANGE_REQUIRED` |
| `POST /api/v1/me/chat/manager` | TENANT | `{ source: 'DIRECT' \| 'BOT_HANDOFF' }` | `{ conversation: ConversationView }` (tạo hội thoại idempotent) | `FORBIDDEN` (không có hợp đồng đủ điều kiện), `CONFLICT_STATE` (hội thoại cũ tại toà đang chờ xoá) |
| `GET /api/v1/me/chat/manager/:id/messages` | TENANT | `beforeId?: int`, `limit? ≤ 50` | `{ messages: MessageView[]; hasMore: boolean }` | `NOT_FOUND` |
| `POST /api/v1/me/chat/manager/:id/messages` | TENANT | `{ body?: string(1..2000), image?: ChatPhotoRef }` (CP-2 tin chữ, CP-3 ảnh) | `{ message: MessageView }` | `VALIDATION_FAILED`, `CONFLICT_STATE` (Q7 read-only), `TOO_MANY_REQUESTS` |
| `POST /api/v1/me/chat/manager/:id/read` | TENANT | `{ upToId: int }` | `{ ok: true }` | `NOT_FOUND` |
| `POST /api/v1/me/chat/manager/:id/photo-sign` | TENANT | — | `SignedChatPhotoUpload` (`type:'authenticated'`, folder `chat/<conversationId>`) | `UPLOAD_NOT_CONFIGURED` |
| `GET /api/v1/me/chat/manager/:id/messages/:messageId/image` | TENANT | — | `{ url: string; expiresAt: string }` (≤ 5 phút) | `NOT_FOUND` |
| `GET /api/v1/staff/chat/conversations` | BOSS, MANAGER | `buildingId?`, `unread?`, `page`, `limit` | `Paginated<ConversationListItem>` (dùng `new Paginated(...)`, LESSONS) | `FORBIDDEN` |
| `GET /api/v1/staff/chat/conversations/:id/messages` | BOSS, MANAGER | như trên | như trên | `NOT_FOUND` nếu ngoài tầm thấy |
| `POST /api/v1/staff/chat/conversations/:id/messages` | BOSS, MANAGER | như tenant | như tenant | `NOT_FOUND`, `FORBIDDEN` (Q4 Boss) |
| `POST /api/v1/staff/chat/conversations/:id/read` | BOSS, MANAGER | `{ upToId }` | `{ ok: true }` | |
| `POST /api/v1/staff/chat/conversations/:id/photo-sign` | BOSS, MANAGER | — | Như tenant | `NOT_FOUND`, `UPLOAD_NOT_CONFIGURED` |
| `GET /api/v1/staff/chat/conversations/:id/messages/:mid/image` | BOSS, MANAGER | — | như tenant | |

Kiểu dùng chung (chỉ chữ ký):

```ts
interface ConversationView { id: number; buildingId: number; buildingName: string; roomCode: string | null; lastExchangeAt: string; purgeAt: string; unread: number }
interface MessageView { id: number; kind: 'TEXT' | 'SYSTEM'; mine: boolean; senderName: string | null; body: string | null; hasImage: boolean; createdAt: string }
interface ConversationListItem extends ConversationView { tenantName: string; lastBody: string | null; lastHasImage: boolean; canChat: boolean }
interface ChatPhotoRef { assetId: string; publicId: string; version: number; format: string }
interface SignedChatPhotoUpload extends SignedContractUpload { folderParameter: 'folder' | 'asset_folder'; backup: false; tags: string }
```

Upload ảnh chat gửi tên tham số thư mục theo `folderParameter`, giá trị là `folder`. Gửi nguyên `publicId` dưới tên `public_id`, `tags` và `backup=false` cùng các trường chuẩn của chữ ký. Sau upload, dùng `public_id` thực tế Cloudinary trả về cho `ChatPhotoRef`.

Không thêm error code mới (giữ nguyên test đếm code trong `app.setup.spec.ts`).

### Socket (CHAT-54)

Namespace `/chat`, path mặc định `/socket.io`. Handshake: `auth: { token: <access JWT> }` — xác thực bằng cùng `TokenService` và kiểm tra DB như `JwtAuthGuard` (role, `isActive`, credential version). Tài khoản phải đổi mật khẩu và khách cũng bị từ chối. Khi join và trước khi gửi sự kiện, server kiểm tra lại JWT và quyền CHAT-53. Polling của Socket.IO trả `Cache-Control: no-store`. Origin trình duyệt ở production lấy từ `APP_URL`; môi trường ngoài production hỗ trợ thêm localhost.

| Hướng | Event | Payload |
|---|---|---|
| C→S | `join` | `{ conversationId: number }` → `ack { ok: true }` nếu có quyền; hội thoại ngoài phạm vi → `ack { error: 'NOT_FOUND' }` |
| C→S | `leave` | `{ conversationId: number }` → rời room của hội thoại, `ack { ok: true }` |
| S→C | `message` | `MessageView` + `conversationId` (phát cho room `conv:<id>`) |
| S→C | `read` | `{ conversationId, upToId, by: 'TENANT' \| 'STAFF' }` |
| S→C | `conversation` | `ConversationListItem` cho từng staff có quyền hiện tại (badge inbox), kể cả khi chưa mở hội thoại |

FE: nếu socket không kết nối được trong 5 s hoặc bị ngắt (Render ngủ) → ẩn trạng thái "trực tuyến", bật `refetchInterval` 15 s cho query lịch sử; khi reconnect thì `join` lại và refetch một lần. Khi server từ chối JWT hoặc ngắt do JWT hết hiệu lực, cập nhật token và gọi `connect()` sau khi xác thực lại. Gửi tin **luôn** đi bằng REST, nên socket chết không chặn gửi. CP-5/6 kiểm đường nối qua proxy Vite và kết nối từ frontend production đến backend Render.

### Cron (CHAT-56)

`chat-purge.job.ts`: `@Cron('30 3 * * *', { name: 'chat-purge', timeZone: 'Asia/Ho_Chi_Minh' })` + chạy một lần khi khởi động (catch-up, idempotent). Mỗi lượt xử lý hội thoại `last_exchange_at < now - 90 ngày` và hội thoại cũ còn chờ xoá sau khi chuyển toà. Destroy từng `image_asset_id` trên Cloudinary (`type=authenticated`), rồi `delete` hội thoại (messages cascade). Ảnh destroy lỗi → thử lại ở lượt sau, ghi log không chứa nội dung tin nhắn. Khi hợp đồng làm phát sinh chuyển toà, chặn truy cập hội thoại cũ và bắt đầu xoá; cron xử lý các lần thử lại.

### Phụ thuộc mới (cần chủ nhà đồng ý trước khi cài)

BE: `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io`. FE: `socket.io-client`.

## 3. Quyết định của chủ nhà (02/12/2026: "theo đề xuất")

Câu hỏi Q1..Q12 đã được trả lời; giữ nguyên số để tra cứu.

- **Q1 = a** "Phiên" mới = tenant nhắn khi hội thoại đã im ≥ 7 ngày. Email gửi cho người phụ trách toà (manager, không có thì Boss) khi: bấm "Liên hệ trực tiếp với quản lý" lần đầu (tạo hội thoại), hoặc tin đầu tiên của phiên mới. Không cần cột `email_notified_at`: so `last_exchange_at` cũ với thời điểm gửi.
- **Q2 = b** Tin hệ thống duy nhất: "Đã chuyển từ trợ lý ảo" khi mở qua handoff. Không gia hạn 90 ngày.
- **Q3 = a** Thấy hội thoại: người phụ trách toà hiện tại (manager active, không có thì Boss, SCOPE-04) + mọi manager đã từng gửi tin trong hội thoại + Boss. Suy ra từ `chat_messages.sender_id`, **bỏ cột `manager_id`**.
- **Q4 = a** Boss trả lời được như một người tham gia.
- **Q5 = b** Handoff: câu hỏi cuối của tenant với bot được điền sẵn vào ô soạn; tenant tự sửa và bấm gửi. Bot vẫn không lưu gì.
- **Q6 = a (CP-1)** Lưu theo (tenant, toà): `@@unique([tenantId, buildingId])`. Quyết định về một hội thoại hiện tại của tài khoản nằm ở mục cập nhật CP-2 bên dưới.
- **Q7 = a** Không còn hợp đồng HOLD/ACTIVE ở toà đó → chỉ đọc (`canChat:false`, gửi → `CONFLICT_STATE`).
- **Q8 = a** Xoá cứng hội thoại + tin + ảnh sau 90 ngày; ghi ngoại lệ có chủ đích của G-05 vào `CLAUDE.md`, `00-overview.md` G-05 và `02-database.md`.
- **Q9 = a** 1 ảnh / tin, JPG/PNG/WebP ≤ 5 MB, ≤ 20 ảnh / hội thoại; Cloudinary `authenticated`, chỉ lưu `image_asset_id` (như `signedScanAssetId`, xem bằng `signedContractAssetUrl`).
- **Q10 = a** 60 tin / giờ / tài khoản. Bỏ hạn mức "1 hội thoại / 10 phút" (mở hội thoại đã idempotent).
- **Q11 = a** socket.io (chủ nhà chọn từ đầu). Cài 4 gói chỉ khi chủ nhà đồng ý ở CP-4.
- **Q12 = a** Gộp: 1 thông báo chưa đọc cho mỗi (người nhận, hội thoại); tin mới cập nhật row đó.

`[ASSUMPTION]`: A-36 mở hội thoại cần hợp đồng HOLD/ACTIVE ở toà; A-37 `body` 1..2000 ký tự sau trim; A-38 link thông báo `/thue?chat=<conversationId>` (tenant; nhân viên không có row thông báo, chỉ badge + email) và `/ql/tin-nhan?c=<id>` (staff); A-39 panel tenant hiện tên người phụ trách (Boss hiện "Quản lý toà nhà"), không hiện SĐT; A-40 "đã đọc" phía nhân viên dùng chung một mốc `staff_last_read_at` cho hội thoại.

### Cập nhật của chủ nhà trong CP-2

- Chat tính theo tài khoản, backend định tuyến đến toà đang thuê và UI hiển thị một hội thoại. Chuyển phòng hoặc gia hạn cùng toà giữ lịch sử.
- Giữ chỗ ở toà B vẫn chat theo toà A. Khi B đã ACTIVE, chat vẫn theo A cho tới khi hợp đồng đang thuê ở A kết thúc. Khi đã kết thúc A và B đang ACTIVE, chuyển sang B và xoá hội thoại A cùng tin, ảnh. Trong khoảng chờ B ACTIVE sau khi A kết thúc, lịch sử A ở chế độ chỉ đọc theo Q7 và hạn 90 ngày.
- Chủ nhà chốt bốn điểm CP-2: nếu người thuê lần đầu có nhiều HOLD, lấy toà có ngày nhận phòng sớm nhất; mở lại giữ mốc 90 ngày; thêm một tin SYSTEM mỗi lần handoff; bỏ `clientMsgId` khỏi payload.

## 4. Checkpoints

### CP-1 — Spec D-53 + schema + migration

Task: `SPEC-CHAT-50`, `BE-CHAT-50`. Files: `docs/spec/21-chatbot.md`, `docs/spec/00-overview.md`, `docs/spec/02-database.md`, `schema.prisma`, migration mới, `constraints.sql`, `check-constraints.mjs`, `docs/phase-7-manager-chat/PROGRESS.md`. Cần Q6, Q8 (và xin phép cài dependency, chưa cài ở CP này).

**Done when**: `npx prisma validate` OK; `npx prisma migrate diff --from-schema-datamodel <old> --to-schema-datamodel <new>` khớp migration viết tay; `node prisma/check-constraints.mjs . prisma` xanh với số scenario mới (báo đúng số thật).

**Kịch bản test (DB checker)**

- CHAT-51 happy: tạo hội thoại + tin TEXT có `sender_id` → chèn được.
- CHAT-51 biên: tin không có `body` lẫn ảnh → CHECK từ chối.
- CHAT-51 biên: `kind='SYSTEM'` kèm `sender_id` → từ chối; `kind='TEXT'` không có `sender_id` → từ chối.
- CHAT-51 unique: hội thoại thứ hai cùng `(tenant_id, building_id)` → vi phạm unique (nếu Q6=a).
- CHAT-56 cascade: `DELETE` hội thoại → messages biến mất, `buildings`/`users` còn nguyên.
- `notifications.kind='CHAT_MESSAGE'` chèn được (enum đã thêm).

### CP-2 — BE phía tenant (REST)

Task `BE-CHAT-51..53`. Files: `manager-chat.service.ts`, `tenant-manager-chat.controller.ts`, `dto/manager-chat.dto.ts`, `chatbot.module.ts`, `app.module.ts` + `prisma.service.spec.ts`, specs. Cần Q7, Q10.

**Done when**: `npm run test -- manager-chat` xanh; `npm run lint`; `npx tsc --noEmit -p tsconfig.build.json`.

**Kịch bản test**

- CHAT-50 happy: tenant có hợp đồng ACTIVE `POST /me/chat/manager` → tạo 1 hội thoại, gọi lại → cùng `id` (idempotent).
- CHAT-50 quyền: GUEST/MANAGER/BOSS → `FORBIDDEN`; không token → `UNAUTHENTICATED`; `mustChangePassword` → `PASSWORD_CHANGE_REQUIRED`.
- CHAT-50 trạng thái: tenant chỉ có hợp đồng ENDED → theo Q7 (read-only: `GET` 200 + `canChat:false`, `POST messages` → `CONFLICT_STATE`).
- CHAT-50 chuyển toà: A ACTIVE + B HOLD giữ chat A; A ACTIVE + B ACTIVE vẫn giữ chat A; A ENDED + B HOLD giữ A ở chế độ chỉ đọc. A ENDED + B ACTIVE hiển thị chat B, ID cũ ở A trả `NOT_FOUND`. Gia hạn và chuyển phòng trong A giữ cùng hội thoại.
- CHAT-52 validate: `body` rỗng/chỉ khoảng trắng, 2001 ký tự, chứa NUL, thiếu cả ảnh → `VALIDATION_FAILED` kèm `fields`.
- CHAT-52 phân trang: 60 tin, `limit=50` → 50 tin mới nhất + `hasMore:true`; `beforeId` lấy trang trước.
- CHAT-53 SCOPE-03: tenant A đọc `conversationId` của tenant B → `NOT_FOUND` (không bao giờ 403).
- CHAT-56: mỗi tin TEXT của tenant đẩy `last_exchange_at` = now, `purgeAt` = +90 ngày theo `Asia/Ho_Chi_Minh`; tin `SYSTEM` **không** đổi `last_exchange_at` (test ngày 80 → purgeAt mới).
- CHAT-59 (Q10): vượt hạn mức → `TOO_MANY_REQUESTS`; hai request song song không vượt hạn mức (LESSONS: đếm-rồi-ghi phải an toàn song song).
- `Cache-Control: no-store` trên mọi route mới.

### CP-3 — BE phía nhân viên + thông báo + ảnh

Task `BE-CHAT-54..57`. Files: `staff-manager-chat.controller.ts`, `manager-chat.visibility.ts`, `manager-chat.service.ts`, `files.service.ts` (`signChatPhoto`, `destroyAuthenticatedAsset`), `email-templates.ts`, specs. Cần Q1..Q4, Q9, Q12.

**Done when**: `npm run test -- manager-chat files mailer` xanh; lint + `tsc --noEmit`.

**Kịch bản test**

- CHAT-53 happy: manager của toà thấy hội thoại trong inbox, trả lời được; manager đã gửi tin vẫn thấy hội thoại sau khi rời toà (Q3).
- CHAT-53 scope: manager toà khác → `NOT_FOUND`; BOSS thấy mọi hội thoại; theo Q3, manager mới của toà (hoặc không) thấy lịch sử; theo Q4 Boss trả lời được / chỉ đọc.
- CHAT-53: toà không có manager active → Boss là người phụ trách (SCOPE-04, dùng `responsibleStaffIds`).
- CHAT-57 in-app: tin của staff → 1 `notifications` row cho tenant (`kind=CHAT_MESSAGE`, link theo A-38, gộp theo Q12); tin của tenant cập nhật badge hộp thư staff theo CHAT-57. Thông báo staff về chat dùng email và badge theo A-38.
- CHAT-57 email: lần mở hội thoại đầu → gửi 1 email; gửi lại trong 7 ngày → **không** gửi; tin tenant sau ≥ 7 ngày im → gửi (Q1); MailerService lỗi không làm fail request (chỉ log, không log nội dung tin nhắn).
- CHAT-55 ảnh: `photo-sign` trả `type:'authenticated'`, folder `chat/<conversationId>`, signature cố định folder/format/public_id; `publicId` ngoài folder → `VALIDATION_FAILED`; `GET …/image` trả URL hết hạn ≤ 5 phút; tenant khác xin URL → `NOT_FOUND`; không có `CLOUDINARY_URL` → `UPLOAD_NOT_CONFIGURED`.
- CHAT-23-kiểu: không log nội dung tin nhắn, không gửi nội dung ra ngoài BE (test quét logger).

### CP-4 — Gateway socket.io

Task `BE-CHAT-58`. Files: `manager-chat.gateway.ts` (+ spec), `app.module.ts`, `package.json` (cài sau khi chủ nhà đồng ý). Cần Q11.

**Done when**: `npm run test -- manager-chat.gateway` xanh; app khởi động được khi `NODE_ENV=test` không mở cổng thật; lint + `tsc --noEmit`.

**Kịch bản test**

- CHAT-54 happy: handshake token hợp lệ → connect; `join` hội thoại của mình → ack OK; service gửi tin → client nhận `message` đúng payload `MessageView`.
- CHAT-54 quyền: không token / token sai / user `isActive=false` / credential version cũ → disconnect ngay, không join được room nào.
- CHAT-54 quyền: `join` hội thoại của tenant khác → ack `NOT_FOUND`, không vào room (assert không gọi `emit` tới socket đó).
- CHAT-54: emit chỉ xảy ra **sau** commit (test: transaction rollback → không emit).
- CHAT-54 reconnect: ngắt rồi nối lại → join lại được, không nhân đôi listener.

### CP-5 — FE tenant: panel chat quản lý + handoff

Task `FE-CHAT-50..52`. Files: `manager-chat.ts`, `ManagerChatPanel.tsx`, `ChatWidget.tsx`, `chat-widget.css`, i18n vi/en, link từ trang `/thue`, tests. Cần Q5, Q9.

**Done when**: `npm run test:components` xanh (chạy lại file lỗi riêng trước khi kết luận — LESSONS); `npm run lint`; `npm run build` chạy riêng.

**Kịch bản test**

- CHAT-58 happy: tenant mở bubble → có nút "Liên hệ trực tiếp với quản lý"; bấm → panel chuyển sang chế độ quản lý, gọi `POST /me/chat/manager` một lần, hiện lịch sử.
- CHAT-58 handoff: trả lời bot có gợi ý "Chuyển cho quản lý" → bấm mở đúng panel đó; câu hỏi cuối của tenant được điền sẵn vào ô soạn, chưa gửi; nội dung bot **không** bị gửi lên server (Q5=b).
- CHAT-50 FE: user không phải TENANT → không thấy nút nào (chỉ bot).
- CHAT-56 FE: panel hiện đúng câu "Lịch sử tư vấn sẽ tự xóa sau 90 ngày kể từ lần trao đổi cuối."
- CHAT-54 FE: socket không nối được → hiện trạng thái offline nhẹ, query chuyển sang refetch 15 s, gửi tin vẫn thành công qua REST.
- CHAT-52 FE: gửi rỗng bị vô hiệu nút; lỗi API hiện `error.message` (UI-05); 2000 ký tự là `maxLength`.
- KIT: chỉ dùng component trong `src/components/`; tiếng Việt + bản tiếng Anh cho trang tenant (LOC-01); Escape đóng panel, focus trở về nút mở (KIT-05).

### CP-6 — FE nhân viên: `/ql/tin-nhan`

Task `FE-CHAT-53..54`. Files: `StaffChatInboxPage.tsx`, `routes.tsx`, nav StaffLayout, i18n vi, tests (cập nhật mọi assertion danh sách menu/route — LESSONS).

**Done when**: `npm run test:components` xanh; lint; build.

**Kịch bản test**

- CHAT-61 happy: manager mở `/ql/tin-nhan` → danh sách hội thoại (tên tenant, phòng, tin cuối, badge chưa đọc), chọn một hội thoại → thread + gửi được.
- CHAT-61 bộ lọc: `buildingId`, "chỉ chưa đọc"; URL dùng `URLSearchParams`, query khớp DTO (LESSONS về `listPath`).
- CHAT-61 quyền: TENANT/GUEST vào `/ql/tin-nhan` → bị guard chuyển hướng; manager của toà khác không thấy hội thoại đó trong danh sách.
- CHAT-54 FE: nhận `message` qua socket → thread tự thêm tin, badge inbox giảm khi đánh dấu đã đọc.
- Chỉ tiếng Việt (LOC-01), không có bộ chuyển ngôn ngữ trên trang staff.

### CP-7 — Cron xoá 90 ngày + walk thủ công

Task `BE-CHAT-59`, `QA-CHAT-50`. Files: `jobs/chat-purge.job.ts` (+ spec), `app.module.ts`, `docs/phase-7-manager-chat/p7-qa-checklist.md`, `PROGRESS.md`. Cần Q8.

**Done when**: `npm run test -- chat-purge` xanh; `npm run test` toàn backend + `npm run test:components` toàn frontend (báo số thật); checklist QA thủ công của chủ nhà.

**Kịch bản test**

- CHAT-56 happy: hội thoại `last_exchange_at` = 91 ngày trước → bị xoá, messages cascade, Cloudinary destroy được gọi cho từng `image_asset_id` với `type=authenticated`.
- CHAT-50/56 chuyển toà: kết thúc thuê tại A khi B đã ACTIVE làm hội thoại A mất quyền truy cập cho tenant và staff, và xoá cứng các tin, ảnh cùng hội thoại. Nếu xoá ảnh lỗi, lần chạy sau thử lại và quyền đọc chat cũ vẫn đóng.
- CHAT-55/56 kiểm kê cả upload chưa gắn tin bằng tag đã ký `rooms-manager-chat-<id>`, gồm trường hợp hoàn tất upload sau khi hội thoại bị xoá trong thời gian chữ ký còn hiệu lực. Kiểm tay chế độ folder, upload, tải bằng URL ký và thao tác xoá ảnh thử nghiệm trên Cloudinary dev trước khi bật purge thật.
- CHAT-59 chuyển toà: khi xoá tin ở A, bộ đếm của tài khoản vẫn giữ số lượt gửi còn trong cửa sổ một giờ. Hoàn tất phần này trước khi bật xoá cứng do chuyển toà.
- CHAT-56 biên: đúng 90 ngày (giờ Hà Nội, 00:00 và 23:59) → **chưa** xoá; 90 ngày + 1 phút → xoá.
- CHAT-56 biên: tin `SYSTEM` ở ngày 85 không gia hạn; tin tenant ở ngày 80 gia hạn tới ngày 170.
- CHAT-56 idempotent: chạy job hai lần liên tiếp → lần hai không lỗi, không gọi destroy lại.
- CHAT-55 lỗi ảnh: destroy Cloudinary thất bại → hội thoại **không** bị xoá, job không crash, log không chứa nội dung tin nhắn.
- Job đăng ký đúng `@Cron('30 3 * * *', timeZone 'Asia/Ho_Chi_Minh')`, và `ScheduleModule` vẫn tắt khi `NODE_ENV=test`; catch-up khi khởi động chạy đúng một lần.
