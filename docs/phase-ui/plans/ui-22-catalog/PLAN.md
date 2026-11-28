# UI-22 · Đưa bố cục tìm phòng vào Rooms

## Mục tiêu

Áp dụng bản mẫu đã duyệt cho trang `/phong` dùng dữ liệu thật. Khách có thể tìm theo từ khóa và lưu phòng trên thiết bị. Các màn hình chức năng dùng Inter và khoảng cách của bản mẫu. Giữ màu của kit, bộ lọc chia sẻ qua URL, điều kiện công khai, phân trang và luồng đặt lịch. Các quy tắc liên quan gồm UI-22, PUB-01/02/04/05/06, ROOM-05, KIT-02/05/09/11/12 và LOC-01.

## Kiến trúc

```mermaid
flowchart TD
  U["Bộ lọc trong URL"] --> L["Trang Tìm phòng"]
  S["ID đã lưu trên thiết bị"] --> F["POST /public/rooms/saved"]
  L --> Q["GET /public/rooms"]
  L --> F
  F --> W
  Q --> W["Điều kiện công khai và bộ lọc"]
  W --> P["Sắp xếp và phân trang"]
  P --> C["Thẻ phòng từ API"]
  C --> D["Chi tiết và đặt lịch"]
```

| Phần | Tệp hoặc thư mục | Trách nhiệm |
|---|---|---|
| API | `Source/backend/src/modules/rooms/dto/public-rooms.dto.ts`, `public-rooms.service.ts` | Bổ sung từ khóa và điều kiện chọn ID khi xem phòng đã lưu. Dùng chung tập kết quả khi đếm, sắp xếp theo giá hoặc ngày duyệt, rồi mới phân trang. |
| Trang danh sách | `Source/frontend/src/pages/public/PublicRoomsPage.tsx`, `features/public/{api.ts,room-filters.ts,RoomFilters.tsx,RoomCard.tsx,public-listing.css}` | Từ khóa, biểu mẫu thu gọn, thao tác lưu và kết quả API. Dùng ID phòng để phân biệt hai phòng trùng mã ở hai tòa. |
| Ngôn ngữ và bộ giao diện | `Source/frontend/src/shared/i18n/{vi,en}.ts`, `Source/frontend/src/components/`, `Source/frontend/src/layouts/` | Dùng chung kiểu chữ, khoảng cách và vùng bấm. Bảo toàn ngôn ngữ hiện hành, logo, màn chào, trang chủ giới thiệu và tài liệu in hợp đồng. |
| Đặc tả và kiểm tra | `docs/spec/{11-buildings-rooms,30-frontend,31-ui-kit}.md`, `docs/phase-ui/`, test liên quan của hai app | Ghi phần thay đổi chủ dự án duyệt, kiểm tra đầu vào, phản hồi và bố cục. |

**Hợp đồng dữ liệu.** Mở rộng `GET /api/v1/public/rooms` bằng từ khóa tùy chọn. Chế độ đã lưu đọc qua `POST /api/v1/public/rooms/saved` với danh sách ID trong body và cùng DTO lọc, sắp xếp, phân trang trong query. POST chỉ đọc, trả HTTP 200 và `Cache-Control: no-store` theo PUB-05. Bỏ từ khóa rỗng, chuẩn hóa chữ hoa/thường, dấu tiếng Việt và đ/Đ trước khi so khớp mã phòng, tên tòa, địa chỉ, phường, quận. Điều kiện từ khóa kết hợp AND với mọi điều kiện lọc hiện có. Áp dụng cho cả giá và ngày duyệt, cả `data` lẫn `meta.total`. Trả đúng kiểu hiện có `Paginated<PublicRoomListItem>`. DTO từ chối đầu vào sai kiểu hoặc vượt giới hạn kỹ thuật với 400 `VALIDATION_FAILED`. Áp dụng lại `publicRoomWhere(todayHanoi())` khi lấy bản ghi, kể cả khi đã biết ID. Có thể dùng tập ứng viên gọn gồm ID và trường tìm kiếm khi cơ sở dữ liệu chưa có chức năng chuẩn hóa dấu. Không cần migration.

**Phòng đã lưu.** Lưu danh sách ID nguyên dương trong khóa riêng của tính năng. Chỉ gửi các ID khi bật chế độ xem đã lưu. Danh sách rỗng hiển thị trạng thái rỗng ngay. ID luôn đi trong body để giữ quyền riêng tư và tránh giới hạn độ dài URL. Đọc ID trùng, JSON lỗi, lưu trữ bị từ chối và thay đổi giữa các tab một cách an toàn. Không lưu ảnh, giá hay trạng thái thuê làm nguồn hiển thị. Tim là nút riêng có `aria-pressed`, sử dụng được bằng bàn phím mà không mở link thẻ.

**Phạm vi giao diện.** Đặt kiểu chữ và khoảng cách theo layout/màn hình chức năng. Kiểm tra cả header, popup, bảng, thẻ, form và trang chi tiết. Giá thuê dùng `formatMoney`, ảnh thiếu dùng trạng thái KIT-12. Nút chi tiết đưa tới `/phong/:id`. Tại 360 px danh sách có một cột. Trang in của người thuê và nhân viên kết thúc bằng `/hop-dong/:id/in`, bao gồm cả khi mở trên màn hình, cần giữ bố cục chứng từ hiện có.

## Quyết định và giả định

Chủ dự án đã duyệt mẫu và giao triển khai luôn các chức năng bổ sung. Không còn câu hỏi nghiệp vụ chặn việc. [ASSUMPTION] Danh sách yêu thích thuộc trình duyệt hiện tại như bản mẫu. Các ID phòng mẫu thuộc dữ liệu minh họa và không được nhập vào danh sách thật. Giữ cơ chế chia sẻ URL của các bộ lọc tìm kiếm thông thường, còn người nhận chỉ có thể thấy các mục đã lưu trên chính thiết bị của họ.

## Checkpoints

| Mốc | Tác vụ và điều kiện hoàn tất |
|---|---|
| CP-1 · API | PUB-01/06, ROOM-05. Test tại module `rooms` cho từ khóa có/không dấu, mã phòng trùng ở hai tòa, địa chỉ, kết hợp quận/giá/ID, kết quả rỗng, ID sai, phòng bị khóa hoặc đã thuê, kết quả ngoài trang đầu và tổng cho hai chế độ sắp xếp. Chạy `npm run lint`, `npm run build`, `npm run test` ở backend. |
| CP-2 · Trang tìm phòng | UI-22, PUB-01/02/06, LOC-01. Test bộ lọc trên URL và nút quay lại, đổi bộ lọc về trang đầu, tìm kiếm kết hợp đã lưu, bỏ lưu mục cuối, API lỗi, thiếu ảnh và mở chi tiết đúng ID. Kiểm tra VI/EN và đặt lịch theo luồng sẵn có. |
| CP-3 · Màn hình chức năng | KIT-02/05/09/11/12. Chạy `npm run lint`, `npm run build`, `npm run test:components` ở frontend. Kiểm tra danh sách, chi tiết, biểu mẫu, popup, trang người thuê và quản lý ở desktop và 360 px. So lại trang chủ và bản in. Ghi kết quả thực tế ở `docs/phase-ui/PROGRESS.md`. |
