# PLAN · MB-BUILDING-DELETE-ARCHIVE — Xóa và lưu trữ tòa

## Mục tiêu, quyết định của chủ và phạm vi

- Boss được **xóa vĩnh viễn** tòa chưa từng có bất kỳ hợp đồng nào, kể cả đã có lịch xem hay yêu cầu tư vấn. Chủ cho phép xóa các lịch/yêu cầu đó, phòng, ảnh, dịch vụ, giá, thiết lập, công việc riêng, thông báo, chỉ số và hội thoại gắn tòa, cùng ảnh liên quan trên Cloudinary. Giữ nhật ký thao tác và tin nhắn nhóm.
- Ngoại lệ: công việc được tạo từ yêu cầu tư vấn phải **dừng và giữ lịch sử**; nếu đang gắn tòa bị xóa thì tách liên kết tòa, giữ việc và lịch sử hoàn thành. Không hard-delete những việc này. Không tự xóa hồ sơ ngoài phạm vi chủ đã nêu.
- Tòa từng có **bất kỳ hợp đồng nào**, kể cả đã hủy hoặc kết thúc, không được xóa; Boss lưu trữ/khôi phục bằng trạng thái khóa hiện tại. Chỉ lưu trữ khi không có HOLD/ACTIVE; gỡ quản lý khi khóa, Boss gán lại sau khôi phục như BLD-06. Không tự xóa/hủy hợp đồng, cư dân, lịch hẹn hay dữ liệu tiền của tòa được lưu trữ. Báo cáo tình trạng phòng và doanh thu tiếp tục tính cả tòa đã lưu trữ như hiện nay.
- Các quyết định mới là ngoại lệ có chủ duyệt của G-05, ROOM-04 và quy tắc lưu lịch hẹn/giá cũ; ghi rõ vào spec trước code. Không sửa schema, tạo/apply migration, cài dependency, xóa dữ liệu thật hay gọi Cloudinary thật trong khi phát triển/kiểm thử.

## Kiến trúc

```mermaid
flowchart TD
  Boss["Boss: xem tòa"] --> Preview["Kiểm tra + cảnh báo số hồ sơ"]
  Preview -->|"không có hợp đồng"| Delete["Xác nhận xóa vĩnh viễn"]
  Preview -->|"đã có hợp đồng"| Archive["Lưu trữ / khôi phục theo BLD-06"]
  Delete --> DB["Transaction: khóa, kiểm hợp đồng lại, xóa các loại được phép"]
  DB --> Audit["Audit + tombstone băm + quota"]
  DB --> Queue["Danh sách dọn ảnh an toàn, nội bộ"]
  Queue -->|"sau commit, retry"| Cloud["Cloudinary: asset ID bất biến"]
  Archive --> Reports["Báo cáo vẫn gồm tòa đã lưu trữ"]
```

| File/nhóm | Mục đích |
|---|---|
| `docs/spec/{00-overview,01-architecture,11-buildings-rooms,13-viewings,18-requests,20-reports-audit-settings,22-team-chat}.md` | Ghi quyết định chủ, ngoại lệ xóa lịch/việc; giới hạn hành vi replay sau xóa, không đổi quy tắc tiền/báo cáo. |
| `Source/backend/src/modules/buildings/{buildings.controller,buildings.service,buildings.types}.ts`, DTO mới nếu cần | API kiểm tra trước và xóa BOSS-only, transaction/race, kiểm tra hợp đồng toàn lịch sử, audit; tái dùng PATCH khóa/khôi phục BLD-06. |
| `Source/backend/src/modules/viewings/{viewings.service,viewing-reservations}.ts` | Giữ số lượt VIEW-02 của tài khoản/ngày khi xóa các lịch WEB; tiếp tục khóa/kiểm giờ và ownership hiện có. |
| `Source/backend/src/modules/requests/{public-inquiries.service,public-inquiries.dto}.ts`, FE biểu mẫu liên hệ/xem nhanh | Tombstone `submissionKey` băm; ràng buộc immutable building ID với mã để request cũ không chuyển sang tòa mới dùng lại mã. |
| `Source/backend/src/modules/pricing/pricing-idempotency.ts`, callers create building/bulk rooms/room price/rate plan | Không trả thành công giả với kết quả idempotent trỏ tới các bản ghi đã xóa; không xóa khóa rồi chạy lại thao tác cũ. Không thay hành vi API-05 của các route không bị ảnh hưởng. |
| `Source/backend/src/modules/team-chat/{tasks.service,team-proposals.service}.ts`, `Source/frontend/src/features/team/` và trang yêu cầu/lịch | Giữ việc liên quan yêu cầu, hoàn thành, tin nhắn nhóm; thẻ đề xuất hoặc link tới lịch/yêu cầu bị xóa báo không còn dữ liệu, không crash/không tạo việc nhầm. |
| `Source/backend/src/modules/files/files.service.ts`, `Source/backend/src/jobs/chat-purge.job.ts` và cleanup nội bộ | Phân loại ảnh thường/ảnh private, queue/retry sau commit, asset identity và tương tranh; tái dùng `preserveChatSends`, `listChatPhotoAssets`, `chat-photo-recheck:`. |
| `Source/frontend/src/pages/staff/{BuildingsPage,BuildingDetailPage}.tsx`, `Source/frontend/src/features/buildings/{BuildingLockControl,api}.ts[x]` | Chỉ Boss thấy xóa/lưu trữ/khôi phục; xác nhận riêng xóa vĩnh viễn kèm số lượng và hậu quả, giữ UI kit và invalidation. |
| `Source/backend/src/modules/reports/` và FE reports | Kiểm thử hồi quy; hiện `ReportsService.occupancy` và revenue không loại `isActive=false`. Không vô hiệu hóa phòng của tòa lưu trữ vì sẽ làm thay đổi báo cáo. |
| Tests backend/frontend và test PostgreSQL cô lập | Kiểm foreign keys thật, quyền, transaction/race, rollback, replay, quota, Cloudinary giả và báo cáo. Không chạy lệnh phá dữ liệu thật. |

### Hợp đồng đề xuất

- `GET /api/v1/buildings/:id/deletion-preview` — BOSS, no-store: `{ data: { hasContractHistory: boolean, isActive: boolean, counts: { rooms, viewings, publicInquiries, privateTasks, retainedInquiryTasks, announcements, meterReadings, chatConversations, imageAssets } } }`; chỉ số lượng, không tên/SĐT/email/nội dung. Không cam kết quyền xóa dựa vào preview: giao dịch xóa phải kiểm lại. 401/403/404 theo API-04.
- `DELETE /api/v1/buildings/:id` — BOSS, yêu cầu xác nhận trên UI; nếu có bất kỳ contract `buildingId=id` hoặc liên kết chéo cần bảo vệ → `409 CONFLICT_STATE`, giữ nguyên toàn bộ. Nếu không có và thỏa kiểm tra tham chiếu, xóa trong **một transaction**, ghi audit và hàng đợi cleanup trong cùng transaction, trả trạng thái xóa DB thành công và cleanup ảnh `pending`/`complete` theo kết quả thực. FK lỗi, stale preview, deadlock hoặc serialization failure → không xóa dở dang, map lỗi thân thiện; retry an toàn hữu hạn.
- `PATCH /api/v1/buildings/:id { isActive: false | true }` tái dùng cho lưu trữ/khôi phục theo BLD-06: HOLD/ACTIVE → 409; không xóa bất kỳ lịch/tài chính; VIEW-13 vẫn giữ hẹn và Boss nhận trách nhiệm; khôi phục không tự trả lại quản lý. Điều kiện phòng/báo cáo giữ nguyên. Danh sách Boss xem được tòa khóa, manager không thấy; công khai không hiển thị.
- Trong transaction xóa: lấy mapping lock exclusive trước các khóa dữ liệu theo thứ tự thống nhất với VIEW-16, lock building và các room cần thiết theo thứ tự ổn định; kiểm tất cả contract không phân biệt trạng thái **sau khi khóa**. Phối hợp các writer tạo phòng, lịch, inquiry, hợp đồng, ảnh, task, báo giá và settings; rà thứ tự lock ảnh/settings đang dùng (ảnh có thể lấy advisory trước mapping, settings lấy advisory trước ghi FK), tránh đảo thứ tự/deadlock. Khóa FK `RESTRICT` là hàng rào cuối; một writer thắng thì bên còn lại trả conflict/404, không mất dữ liệu vừa tạo. Không tin cậy preview hay kiểm phía FE.
- Tập công việc cần giữ gồm `taskId` của các `PublicInquiry` bị xóa, và các task gắn tòa mà `publicInquiry`/`sourceMessage.payload.inquiryId` cho thấy được tạo từ yêu cầu tư vấn, kể cả inquiry trỏ tòa khác hoặc task hiện không gắn tòa. Khóa task, đặt `isActive=false`; chỉ `buildingId=null` khi chính nó trỏ tòa bị xóa. Giữ `Task`, `TaskCompletion`, `sourceMessage`, lịch sử nhóm; có audit hành động và làm mới dữ liệu giao diện. Các công việc riêng khác được chủ duyệt xóa cùng `task_completions` sau khi kiểm tất cả tham chiếu. Nếu proposal đang chờ gắn yêu cầu bị xóa, confirm phải thất bại an toàn/hiện lý do; không tạo task mồ côi.
- FK khác: xóa theo thứ tự phù hợp `viewings`, `public_inquiries`, `meter_readings`, `announcements` (các `notifications` thuộc thông báo được cascade theo DB), `chat_conversations`/`chat_messages`, `room_prices`, `rate_plans`/`rate_tiers`, `services`, `building_settings`, `room_images`/`rooms`, rồi building. Trước khi xóa, kiểm mọi FK/ràng buộc chéo; nếu bất thường liên quan contract, invoice, payment, bank transaction, settlement, service inquiry hoặc dữ liệu ngoài phép thì **dừng toàn bộ** thay vì xóa/gán `NULL` tùy tiện. Các `Notification.link` và payload `TeamMessage` là text/JSON, không có FK: giữ tin nhóm như chủ dặn, xử lý link đích đã xóa bằng thông báo phù hợp, không tự xóa hoặc gửi tin mới.
- VIEW-02: trước khi xóa, gộp số viewing WEB theo tài khoản/ngày tạo `Asia/Ho_Chi_Minh` còn trong cửa sổ quota hiện hành vào audit/tombstone **không chứa tên, SĐT, email, nội dung**, chỉ định danh băm theo ngày và số đếm cần thiết. Khi book, dưới cùng mapping/account lock cộng số đã xóa với số row còn tồn tại; một booking chỉ được tính một lần, ngày mới reset. Dùng cùng chuẩn thời gian với VIEW-02, kiểm transaction qua nửa đêm và xóa song song; không tiết lộ số lượt hay thông tin của khách khác. Hash tài khoản nhỏ không được gọi là ẩn danh tuyệt đối; phân quyền audit BOSS, cách băm phải ổn định khi xoay key hoặc fail closed.
- CHAT-56: trước cascade hội thoại giữ hạn mức gửi trong giờ qua `preserveChatSends` và lock tài khoản/thứ tự tương thích chat; lưu ID hội thoại/ảnh cần dọn trong queue nội bộ; đưa vào `chat-photo-recheck:` sau thời hạn signed upload để thu cả ảnh gửi muộn. Không đụng ảnh hoặc tin nhắn **nhóm**; chỉ xóa `ChatConversation` gắn tòa mà chủ cho phép.

### Replay, mã tòa và quyền riêng tư

1. `PublicInquiry.submissionKey` hiện là unique nằm trên row sắp xóa. Trong transaction xóa, tạo tombstone trong audit chỉ gồm **hash chuẩn hóa của submissionKey và hash payload cần đối chiếu**, không tên/SĐT/email; khi tiếp nhận khóa lấy cùng mapping/advisory key và kiểm tombstone trước insert. Request cũ trùng khóa phải trả conflict/đã xóa, không ghi inquiry hay tin nhóm lần nữa; payload khác cùng khóa cũng conflict. Giữ dấu lâu đủ để không hồi sinh sau retry dài hạn, không tự xóa nhật ký. Tài khoản không được dò thông tin từ phản hồi; UUID đủ ngẫu nhiên, audit chỉ Boss.
2. Tombstone khóa cũ không xử lý được form đã mở nhưng **chưa từng gửi**. Form public phải gửi immutable `buildingId` cùng `buildingCode`, BE xác thực khớp đúng cùng hàng active; request trỏ ID tòa cũ bị từ chối ngay cả khi mã được tạo lại. Với client cũ chỉ gửi code, cần chính sách fail-closed cho mã đã từng bị xóa, dùng hash mã trong audit để nhận biết và yêu cầu refresh; mã chưa từng bị xóa tiếp tục tương thích. Không được silently route yêu cầu cũ sang tòa mới; không dựa chỉ vào tên/mã.
3. `pricing_idempotency_keys.responseJson` hiện trả 201 cũ trong 24h cho POST tạo tòa, bulk phòng và các POST giá. Không xóa key để retry chạy lại. Thêm kiểm tra tồn tại đúng ID của **mọi** tài nguyên liên quan trước khi replay ở các route chịu ảnh hưởng; đã xóa → `409 CONFLICT_STATE` với thông báo làm mới; payload khác vẫn conflict. Đây là ngoại lệ API-05 cần ghi spec vì tài nguyên đã bị chủ xóa vĩnh viễn. Trường hợp còn tồn tại vẫn replay nguyên kết quả; giữ an toàn cho toàn bộ route tiền và quyền. UI wizard phục hồi phải không báo tòa/phòng đã xóa là tạo thành công; code có thể dùng lại nhưng ID cũ không bao giờ trỏ nhầm sang ID mới.

### Mã tòa được dùng lại nhưng không kế thừa dữ liệu tòa cũ

- `model-catalog.ts` hiện gắn 3D theo code `CG01/DD01/HM01/HD01/TX01`; `api.ts` còn gắn ảnh phòng mẫu theo code; `public-room.ts` ẩn 101/102 theo code của ba tòa. Do đó cho dùng lại mã mà không sửa identity sẽ hiển thị nhầm mô hình/ảnh hoặc ẩn phòng thật của tòa mới.
- Phương án không đổi schema: dùng marker nội bộ trong `building_settings` để phân biệt **danh tính tòa**, không phải một setting do người dùng sửa. Tòa mới luôn có marker `legacyOriginCode: null`; khi tòa cũ chưa marker đổi code, ghi origin code thực trước khi đổi; đổi đi rồi đổi lại chỉ khôi phục model/quy tắc phòng nếu đúng origin. `getBuildingSettingRows` và PATCH/DELETE BLD-09 chỉ trả/nhận ba key cấu hình được phép, không cho client sửa marker. Mọi create/PATCH phải gắn marker trong cùng transaction với thay đổi tòa; không dựa vào `createdAt` hay ID cố định từng môi trường.
- `public-room.ts` dùng quan hệ `building.settings` trong Prisma WHERE để áp dụng loại trừ 101/102 chỉ với tòa gốc tương ứng (chưa marker và code legacy đã có trước rollout, hoặc marker origin khớp), giữ các caller dùng chung helper. Public directory/detail trả **cờ/model key công khai được tính từ marker**, không lộ setting nội bộ. FE dùng cờ đó để chọn 3D, fallback ảnh phòng, network callback `model → building` và quy tắc ẩn phòng mẫu; tòa mới cùng code hiển thị no-3D/ảnh thật, phòng 101/102 đủ điều kiện vẫn hiện. Giữ trạng thái public 404/no-store/permission hiện hữu.
- **Kiểm trước khi code:** source migration `20261212000000_building_settings` chưa thấy CHECK whitelist, nhưng `docs/spec/02-database.md` mô tả DB enforce key. Phải kiểm constraints chain trên PostgreSQL cô lập và khả năng `settings.some/none` + lọc JSON của Prisma; không giả định DB thật không có CHECK. Nếu marker không thể lưu do CHECK, không tự đổi constraint/schema: tìm phương án không schema khả thi hoặc báo chủ ranh giới trước khi triển khai.
- **Giới hạn rollout:** tòa legacy đã bị thay thế/trùng mã **trước** khi có marker không thể xác định đúng nguồn gốc chỉ từ code; không tự suy đoán. Kiểm/đối chiếu danh sách tòa gốc hiện có trước khi bật xóa và fail closed nếu chưa xác minh. Triển khai FE/BE theo thứ tự an toàn với cache/client cũ: thiếu cờ identity phải không gắn model/ảnh sai; sau đó mới cho xóa/tạo lại. Bảo đảm test đổi mã đi/đổi lại và cùng code ở tòa mới.

### Ảnh và ranh giới DB / Cloudinary

- Không gọi `destroy` trước khi DB commit; rollback thì mọi ảnh còn nguyên. Trong transaction tạo queue nội bộ từ `assetId` ảnh tòa/room và ảnh chat private, room/conversation IDs cần kiểm kê, không có tên/SĐT/URL signed; có thể dùng dòng `settings` khóa nội bộ theo mẫu `chat-photo-recheck` **mà API settings whitelist không trả ra**, không thay schema. Worker xử lý sau commit, retry qua restart, cho Boss thấy `pending` nếu Cloudinary lỗi; không công bố xóa hết ảnh khi chưa hoàn thành. Idempotent `not found` là thành công.
- Ảnh tòa dùng khóa `rooms.building.photo` và kiểm **không còn tham chiếu** trước destroy theo immutable `assetId`; sau khi delete commit một tòa khác có thể đã gắn lại ảnh này. Ảnh phòng xác thực đúng folder/id, không xóa bằng `publicId` có thể tái sử dụng. Ảnh chat private dùng `destroyAuthenticatedAsset`, kiểm kê cả upload mồ côi và quét lại sau hạn signed upload. Không quét/xóa toàn bộ thư mục chung `buildings/` hoặc ảnh tòa/phòng/hội thoại khác.
- `MeterReading.photoUrl` chỉ có URL, không có `assetId`, và URL được phép thiếu version. Chỉ xóa nếu xác định an toàn asset thật qua metadata, đúng cloud/folder/version và không còn tham chiếu; version thiếu hoặc danh tính mơ hồ → **không đoán**, giữ cleanup pending để Boss xử lý. Kết quả UI/log nêu số ảnh chưa xử lý, không lộ signed URL/token; không báo hoàn tất sai. Một ảnh đã tải lên nhưng chưa gắn vào bất kỳ record tại folder chung không thể quy chắc cho tòa và không được xóa bừa.

## Câu hỏi bỏ ngỏ

Không còn quyết định nghiệp vụ đang chặn theo các câu trả lời của chủ. Các trường hợp FK lạ/không thuộc danh sách chủ cho phép được từ chối an toàn với thông báo rõ; không tự nới phép xóa. `[ASSUMPTION]` UI dùng xác nhận riêng kèm mã tòa và số lượng; ảnh cleanup lỗi tiếp tục pending/retry thay vì hoàn tác DB đã commit. Cách định danh băm/hiệu lực idempotency sau xóa là quyết định kỹ thuật bảo toàn yêu cầu xóa và phải được ghi spec.

## Checkpoints

### CP-1 · Đặc tả, preview và quyền — BLD-06/07, API-03, G-05

- Files: spec, controller/service preview, FE confirmation, tests. Done when: backend + frontend lint/build, test quyền/preview thực tế đạt.
- Tests: Boss nhận số lượng đúng, manager/tenant/guest không đọc hoặc xóa; contract HOLD/ACTIVE/CANCELLED/ENDED đều làm `hasContractHistory=true`; tòa không contract nhưng có lịch/tư vấn vẫn hợp lệ theo quyết định chủ. Preview cũ không có quyền bảo đảm delete; thông báo rõ không thể khôi phục và ảnh còn pending khi có lỗi.

### CP-2 · Xóa transaction, quota và lịch sử — ROOM-04/12, VIEW-02/13, INQ-01..04, TEAM-07/10/13

- Files: building delete, viewings, inquiries, team task/proposal, audit và tests. Done when: test backend unit/HTTP và PostgreSQL cô lập pass; không dùng DB thật.
- Tests: lần lượt từng loại FK được phép, đúng thứ tự; xóa lịch và yêu cầu cả NEW/CANCELLED; dừng và giữ inquiry task/các completion dù `buildingId` trống/đúng tòa/khác tòa, xóa việc riêng, giữ TeamMessage; hợp đồng bất kỳ trạng thái hoặc FK ngoài phép → rollback không xóa gì. Race delete ↔ tạo hợp đồng/lịch/xem nhanh/task/phòng/giá/settings/ảnh cho kết quả tuần tự, không orphan/500 và không nửa transaction. 3 lịch WEB hôm nay xóa rồi book vẫn bị 429; sang ngày Hà Nội mới được book; MANUAL không tăng quota. Chat giữ quota 1 giờ và không xóa tin nhóm.

### CP-3 · Replay và Cloudinary — API-05, INQ-01/03, FILE-02, CHAT-56

- Files: idempotency, DTO/forms, files/cleanup job, tests. Done when: mô phỏng Cloudinary và PostgreSQL cô lập, BE lint/build/full `npm run test` pass; queue retry và bảo vệ ảnh private kiểm tra thật bằng mocks tại biên provider.
- Tests: retry public inquiry đã xóa, cùng/khác payload, không tạo thông báo mới; form cũ chưa gửi với mã tái dùng không tạo nhầm; form mới ID mới hoạt động, client cũ với mã chưa từng xóa vẫn hoạt động. Replay tạo tòa, bulk phòng và giá sau xóa → conflict, không tái tạo/không success giả; cùng key khi tài nguyên còn → response cũ; payload khác → conflict. Xóa tòa không hợp đồng CG01/DD01/HM01/HD01/TX01 rồi tạo tòa khác cùng code: model/ảnh mẫu cũ không xuất hiện, phòng 101/102 được xét ROOM-05 đúng; tòa gốc đổi code đi/đổi lại giữ đúng identity; 3D network callback chọn đúng ID; cache cũ không hiển thị nhầm. Ảnh tòa bị gắn lại vào tòa khác trước cleanup không bị destroy; ảnh phòng/chat đúng asset ID, ảnh nhóm không động tới; rollback không gọi destroy; Cloudinary lỗi/restart giữ pending rồi retry; ảnh chốt số thiếu version không xóa sai.

### CP-4 · Lưu trữ, khôi phục và báo cáo — BLD-06/07, VIEW-13, RPT-01/02

- Files: staff UI/building API tests/reports regression/spec progress. Done when: frontend `npm run lint`, `npm run build`, `npm run test:components`, backend `npm run lint`, `npm run build`, `npm run test` pass; kiểm UI desktop/360px với API giả/DB cô lập; reviewer độc lập cho thay đổi quyền, dữ liệu lịch sử và tiền trước khi hoàn tất.
- Tests: tòa từng có contract chỉ lưu trữ, HOLD/ACTIVE chặn; ENDED/CANCELLED lưu trữ và khôi phục, giữ phòng, hợp đồng, hóa đơn, giao dịch, lịch hẹn/ảnh/settings; gỡ manager, khôi phục rồi gán lại theo giới hạn 2 tòa. Tòa lưu trữ ẩn khỏi public/manager, Boss vẫn xem; tổng và so sánh tình trạng phòng/doanh thu bao gồm tòa lưu trữ đúng như trước, số liệu tiền không thay đổi; lịch chờ giữ nguyên và Boss xử lý. FE xóa cập nhật selection/cache, không làm mất dữ liệu tòa khác.
