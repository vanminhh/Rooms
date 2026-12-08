# Nhiều nhãn loại phòng · ROOM-10, PUB-06

## Mục tiêu

Chủ nhà gắn nhiều nhãn cho một phòng. Khách chọn một loại trên trang chủ hoặc danh sách và tìm được tất cả phòng mang nhãn đó, sau khi áp dụng những tiêu chí khác. Bốn nhãn theo thứ tự Studio, Nhà ở, Căn hộ, Có gác xép. Thông tin số phòng ngủ cũ cần được bảo toàn.

## Kiến trúc đề xuất

```mermaid
flowchart TD
    Staff["Form phòng"] --> Write["API quản lý"]
    Write --> DB["Nhãn từng phòng"]
    DB --> Query["Dịch vụ tìm phòng"]
    Query --> Public["Trang tìm kiếm và chi tiết"]
    Query --> Chat["Chat tư vấn"]
```

| Tệp hoặc thư mục | Thay đổi |
| --- | --- |
| docs/spec/00-overview.md, 11-buildings-rooms.md, 30-frontend.md | Cập nhật Q-10, ROOM-10, PUB-06 theo quyết định của chủ |
| Source/backend/prisma/schema.prisma, migrations/, check-constraints.mjs | Bổ sung mảng enum riêng, bảo toàn cột room_type để chuyển tiếp |
| Source/backend/prisma/seed.ts, scripts/publish-model-rooms.mjs và các nguồn dữ liệu 5 tòa | Dùng cùng danh mục và quy tắc phân bổ cho phòng tạo mới, bảo vệ các chỉnh sửa thủ công |
| Source/backend/src/common/catalog/catalog.ts, common/rooms/public-view.ts, modules/rooms/, modules/chatbot/chat-tools.ts | Kiểm tra DTO, lưu nhãn, lọc theo thành viên mảng, trả các nhãn của từng phòng |
| Source/frontend/src/features/rooms/, features/public/, components/RoomSearch.tsx, pages/public/, shared/i18n/ | Chọn nhiều nhãn khi quản lý, lọc một nhãn ở trang khách, hiển thị nhãn bằng tiếng Việt và tiếng Anh |

**Hợp đồng.** Dùng tiền tố /api/v1. GET /public/filters trả bốn mục từ danh mục chung. GET /public/rooms?roomType=STUDIO và POST /public/rooms/saved áp dụng cùng điều kiện, trước đếm và phân trang. GET /public/rooms/:id và các phép chiếu dùng chung trả roomTypes: RoomTypeLabel[]. STAFF POST /rooms, PATCH /rooms/:id nhận roomTypes?: RoomTypeLabel[]. Các mã đề xuất là STUDIO, HOUSING, APARTMENT, LOFT. Thiếu trường trong PATCH giữ giá trị, [] xóa nhãn. Mã ngoài danh mục hoặc mảng lặp trả 400. Giữ chế độ tương thích cho client cũ, bao gồm các URL chia sẻ chứa ONE_BEDROOM hoặc TWO_BEDROOM và quy tắc phân quyền hiện tại. Hai URL cũ nên tiếp tục khớp theo loại phòng ngủ lịch sử. Bộ lọc mới áp dụng đồng thời với giá, diện tích, tiện ích và điều kiện công khai đang có.

## Quyết định ngày 08/12/2026

Chủ dự án duyệt sửa schema và chuẩn bị migration trong repo. Dữ liệu thuyết trình ở năm tòa dùng hai nhóm Studio + Nhà ở và Studio + Căn hộ cho studio mã lẻ và chẵn. Phòng có gác giữ nhãn Nhà ở + Có gác xép, phòng một hoặc hai phòng ngủ chuyển sang Căn hộ. Phòng chưa nhập để trống. Khách chọn một loại mỗi lần. Quản lý có thể chọn tối đa cả bốn nhãn. Áp dụng migration lên DB triển khai là một checkpoint riêng.

## Checkpoints

1. **CP-1 · ROOM-10.** Chốt câu hỏi, cập nhật đặc tả, schema, migration, seed và bộ kiểm tra dữ liệu. Dùng giao dịch khi chuyển dữ liệu, giữ nguyên lịch sử và ghi số phòng trước/sau theo từng tòa, cả nhóm chưa nhập, toàn bộ và nhóm tìm được công khai. Kiểm tra schema bằng npx prisma validate; khi được duyệt áp dụng trên DB thử, chạy node prisma/check-constraints.mjs . prisma. Các trường hợp gồm phòng chưa nhập, từng loại cũ, các cặp nhãn đã duyệt và phòng có hợp đồng.
2. **CP-2 · ROOM-10, PUB-06.** Cập nhật API quản lý, API công khai, danh mục và chatbot theo bảng trên. Chạy npm run lint, npm run test và npm run build ở backend. Kiểm tra truy vấn từng nhãn trả cùng một phòng đúng một lần, kết hợp giá và tòa vẫn khớp, tổng số chính xác, phòng ngoài phạm vi quản lý bị từ chối, mã lạ bị từ chối, PATCH thiếu trường bảo toàn nhãn, PATCH mảng rỗng xóa nhãn.
3. **CP-3 · ROOM-10, PUB-06, UI-11, UI-22, LOC-04.** Cập nhật form, thẻ, chi tiết, bộ lọc chính và thanh cố định, bản dịch và test liên quan. Chạy lint, test và build frontend. Kiểm tra lưu phòng có hai nhãn, mở lại form, tìm lần lượt từng nhãn ở trang chủ và /phong, áp dụng thêm giá hoặc tòa, mở link chia sẻ và đổi ngôn ngữ. Ghi kết quả kiểm tra và cập nhật tiến độ ở mỗi checkpoint.

**Deployment order.** Deploy CP-1 with the compatible writers from CP-2. Pause room creation and type edits from migration start until all backend instances run the new writer. Confirm stored labels before enabling public filters.
