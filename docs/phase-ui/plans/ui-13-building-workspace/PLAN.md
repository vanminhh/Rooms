# UI-13 · Nhà & phòng

## Mục tiêu

Áp dụng các màn mẫu cho Tòa nhà, Phòng, Đơn giá và Duyệt giá trong khu nhân viên. Chủ dự án đã chốt bốn trường lưu trong cơ sở dữ liệu và quyền sửa của quản lý phụ trách. Đặc tả liên quan gồm BLD-01/02/03/06/07/08, ROOM-01..07/09..11, SVC-01..04, PRC-01..12, RATE-01..06, SCOPE-02, PUB-04, UI-03..08/13, KIT-05/09/12/15/16 và LOC-01/04.

## Kiến trúc

```mermaid
flowchart TD
  A["Tòa nhà và sơ đồ phòng"] --> B["API tòa và phòng theo quyền"]
  A --> C["Ảnh và thành viên của phòng đã chọn"]
  B --> D["Tòa, phòng và hợp đồng"]
  C --> D
  E["Đơn giá và Duyệt giá"] --> F["API đề xuất và xét duyệt"]
  F --> G["Giá phòng và biểu giá"]
  H["API công khai"] --> I["Các trường được công bố"]
  D --> I
```

| Phần | Tệp chính | Thay đổi |
|---|---|---|
| Schema | `Source/backend/prisma/schema.prisma`, `constraints.sql`, `check-constraints.mjs`, `migrations/<timestamp>_building_room_workspace/migration.sql` | Bốn cột nullable, hai CHECK và các tình huống kiểm tra trên PostgreSQL nhúng. |
| Tòa | `Source/backend/src/modules/buildings/{dto/buildings.dto.ts,building-write.guard.ts,buildings.service.ts,buildings.types.ts}` | Mở rộng create, PATCH, `BuildingView`, `toView` và danh sách trường quản lý được gửi. Ghi bên trong giao dịch và kiểm tra phạm vi hiện có. |
| Phòng và quyền riêng tư | `Source/backend/src/modules/rooms/{dto/rooms.dto.ts,rooms.service.ts,rooms.types.ts}`, `Source/backend/src/common/rooms/public-view.ts` | Ghi và đọc ghi chú ở chi tiết nhân viên. Đối chiếu các hàm `toPublic*` và phép chiếu cho danh sách, chi tiết, phòng nổi bật, phòng đã lưu. |
| Tòa trên web | `Source/frontend/src/pages/staff/{BuildingsPage,BuildingDetailPage}.tsx`, `src/features/buildings/{api.ts,schemas.ts,BuildingForm.tsx,buildings.css}` phía frontend | Danh sách thẻ, modal tạo, biểu mẫu Boss và biểu mẫu quản lý, địa chỉ, người phụ trách, chỉ số và ghi chú. |
| Sơ đồ và chi tiết | `Source/frontend/src/pages/staff/RoomsPage.tsx`, `src/features/rooms/{api.ts,schemas.ts,RoomForm.tsx,RoomGrid.tsx,RoomInspector.tsx,RoomImages.tsx,staff-rooms.css}` phía frontend | Chọn phòng qua ID, bố trí theo tầng, chọn ảnh, sửa trong ngăn bên phải. Tái sử dụng `RoomPriceDialog` và `StaffOccupants`. |
| Đơn giá và duyệt | `Source/frontend/src/pages/staff/{PricesPage,ApprovalsPage}.tsx`, `src/features/pricing/{RatePlanList.tsx,RatePlanForm.tsx,ApprovalCard.tsx,PriceComparison.tsx,api.ts,pricing.css}` phía frontend | Danh sách đơn giá gọn, chỉnh/đề xuất đơn giá qua cùng luồng nghiệp vụ, tab trạng thái, đối chiếu và xác nhận. |
| Kit, đặc tả và kiểm tra | `Source/frontend/src/components/{EditDialog.tsx,rooms.css,README.md}`, `src/shared/i18n/staff.ts` phía frontend, `docs/spec/{02-database,11-buildings-rooms,12-pricing,30-frontend,31-ui-kit}.md`, `docs/phase-ui/{feature_ui-mockup,PROGRESS}.md` | Kiểu ngăn bên ở `EditDialog`, bản dịch, quyền mới, ví dụ kit, tiến độ và kiểm thử liên quan. |

### Dữ liệu và API

| Trường API | Cột PostgreSQL | Quy tắc |
|---|---|---|
| `floorCount` | `buildings.floor_count INTEGER NULL` | Tùy chọn, số nguyên từ 1 đến giới hạn của `INTEGER` (2.147.483.647). |
| `plannedRoomCount` | `buildings.planned_room_count INTEGER NULL` | Tùy chọn, số nguyên từ 0 đến giới hạn của `INTEGER`. Giá trị 0 là thông tin đã nhập. Người dùng vẫn có thể tạo phòng vượt số dự kiến hoặc ở tầng cao hơn số tầng khai báo. |
| `internalNote` trên tòa | `buildings.internal_note TEXT NULL` | Nội dung tự nhập dành cho nhân viên phụ trách. `description` tiếp tục giữ mô tả công khai. |
| `internalNote` trên phòng | `rooms.internal_note TEXT NULL` | Cùng quy tắc như tòa. `RoomView` mang trường này, `RoomGridItem` loại trường này khỏi kiểu kế thừa. |

Chỉ thêm cột. Dữ liệu cũ nhận `NULL`, kể cả khi tòa đã có phòng hoặc có mô tả. PATCH giữ giá trị nếu khóa vắng mặt và cho xóa bằng `null`. Ở biểu mẫu, ô số trống chuyển thành `null` và phân biệt với `0`. Giữ cách xử lý khoảng trắng của mô tả ở biểu mẫu cho ghi chú. Không có giới hạn ký tự nghiệp vụ mới. Hai CHECK của tòa xác nhận `floor_count >= 1` và `planned_room_count >= 0` khi có giá trị. Giữ các chỉ mục, CHECK và trigger trước đó, cập nhật đồng thời SQL migration và `constraints.sql`.

| Giao diện dưới `/api/v1` | Hợp đồng |
|---|---|
| `GET /buildings?buildingId=&includeInactive=&page=&limit=`, `POST /buildings`, `PATCH /buildings/:id` | Giữ response hiện có và thêm ba trường của tòa vào `BuildingView`. Trang chi tiết đọc qua list với `buildingId` và `limit=1`. Boss tạo và chỉnh đủ trường. Quản lý chỉ PATCH tòa được giao và đang hoạt động, với `amenities`, `legacyAmenities: []`, `description` và ba trường mới. Giữ cả guard trước DTO và kiểm tra trong service. |
| `GET /rooms?buildingId=&includeInactive=&sort=-floor&page=&limit=`, `GET /rooms/:id`, `POST /rooms`, `PATCH /rooms/:id` | Grid giữ `status`, `occupancy`, `pendingProposal`, `imageCount`. Chi tiết, POST và PATCH trả `RoomView` có ghi chú. Mọi thay đổi đi qua kiểm tra phạm vi. Giá thuê qua `room-prices`. Các ảnh, số lịch chưa xử lý, điều kiện bảo trì/khóa và giới hạn người ở tiếp tục dùng luồng hiện có. |
| `GET /services?buildingId=`, `GET /rate-plans?buildingId=&kind=&status=&page=`, `POST /rate-plans` | Gửi `buildingId`, `kind`, `serviceId` cho dịch vụ, `effectiveFrom`, `tiers` và `reason` tùy chọn. Boss chỉnh qua một đề xuất được tự duyệt, quản lý gửi đề xuất chờ duyệt. Danh mục dịch vụ dùng `POST /services` và `PATCH /services/:id` với quyền Boss. |
| `GET /room-prices` và `GET /rate-plans` | Cả hai hỗ trợ `buildingId`, `status`, `page`, `limit`, `sort`. Ghép theo thể loại thực thể và ID. Dùng `meta.total` của từng nguồn, cho phép đi tới kết quả sau trang đầu. |
| `POST /{room-prices,rate-plans}/:id/{approve,reject}` | Chỉ Boss. Duyệt gửi quyết định và từ chối gửi `reviewNote` có nội dung. Tái sử dụng `Idempotency-Key` của cùng quyết định khi thử lại. BE trả phần trăm, các bậc, lý do, ngày hiệu lực và trạng thái cho giao diện. |

Các đường dẫn nhân viên cần phiên hợp lệ. Giữ `400 VALIDATION_FAILED` với tên trường nhập sai, `403 FORBIDDEN` khi sai vai trò/quyền sửa trường, `403 OUT_OF_SCOPE` khi ra ngoài tòa được giao, và mã 404 của từng đường dẫn hiện có. Giữ `409 CONFLICT_STATE` cho xung đột trạng thái và `409 PRICE_PROPOSAL_EXPIRED` khi duyệt đề xuất quá hạn. Trước khi trả dữ liệu ra các API công khai hoặc cung cấp cho trợ lý công khai, chỉ dùng các thuộc tính của `toPublicRoomListItem`, `toPublicBuildingSummary`, `toPublicRoomDetail`, `toPublicBuildingDetail`.

### Hành vi giao diện

- Thẻ tòa vào `/ql/toa-nha/:id` bằng liên kết thật. Dùng địa chỉ, quản lý và ảnh mặt tiền đã có trong `buildingExterior(code)` khi bố cục có ảnh tòa. Tòa khác có trạng thái thiếu ảnh. Dùng số thực tế từ dữ liệu nhân viên theo toàn bộ tòa cho chỉ số. Nếu hiện tỉ lệ thuê, có thể dùng báo cáo `GET /reports/occupancy?buildingId=…` có `occupied`, `rooms`, `percent`; tỷ lệ lấp đầy dùng số phòng đang hoạt động. Giữ nhãn riêng cho số phòng dự kiến. Cho Boss mở `EditDialog` để tạo, giữ trường bắt buộc và báo lỗi trong form. Chi tiết tiếp tục có điều khiển khóa, gán quản lý và danh mục dịch vụ đúng quyền.
- `RoomGrid({selection, buildings, includeInactive})` hiển thị tầng cao trước qua `sort=-floor`, nhóm theo tòa khi xem nhiều tòa. Làm mới trang và lựa chọn khi đổi phạm vi, giữ phân trang và bộ lọc phòng khóa. Khi chưa chọn phòng có thể hiển thị tóm tắt tòa được chọn. Chỉ số cả tòa phải lấy đủ dữ liệu trong phạm vi, kể cả khi lưới đang ở trang khác. Các nhóm tầng dùng số tầng thực của phòng, tránh sinh một phần tử giao diện cho mỗi đơn vị khai báo khi số tầng rất lớn. Giữ tên, điện thoại và số người trên các ô có HOLD/ACTIVE theo ROOM-11.
- `RoomInspector({room, buildingLabel})` đọc `getRoom(room.id)` khi mở chi tiết. Ảnh xem trước lấy `images[].url` theo `sortOrder`. Khi trống hoặc lỗi có trạng thái riêng. Giữ `RoomImages`, luồng ký/đính ảnh, sắp xếp, xóa, tối đa 10 ảnh JPG/PNG/WebP, 5 MB mỗi ảnh. Giữ thao tác thành viên, đề xuất giá và nút khóa/bảo trì. Trước khi xác nhận ngừng sử dụng vẫn đọc mới `pendingViewingCount`. Mở lại cùng phòng sau khi đổi tòa phải kiểm đúng ID và quyền.
- Bổ sung tùy chọn hiển thị bên phải cho `EditDialog({title,onClose,children,…})`; màn sửa mở đúng bản ghi, modal tạo tòa vẫn ở giữa. Giữ tính chất modal native, focus, Escape, nút Hủy, báo lỗi tại trường, bảo vệ lúc đang lưu và quay về đúng chi tiết sau khi thành công. Trên 360 px, form cuộn theo chiều dọc.
- `/ql/don-gia` cần một tòa cụ thể. Một dòng cho điện, nước và từng dịch vụ của tòa với đơn vị đúng, giá hiện hành và ngày hiệu lực. Mở các bậc điện, giá sắp áp dụng và lịch sử từ từng dòng. Nút chỉnh/đề xuất mở `RatePlanForm` và nạp bậc đang áp dụng. Dịch vụ khóa giữ lịch sử. Dữ liệu vượt trang đầu vẫn phải xác định được bản ghi đang có hiệu lực. Dùng định dạng tiền chung và đơn vị nước của đúng tòa.
- `/ql/duyet-gia` chỉ dành cho Boss. Ba tab lần lượt lọc `PENDING` (Chờ duyệt), `APPROVED` (Đã duyệt), `REJECTED` (Từ chối). Với `PENDING`, giữ nhóm quá hạn riêng và chỉ cho từ chối khi hết hạn. Với hai tab quyết định xong, chỉ đọc, hiển thị ghi chú từ chối khi có. `SUPERSEDED` tiếp tục nằm trong lịch sử tương ứng. `ApprovalCard({item,onDone})` chỉ có nút quyết định khi `row.status === 'PENDING'`. `PriceComparison({comparison,kind})` dùng dữ liệu BE để so sánh giá đơn, hoặc bậc điện. Không có giá trước thì hiển thị “Giá mới”; mẫu số bằng 0 không có phần trăm. Đổi số bậc thì hiện hai bảng. Xác nhận duyệt hiển thị số tiền hoặc bậc và cảnh báo thay thế giá đã duyệt trong tương lai. Sau thao tác, cập nhật các danh sách và lưới theo phạm vi.

## Quyết định và câu hỏi

Chủ dự án đã xác nhận trường, quyền, giá trị tối thiểu và ba tab. Không có câu hỏi nghiệp vụ mới chặn triển khai. Q-02 về bảng giá điện thật không liên quan đến thay đổi này, mọi mức giá hiển thị lấy từ dữ liệu hiện có. [ASSUMPTION] Hai số dùng giới hạn kỹ thuật `INTEGER` của PostgreSQL như các trường số nguyên khác của phòng. Việc áp migration lên cơ sở dữ liệu đang chạy là một thao tác riêng cần chủ dự án cho phép.

## Checkpoints

| Mốc | Phạm vi và kiểm chứng |
|---|---|
| CP-1 · Schema và hợp đồng | UI-13, BLD-02, ROOM-01, DB-07. Ghi quyết định vào đặc tả và các tệp Prisma ở bảng trên. Chạy `node prisma/check-constraints.mjs . prisma` trong `Source/backend`, tất cả kịch bản phải đạt trong PostgreSQL nhúng. Kiểm tra bản ghi cũ nhận NULL, nhận 1 tầng và 0 phòng dự kiến, từ chối 0 tầng / số phòng âm, cho sửa/xóa riêng từng giá trị. Kiểm tra migration trên dữ liệu có trước bằng môi trường nhúng. |
| CP-2 · API nhân viên và quyền riêng tư | BLD-01/02/06/07, SCOPE-02, ROOM-01/05/11, PUB-04. Mở rộng DTO/service, test tại `buildings`, `rooms` và `common/rooms/public-view.spec.ts`. Kiểm tra tạo/đọc/sửa/xóa nội dung bằng Boss và quản lý đúng tòa, bảo toàn khi PATCH thiếu khóa, từ chối sửa tòa khác, trường Boss và vai trò khách/người thuê. Kiểm tra số nguyên biên, vượt `INTEGER`, số lẻ, boolean, text sai kiểu. Dùng chuỗi riêng biệt cho ghi chú và mô tả để xác nhận dữ liệu nội bộ vắng mặt trong mọi cấp của phản hồi công khai. Chạy `npm run lint`, `npm run build`, `npm run test` trong `Source/backend`. |
| CP-3 · Tòa, phòng và ngăn sửa | UI-13, BLD-03/07/08, ROOM-01..07/09..11, CON-13, LOC-01. Các trang và feature tòa/phòng, `EditDialog`, `staff.ts`. Chạy `node --test tests/p2/cp5-buildings-services.test.mjs tests/p2/cp7-rooms.test.mjs tests/p2/cp8-images.test.mjs` trong `Source/frontend`. Kiểm tra hai tòa trùng mã phòng, chuyển phạm vi, nhiều trang, phòng ảnh rỗng và nhiều ảnh, đủ bốn trạng thái, giá null, thành viên, hộp khóa có số lịch, 409 do HOLD/ACTIVE, nút Hủy/lưu lỗi, 0 phòng dự kiến, ghi chú và mô tả độc lập sau tải lại. Đối chiếu vi/en, desktop và 360 px. |
| CP-4 · Đơn giá, duyệt giá và kiểm tra toàn luồng | UI-13, SVC-02/04, PRC-01..04/07..12, RATE-01..06, UI-04/06. Hai trang giá và feature `pricing`. Chạy `node --test tests/p2/fe10-rate-plans.test.mjs tests/p2/fe11-approvals.test.mjs`, sau đó `npm run lint`, `npm run build`, `npm run test:components` trong `Source/frontend`. Kiểm tra Boss và quản lý, hai chế độ nước, giá chưa có/0, điện thay số bậc, dịch vụ khóa, tương lai/chuyển ngày Hà Nội, đề xuất quá hạn, từ chối thiếu ghi chú, hai lần quyết định xung đột, tải lại từng tab, lịch sử vượt một trang. Đối chiếu bốn màn ở desktop và 360 px với cả hai ngôn ngữ và bàn phím. Ghi kết quả thật ở `docs/phase-ui/PROGRESS.md` và bàn giao chủ dự án kiểm tay. |
