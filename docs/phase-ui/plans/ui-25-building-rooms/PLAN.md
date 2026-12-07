# Danh sách phòng tại trang tòa

## Mục tiêu

Trên `/toa/:id`, khách xem các phòng đang hoạt động theo tầng và mã phòng, kể cả lúc tòa đã kín phòng. Thẻ dùng bố cục ảnh, giá, địa chỉ và diện tích của `/phong`, kèm nhãn tình trạng thực tế. Khách bấm thẻ “Đã thuê” để mở `/phong/:id` xem ảnh và thông tin công khai. Chỉ phòng trống đủ ROOM-05 mới có thể đặt lịch. Hai số “Tổng số phòng” và “Phòng đang trống” được đếm theo đúng nhãn. Yêu cầu liên quan UI-25, BLD-05, PUB-01/02/04, ROOM-05 và VIEW-01.

## Kiến trúc

```mermaid
flowchart TD
  Building["Trang tòa"] --> Inventory["Danh sách phòng của tòa"]
  Inventory --> Status{"Trạng thái phòng?"}
  Status -->|Trống, đủ ROOM-05| Booking["Xem phòng, lưu và đặt lịch"]
  Status -->|Đã thuê| Rented["Xem ảnh và thông tin công khai"]
  Status -->|Trạng thái khác| Card["Xem tình trạng trên thẻ"]
```

| Thành phần | Vai trò |
|---|---|
| `Source/backend/src/modules/buildings/public-buildings.controller.ts`, `public-buildings.service.ts`, `modules/rooms/public-rooms.controller.ts`, `public-rooms.service.ts`, `public.types.ts` | Bổ sung chế độ đọc danh sách phòng cho trang tòa và chế độ xem phòng đã thuê cho trang chi tiết. Giữ `rooms: PublicRoomListItem[]` trong phản hồi thông thường với nghĩa phòng đủ điều kiện ROOM-05. |
| `Source/backend/src/common/rooms/public-room.ts`, `public-view.ts`, `modules/rooms/room-status.ts` | Dùng chung quy tắc phòng đỗ xe và điều kiện phòng trống có thể thuê. Dùng `deriveRoomStatus` cho ACTIVE, HOLD và bảo trì, cùng phép chiếu chỉ gồm các trường công khai. |
| `Source/frontend/src/features/public/api.ts`, `RoomCard.tsx`, `pages/public/PublicBuildingPage.tsx`, `PublicRoomPage.tsx`, `shared/i18n/vi.ts`, `en.ts` | Tải và lưu đệm đúng chế độ của từng trang. Thẻ “Đã thuê” dẫn tới trang chi tiết chỉ xem, với ảnh và các thuộc tính công khai. |
| `Source/backend/src/modules/buildings/public-buildings.detail.http.spec.ts`, `Source/frontend/tests/p2/ui-25-building-detail.test.mjs` | Kiểm chứng danh sách, liên kết, phạm vi dữ liệu công khai và tình trạng đặc biệt. |

**Giao tiếp.** `GET /api/v1/public/buildings/:id?includeInventory=true` trả các trường chi tiết, danh sách phòng trống `rooms` và các phòng có trạng thái khác trong `unavailableRooms`. Nếu tất cả phòng đã thuê, đường dẫn tòa vẫn trả 200 với `rooms: []`. Tham số công khai có DTO xác thực, mã không hợp lệ trả 400, tòa bị khóa hoặc không tồn tại trả 404. Trang `/phong/:id` dùng chế độ đọc chi tiết cho phép xem phòng ACTIVE theo quyết định của chủ dự án. Truy vấn có thể đặt lịch và truy vấn chỉ xem cần các khóa cache riêng, có ngôn ngữ. FE đọc được phản hồi cũ chỉ có `rooms` trong lúc chuyển phiên bản.

**Thẻ phòng.** Kiểu dữ liệu dành cho danh sách tại tòa có các trường hiển thị của `PublicRoomListItem`, `price: number | null` và trạng thái công khai. Giá dùng `rooms.price` đã duyệt. Giá còn trống hiện “Chưa có giá”. Hợp đồng chỉ cung cấp trạng thái để suy ra nhãn tại backend. Không đưa vào JSON tên khách, số điện thoại, tiền thuê trong hợp đồng, ID hợp đồng, mã tài sản riêng tư, ghi chú nội bộ hay dữ liệu đề xuất. Nếu không có ảnh, giữ cách chọn ảnh bìa của trang tìm phòng cho mã phòng hợp lệ, sau đó dùng trạng thái chưa có ảnh của bộ giao diện.

| Điều kiện | Nhãn hoặc cách trình bày | Thao tác |
|---|---|---|
| Đủ ROOM-05 | Trống, giá niêm yết | Mở `/phong/:id`, lưu phòng, đặt lịch qua luồng hiện có |
| Có hợp đồng ACTIVE | Đã thuê | Mở `/phong/:id` xem bộ ảnh, giá niêm yết và thông tin công khai của phòng |
| Có HOLD và chưa có ACTIVE | Đã cọc | Xem thông tin trên thẻ |
| Bảo trì | Bảo trì | Xem thông tin trên thẻ |
| Phòng đang hoạt động chưa đủ giá hoặc đơn giá dịch vụ | Chưa mở cho thuê | Xem thông tin trên thẻ |
| Phòng khóa hoặc mã chính xác 101/102 ở CG01, DD01, HM01 | Bỏ khỏi danh sách và số đếm | — |

**Các trang dùng chung dữ liệu.** `listAreaBuildings`, `HomeBuildingAreas`, `AreaBuildingDialog`, bản đồ khu vực và mô hình xác định phòng trống bằng phòng công khai. `PublicRoomsPage` cũng gọi chi tiết tòa. Các công cụ xem tòa và phòng của chatbot, các thẻ phòng trong lời đáp và mô hình tiếp tục dùng truy vấn mặc định theo ROOM-05. Nút tới danh mục từ trang tòa sử dụng `/phong?buildingId=…`. Trang phòng đã thuê hiển thị trạng thái chỉ xem và không khởi tạo lịch trống, form đặt lịch hoặc lời mời đăng nhập để đặt lịch. Máy chủ kiểm tra lại điều kiện tại `POST /me/viewings`.

## Quyết định của chủ dự án

Chủ dự án đã chốt ngày 07/12/2026 rằng tòa kín phòng vẫn mở được bằng đường dẫn trực tiếp. Phòng đã thuê cũng có trang để khách xem ảnh và thông tin công khai. Quyền đặt lịch áp dụng riêng cho phòng trống đạt ROOM-05.

## CP-1 · Danh sách phòng của tòa và thẻ công khai

Một checkpoint cho UI-25, BLD-05, ROOM-05, PUB-01/02/04 và VIEW-01. Chạy kiểm thử API chi tiết tòa ở thư mục backend, chẳng hạn `npm run test -- src/modules/buildings/public-buildings.detail.http.spec.ts src/common/rooms/public-room.spec.ts`. Chạy `node --test --test-concurrency=1 tests/p2/ui-25-building-detail.test.mjs tests/p2/fe-p2-15-search.test.mjs` trong frontend, cùng lint và build hai ứng dụng.

- **ROOM-05, UI-25.** Tòa có phòng trống, ACTIVE, HOLD, bảo trì, giá trống, phòng khóa và hai tầng giống mã đuôi. Kiểm tổng số, thứ tự, nhãn, giá thực tế, giá bằng 0 nếu dữ liệu hợp lệ và giá chưa nhập. Kiểm mã `101` ở tòa khác, mã `A101` và mã `101` tại từng tòa có tầng để xe.
- **BLD-05, PUB-02.** Tòa đã khóa và ID không tồn tại trả 404. Mở đường dẫn tòa chỉ có phòng ACTIVE phải thấy danh sách và số phòng trống bằng 0. Bấm thẻ “Đã thuê” hoặc mở trực tiếp đường dẫn phòng đó phải thấy ảnh và tình trạng. Kiểm tra mục đặt lịch không xuất hiện và không phát sinh yêu cầu lấy giờ trống.
- **PUB-01/04, VIEW-01.** Danh sách tìm phòng, phòng đã lưu, phòng nổi bật, địa điểm, mô hình và công cụ chatbot tiếp tục chỉ trả các phòng đủ điều kiện. Kiểm các trường bị cấm trong JSON. Thử đặt lịch phòng vừa có người thuê để xác nhận `ROOM_NOT_AVAILABLE`.
- **LOC-01, UI-25.** Kiểm tiếng Việt/Anh, chiều rộng điện thoại và máy tính, thẻ thiếu ảnh, trạng thái chỉ đọc, thứ tự tab bàn phím, trạng thái rỗng và nút mở danh sách phòng trống của đúng tòa.
