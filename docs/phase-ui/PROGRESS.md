# Phase UI · Tiến độ

## 08/12/2026 · Màu nhấn trang Liên hệ (UI-25)

- Thêm nền trắng ánh đỏ cho phần đầu `/lien-he`. Nhãn, biểu tượng hỗ trợ, số gọi và email dùng đỏ cà chua.
- Kiểm thử Liên hệ đạt 5/6. Ca điều hướng vẫn chờ lớp header cũ `rooms-header--wide`. Kiểm tay tại `/lien-he`. Commit gợi ý `style(public): bring homepage accents to contact page (UI-25)`.

## 07/12/2026 · Màu nhấn cho nhãn nhỏ trang chủ (UI-21)

- Các nhãn nhỏ dùng đỏ cà chua, riêng nhãn trên dải đăng ký xanh đậm dùng đỏ hồng nhạt. Áp dụng ánh đỏ nhẹ lên nền các vùng nội dung, giữ nguyên cỡ chữ và bố cục.
- Kiểm thử trang chủ đạt 25/25. Tương phản màu nhãn với nền đạt ít nhất 4,70:1 trên nền sáng và 7,70:1 trên nền tối.

## 07/12/2026 · Khôi phục dải đăng ký xem phòng (UI-21)

- Khu đăng ký ở cuối `/timphong` lại dùng dải nền xanh toàn chiều ngang. Tiêu đề lời mời dùng Taviraj và cỡ chữ trước khi chia khối.
- Kiểm thử trang chủ đạt 25/25. Kiểm tay bằng cách mở `/timphong#dat-lich`. Commit gợi ý `style(public): restore full-width viewing invitation (UI-21)`.

## 07/12/2026 · Chia khối nội dung trang chủ (KIT-16, UI-21)

- Trang `/timphong` dùng các khối trắng bo góc căn chung một cột, cách nhau 12–16 px trên nền xám nhạt. Tiêu đề các khối trở về 16 px và chữ ROOMS trong header hiển thị 18 px ở màn hình 1440 px, 15 px ở điện thoại.
- Lint, build và 32/32 kiểm thử liên quan đạt. Kiểm tra bản build ở 320, 390, 768 và 1440 px không thấy tràn ngang.
- Kiểm tay bằng cách cuộn qua từng khối trên `/timphong`. Commit gợi ý `style(public): group homepage content into separate panels (KIT-16, UI-21)`.

## 07/12/2026 · Khôi phục tiêu đề trang chủ và thu logo (KIT-16, UI-21)

- Khôi phục cỡ chữ và kiểu tiêu đề Taviraj ở năm phần được đánh dấu trên `/timphong`. Thu logo trên header công khai và dùng lại điểm nhấn đỏ ở phần mở đầu trên nền `#FAFAFA`.
- Kiểm tra trình duyệt ở 320, 390 và 1440 px, trang không tràn ngang. Lint, build và 32/32 kiểm thử trang chủ, mô hình đạt.
- Kiểm tay trên `/timphong`. Commit gợi ý `style(public): restore home headings and compact header logo (KIT-16, UI-21)`.

## 07/12/2026 · Mô hình 3D nhà Hà Đông (UI-21)

- Thêm Nhà Hà Đông vào trình xem ở `/timphong#mo-hinh-3d`. Góc trước tập trung vào nhà chính. Góc sau và góc từ trên cho thấy ngõ cùng dãy nhà đối diện. Mặt cắt mở từng phòng A–C và cho phép bật gác lửng.
- Mô hình Hà Đông dùng dữ liệu bố trí minh họa. Hai tệp GLB nén tải theo lựa chọn, với nhãn trung tính cho ba phòng.
- TypeScript, Vite build và lint đạt. 38/38 ca mô hình và trang chủ đạt. Chrome kiểm qua 15 thao tác ở 1440 và 390 px, gồm chọn phòng từ mái và dùng nút khi tệp mô hình không tải được. Hai ca kiểm kiểu dùng từ điển đã thất bại trên bản gốc `45e439c`.
- Kiểm tay bằng cách mở `/timphong#mo-hinh-3d`, chọn Nhà Hà Đông rồi chuyển giữa Mặt trước, Mặt sau, Từ trên và Mặt cắt. Commit gợi ý `feat(public): add Ha Dong 3D model (UI-21)`.

## 07/12/2026 · Thu gọn section và thẻ, khôi phục tiêu đề trang chủ (KIT-16, UI-20/21/22)

- Tiêu đề “Một nơi ở / vừa vặn giữa phố.” dùng lại Taviraj 500, nhấn nghiêng “vừa vặn” và co theo màn hình từ 32 đến 58 px. Mô tả và hai nút dùng Manrope. Thẻ phòng, thẻ tòa, bộ lọc và các nhóm nội dung dùng chung khoảng cách theo cỡ màn hình. Thẻ văn bản và thẻ số liệu tự lấy chiều cao theo nội dung.
- Đối chiếu cùng dữ liệu trên hai bản build ở màn hình 1440 px. Khối giới thiệu kèm bộ lọc giảm từ 902 xuống 639 px, mỗi thẻ quy trình từ 328 xuống 210 px. Khoảng cách giữa các nhóm trên Tổng quan quản lý giảm từ 43 xuống 24 px. Ở 390 px, khối giới thiệu kèm bộ lọc giảm từ 1124 xuống 882 px.
- Đã kiểm tra trang chủ ở 320, 360, 390, 768, 1024, 1440 và 1920 px. Các nút chính cao 44 px và trang không tràn ngang. Đã kiểm tra thêm danh mục phòng, Liên hệ và Tổng quan quản lý ở 390 và 1440 px, cùng bộ lọc Lịch hẹn ở 390 px.
- Lint, TypeScript và build frontend đạt. Hai tệp kiểm thử phòng và ảnh hết bộ nhớ trong lần chạy chung, rồi đạt đủ 62/62 khi chạy lại lần lượt. Tổng cộng 1129/1175 ca đạt. Cả 46 ca còn lỗi cũng thất bại khi chạy lại trên bản gốc `45e439c`.
- Kiểm tay bằng cách mở `/timphong`, so phần giới thiệu với hàng thẻ quy trình bên dưới, rồi chuyển sang `/phong` và `/ql` trên điện thoại. Commit gợi ý `style(ui): tighten section spacing and restore homepage hero type (KIT-16, UI-21)`.

## 07/12/2026 — Bộ lọc phòng công khai

- Trang chủ và danh mục dùng bốn bộ chọn loại phòng, giá thuê tháng, diện tích và quận. Thu gọn header, căn giữa trang Liên hệ, đổi nền danh mục sang #FAFAFA và gỡ nhãn phủ ảnh.
- Edge kiểm tra thanh lọc trang chủ ở 14 chiều rộng (320–1920 px) và gửi loại phòng, giá, diện tích, quận sang danh mục. 51/52 kiểm thử đạt. Ca 3D Đống Đa vẫn hết thời gian chờ. Build cục bộ thiếu native binding của Rolldown.

## 07/12/2026 · Header và lề nội dung (UI-20/21/22)

- Khôi phục cách cắt logo của bộ giao diện. Mở ô tìm kiếm để xem gợi ý, mở danh mục để xem điều hướng. Đặt lịch xem đứng trước Tài khoản.
- Các phần trang chủ và danh mục phòng dùng chung chiều rộng căn giữa. TypeScript và 13 kiểm thử liên quan đạt.

## 07/12/2026 · Thu gọn phần đầu trang Tìm phòng (FE-P2-14, UI-20)

- `PublicHomePage.tsx` và `home-hero.css` căn giữa phần giới thiệu với thanh lọc ở khoảng hai phần ba chiều rộng màn hình máy tính. Ảnh tòa đặt trong khung dọc có chú thích, số phòng vẫn lấy từ danh mục công khai. Giữ nguyên header, nền `#FAFAFA` và các mục bên dưới.
- `RoomSearch.tsx` và `home-search-stitch.css` đặt trạng thái cố định **Phòng trống** cạnh ba bộ lọc. Điện thoại xếp lại các ô, luồng gửi bộ lọc sang `/phong` giữ nguyên. Kiểm trên Edge ở 14 chiều rộng từ 320 đến 1.920 px, gồm căn lề, trạng thái và gửi bộ lọc. Header không có thay đổi mã nguồn.
- TypeScript và lint đạt. Kiểm thử liên quan đạt 43/44. Ca mô hình 3D lấy phòng Đống Đa quá thời gian chờ cả trên mã gốc `57c5bed`. Build đóng gói vẫn thiếu tệp native Rolldown trong môi trường hiện tại.
- Kiểm tay bằng cách mở `/timphong`, thu cửa sổ để kiểm tra ảnh và nút lọc xuống dòng, rồi chọn một quận và bấm **Lọc phòng trống**. Commit gợi ý `style(public): compact homepage intro and room filter (FE-P2-14, UI-20)`.

## 07/12/2026 · Đổi trắng ngà sang #FAFAFA (KIT-09)

- Màu dùng chung `--rooms-paper` và `--rooms-sand` đổi từ trắng ngà sang `#FAFAFA`. Header, menu, chữ trên nút, màu chữ khi bôi chọn và viền thẻ phòng dùng cùng biến màu. Đã rà mã nguồn frontend đang chạy và xác nhận không còn mã trắng ngà cũ.
- Edge xác nhận màu trên các thành phần mẫu của giao diện công khai, khách, người thuê và quản lý. Kiểm tra kiểu TypeScript đạt. Lint và 83/83 kiểm thử liên quan đạt khi dùng TypeScript đã có ở backend, do bản cục bộ của frontend thiếu tệp thư viện. Build đóng gói dừng ở tệp native Rolldown bị thiếu.
- Kiểm tay bằng cách mở trang chủ, mở menu rồi đối chiếu với nền khu người thuê và quản lý. Commit gợi ý `style(ui): replace ivory with soft white across Rooms (KIT-09)`.

## 07/12/2026 · Chữ nút đặt hẹn khi rê chuột (UI-21, KIT-05)

- Nút **Đặt hẹn xem phòng** trên `/timphong` có lớp riêng trong `HomeVacantRooms.tsx` và `home-vacant-rooms.css`. Quy tắc hover dành cho liên kết thường trước đó làm chữ trùng với màu nền nút.
- Kiểm trong Edge với CSS của thẻ phòng. Khi rê chuột, màu chữ và nền trước sửa cùng là `#0f2b26`. Sau sửa, chữ `#f7f5ef` vẫn rõ trên nền `#0f2b26` khi rê chuột hoặc lấy tiêu điểm. Lint và build đạt. Kiểm thử trang chủ đạt 29/30. Ca mô hình 3D Đống Đa cũng hết thời gian chờ ở commit gốc `5b9de1c`.
- Kiểm tay bằng cách rê chuột trên nút trong phần **Phòng đang trống**. Commit gợi ý `fix(ui): keep the home viewing button label visible on hover (UI-21, KIT-05)`.

## 07/12/2026 · Nút mở bản ký và nhãn xem tòa (FE-P3-05, CON-16, UI-11)

- `ContractDetailPage.tsx` đặt **In / Lưu PDF**, **Gia hạn** và **Đặt lại mật khẩu người thuê** trên một thanh thao tác có thể xuống dòng. `ContractDocuments.tsx` và `contracts.css` hiển thị mã tài liệu cạnh nút **Mở tài liệu ↗** trong khu vực riêng. Nút mở chuyển thành **Đóng tài liệu** khi liên kết đã sẵn sàng. Trang người thuê dùng cùng trình xem. Liên kết riêng tư chỉ được lấy khi bấm xem và hết hạn theo CON-16.
- Hộp thông tin Cầu Giấy, Đống Đa và Hoàng Mai dùng nhãn **Xem tòa và phòng** và bản dịch tiếng Anh tương ứng. Kiểm thử xác nhận cả sáu nhãn và ba đường dẫn.
- Lint và build frontend đạt. Nhóm kiểm thử hợp đồng và khu vực đạt 33/33 qua hai lượt. Trên Edge với dữ liệu kiểm thử ở 390 và 1.440 px, thanh thao tác giữ vị trí khi hiện tài liệu, liên kết mở tab mới và nút đóng ẩn liên kết.
- Kiểm tay bằng cách mở một hợp đồng đã có tệp ký, bấm **Xem bản hợp đồng đã ký** rồi bấm **Mở tài liệu ↗**. Trên trang **Khu vực**, mở từng hộp thông tin tòa để đối chiếu nhãn. Commit gợi ý `fix(ui): clarify contract documents and building links (CON-16, UI-11)`.

## 07/12/2026 · Giao diện và danh sách phòng của tòa (UI-25, ROOM-05, PUB-04)

- `/toa/1`, `/toa/2` và `/toa/3` dùng chung kiểu chữ, nền, lưới và thẻ ảnh với `/phong`. Tên tòa, ảnh mặt tiền, địa chỉ và số phòng trống nằm trên danh sách phòng. Tiện ích, đơn giá và liên hệ nằm dưới danh sách.
- `GET /public/buildings/:id?includeInventory=true` trả danh sách căn hộ và trạng thái từng phòng khi tòa còn phòng trống, đã cọc hoặc đã cho thuê hết. Thẻ **Đã thuê** và **Đang trống** đều mở được chi tiết. Nút lưu và đặt lịch chỉ có ở phòng trống. Phòng bảo trì, đã cọc và chưa mở thuê có nhãn riêng. Danh sách loại phòng bị khóa và các mã 101/102 dành cho tầng để xe ở CG01, DD01, HM01.
- Mã chính nằm trong `public-buildings.service.ts`, `public-rooms.service.ts`, `public-room.ts`, `public-view.ts`, `PublicBuildingPage.tsx`, `RoomCard.tsx`, `PublicRoomPage.tsx` và `RoomDetailView.tsx`. Mỗi phòng dùng giá niêm yết. Trang phòng đã thuê hiển thị ảnh và thông tin công khai bằng chế độ đọc chi tiết `includeInventory=true`.
- Trên bản build cục bộ với dữ liệu kiểm thử, Edge đã đối chiếu lưới, ảnh, phông chữ, màu giá, nút lưu và nút chi tiết với `/phong` ở 360, 390, 700, 820, 940, 1.440 và 1.832 px cho cả ba tòa. Đã kiểm tra việc lưu phòng qua hai trang, bộ lọc đúng tòa, trang chi tiết và nhãn tiếng Anh.
- Với dữ liệu cả ba tòa đã kín phòng, Edge ở 390 và 1.440 px mở được từng trang tòa, thẻ đã thuê, ảnh phóng to và đường dẫn phòng trực tiếp. Phòng đã thuê không gửi yêu cầu tải giờ xem. Một phòng trống trong cùng lượt kiểm vẫn hiển thị lịch.
- Kiểm tay bằng cách mở **Danh sách phòng** của tòa kín phòng, kiểm con số **Phòng đang trống** bằng 0, bấm **Xem chi tiết phòng** trên thẻ **Đã thuê** rồi mở một ảnh. Mở cùng đường dẫn trên điện thoại và so với một phòng trống còn lịch xem.
- Trang tòa và trang phòng cập nhật sau mỗi 60 giây khi đang mở. Kết quả rà soát UI-25, PUB-04 và VIEW-01 là **DUYỆT** sau khi sửa hai điểm phát hiện trong 34 tệp thay đổi.
  - Tòa có phòng ACTIVE hoặc HOLD vẫn mở khi hết phòng trống. Thẻ **Đã thuê** mở ảnh, mô tả và giá niêm yết. Phép chiếu công khai loại dữ liệu cư dân và hợp đồng. Bộ lọc tiếp tục loại phòng khóa và mã đỗ xe 101/102. Xem `public-room.ts` và `public-view.ts`.
  - Phòng ACTIVE không có nút lưu, lịch xem hay nút đặt lịch di động, kể cả khi mở lại đường dẫn từng lưu kết quả phòng trống. Giao diện đợi trạng thái mới và máy chủ kiểm tra lại ROOM-05 khi gửi lịch. Xem `RoomCard.tsx`, `PublicRoomPage.tsx`, `RoomDetailView.tsx` và `viewing-reservations.ts`.
  - Trợ lý đọc đúng số điện thoại tòa từ dữ liệu của trang phòng khi khách mở đường dẫn trực tiếp. Hai ca kiểm thử hồi quy nằm ở `fe-p2-16-detail.test.mjs` và `chat-widget.test.mjs`. Kiểm tra khoảng trắng của bản sửa bằng `git diff --check` đạt.
- Nhóm API công khai, trạng thái và đặt lịch đạt 154/154. Nhóm tìm phòng và trang tòa đạt 36/36. Hai nhóm chi tiết phòng và giao diện đặt lịch UI-23/UI-24 đạt 11/11. Ba ca FE-P2-16 về phòng đã thuê, dữ liệu cũ và giá phòng trống đạt 3/3. Nhóm kiểm số điện thoại trợ lý đạt 2/2. Lint, build hai ứng dụng và `git diff --check` đạt. Backend còn 4 cảnh báo lint sẵn có và Vite cảnh báo kích thước gói. Chín kiểm thử giao diện cũ về biểu phí, tiện nghi và câu chữ của FE-P2-16 cũng lỗi ở bản trước thay đổi `4237f2c`.
- Commit gợi ý `feat(public): open rented room details without booking (UI-25, ROOM-05, VIEW-01)`.

## 07/12/2026 · Ảnh Hoàng Mai trong mục Chọn nhanh theo quận (UI-22, KIT-12)

- Bổ sung đường dẫn ảnh mặt tiền `public/images/hoang-mai/exterior.jpg` vào `features/public/district-images.ts` để thẻ **Hoàng Mai** trên `/phong` hiển thị ảnh của tòa.
- Ca kiểm thử mới trong `fe-p2-15-search.test.mjs` tái hiện thẻ thiếu ảnh trước khi sửa. Sau khi sửa, 34/34 kiểm thử tìm phòng và khu vực đạt. Lint và build frontend đạt. Vite báo có gói lớn hơn 500 kB.
- Trên bản build cục bộ với dữ liệu kiểm thử, Edge ở chiều rộng 390 và 1.440 px tải được ảnh 1.680 × 944 và ảnh phủ kín thẻ. Để kiểm tra lại, mở **Tìm phòng**, cuộn tới **Chọn nhanh theo quận** rồi bấm **Hoàng Mai** để xem kết quả lọc. Commit gợi ý `fix(public): restore Hoang Mai district photo (UI-22, KIT-12)`.

## 07/12/2026 · Danh sách Tìm phòng theo hai ảnh mẫu (UI-22, PUB-07, KIT-16)

- Mục **Tìm phòng** mở danh sách `/phong`. Hàng đầu hiển thị số kết quả và số phòng đã lưu. Khung lọc có năm trường chính, mục nâng cao và hàng sắp xếp. Lưới màn hình rộng có bốn thẻ, ảnh tỷ lệ 4:3, thông tin diện tích, tầng và loại phòng, nhãn trạng thái và nút **Xem chi tiết phòng**. Giá thuê tiếp tục dùng màu đỏ cà chua của Rooms và đơn vị tiền người xem chọn.
- Thay đổi nằm trong `PublicRoomsPage.tsx`, `RoomCard.tsx`, `RoomFilters.tsx` và `public-listing.css`. Kiểm thử mới trong `fe-p2-15-search.test.mjs` kiểm tra **Xóa bộ lọc** sau khi nhập từ khóa và chọn cách sắp xếp nhưng chưa áp dụng.
- Đã kiểm trên Edge với dữ liệu kiểm tra ở 360, 390, 700, 820, 941 và 1.440 px. Các thao tác gồm lưu phòng, tải lại, bỏ lưu phòng cuối cùng, lọc theo quận, giá và tầng, sắp xếp, mở chi tiết rồi quay lại, chuyển sang tiếng Anh và USD. Header vẫn ở đầu màn hình khi cuộn. Các cỡ đã kiểm đều vừa chiều ngang.
- Lint và build frontend đạt. Vite báo có gói lớn hơn 500 kB. Nhóm tìm phòng và lọc tòa đạt 24/24, gồm ca mới. Lượt kiểm toàn bộ đạt 1.214/1.243 trước khi bổ sung ca mới. Cả 29 ca lỗi trong lượt đó cũng lỗi khi chạy riêng trên mã của commit `25c1a65`.
- Để kiểm tay, chọn **Tìm phòng**, lọc một quận, bấm tim rồi mở **Phòng đã lưu**. Mở chi tiết một phòng rồi quay lại để xem bộ lọc được khôi phục. Commit gợi ý `feat(public): align room catalog with reference design (UI-22, PUB-07)`.

## 07/12/2026 · Kiểu chữ Tin nhắn và Tìm phòng (KIT-16, CHAT-61)

- Trang Tin nhắn lấy bộ font tiêu đề và các cỡ chữ từ giao diện chung. Tiêu đề trang dùng cỡ tiêu đề mục của Tìm phòng. Phần giới thiệu, nội dung trao đổi, bộ chọn tòa, ô soạn và các nút dùng cỡ tương ứng với vai trò của chúng trên trang công khai. Thay đổi giao diện nằm trong `src/pages/staff/staff-chat.css`.
- Đo trên Edge với hai trang `/timphong` và `/ql/tin-nhan` ở chiều rộng 1.832 px. Chữ ô soạn và nút Gửi tăng từ 14 px lên 19,24 px, bằng bộ lọc Tìm phòng. Nội dung chính trên hai trang là 20,52 px. Ở 360 và 390 px, các điều khiển đều dùng 16 px và hộp thư vừa chiều ngang.
- Đối chiếu cùng mẫu chữ tiếng Việt khi Google Fonts không tải được. Trước khi sửa, tiêu đề Tin nhắn dùng Times New Roman còn tiêu đề Tìm phòng ưu tiên Georgia. Sau khi sửa, trình duyệt chọn cùng các font dự phòng cho cả hai trang. Lint và build frontend đạt, 85/85 kiểm thử chat và điều hướng đạt.
- Kiểm tay bằng cách mở một hội thoại và so sánh ô soạn, nút **Gửi** với bộ lọc trên **Tìm phòng** ở cùng chiều rộng trình duyệt. Commit gợi ý `fix(staff): align inbox typography with room search (KIT-16, CHAT-61)`.

## 06/12/2026 · Trang Tin nhắn (FE-CHAT-53/54/56, BE-CHAT-60, CHAT-61, UI-13)

- Boss và quản lý mở hộp thư từ cột điều hướng của Tổng quan tại `/ql/tin-nhan`. Máy tính hiển thị danh sách và nội dung cạnh nhau. Trên điện thoại, nút **Quay lại hội thoại** giữ bộ lọc và trả tiêu điểm về danh sách. Nhãn trong menu đếm hội thoại chưa đọc. Con số ở từng dòng đếm tin chưa đọc của cuộc trò chuyện đó.
- Phần đầu cuộc trò chuyện hiển thị khách, tòa, phòng và tình trạng thuê theo dữ liệu hiện có. Với hợp đồng hợp lệ trong phạm vi của người xem, **Xem hợp đồng** mở thẻ mới và **Chi tiết phòng** mở hộp thoại tại chỗ để giữ tin đang soạn. Khách nhắn thẳng cho Boss và hội thoại lưu trữ có cách hiển thị riêng. Lịch sử nhóm theo ngày tại Hà Nội và cập nhật khi qua nửa đêm.
- Các tệp chính gồm `StaffLayout.tsx`, `StaffChatInboxPage.tsx`, `staff-chat.css`, `features/public/StaffChatContact.tsx`, `ManagerChatPanel.tsx`, `staff-chat.ts`, `staff-chat-display.ts` và `manager-chat.service.ts`. API hộp thư bổ sung ID hợp đồng, ID phòng, trạng thái, số tháng và ngày hết hạn vào kết quả đã lọc quyền. Dùng các cột hiện có trong cơ sở dữ liệu.
- Kiểm thử đạt 85/85 cho chat và điều hướng, 39/39 cho thành phần giao diện và biểu mẫu, 40/40 cho HTTP và WebSocket của chat. Lint frontend đạt. Lint backend có 0 lỗi và 4 cảnh báo ở các tệp kiểm thử dashboard, pricing. Cả hai ứng dụng build thành công. Vite báo có gói trên 500 kB.
- Đã kiểm trên Edge với dữ liệu thử ở 360, 390, 960 và 1.280 px cho Boss và quản lý. Các thao tác gồm chọn tòa, lọc chưa đọc, gửi tin thử, chọn rồi bỏ ảnh, mở và đóng thông tin phòng, kiểm đích liên kết hợp đồng, quay về danh sách và xem hội thoại chỉ đọc. Nút trợ lý nổi nằm dưới khung tin nhắn ở cả bốn kích thước.
- Để kiểm lại, mở **Tin nhắn**, bật **Chưa đọc**, chọn một khách đang thuê rồi gõ bản nháp. Mở **Chi tiết phòng** và đóng để xem lại bản nháp. Mở **Xem hợp đồng** để đối chiếu đúng phòng. Trên điện thoại, quay lại để kiểm bộ lọc và các cuộc trò chuyện còn lại.
- Commit gợi ý `feat(chat): align staff inbox with rental context (CHAT-61, UI-13)`.

### Báo cáo rà soát

**Kết luận DUYỆT** cho 18 tệp tại thời điểm rà soát, thêm 552 dòng, bỏ 112 dòng. Số lỗi chặn còn lại là 0.

- REST và WebSocket dùng chung phép kiểm tra quyền. Chỉ hội thoại đang nhận tin của đúng người thuê, đúng tòa mới trả hợp đồng cho Boss hoặc quản lý đang phụ trách. Quản lý cũ từng tham gia vẫn đọc được lịch sử sau khi mất quyền xem hợp đồng. Đã đối chiếu `manager-chat.service.ts:330,359,385`, `manager-chat.gateway.ts:165` và `manager-chat.http.spec.ts:559,656`.
- Khi quyền thay đổi, giao diện gỡ liên kết và đóng chi tiết phòng kể cả lúc danh bạ tải chậm hoặc lỗi. Bản sửa cũng xử lý việc đọc hết trang cuối và đổi ngày lúc 00:00 Hà Nội. Đã đối chiếu `StaffChatInboxPage.tsx:53,59,117`, `staff-chat-display.ts:14` và `staff-chat.test.mjs:213,239,311`.
- Cột điều hướng dùng chung với Tổng quan. Trên màn hình hẹp, nút quay lại giữ bộ lọc. Nút **Xem ảnh** trong tin đã gửi có chữ sáng trên nền xanh. Đã đối chiếu `StaffLayout.tsx:92` và `staff-chat.css:101,130`.
- Phạm vi rà soát mã và các ca kiểm thử gồm CHAT-50/53/54/56/61, SCOPE-02, UI-13 và KIT-09. `git diff --check` đạt.

## 06/12/2026 · Trang Quản trị (UI-13, KIT-16, RPT-01..06, ACC-11/12, AUD-04)

- Năm tab dùng cột điều hướng của Tổng quan. Boss xem đủ năm tab. Quản lý tòa xem Báo cáo trong phạm vi phụ trách.
- Chủ dự án chọn số liệu Rooms đang có. Báo cáo hiển thị thực thu và lợi nhuận theo tháng đã chọn, lấp đầy và công nợ tại thời điểm xem. Biểu đồ sáu tháng, bảng so sánh các tòa của Boss và tệp CSV dùng cùng phạm vi. Phần chi tiết có lịch sử 12 tháng và tiền cọc đang giữ.
- Nhân sự lọc theo tòa và hiển thị các tòa từng quản lý phụ trách. Tài khoản có bộ lọc riêng và chuyển từ bảng sang thẻ có nhãn trên điện thoại. Nhật ký có bộ lọc, số kết quả và dữ liệu trước/sau trong mỗi dòng. Cài đặt nhóm các trường ngân hàng và liên hệ thành hai cột trên máy tính.
- Các tệp chính gồm năm trang trong `src/pages/staff`, `StaffLayout.tsx`, `admin-workspace.css`, `ReportOverview.tsx`, `report-summary.ts` và `reports.css`.
- Lint, build frontend và 74/74 kiểm thử liên quan đạt. Build có cảnh báo gói trên 500 kB. Đã kiểm trên Edge với dữ liệu thử ở 360, 390, 960 và 1.280 px, gồm lọc tháng và tòa, xuất CSV, chọn tài khoản, mở nhật ký và hủy ở bước xác nhận lưu cài đặt.

## 06/12/2026 · Trang Thu tiền (UI-02, UI-07, UI-13, KIT-16)

- Ba tab dùng thanh điều hướng của Tổng quan. Hóa đơn có bộ lọc và năm trường trên mỗi thẻ. Chốt chỉ số chia thẻ theo phòng và kỳ, có ảnh đồng hồ và thanh lưu đếm số phòng đã nhập cùng số chỉ số sẽ gửi. Tab ngân hàng của Boss mở ở trạng thái Chưa khớp và hiển thị phạm vi tất cả tòa.
- Đã kiểm bằng dữ liệu mẫu trên Edge ở 360, 390, 960 và 1.280 px với vai trò Boss và quản lý. Các thao tác gồm lọc theo tòa và kỳ, mở chi tiết hóa đơn, nhập điện và nước cho hai kỳ của cùng một phòng, hủy xác nhận lưu và chuyển bộ lọc giao dịch. Đã kiểm lại năm tab Khách thuê ở 390 và 1.280 px sau khi dùng chung kiểu trình bày.
- ESLint và bản build đạt. Cả 42 kiểm thử cho Thu tiền, hóa đơn cư dân và điều hướng đều đạt. Trong 48 kiểm thử bổ sung có 46 ca đạt. Đã chạy lại hai ca lỗi trên mã nguồn của commit `5db9680`. Một ca coi biểu thức chuẩn hóa chữ “đ” của ChatWidget là nội dung chưa dịch, ca còn lại đòi thuộc tính `findTitle` ở chân trang công khai.

## 06/12/2026 · Bố cục thẻ Khách thuê (UI-13, KIT-16)

- `ViewingCard.tsx` đặt phòng, khách, giờ xem và ghi chú ở cột trái. Trạng thái, Gọi, Zalo và Xác nhận nằm bên phải. Các thao tác theo trạng thái mở từ **Thao tác khác**. `StaffQuickNav.tsx` cung cấp biểu tượng xác nhận và `staff.ts` bổ sung bản dịch tiếng Anh.
- `ContractsPage.tsx`, `AnnouncementsPage.tsx` và `tenant-workspace.css` chỉnh bảng bảy cột, các cột yêu cầu, thẻ xe và vị trí nút gửi. Bảng hợp đồng chuyển thành thẻ có nhãn trên màn hình hẹp. Chủ dự án chọn phạm vi tra xe hiện hành theo CON-14. Boss tra toàn hệ thống, quản lý tra các tòa phụ trách.
- `fe12-viewings-page.test.mjs` kiểm tra hiển thị nút Gọi, xác nhận điện thoại và vị trí của xác nhận bằng email. Bảy bộ kiểm thử liên quan đạt 82/82. ESLint đạt. Bản build tạo 1.465 module trong 15,39 giây và có cảnh báo gói lớn hơn 500 kB.
- Bộ frontend đầy đủ đạt 1.207/1.235 khi gộp các ca chạy theo nhóm. Đã chạy riêng phần đăng nhập còn lại sau khi tiến trình đầu hết bộ nhớ. Cả 28 ca chưa đạt trùng với các ca đã lỗi trong lượt 1.204/1.232 trước đó. Trong đó, ca UI-23/VIEW-01 về đặt lịch trên trang chi tiết phòng công khai vẫn hết bộ nhớ khi chạy riêng.
- Đã kiểm đủ năm tab trên Edge với dữ liệu mẫu. Boss dùng tiếng Việt ở 360, 960 và 1.280 px. Quản lý dùng tiếng Anh ở 390 px. Cả bốn lượt đều vừa khung, giữ đúng phạm vi xe và hiển thị nơi nhận trước khi gửi thông báo. Bảng hợp đồng vừa chiều rộng khung tại cả bốn kích thước.
- Kiểm tay từ **Quản lý → Khách thuê**. Ở Lịch hẹn, chọn một tòa và mở **Thao tác khác** trên lịch chờ xác nhận. Ở Hợp đồng, mở mã hợp đồng. Ở Yêu cầu, mở thẻ rồi chuyển sang Dịch vụ tại nhà. Ở Tra cứu xe, đổi trạng thái gửi xe. Ở Thông báo, chọn một phòng và xem tên người nhận ở bước xác nhận. Thu màn hình về 360 px để kiểm tra nhãn hợp đồng và thứ tự các cột yêu cầu.
- Phạm vi tra xe đã được chủ dự án chốt. Các vị trí và nhóm thao tác là thay đổi trình bày theo ảnh mẫu. Commit gợi ý `fix(staff): align tenant management cards with approved layouts (UI-13, KIT-16)`.

## 06/12/2026 · Khách thuê của Boss và quản lý (UI-13, VIEW-03, CON-14, REQ-06, NOTI-02)

- Đã áp năm màn Khách thuê trong dự án Stitch Rooms cho `/ql/lich-hen`, `/ql/hop-dong`, `/ql/yeu-cau`, `/ql/xe` và `/ql/thong-bao`. Các thay đổi nằm ở năm trang staff, `StaffLayout.tsx`, thanh điều hướng, `tenant-workspace.css`, thẻ yêu cầu, thẻ và biểu mẫu lịch hẹn, bản dịch và kiểm thử lịch hẹn. Việc đọc và ghi dữ liệu qua các API hiện hành.
- Lịch hẹn nhóm theo ngày xem tại Hà Nội và đếm số lịch trên trang. Chọn một tòa để mở biểu mẫu thêm lịch. Mã hợp đồng mở chi tiết từ cả danh sách hợp đồng lẫn kết quả tra xe. Trên điện thoại, hợp đồng hiện thành thẻ có nhãn cho từng trường. Bảng yêu cầu chia ba trạng thái kèm số thẻ trên trang hiện tại. Thông báo giữ bước xác nhận nơi nhận và lịch sử đã đọc.
- Theo VIEW-03/16, lịch mới dùng giờ cụ thể. Theo CON-14, tra xe có hai bộ lọc Đang gửi và Đã ngừng gửi. Phần đầu trang tra xe ghi đúng phạm vi mà API tra cứu, toàn hệ thống với Boss và các tòa phụ trách với quản lý.
- `npm run lint` đạt. `npm run build` đạt, 1.465 module, có cảnh báo gói trên 500 kB. 100/100 ca liên quan đạt, gồm điều hướng, lịch hẹn, hợp đồng, yêu cầu, dịch vụ tại nhà, xe và thông báo. Có thêm ca kiểm tra mở biểu mẫu đúng tòa, hủy và trở lại danh sách theo ngày.
- Đã chạy cả năm trang trên Edge với dữ liệu thử. Tại 1.440 và 360 px, Boss dùng tiếng Việt đi qua đủ năm tab, bảng yêu cầu, bộ lọc xe và bước xác nhận thông báo. Quản lý dùng tiếng Anh tại 360 px cũng đạt. Biểu mẫu lịch hẹn dùng hai cột trên desktop và một cột trên điện thoại. Cả ba lượt đều không tràn ngang và không có lỗi JavaScript của trang.
- Kiểm tay từ **Quản lý → Khách thuê**. Chọn một tòa, mở rồi hủy biểu mẫu lịch hẹn. Mở một mã hợp đồng, bung một yêu cầu và đổi trạng thái tra xe. Trong Thông báo, chọn phòng và xem tên nơi nhận ở bước xác nhận.

## 04/12/2026 · Header khu khách và trang Lịch hẹn (UI-21, KIT-16/17, VIEW-20)

- `GuestLayout.tsx` và `PublicLayout.tsx` dùng cùng kích thước header từ `Navigation.tsx`, `Navigation.css` và `site-theme.css`. Hai mục Lịch hẹn và Tìm phòng ở giữa trên desktop. Nút tài khoản hiện nhãn trên desktop và giữ tên truy cập trên điện thoại. Mục Lịch hẹn được đánh dấu ở danh sách và chi tiết. Người thuê vào lịch xem phòng dùng menu người thuê.
- `tenant-profile-viewings.css` căn lề tiêu đề và thẻ trạng thái theo giao diện chung, với thẻ chưa có lịch rộng tối đa 40 rem. Kiểm Chromium bằng dữ liệu mẫu tại 1.864 px cho header khu khách và công khai cùng cao 116,5 px và logo rộng 57,8 px. Tại 360 px, menu thu gọn và trang không tràn ngang.
- Lint và build frontend đạt. Build 1.449 module trong 13,06 giây, có cảnh báo gói trên 500 kB. Các ca điều hướng, tài khoản, ngôn ngữ và lịch hẹn liên quan đạt 35/35. Đã cập nhật hai ca kiểm tra ngôn ngữ theo nút cài đặt hiển thị hiện tại và dữ liệu chuông của người thuê.
- Kiểm trực tiếp bằng tài khoản khách tại `/toi`, mở chi tiết một lịch và menu Tài khoản. Trên điện thoại, mở menu thu gọn để kiểm hai mục điều hướng và nút đổi ngôn ngữ. Commit gợi ý `fix(ui): align guest appointments with the shared header (UI-21, KIT-16, VIEW-20)`.

## 04/12/2026 · Nút Tư vấn ngay trong header (UI-21, KIT-16)

- `PublicLayout.tsx` đưa nút Tư vấn ngay trên các trang công khai đến mục Đăng ký xem phòng nhanh phía trên footer tại `/timphong#dat-lich`. `functional.css` cho nút trên danh sách phòng dùng cỡ chữ, chiều cao và khoảng đệm của header công khai.
- Lint và build frontend đạt. Build 1.449 module trong 13,26 giây, có cảnh báo kích thước gói trên 500 kB. Các ca về header, liên hệ, cuộn đến mục và biểu mẫu nhanh đạt 26/26. CSS sau build có quy tắc kích thước dùng chung.
- Kiểm trực quan ở cùng chiều rộng cửa sổ qua `/phong`, `/timphong`, `/khu-vuc`, `/dich-vu` và `/lien-he`. Bấm Tư vấn ngay để đối chiếu điểm cuộn đến biểu mẫu.
- Commit gợi ý `fix(ui): open quick viewing from the shared consultation button (UI-21, KIT-16)`.
- Rà lại sau ảnh trang Trò chuyện. CSS trước commit `6242073` thu nút trên cả hai chế độ trò chuyện, danh sách phòng, chi tiết tòa, các trang xác thực tài khoản, trang 404 và `/khu-vuc/` có dấu gạch cuối.
- Đo header thực tế với CSS từ bản build frontend trong Edge ở 19 URL tại mỗi chiều rộng 1.837 px và 390 px. Mọi nút khớp `/timphong` và dẫn tới `/timphong#dat-lich`. Trên desktop, nút Trò chuyện đo được 154,81 × 45,92 px với cỡ chữ 18 px. Khi áp dụng lại hai quy tắc CSS cũ, nút còn 115,28 × 44 px và chữ 14 px. Chưa xác nhận được bản đang phục vụ trên tên miền công khai.

## 01/12/2026 · Bảy mục người thuê (UI-02/03/07, KIT-16, LOC-01)

- Tổng quan đặt hợp đồng và hóa đơn cần trả ở đầu trang. Thông báo chưa đọc và yêu cầu đang mở là hai thẻ dẫn đến danh sách tương ứng. Điện nước hiển thị theo hợp đồng đang chọn. Trang phân biệt hợp đồng hiện tại và hợp đồng lịch sử khi đổi phòng.
- Danh sách và chi tiết Hợp đồng, Hóa đơn ưu tiên tên tòa/phòng, trạng thái, tiền và ngày. Mục Thông báo phân biệt dòng chưa đọc. Mục Yêu cầu tách nút báo sự cố, bộ lọc, tiến trình và phản hồi của quản lý. Tài khoản nhóm thông tin cá nhân, email, mật khẩu và Google. Lịch hẹn làm nổi bật tòa, phòng, thời gian và trạng thái. Người thuê mở lịch ở `/toi` hoặc vào thẳng chi tiết vẫn thấy menu cổng thuê.
- Tệp giao diện chính nằm trong `src/pages/tenant/`, `src/pages/guest/GuestHomePage.tsx`, `GuestViewingPage.tsx`, `src/layouts/{TenantLayout,GuestLayout}.tsx` và `src/layouts/tenant.css`. Thẻ dùng chung cập nhật trong `features/{contracts,invoices,requests,auth}/`. Các nhãn mới có tiếng Việt và tiếng Anh.
- Chủ dự án tự kiểm thử. Có thể kiểm tay bằng tài khoản người thuê ở `/thue`, chuyển lần lượt qua bảy mục, mở một hợp đồng, một hóa đơn và một lịch hẹn. Kiểm tra mục đang chọn, thao tác chính và bố cục ở màn hình điện thoại.
- Frontend lint đạt. Build hoàn tất trong 25,82 giây, 1.374 module, có cảnh báo kích thước bundle trên 500 kB. `git diff --check` đạt. Chưa kiểm tra trực quan với tài khoản người thuê.

## 28/11/2026 · Popup chỉnh sửa trong khu quản lý (UI-13, KIT-05, KIT-07)

- Nút Sửa trên phòng, tòa, dịch vụ của tòa, người ở, xe và dịch vụ hợp đồng mở cùng một kiểu hộp thoại. Tiêu đề sửa phòng có cả tên tòa trong chế độ xem nhiều tòa. Boss sửa toàn bộ thông tin tòa, Quản lý sửa tiện ích và mô tả theo BLD-02. Đăng ký xe dùng chung biểu mẫu với sửa xe nên cũng mở trong popup.
- Bộ giao diện cập nhật `components/EditDialog.tsx`, `components/index.ts`, `components/rooms.css`, hướng dẫn và trang mẫu `pages/ComponentPreview.tsx`. Màn vận hành cập nhật `RoomInspector.tsx`, `RoomForm.tsx`, `BuildingDetailPage.tsx`, `BuildingForm.tsx`, `ServicesPanel.tsx`, `ServiceForm.tsx`, `StaffContractRegistrations.tsx` và `OccupantForm.tsx`. Các đường dẫn mã nằm dưới `Source/frontend/src/`.
- Ca hồi quy ở `p2/cp5-buildings-services.test.mjs`, `p2/cp7-rooms.test.mjs` và `p3/fe05-07-detail-print.test.mjs` kiểm tra mở đúng bản ghi, hủy, giữ dữ liệu khi API trả lỗi và đóng sau khi lưu. Các DOM phục vụ test hỗ trợ thao tác mở và đóng dialog trong `p2/cp8-images.test.mjs` và `p2/public-dom.mjs`.
- Đã thử trên trình duyệt tại `/components.html#dialog`. Escape bỏ mã phòng vừa nhập và đưa focus về nút Sửa. Lưu cập nhật mã trong bản mẫu và đóng popup. Ở viewport 360 px, hộp rộng 326 px, hai mép tại 17 px và 343 px. Nút Hủy cũng trả focus về nút mở.
- Trang `/ql/phong` trong phiên duyệt kiểm tra chuyển đến màn đăng nhập quản lý. Các luồng Lưu thật của frontend được kiểm tra với phản hồi API giả lập, gồm cả từ chối lưu và thử lại.
- Lint và build đạt. Vite cảnh báo có gói trên 500 kB sau minify. Nhóm kiểm tra trực tiếp đạt 104/104. Hai tệp ngôn ngữ gặp lỗi hết bộ nhớ ở lần chạy song song. Khi chạy tuần tự toàn bộ danh sách test frontend, kết quả đạt 1.113/1.113, 0 lỗi, 0 bỏ qua trong 383,2 giây.
- Kiểm tay trong tài khoản nhân viên: mở Phòng → Sửa thông tin hoặc Chi tiết tòa → Sửa, đổi một trường rồi Hủy và mở lại để so sánh. Trên điện thoại, cuộn bên trong biểu mẫu dài đến nút Lưu.

## 28/11/2026 · Ô chọn yêu cầu và lưới phòng theo tòa (UI-13, KIT-05, ROOM-01)

- Trên trang Yêu cầu, hai ô Loại yêu cầu và Trạng thái dùng cùng kiểu với ô Tòa, kể cả danh sách mở trên trình duyệt hỗ trợ. Hai ô tự xuống dòng khi màn hình hẹp. Khi chọn Gia hạn và Đã duyệt, truy vấn gửi cả hai điều kiện cùng tòa đang xem.
- Trang Phòng hiện tên và mã tòa khi xem nhiều tòa. Phòng được xếp theo tầng trong từng tòa trên trang hiện tại. Khi chọn phòng, phần chi tiết ghi cả tòa và tầng. Khi đã chọn một tòa cụ thể, danh sách bắt đầu ngay từ tầng.
- Tệp giao diện gồm `BuildingSelector.tsx`, `RequestsPage.tsx`, `requests.css`, `layouts.css`, `RoomsPage.tsx`, `RoomGrid.tsx`, `RoomInspector.tsx` và `staff-rooms.css`. Ca hồi quy nằm trong `p2/cp7-rooms.test.mjs` và `p5/requests.test.mjs`. Mô tả màn phòng nằm trong `docs/spec/30-frontend.md`.
- Lint và build frontend đạt. Vite cảnh báo có gói trên 500 kB sau nén. Toàn bộ 1.110/1.110 bài kiểm thử frontend đạt, 0 lỗi, 0 bỏ qua (193,8 giây). CSS sau build đạt 7/7 kiểm tra cho ô chọn và danh sách mở. Phiên duyệt thử chuyển đến màn đăng nhập quản lý, nên chưa kiểm tra trực quan trong tài khoản nhân viên.
- Kiểm tay với tài khoản nhân viên: mở hai danh sách chọn trong Khách thuê → Yêu cầu và so với danh sách Tòa. Vào Nhà & phòng → Phòng → Tất cả tòa, chọn lần lượt hai phòng trùng số rồi kiểm tra tên tòa trong chi tiết.

## 28/11/2026 · Khung quản trị trên trang thật (UI-13, KIT-15)

- Áp dụng thanh bên và các tab của bản HTML vào `/ql` cho Boss và Quản lý. Nhà & phòng mở Tòa nhà, Khách thuê mở Lịch hẹn, Thu tiền mở Hóa đơn, Quản trị mở Báo cáo. Các trang chi tiết vẫn dùng URL cũ và hiển thị tab của trang cha.
- Thanh trên dùng tên và vai trò từ phiên đăng nhập, chuông thông báo hiện tại và thao tác đăng xuất. Tìm chức năng bằng Ctrl+K hoặc nút kính lúp hỗ trợ tiếng Việt không dấu và chỉ liệt kê trang mà vai trò được phép mở. Bộ chọn tòa vẫn dùng phạm vi tài khoản và lựa chọn của phiên làm việc.
- Tổng quan hiển thị ngày Hà Nội và các thẻ việc từ API trong lưới tự điều chỉnh. Phần thân chi tiết của từng phân hệ sẽ được đối chiếu với bản HTML ở các checkpoint sau.
- Mã giao diện gồm `components/Navigation.tsx`, `layouts/StaffLayout.tsx`, `layouts/StaffQuickNav.tsx`, `layouts/layouts.css`, `pages/staff/StaffHomePage.tsx` và `features/dashboard/dashboard.css`. Các đường dẫn này nằm dưới `Source/frontend/src/`.
- Các tệp test cập nhật dưới `Source/frontend/tests/` gồm `auth-guards.test.mjs`, `auth-login-flow.test.mjs`, `p2/cp2-staff-layout.test.mjs` và `p3/fe01-skeleton.test.mjs`. Tài liệu đồng bộ gồm `src/components/README.md` của frontend, KIT-15, danh sách UI-13, tiến độ và nhật ký kinh nghiệm.
- Lint và build đạt. Toàn bộ danh sách test frontend chạy với hai tệp song song đạt 1.109/1.109, 0 lỗi, 0 bỏ qua (194,4 giây). Vite cảnh báo có gói lớn hơn 500 kB sau minify. Kiểm tra CSS đã build đạt 4/4 điều kiện cho menu thu gọn và bản in. Trình duyệt thử nghiệm hết thời gian chờ khi mở máy chủ local, nên chưa đối chiếu trực quan với HTML ở 360 px hoặc desktop.
- Kiểm tay cần nghiệm thu trên desktop và 360 px: mở bốn nhóm từ thanh bên/menu, gõ `hoa don` trong tìm chức năng, đổi tòa, mở chuông và tài khoản. Với Quản lý, nhóm Quản trị chỉ có Báo cáo. Bản in hợp đồng cần kiểm tra ở chế độ xem trước khi in.

## 28/11/2026 · Rà soát dashboard nhân viên (UI-13, RPT-06, NOTI-11)

- Ở trang vận hành `/ql/hoa-don`, trạng thái đang lọc được lưu trên URL. Khi đổi tòa, trạng thái đã chọn và danh sách hóa đơn vẫn khớp. Nút Quay lại khôi phục bộ lọc trước và liên kết Hóa đơn trong menu đưa về tất cả trạng thái. Kiểm thử hồi quy đối chiếu cả ô chọn lẫn yêu cầu gửi API.
- Danh sách phòng trong bản HTML hiển thị số phòng minh họa đang khớp. Với bộ lọc Đang thuê, cả ba tòa có 6 phòng minh họa trong tổng 108 phòng đang thuê. Kim Mã có 2 trong 44, tìm P.302 còn 1 trong 44, Trúc Bạch có 3 trong 36.
- Lượt kiểm tra sau sửa đạt 1.109/1.109 ca frontend, chạy lần lượt 80 tệp, 0 bỏ qua. Tệp kiểm tra luồng đăng nhập đạt 103/103. Lint và build đạt. Vite cảnh báo gói JavaScript sau nén dung lượng lớn hơn 500 kB.
- Hai thẻ **Lịch xem hôm nay** và **Hóa đơn quá hạn** đếm trên cùng dữ liệu với danh sách mở từ thẻ. Đổi tòa vẫn giữ điều kiện đang xem. Trên trình duyệt, Trúc Bạch có một hóa đơn quá hạn TT1854, Kim Mã có một lịch xem trong ngày mẫu 28/11.
- Biểu đồ báo cáo tự xếp theo chiều rộng phần nội dung. Đã đo ở 360, 768, 981 và 1024 px với một biểu đồ mỗi hàng, ở 1280 px với hai biểu đồ cùng hàng. Cả năm cỡ đều vừa chiều ngang. Ở 768 px chữ trên trục hiển thị khoảng 17 px. Phím Enter trên điểm tháng 11 mở đúng chi tiết.
- Thẻ **Phòng đang thuê** mở danh sách phòng với trạng thái tương ứng. Hai ô tìm kiếm đều tìm được Kim Mã · P.302. Chi tiết phòng hiển thị người thuê hiện tại và kỳ thuê trước. Chuông Quản lý có thông báo hóa đơn TT1854 và số chưa đọc. Các bước trên đã được thử trong bản HTML với dữ liệu minh họa.

## 28/11/2026 · Các ô chọn trong báo cáo và ô chọn vai trò (UI-07, UI-08, KIT-05)

- Kỳ báo cáo, chỉ số biểu đồ đường, chỉ số biểu đồ cột, tòa và vai trò dùng chung kiểu hiển thị. Lựa chọn bằng chuột không tạo viền cam bên trong. Thao tác bằng bàn phím có viền tiêu điểm ngay cả sau khi biểu đồ vẽ lại.
- Đã mở cả năm danh sách trên màn hình 360 px. Mỗi nút cao 44 px, các lựa chọn vừa khung. Trên desktop đã đổi kỳ sang tháng 9–11, thấy doanh thu mẫu 692 triệu đồng, đổi biểu đồ đường sang lợi nhuận, biểu đồ cột sang doanh thu, chuyển vai trò và chọn lại chỉ số bằng bàn phím.
- Frontend lint và build đạt, Vite cảnh báo có chunk trên 500 kB. Kiểm thử frontend đạt 1090/1090, 0 lỗi, 0 bỏ qua.

## 28/11/2026 · Bộ chọn tòa nhà trong bản HTML (UI-08, UI-13)

- Mở rộng ô chọn tòa trên desktop lên 210 × 44 px. Danh sách mở cùng chiều rộng với ô chọn, mỗi lựa chọn cao 40 px trên trình duyệt hỗ trợ. Biểu tượng tòa và mũi tên nằm hai bên tên tòa. Bấm chuột không tạo viền phụ quanh chữ. Khi dùng Tab, viền báo tiêu điểm bao quanh toàn bộ ô.
- Kiểm tra bằng trình duyệt ở desktop và viewport 360 px. Bốn nhãn hiển thị đủ, trang không tràn ngang. Chọn Kim Mã và Trúc Bạch cập nhật doanh thu mẫu lần lượt là 501 và 427,8 triệu đồng. Chuyển từ ô vai trò bằng Tab đặt tiêu điểm vào bộ chọn tòa.
- Frontend lint và build đạt. Vite cảnh báo có chunk trên 500 kB. Bộ kiểm thử frontend đạt 1090/1090, 0 lỗi, 0 bỏ qua.

## 28/11/2026 · Nhắc thanh toán hóa đơn quá hạn (UI-13, BIL-12a, NOTI-04)

- Trong bản HTML, mỗi dòng hóa đơn quá hạn có nút **Gửi email**. Nút **Gửi email nhắc thanh toán** cũng nằm cuối chi tiết hóa đơn hoặc công việc quá hạn mở từ Tổng quan.
- Người quản lý xem người nhận, tiêu đề, phòng, hạn và số tiền trước khi gửi thử. Mỗi hóa đơn dùng một địa chỉ minh họa. Lần gửi thử được lưu trong trình duyệt theo ngày Hà Nội để mô phỏng giới hạn nhắc thủ công của BIL-12a.
- Đã kiểm tra ba hóa đơn trên trình duyệt. Mở TT1842 cho thấy đúng người thuê, hạn 31/10 và số tiền 4.200.000 đồng. Quay lại cho phép xem tiếp hóa đơn. Gửi thử TT1861 rồi tải lại trang vẫn hiển thị “Hôm nay đã gửi thử”. Ở chiều rộng 360 px, trang và hộp thư xem trước đều vừa khung.
- Frontend lint và build đạt, Vite cảnh báo có chunk trên 500 kB. Lần chạy toàn bộ với ba tiến trình đạt 1089/1090. Ca Q4-A/UI-20 kiểm tra tiêu đề trang chủ sau khi quay về từ trang 404 bị lỗi khi chạy chung. Chạy riêng tệp chứa ca đó đạt 103/103. Kiểm tra trực tiếp script HTML đạt cho hóa đơn quá hạn, việc cần xử lý, phạm vi Quản lý, người nhận và giới hạn gửi thử.

## 28/11/2026 · Biểu đồ báo cáo và ảnh bìa (UI-13, RPT-01..04, RPT-06, ROOM-07)

- Quản trị → Báo cáo có bốn chỉ số, biểu đồ đường và cột theo tháng, bộ lọc kỳ và tòa, bảng so sánh các tòa cho Boss và bảng chi tiết theo tháng. Bấm vào điểm hoặc cột để xem doanh thu, chi phí và lợi nhuận của tháng đó.
- Nhà & phòng có ảnh minh họa và nút **Tải ảnh lên** cho từng phòng và tòa. Ảnh bìa được lưu trong trình duyệt của bản HTML. Dùng ảnh JPG, PNG hoặc WebP tối đa 5 MB.
- Đã kiểm tra trên trình duyệt cả 12 phòng và 3 tòa, thay ảnh cho phòng 102 và tòa Kim Mã rồi tải lại trang. Mỗi ảnh chỉ thay đúng đối tượng đã chọn. Trang báo cáo, phòng và tòa đều vừa khung 360 px.
- Đối chiếu kỳ tháng 9–11 với dữ liệu mẫu được 692 triệu đồng doanh thu. Bấm tháng 11 trên biểu đồ mở đúng số doanh thu 248.600.000 đồng và lợi nhuận 246.700.000 đồng.
- Frontend lint đạt, 1090/1090 test đạt, 0 bỏ qua. Build thành công trong 12,68 giây, Vite cảnh báo có chunk trên 500 kB. Chủ dự án duyệt bản HTML trước khi áp dụng vào trang vận hành.

## 28/11/2026 · Mẫu không gian quản lý và 4 nhóm điều hướng (UI-13, KIT-15)

- Cập nhật `Source/frontend/staff-dashboard-preview.html` theo ảnh tham khảo mới. Tổng quan có lịch xem theo tuần, việc cần xử lý, thẻ phòng trống, tình trạng tòa, tiền đã thu và doanh thu theo tháng. Dùng bảng màu, phông chữ, nhãn trạng thái và nhãn ảnh minh họa của Rooms.
- Nhà & phòng có 4 màn con, Khách thuê có 5, Thu tiền có 3 và Quản trị có 4. Từng nhóm mở trong cùng bản HTML và hỗ trợ nút Quay lại của trình duyệt. Có tìm kiếm không dấu, bộ lọc tòa, trạng thái và hộp chi tiết.
- Dữ liệu, tên người và ảnh đều dùng để duyệt thiết kế. Bản mẫu không ghi nghiệp vụ. Tham chiếu KIT-05/09/12/15, NOTI-06, RPT-06 và UI-07.
- Kiểm tra logic điều hướng đạt 16/16 màn cho Boss và 11/11 màn cho Quản lý. Cả 5 đường dẫn riêng của Boss đều chuyển về màn được phép khi thử với vai trò Quản lý.
- Đã kiểm tra trên trình duyệt việc mở phòng từ tòa, tìm hóa đơn TT1842, lọc công việc, đổi ngày lịch xem và mở hóa đơn theo phạm vi tòa. Với viewport 360 px, trang tổng quan, báo cáo và hóa đơn không tràn ngang.
- Lần chạy cho bản mới: frontend lint đạt, build thành công với cảnh báo chunk trên 500 kB, test đạt 1090/1090 (0 lỗi, 0 bỏ qua).
- Chờ chủ dự án duyệt bản HTML trước khi áp dụng vào `/ql`.

## 28/11/2026 · Bản HTML cho màn Việc hôm nay (UI-13)

- Đã dựng `Source/frontend/staff-dashboard-preview.html` cho chủ dự án xem và duyệt bố cục trước khi áp dụng vào `/ql`. Bản mẫu sử dụng số liệu minh họa cho ba tòa nhà. Quản lý mẫu được giao hai tòa, mỗi lần chọn một tòa.
- Điều hướng bên trái, bốn chỉ số, biểu đồ doanh thu và lấp đầy, bảng việc cần xử lý. Tham chiếu NOTI-06, RPT-01, RPT-04, RPT-06, KIT-05, KIT-09 và KIT-15.
- Đã thử đổi vai trò, chọn tòa, so sánh các tòa của Boss, tìm công việc không dấu và mở chi tiết trên trình duyệt. Ở viewport 360 px, chiều rộng nội dung bằng chiều rộng hiển thị.
- Frontend lint và build thành công. Vite báo có chunk trên 500 kB. Bộ test frontend đạt 1090/1090, 0 lỗi, 0 bỏ qua. Bản mẫu độc lập với các entry build chính.
- Chờ chủ dự án duyệt giao diện. Màn vận hành thật vẫn dùng thiết kế hiện tại.

## 29/11/2026 — Local room search layout preview (UI-22, KIT-05)

- Added `Source/frontend/Rooms-tim-phong.html`, the standalone owner-review layout with four illustrative rooms, embedded Inter fonts and images. Open `/Rooms-tim-phong.html` on the frontend development server.
- Browser check: all four room photos loaded, filtering Ba Đình returned two rooms, and clearing the filter restored four. The desktop grid had four columns. At a 360 px viewport the grid had one column and the document fit horizontally.

## 29/11/2026 — Shared functional layouts (KIT-16, UI-22/23/24)

- Applied the owner-approved functional typography to the public, account, guest, tenant and staff layout family. Aligned catalog counts, room summary and gallery, booking action, report money columns, dialog padding and mobile inputs. Tenant and staff contract print views retain their document layout. The introductory homepage uses KIT-02.
- Browser measurements on the actual search route at 1280 px and 360 px confirmed Inter page headings of 24/32 and 20/28 px, inputs of 14/22 and 16/24 px, and no horizontal document overflow. The isolated room-data preview timed out, so signed-in pages and the populated detail layout still await visual acceptance.
- Manual acceptance: open the search page, choose a room, activate the booking action, and compare the desktop and phone layouts. Open an edit dialog and the monthly reporting table from the staff workspace, and check a tenant invoice and contract print preview.
- Final frontend checks: ESLint passed, production build passed with the chunk-size warning (>500 kB), and the complete component suite passed 1114/1114 with 0 failed and 0 skipped.

## 29/11/2026 — Restore floating chat controls (KIT-16, CHAT-09/11)

- Excluded chat buttons from the shared functional button dimensions. The widget again uses its original button, icon and launcher styles.
- Verified on the running room search page at desktop and 360 px: header logo 64 px, toolbar buttons 34 px with 16 px SVGs, folder 26 px wide, send button 40 px with a 16 px SVG. Expand, restore and close worked.
- Frontend ESLint passed. Component suite: 1114 passed, 0 failed, 0 skipped.

## 29/11/2026 — Staff language, reports and shared chat (LOC-01/03, KIT-16, CHAT-01/07/09)

- Added the shared language switch to the Boss and Manager headers, including compact VI/EN labels on phones. Staff forms, navigation, validation, report headings and chart legends use the selected language. Contract print content stays Vietnamese.
- Grouped occupancy and revenue in adjacent panels on desktop and stacked panels on narrow screens. The reporting month stays beside its heading when space permits. The monthly table scrolls inside its own panel.
- Mounted the assistant once above the application routes. It keeps a conversation across navigation within an account, including the welcome dialog. On sign-out or account change the conversation resets. The assistant still uses its public room-advice API.
- Browser check on localhost: opened the assistant on the staff sign-in screen and navigated to the welcome dialog with the panel still open. The test browser had no signed-in staff session. Signed-in role coverage used component tests.
- Frontend ESLint and production build passed (existing chunk-size warning). Full component suite: 1115 passed, 0 failed, 0 skipped, including 23 chat tests.

## 30/11/2026 · Entry screen on its own URL (UI-11, D-43)
- Owner request: removed "Khách đã có tài khoản? Đăng nhập" from the entry screen; `/` is always the entry screen and "Tìm phòng" opens the home page at `/timphong`, so Back returns to the choices. Logo, breadcrumb "Trang chủ", 404 link, "Khu vực" and "Liên hệ" lead to `/timphong` (owner choices 30/11/2026). Spec 30-frontend UI-11 and 00-overview D-43 updated.
- Frontend ESLint and build passed; full component suite 1121 passed, 0 failed. Browser check on localhost: / shows the choices without the guest line, Tìm phòng → /timphong, Back → / with the choices.

## 30/11/2026 · Select photos on the room detail page (UI-23, ROOM-07)

- The first photo in the room's ordered gallery is the main image. With multiple photos, the strip below Share lets visitors switch the main image in place. On small screens the strip scrolls horizontally. The main image opens the existing keyboard-accessible lightbox at the selected photo.
- Verified the staff Room images action already supports uploading and ordering up to ten photos. Uploads use the existing backend signature, browser-to-Cloudinary transfer and room attachment request.
- Manual check: open a room with at least two photos, select its last thumbnail, open the main photo, then close it with Escape.
- Frontend lint and production build passed. Full frontend component suite passed 1125/1125. Corrected the existing footer test to check its documented minimum (11 px) with the current 14 px footer.

## 30/11/2026 · Homepage booking callout typography (UI-21, KIT-02/11)

- Reduced the Taviraj heading from a 54 px maximum to a responsive 28–36 px range. Both section labels use sentence case at 14/20 px. Descriptions and contact text share Manrope at 16/24 px.
- Manual check: open /timphong#dat-lich at desktop and phone widths and compare the heading, two labels, contact links and booking action.
- ESLint and build passed. Frontend suite: 1125/1126. The Q3-A/AUTH-10 footer integration test also timed out on an isolated retry waiting for the old phone text. Browser visual verification was unavailable.

## 30/11/2026 — Floating contact and back-to-top controls (FE-CHAT-03, KIT-05)

- The existing assistant launcher has two expanding rings while closed. A localized 44 px arrow appears after 80 px of document scrolling, shows reading progress and scrolls to the top. Reduced motion disables the pulse and makes the return immediate.
- Manual check: scroll halfway down /timphong, check the half-circle, open and close the assistant, then activate the arrow.
- Frontend lint and production build passed. The new interaction test passed. Full suite 1125/1127: the public footer contact check and the signed-in language-switch check timed out. The language-switch check also timed out in isolation. Browser animation timing could not be visually compared with KRIK.

## 30/11/2026 — Raise the floating actions (FE-CHAT-03, KIT-05)

- Matched the supplied screenshot proportions with a 56 px lower inset and 48 px between actions. The assistant keeps its height as the arrow appears. The mobile room booking bar uses an 84 px inset plus the device safe area.
- Manual check: scroll /timphong and a mobile room detail page. Check both actions and reopen chat.
- Lint and production build passed. Reran affected test files with bounded concurrency after the initial resource failure. Only the previously recorded public footer contact timeout remained.

## 30/11/2026 — Public contact and footer (UI-21, AUTH-10)

- The homepage contact section shares the dark footer background, with a short divider, hotline and public email. Social channels appear together in the footer copyright row. Other public routes provide the email link in the footer.
- Manual check: open /timphong#dat-lich on desktop and mobile, check the telephone and email links, and scroll to the social links below. On /phong, find the email in the footer.
- Frontend lint and production build passed. Full component suite passed 1127/1127. The updated public contact integration test and homepage checks also passed separately.

## 30/11/2026 — Group public footer information (UI-11, UI-21, AUTH-10)

- Grouped the address, viewing support and social channels in three desktop columns. Navigation and copyright share a lower row. On phones the groups stack. The homepage booking callout now has one action, with phone and email shown once in the shared footer.
- Manual check: visit /timphong#lien-he at desktop and phone widths, then open the telephone, email, room and area links.
- Lint and production build passed. Full run 1125/1127. Updated the two outdated layout/copy expectations and reran both files, 17/17 passed. Local browser preview unavailable.

## 30/11/2026 — Direct header actions and footer addresses (UI-11, UI-21, LOC-03)

- Contact links directly to the current page footer. The language button displays the destination language and toggles in one click. Listed all three building addresses from the project seed and aligned the upper separator with the lower footer rule.
- Manual check: visit /timphong, use Contact, compare both rules and the three addresses, then switch to English and back. On /dang-nhap, a typed phone number should survive both switches.
- Lint and production build passed. Four checks in the full run still expected old navigation, address markup or an implicit initial locale. After updating the expectations, the three affected files passed 58/58. The footer address test also passed.

## 30/11/2026 — Current language on the public header (UI-11, LOC-03)

- The button shows the active language. Click Tiếng Việt to switch to English, or English to switch back to Vietnamese.
- Updated PublicLayout.tsx and ex3-language-switch.test.mjs. Lint and production build passed. Frontend component suite passed 1127/1127.
- Manual check: on /timphong, click the language button twice and check both the page and its label after each click.

## 30/11/2026 — Public building locations (UI-11, BLD-05, PUB-02, ROOM-07, LOC-01)

- The public header and footer open `/khu-vuc`. A real street map precedes the searchable building directory. A district pin opens the sole matching building or filters the directory when several buildings share it.
- All public room pages contribute building IDs. The public building endpoint supplies addresses and amenities; gallery photos come from the building's public rooms. Cards label illustrative fallback images. Buildings without mapped district coordinates remain in the directory.
- Frontend lint and production build passed. The full frontend run passed 1130/1130 and the final focused navigation, language, and directory run passed 24/24.
- Chrome checked the built app with fixture API responses and a map-renderer fixture at desktop and 360 px. Checks covered header navigation, both pin behaviours, photo paging, directions, a failed map load and retry, and keeping an unaccented search when switching to English. This environment could not fetch the live map CDN.
- Manual check with Internet and the local API: open `/timphong`, choose Khu vực, zoom the map, open a building and compare its address and room photographs with `/toa/:id`.

## 30/11/2026 — Google Maps building selector (UI-11, BLD-05, LOC-01)

- The selector on `/khu-vuc` opens one owner-supplied Google Maps embed at a time. Cầu Giấy is selected initially, followed by Đống Đa and Hoàng Mai. All three pins remain available when the public room directory is empty.
- Updated the map, directory, styles and translations. The directory still uses public room and building data for its district filters, details and gallery.
- Frontend lint and production build passed. The full frontend suite passed 1130/1130, including the three focused directory tests. All three complete embed URLs were found in the production bundle.
- Manual check pending: open `/khu-vuc` and select each building. The supplied Đống Đa pin is labelled “RoseShop - Nguyễn Hằng CS2” and the Hoàng Mai pin is labelled “3 Đ. Giáp Bát”. The local browser connection was unavailable for visual verification of live Google imagery.

## 30/11/2026 — Focus indicators across layouts (UI-08, KIT-05)

- The app and component preview track pointer and keyboard interactions. The kit and layout styles use a shared focus ring. Clicking or tapping suppresses the outer ring in normal colors. Keyboard navigation displays a contrasting 2 px outline, including on the dark footer.
- Chrome checked the built app with local API fixtures. The building selector at `/khu-vuc` had a 0 px ring after a mouse click and a 2 px deep green ring after Shift+Tab. The login field passed mouse, touch, typing, invalid-border and forced-colors checks. Guest, tenant, manager and Boss account buttons passed click and Tab checks.
- Frontend lint and production build passed. The full frontend suite passed 1131/1131 and the focused form and public page tests passed 37/37.
- Manual check: open `/khu-vuc`, click **Chọn tòa**, choose a building and use Tab or Shift+Tab to return to the selector.

## 30/11/2026 — Staff navigation and search (UI-13, KIT-09, LOC-01)

- The Boss and manager rail, toolbar and quick search use the public header's deep green lettering on ivory. The active section and current account avatar use ivory on deep green. The toolbar has a single current-language toggle and an outlined notification bell.
- The search title and input stay in view while the results scroll. Chrome checked the production build at 1400 px and 360 px with Boss and manager fixtures. The checks covered text and icon colors, both language directions, Ctrl+K, filtering, permission-specific results, navigation and Escape.
- The first full frontend run passed 1131/1132. The language test had captured a button from the anonymous session before the auth provider remounted it. Updated the test to query the rendered control. The focused staff layout and language run passed 27/27.
- Frontend lint and production build passed. The full suite rerun with three concurrent workers passed 1132/1132 with no skips.
- Manual check: open `/ql/tai-khoan`, switch the language twice, then use Ctrl+K and choose Tòa nhà.

## 30/11/2026 — Public header type (KIT-16, UI-11)

- Unified public navigation links and buttons at Inter 16/24 px, weight 600. Check the five labels at /phong and /timphong on desktop and in the compact menu.
- Lint and build passed. Full frontend run 1130/1131. The pricing approvals file passed all 36 tests when rerun separately.

## 30/11/2026 — Staff header alignment (UI-13, KIT-15)

- Reproduced a 9 CSS pixel step at `/ql/nhan-su` in Chrome. The fixed sidebar started at the viewport edge, while the toolbar started inside the browser's default 8 px body margin and painted a separate border.
- The staff layout now starts at the viewport edge. On desktop the logo and toolbar share a grid row and one divider. The sidebar menu scrolls independently underneath it.
- Chrome checked the route with a Boss fixture at widths of 360, 760, 761, 900, 1516, 1600 and 2000 px. All desktop measurements had zero vertical difference between the logo and toolbar. The header and navigation stayed aligned during page scroll and with a taller toolbar. The compact menu, keyboard search and print visibility checks passed.
- Frontend lint and production build passed. All 1133 frontend tests passed, including the staff header divider regression.
- Manual check: open `/ql/nhan-su` and compare the divider under the logo and toolbar before and after scrolling.

## 30/11/2026 - Staff sidebar color (UI-13, KIT-09)

- The desktop navigation below the logo and the expanded mobile menu share the sage background of the active section tab. The selected navigation item uses ivory text on dark green.
- Chrome verified the Boss personnel page and the manager buildings page at 1400 and 360 px. The desktop navigation extended from the header divider to the bottom of the viewport. The compact menu opened and closed with the same navigation colors.
- Frontend lint and production build passed. All 1133 frontend tests passed with no skips, including the 19 staff layout tests.
- Manual check: open `/ql/nhan-su` as Boss and compare the navigation background with the active personnel tab. On a narrow screen, open the menu to check the same color.

## 30/11/2026 - Staff header logo divider (UI-13)

- Removed the desktop logo rail's end border. Chrome verified that the logo and toolbar meet on the same ivory surface at 1400 px for Boss and manager, and checked the compact menu at 360 px.
- Frontend lint and production build passed. All 1133 frontend tests passed with no skips.
- Manual check: open `/ql` on desktop and inspect the space between the wordmark and the search button.

## 30/11/2026 - Rooms favicon (KIT-10)

- Added a small Rooms arch and key favicon to both frontend entry points.
- Frontend lint and production build passed; all 1133 frontend tests passed with two concurrent workers and no skips. Both built HTML pages reference the SVG, which was rendered at 16 px for inspection.
- Browser preview could not connect to the local development server in this environment. Manual check: open the site after deployment and inspect its browser tab; refresh if the old icon is cached.

## 30/11/2026 - Guest and tenant headers (UI-13, KIT-16, LOC-01)

- Guest and tenant routes now use the same header styling as `/timphong` for the wordmark, link colors, typography and compact menu. Both portals show a single language button and retain their role-specific links and sign-out action.
- The guest appointments page has a page heading and groups the empty message with its room search link. The search and retry actions fit their labels.
- Chrome compared the local production build of `/timphong` with guest appointments, guest account and tenant invoices at 360, 1120, 1121, 1241 and 1400 px. Both languages passed. The Vietnamese room search action measured 106 × 44 px. Desktop menu links cleared the logo and the header fitted the viewport.
- Frontend lint and production build passed. All 1146 frontend tests passed, including the guest and tenant language test in both directions.
- Manual check: compare `/timphong` with `/toi` and `/thue/hoa-don` using the appropriate accounts. Switch languages and open the compact menu.

## 30/11/2026 - General sign-in links (FE-LP-04, AUTH-16, UI-11)

- The entire existing-account prompt on sign-up links directly to `/dang-nhap`. A `WRONG_PORTAL` response at either restricted entry displays a localized explanation and the same plain login link. The tenant Google sign-in and email-code verification use the same feedback.
- Chrome followed both links on the local production build with simulated API refusals. The existing-account link measured 47 px high on desktop (1400 px, English) and phone (360 px, Vietnamese). The general login opened without a portal, a return parameter or the previous error.
- Frontend lint and production build passed. All 1149 frontend tests passed with no skips after the UI-30 test was updated to check the new login error component.
- Manual check: click the prompt at `/dang-ky`, then try an existing guest account at each restricted login and follow the link in the message.

## 30/11/2026 - Public page margins (UI-11, UI-21, KIT-16)

- The public header, main content and footer share responsive horizontal margins. The viewing invitation aligns its text with the logo and its desktop action with the navigation. Featured room and district cards use three columns on wide screens, including when only one result is available.
- On a 1920 px Chrome viewport, the logo and footer moved from 308 px to 64 px from the left edge. The viewing invitation moved from 461 px to 64 px. On a 360 px viewport, all three start at 16 px.
- Chrome checked both languages at seven widths (360–1920 px) with fixture data. The desktop booking action and last social icon reached the expected right margin. The catalog, area directory, building detail, room detail, sign-in and sign-up pages passed the same margin and overflow checks at both endpoints.
- Frontend lint and production build passed. All 1149 frontend tests passed with no skips.
- Manual check: open `/timphong#dat-lich` in a wide desktop window and compare both sides of the invitation with the header and footer. On a phone, check the stacked action and compact menu. Compare the same outer margins on `/phong`, `/khu-vuc` and `/dang-nhap`.

## 30/11/2026 - Public FAQ footer (UI-11, UI-21, KIT-10, LOC-01)

- Three expandable answers guide visitors to room selection, their viewing appointments and tenant invoices. The first answer starts open. The footer uses the map's three published locations and links each address to the matching district in the room catalog.
- The ivory wordmark and arched window stand out against the dark-green footer. The public contact link goes directly to the support details on desktop and mobile.
- Chrome verified the Vietnamese and English footer at 360, 390, 768, 1024, 1440 and 1920 px. The checks covered keyboard operation, district filters, the protected invoice link and clearance for floating controls.
- Frontend lint and production build passed. The final frontend suite passed all 1149 tests with zero failures and zero skips.
- Manual check: visit `/timphong#dat-lich`, expand the second and third questions, then switch languages and use the addresses and contact links.

## 30/11/2026 - Signed-in page margins (UI-07, UI-13, KIT-16)

- The guest and tenant shells now use the same outer margins as the public header and page content. Previously the main area stopped at 1200 px, the header had a separate inset and the body retained its default margin.
- The guest and tenant account pages use the existing responsive account grid. The staff toolbar and main area fill the available width beside the sidebar. Contract printing removes the workspace padding.
- Chrome checked 51 routes at 360 and 1920 px with fixture accounts and local API responses, including tenant invoice details, both contract print layouts and the sign-in page for a protected tenant URL. At 1920 px the tenant logo and invoice list have matching 64 px gutters, and at 360 px both have 16 px. Additional checks across the compact-menu threshold covered both languages and scrollbars on the longer account page.
- Frontend lint and production build passed. All 1150 frontend tests passed, with zero failures and zero skips, including the added regression for the shared page margins.
- Manual check: open `/thue/hoa-don` while signed in as a tenant, compare the logo with the invoice list at desktop and phone widths, then check `/thue/tai-khoan`, `/toi` and `/ql/nhan-su` with their respective roles.

## 01/12/2026 - Account button in the headers (KIT-17, UI-11, LOC-01)

- New kit component `AccountMenu`: a button with a person icon drawn for the kit, opening a small menu on click (never hover), closed by Escape (focus back on the button), a click outside or a menu choice. `RoomsHeader` has a new `account` slot kept beside the compact menu toggle.
- Owner decisions (01/12/2026): public, guest, tenant and staff headers all get it. Signed out: "Đăng nhập", "Đăng ký". Public signed in: "Trang của tôi", "Tài khoản của tôi", "Đăng xuất". Guest, tenant, staff: "Tài khoản của tôi", "Đăng xuất". Staff shows the name and role beside the icon on desktop (icon only at 760 px and below). The staff initials link and every separate sign-out button are gone; the tenant and guest navigation no longer list "Tài khoản".
- Owner accepted the three assumptions (guest nav also drops "Tài khoản"; the saved entry choice no longer affects the header; no current-page mark on the account button) and asked to remove `readEntryChoice`, now deleted. `saveEntryChoice` still stores the choice for the entry screen.
- Spec: KIT-17 added to `31-ui-kit.md`; the UI-11 corner-button sentence and the layout table in `30-frontend.md` updated.
- Browser check (local dev, no API): `/phong` at 360 px keeps logo, Menu and account on one row, the menu stays inside the viewport (no horizontal scroll), Escape closes and returns focus; 1440 px in English shows "Account" with "Sign in" / "Sign up". Staff and tenant headers were not opened in the browser (no API running); they are covered by the layout tests.
- Frontend lint and build passed. Suite: 1151/1155 pass, 0 skipped; the 4 failures also fail on the clean HEAD (TenantHomePage greeting, real tenant screen titles, two FE-P3-04 contract-create cases). Two other old failures were fixed by adding the missing `./tenant.css` stub to the layout test loaders.

## 01/12/2026 — Public home, first Stitch frame (UI-20, UI-21, PUB-01, PUB-06)

- Scope chosen by the owner: only the visible portion of `/timphong` in `public-home_01.png`, from the header through the four benefit cards. The 2560 × 2856 reference determines desktop proportions. Existing Rooms colors and photography apply.
- Home-specific navigation, two-line headline and portrait image, the four-field search form and the four benefit cards use the same outer edge on desktop. The header and hero share a localized 3D coming-soon dialog. Language and alternate portal entrances are available in the homepage account menu.
- The district and budget filters retain their query behavior. Room types come from the public filter catalog; the availability field has one vacant option. The featured building name comes from the featured room. Its advertised vacancy count uses the total for that building, including when the response contains only one page item. The three site-wide statistics still come from public locations. No mock security, fee or appointment guarantees were inserted.
- Manual review: open `/timphong`, compare the header, photo, search row and four cards to the first frame, try both 3D controls, then filter by district, budget and type. Check the four fields on a phone. A live browser screenshot was unavailable; desktop alignment was compared using the original image dimensions and responsive CSS.
- Final verification: frontend ESLint and production build exited 0 (1379 modules, 21.04 s); Vite reported its bundle-size advisory. Git whitespace check passed. Automated tests are left to the owner as requested.

## 01/12/2026 — Public home, building areas through footer (UI-21, PUB-02, KIT-11, LOC-01)

- Applied `public-home_03.png` and `public-home_04.png` to the lower part of `/timphong`. Three district cards link to filtered public rooms; the map link opens the building directory. Published addresses remain visible with no vacancies. Public data supplies available-room counts, building descriptions, room photos and starting prices; fallback photos carry the illustration label.
- Added the numbered rental process and three illustrated resident stories. The owner selected the mockup quotations and a visible disclosure of their illustrative names and content, in Vietnamese and English.
- The owner's inquiry form takes name, phone/Zalo and one of the three mapped buildings. It opens an addressed, prefilled email for the visitor to review and send. General phone and Zalo links use the configured public contacts. The homepage footer has four columns with the existing FAQ in a disclosure.
- Manual review: open `/timphong#khu-vuc`, follow the map and district links, then compare the steps and stories on desktop and mobile. Open `/timphong#dat-lich`, enter a name and phone, choose a building and inspect the email draft. Verify the footer anchors, FAQ and English version.
- Frontend lint exited 0. Production build transformed 1385 modules in 15.59 s, with Vite's bundle-size advisory. Git whitespace checks passed. The owner is running the functional tests. Live visual verification is pending because the browser could not connect to localhost from this session.

## 01/12/2026 - Public home, interactive buildings and vacant rooms (UI-21, ROOM-05, PUB-01, PUB-02, LOC-01)

- Replaced the featured-room strip on `/timphong` with the two sections in `public-home_02(1).png`. The header and hero now link to `#mo-hinh-3d`. The viewer uses the owner's v14 geometry for Đống Đa, Hoàng Mai and Cầu Giấy, including the two ground-floor rooms in Cầu Giấy. The owner approved leaving the existing untracked draft directory in place.
- The model supports rotation, individual floors, clickable room labels, a whole-building view and a three-building overview. Public availability is matched by mapped building, floor and room code. Public rooms without a matching model slot have separate links. Unlisted slots carry no occupancy claim. Both languages use the same data and controls.
- The three-card vacancy preview at `#phong-trong` uses public rooms, district counts, room detail links and the shared saved-room list. The link to the full catalog retains the selected district.
- Frontend lint passed for the application, excluding the archived drafts. Production build passed (1395 modules, 21.89 s) with Vite's bundle-size advisory. Syntax checks passed for all six updated test files. The owner is running the functional tests. A live browser comparison was unavailable in this session.
- Manual check: open `/timphong#mo-hinh-3d`, switch to Cầu Giấy, choose the ground floor and inspect both rooms. Switch to the whole building and select a room pin. Under `#phong-trong`, filter by district, save a room and follow its viewing link.

## 01/12/2026 - Room photo and information popup (UI-21, PUB-02, LOC-01)

- Owner requested room selection to open a popup. The model's room pins, floor controls, selected-room button and off-plan public rooms now open the kit modal. Homepage vacancy cards use the same preview and retain modified-click navigation and independent saved-room controls.
- The preview fetches the selected public room by its real ID, sorts its gallery by image order, and shows price, deposit, area, floor, occupancy limit, room attributes, furniture and building amenities. Thumbnail and previous/next controls select the main image. Its actions lead to the existing detail and viewing page.
- Unlisted model slots and public endpoint 404 responses show an unavailable message. Other failures provide retry. Loading and no-photo states are localized. The kit handles modal focus, Escape and page scroll locking.
- Manual check: select a listed room on the 3D model, inspect its photos and room information, switch images, close with Escape, and reopen through its room control or vacancy card. Select an unlisted model slot and check the message. Test both languages and a phone width.
- Functional tests remain with the owner as requested. Validation results are recorded below.
- Verification: frontend lint exited 0. Production build exited 0 (1397 modules, 21.94 s), with the existing bundle-size advisory. Git whitespace check passed. Live browser verification was unavailable in this session.

## 01/12/2026 - Publish inventory for the three homepage buildings (UI-21, ROOM-05, PRC-04, RATE-01)

- Owner requested the building-list button to open the room catalog already filtered by building and authorized reasonable sample specifications and reuse of old photographs. Verified the existing link `/phong?buildingId=<id>`, URL parsing and API filter already implement that navigation.
- Added `Source/backend/scripts/publish-model-rooms.mjs` to publish the existing DD01, HM01 and CG01 buildings against the exact 55 slots in the homepage model catalog (12, 21 and 22 respectively). Existing HOLD/ACTIVE rooms are skipped. Existing prices and photos are retained. Missing specifications and approved prices are filled. Missing electricity/water rates are supplied with approval records and audit logs, superseding pending and future plans where required. Existing Rooms room photography is copied to separate verified Cloudinary assets per room.
- The sample values use studio/loft layouts, 24–32 square metres, 2–3 occupants and new room rents roughly 3.2–4.9 million VND. Rooms with established data retain that data. Model photography is identified as temporary in the sample descriptions.
- Execution was attempted using the configured environment, but Prisma returned DATABASE_UNREACHABLE before any data was applied. Localhost HTTP reads also failed with EACCES. Publishing and verification of all three buildings therefore remain blocked by connectivity.
- Node syntax check passed. Backend lint exited 0 with 0 errors and four existing array-sort warnings in pricing/notification tests. Owner retains functional verification.
- Manual continuation from Source/backend: `node --env-file=.env scripts/publish-model-rooms.mjs`, then refresh `/timphong` and check each building list link, preselected building filter and room popup photos. The script prints created/occupied/public counts for each building and can resume after partial photo uploads.

Reviewer report for the publishing script — DUYỆT về mã nguồn

- Mỗi tòa được cập nhật trong transaction, khóa tòa và phòng trước khi thay đổi. Phòng có hợp đồng HOLD/ACTIVE được bỏ qua.
- Giá phòng và đơn giá mới thay thế các đề xuất đang chờ cùng các giá tương lai theo PRC-04/08 và RATE-01.
- Ảnh được sao chép thành asset riêng cho từng phòng. Chạy lại tiếp tục ảnh thứ hai còn thiếu, giữ ảnh hiện có.
- Điều kiện công khai dùng lại publicRoomWhere, áp dụng ROOM-05 cho cả ba tòa.
- Chưa xác minh trên database hoặc Cloudinary. Lần chạy báo DATABASE_UNREACHABLE trước khi áp dụng dữ liệu. Không còn phát hiện chặn trong mã nguồn được rà soát.

## 01/12/2026 - Compact transparent room gallery controls (UI-21)

- Owner requested smaller, transparent image navigation in the room popup. Removed the opaque caption panel and outlined circular buttons. Previous/next controls are 28 px with an 11 px counter, transparent surfaces and a text shadow over the photograph.
- Changed only `room-preview-dialog.css`. Manual check: open a room popup with multiple photos, inspect the small controls over the main image, then switch photos in both directions.
- Verification: frontend lint and production build exited 0 (1397 modules, 24.03 s), with the existing bundle-size advisory. Git whitespace check passed. Direct visual verification remains with the owner.
- Follow-up: owner requested a darker color. The transparent gallery controls now use the shared deep-green text token and a bold counter, with a subtle light shadow for contrast over photos (UI-21).
- Darker-control verification: lint and build exited 0 (1397 modules, 21.17 s), with the existing bundle-size advisory. Whitespace check passed.

## 01/12/2026 - Header language and display currency (UI-21, LOC-01)

- Owner requested the globe/divider/VND control in place of the homepage model navigation item, between contact navigation and account. The public header now has one compact preference popup for Vietnamese/English and VND/USD. It closes on Escape or an outside click. On narrow screens the account retains its icon while the preference control stays on the header row.
- Owner selected an illustrative fixed exchange rate of 1 USD = 26,000 VND. Currency choice persists locally and updates price displays in public cards, the homepage search budget choices, 3D building information, room preview, room details, public rate tables, estimated costs and chatbot public-room cards. API values and numeric catalog filters use VND. The popup discloses the sample exchange rate in both languages.
- Added feature files DisplayPreferences.tsx, display-preferences.css and display-currency.ts. Public price components use the display hook. CostBreakdown accepts an optional formatter so its public caller can use USD. The established default remains available to other callers.
- Verification: frontend lint and production build exited 0 (1400 modules, 19.56 s), with the existing bundle-size advisory. Three focused currency tests passed, covering approved rate, small rates, zero, invalid amounts and VND formatting. Full functional checks remain with the owner. Browser rendering was not verified directly.
- Manual check: open /timphong, inspect the globe control before account, change language and currency independently, check the vacancy and room popup prices, refresh and confirm the choice persists. Check Escape, click outside and the header at phone width.
- Suggested commit: feat(public): add language and currency preferences (UI-21, LOC-01).

## 01/12/2026 - Room detail reference layout (UI-23, UI-24, ROOM-07, VIEW-01/08/21)

- Applied the owner's room-detail image to `/phong/:id`. The room title and actual address are above the main photo. A vertical thumbnail rail sits beside it, with the facts strip and description below. The booking card starts at the room heading in the right column. Its rent, deposit, minimum term and contact come from existing data. Mobile stacks the columns and retains the booking jump button.
- The header uses the homepage proportions and language/currency control with account. Its 3D navigation item is absent. The schedule action points at the room booking panel. The main photo exposes a fullscreen affordance; existing keyboard, focus restoration and image selection behavior are retained. Photo order follows sortOrder.
- Today, tomorrow and weekend shortcut buttons use API availability. Another-date disclosure exposes the complete month calendar. Whole-hour choices, sign-in, overlap handling and booking confirmation continue through the existing form.
- The screenshot also includes Video Call. A single question about viewing method was sent to the owner and remains pending. No video-call flow has been added. Reference-only directions, furniture sizes, update timestamps and marketing guarantees were not inserted as room facts.
- Functional testing remains with the owner. Manual check: open a public room, compare desktop and phone layouts, select thumbnails, open/close fullscreen with keyboard, use the date shortcuts and choose another date. Inspect rent in both currencies and the header schedule jump.
- Verification: frontend lint exited 0 and production build passed (1400 modules, 19.14 s), with the existing bundle-size advisory. Final targeted ESLint and whitespace checks passed after the room header and semantic facts markup adjustments. Direct browser comparison is pending.

## 01/12/2026 - Room equipment and monthly fee reference (UI-23, ROOM-08/10, PUB-03)

- Owner requested the room-information reference image. Added RoomEquipment.tsx and the three-column icon grid for actual room furniture and labelled building amenities. Secondary labels distinguish room equipment from shared facilities. Card names remain the entered values. The grid becomes two and then one column on smaller screens.
- Room details pass the actual rent into RateTable to enable a four-column monthly fee table. Rent, all electricity tiers, water unit and each service unit are shown with measurement and effective-date notes. Future rate notices and the API's monthly estimate remain visible. RateTable callers without a rent continue using the established list.
- The equipment grid and table replace the previous comma-separated furniture and amenity tags. The description section appears only when it has content. Both language dictionaries include the new labels, and the existing display-currency formatter applies to the table.
- Reference-only brand specifications, new-item and contract guarantees, free-vehicle quotas and example prices were not added to room data. The owner's data supplies the displayed entries.
- Manual check: open /phong/636 and inspect the equipment cards and four table columns below the gallery. Compare current electricity tiers and water/service units with the published rate data, switch currency, and check the table's contained horizontal scroll on a phone. Functional testing remains with the owner.
- Verification: frontend lint and production build exited 0 (1401 modules, 17.96 s), with the existing bundle-size advisory. Final targeted ESLint and git whitespace checks passed. The visual comparison on localhost remains for the owner.

## 01/12/2026 - Site-wide visual reference, excluding entry (UI-21, KIT-16, LOC-01)

- Owner selected the current /timphong as the visual reference for every application page and explicitly retained the entry screen. Added the common kit stylesheet site-theme.css, imported from the official components entry point. Public/authentication, guest, tenant and staff layout roots opt in through data-rooms-ui. Startup/error guards use the same surfaces.
- Shared controls now use the homepage's deep-green primary actions, ivory/sage surfaces and four-pixel control corners. Working-area headings use Taviraj and body copy uses Manrope. Cards, input surfaces, tables, dialogs, account panels, reports and meter cards share padding, border treatment and typography. Selection and late-meter indicators remain explicit. Public and portal gutters align header and content edges with the homepage reference.
- Every public route uses the reference header and four-column footer. Language/currency controls and account navigation appear in the common public header. Footer links to the process and inquiry form use /timphong anchors from other pages. Guest and tenant portals keep their role destinations, and the staff workspace uses the sage navigation rail with the common controls and typography.
- The entry root has no design marker. Git diff against HEAD confirms EntryScreen.tsx, entry-screen.css and the original functional.css are unchanged. The common stylesheet is scoped to screen media and marked layout roots, covering detail and error routes through the same layout boundaries.
- Static review covered the public/auth routes and the /toi, /thue and /ql route trees, including the screen and print boundaries. Functional verification remains with the owner. Native browser connection failed with a missing pipe, so screenshots and computed-layout checks could not be completed in this session.
- Manual review: compare /phong, /khu-vuc, /dang-nhap, /dang-ky and /phong/636 with /timphong. With each role, review /toi, /thue, /thue/hoa-don, /thue/yeu-cau, /ql, /ql/phong, /ql/hop-dong, /ql/bao-cao and account pages at desktop and phone widths. Reopen / and compare its entry screenshot.
- Suggested commit: style(app): unify screens with public home reference (UI-21, KIT-16).
- Final verification: frontend lint exited 0. Production build exited 0 (1402 modules, 14.63 s), with the existing bundle-size advisory. Git whitespace check passed.

Reviewer report — DUYỆT về mã nguồn

- Không có phát hiện chặn trong phạm vi rà soát.
- Các layout public, guest, tenant, staff và màn hình kiểm tra phiên đều nhận data-rooms-ui. CSS dùng chung giới hạn theo marker và media screen.
- Entry tại / không nhận marker. EntryScreen.tsx, entry-screen.css và functional.css không có thay đổi nội dung so với HEAD.
- Header/footer công khai dùng quy tắc của /timphong. Menu theo vai trò và các guard gọi luồng hiện có.
- CSS có xử lý màn hình nhỏ, hàng điều hướng người thuê ở chiều rộng trung gian, trạng thái phòng được chọn và cảnh báo chốt số muộn.
- Chưa xác minh ảnh chụp hoặc kích thước tính toán trên trình duyệt vì kết nối native pipe không khả dụng.

## 01/12/2026 - Consultation CTA and header text feedback (UI-21, KIT-15, LOC-01)

- Owner requested the header scheduling CTA to become Tư vấn ngay and open the quick inquiry section in the supplied image. The CTA now points to /timphong#dat-lich from all public pages, including room details, with the English label Get advice.
- Owner clarified that header interaction feedback should change text color. Added shared text feedback for hover, press, current section and expanded menus. Menu labels use a contrasting shade derived from the current tomato/deep-green tokens. The dark consultation CTA uses sage text for interaction feedback.
- PublicLayout passes the current fragment to RoomsHeader. Contact navigation uses the current page's footer fragment through the SPA link handler. Fragment selection is reflected in aria-current, and duplicate page destinations mark one navigation item as current.
- Three focused behavior tests passed for full-path fragment selection, fragment-only links and unique current-page indication. Manual review: hover the header items, click Contact, open the account and currency menus, then click Tư vấn ngay from /phong/636 and confirm the page scrolls to the consultation form. Check the English labels too. Direct browser validation remains unavailable in this session.
- Suggested commit: feat(header): link consultation CTA and add text feedback (UI-21, KIT-15).
- Verification: frontend lint exited 0; production build passed (1402 modules, 22.83 s) with the existing bundle-size advisory. All three navigation-state tests passed. Final CSS parser and git whitespace checks passed.

## 01/12/2026 - Public at-home services layout (UI-21, LOC-01)

- Owner requested replacing the duplicate viewing header link with Dịch vụ tại nhà and a new layout based on the supplied service reference. Added public route /dich-vu and a footer service link. The route uses the shared public header/footer and current palette.
- Added PublicServicesPage.tsx and public-services.css. The introduction has a left text/actions column and right photo. The catalog shows five cards in a three-column desktop grid and two/one columns at smaller widths. Filters select cleaning, drains, curtains, mattress or furniture, with an accessible result count. Existing Rooms imagery carries illustration labels.
- Asked the owner in one batch about inquiry delivery and pricing. [ASSUMPTION] The reviewable first version uses contact-for-quote and the established email-draft approach. These choices remain editable when the owner replies. Each card opens the kit dialog with its service selected. The hero dialog starts with an empty service choice. Contact name/phone are required; building, room and description are optional. Submission opens an encoded mailto draft addressed to Roomsviet@gmail.com for the visitor to review and send.
- Manual check: open /dich-vu from the header, compare its hero and five-card layout to the reference, select each filter and return to All. Open the general inquiry and a specific card, inspect the selected service, complete name/phone and inspect the email draft. Check Vietnamese/English and a phone width.
- Build initially caught an incorrect illustration translation key, corrected to the existing home.illustration key before the final verification. Functional testing remains with the owner; direct browser comparison is unavailable in this session.
- Suggested commit: feat(public): add at-home services page (UI-21, LOC-01).
- Final verification: frontend lint and targeted ESLint passed. Production build exited 0 (1404 modules, 15.11 s), with the existing bundle-size advisory. Services CSS parser and git whitespace checks passed.

## 2026-12-01 - SVC-01..06 service callback flow

The public at-home services popup now requires full contact/building/room/service details and matches the phone against the ACTIVE contract signer or a current registered roommate. Verified requests persist in a dedicated table and appear for the scoped manager/Boss at /ql/yeu-cau?group=services, with call links and NEW/CONTACTED/DONE handling. No email is sent. Existing entry, home consultation email and unrelated contract/settings work remain intact.

Checks: backend 42/42 focused tests, frontend 21/21 focused tests, embedded DB constraints 138/138, migration replay of all 16 prior migrations plus the new one passed with existing data preserved, lint/typecheck/frontend build passed. Reviewer approved after the concurrent residency recheck fix. The configured DB connection is denied in this environment, so its migration and live verification remain pending. Full report, files, assumptions and deployment/manual steps are in docs/change-service-inquiries/PROGRESS.md.

### 2026-12-02 - SVC migration owner confirmation

The owner reported successful deployment of the service inquiry migration using the backend's installed Prisma 6 CLI. The database deployment blocker is cleared by that report. No additional agent-run live checks or functional acceptance are claimed. The owner will verify public submission and the scoped staff service inbox. Documentation-only update; no tests rerun.

## 2026-12-02 - tenant header navigation distribution (KIT-16, UI-21)

- Owner asked to spread the tenant header navigation through the available width because it was crowded on the right. The owner explicitly approved proceeding while keeping the unrelated uncommitted public-room-detail.css change.
- Changed Source/frontend/src/layouts/tenant.css only for application styling: above 1120 px the primary nav is a growing flex row with space-evenly distribution and bounded gaps. The language/account controls stay at the right edge; existing mobile/menu breakpoints remain in effect. No logic, routes, colors or entry styles changed.
- Updated docs/spec/31-ui-kit.md with this tenant-specific desktop rule and this progress record. No new assumptions or business decisions.
- Verification: npm run lint exited 0; npm run build exited 0 with 1407 modules, 24.06 s build and the existing bundle-size advisory. node --test --test-concurrency=1 tests/p2/header-navigation-state.test.mjs tests/p3/fe10-13-tenant.test.mjs passed 16/16 with 0 failures. git diff --check on the changed CSS passed.
- Direct visual comparison could not run because the computer-use native pipe is unavailable. Manual verification: reload /thue on desktop, check even link spacing and aligned right-side language/account controls in Vietnamese and English, then check that the compact menu still opens at phone widths.
- Suggested commit: style(tenant): distribute header navigation (KIT-16, UI-21). The owner verifies and commits.

## 2026-12-03 - dedicated public contact page (UI-25, UI-21, LOC-01)

- Owner requested a separate Contact page using the supplied reference. The consultation form should use the same simple handoff as the homepage quick enquiry. The owner confirmed that all four support topics share the existing Rooms contact phone.
- Added Source/frontend/src/pages/public/PublicContactPage.tsx and features/public/public-contact.css. The page has the introduction/support badge, four support cards, a left advice form and right email/three existing building addresses/Google map. The four cards use the API phone; no sample department numbers, fictional offices, 24/7 staffing or response-time guarantees were published. Building controls switch the existing owner-supplied embeds.
- Registered /lien-he in app/routes.tsx. PublicLayout header/footer Contact links now open it; the Get advice CTA opens /lien-he#tu-van. The current contact navigation remains marked when viewing its form. Existing entry, homepage quick enquiry and service request behavior remain intact.
- The client-only form validates required name/phone and optional email/message, then opens an encoded draft to Roomsviet@gmail.com with all entered details and the chosen topic. Its hint explains that the customer reviews and sends through their own email app. It creates no booking, service request, API write or database row. No dependency, backend or schema changes.
- Added VI/EN contact copy and tests/p2/public-contact.test.mjs. Updated ui-11-navigation and auth-guards expectations/stubs for the new route and current header/account structure. During the wider guard run, old fixtures also assumed an H2 heading and a single paragraph on the tenant overview; expectations were aligned with the existing H1 and greeting without changing application authorization or tenant behavior.
- Verification: npm run lint exited 0. npm run build exited 0, 1447 modules, 17.58 s, with the existing bundle-size advisory. node --test --test-concurrency=1 tests/auth-guards.test.mjs tests/p2/public-contact.test.mjs tests/p2/ui-11-navigation.test.mjs tests/p2/header-navigation-state.test.mjs passed 54/54, 0 failures and 0 skips. Six new contact cases cover shared real contact data, encoded draft contents/no API writes, validation, all three map embeds, phone loading failure/retry, and header destinations/current state.
- The initial form callback assigned window.location.href and was rejected by React Compiler's immutability lint; it now calls location.assign. A card test initially assumed article markup instead of querying the kit card class. Both were corrected, then the relevant checks passed. The browser native pipe is unavailable, so direct screenshot comparison was not performed.
- Files in this task: the new contact page/CSS/test; app/routes.tsx; layouts/PublicLayout.tsx; shared/i18n/vi.ts and en.ts; tests/auth-guards.test.mjs and tests/p2/ui-11-navigation.test.mjs; docs/spec/30-frontend.md, docs/LESSONS.md and this progress log. Concurrent staff-chat page/style/progress edits were preserved.
- Assumptions: email and message are optional, following the reference's required marks on name/phone; the default topic is rental advice. Existing Rooms contact/address data is used throughout.
- Manual check: open /lien-he from the public header, compare the four cards and form/sidebar to the reference at desktop and phone widths, test VI/EN, switch all three maps and click a phone link. Fill the advice form, inspect the email draft and its recipient, and check that Get advice opens the form section. Functional acceptance remains with the owner.
- Suggested commit: feat(public): add dedicated contact page and advice form (UI-25, UI-21, LOC-01). No commit or push was made.

## 2026-12-03 - Đống Đa ground-floor parking (UI-21, ROOM-04)

- Updated the public 3D scene and Vietnamese/English floor selector to show motorbike parking on DD01 floor 1. The illustrated floor has marked bays and four sample bikes. It has no bookable room slots.
- Production room deactivation remains pending. The database connection and browser control were unavailable in this session. DD01 room records 101 and 102 require the existing staff lock workflow and its HOLD/ACTIVE protection.
- Verification: frontend lint and production build passed, with the existing bundle-size advisory. The targeted ground-floor test passed 1/1. The earlier homepage run exposed a pre-existing timeout in the matching-room booking-link test.
- Manual check: open /timphong, choose Đống Đa, then Tầng trệt · Khu để xe. Confirm the parking bays are shown instead of room slots.
- Suggested commit: fix(public): model Dong Da ground-floor parking (UI-21, ROOM-04).

## 2026-12-03 - portal type/control scale and larger floating actions (KIT-16, UI-21, CHAT-09)

- Owner asked to align /thue and /ql typography and dimensions with the supplied /timphong screenshot and enlarge the small floating chat/return-to-top controls. Owner approved retaining the staged auth/model/dictionary/document edits while this work proceeds.
- Changed Source/frontend/src/components/site-theme.css: portal-scoped body 16–20 px, controls 16–22 px, labels 14–18 px, buttons/inputs 48–58 px, larger section headings, table copy and status text. Staff rail/toolbar/search/account/navigation and the tenant desktop wordmark/header use the reference's scale. Mobile limits remain explicit. Existing functional.css stays intact; more specific portal rules override its old 14 px defaults. The scope excludes entry and print. Chat-owned buttons/inputs retain their own styles.
- Changed Source/frontend/src/features/public/chat-widget.css: shared size variables give app launcher/avatar/arrow dimensions 64/50/54 px on desktop and 56/44/48 px below 680 px. Entry retains 52/40/44 px. The arrow is centered under the launcher; the hidden-arrow offset uses the actual arrow-size variable to keep the launcher level. The expanded conversation panel is not resized.
- Updated docs/spec/31-ui-kit.md and this progress log. No application logic, API, schema, dependency or route changes; no new business assumptions. Staged work from other tasks was retained and not staged/committed by this task.
- Verification: frontend npm run lint exited 0. Focused tests passed 69/69, 0 failed, 0 skipped: node --test --test-concurrency=2 tests/p2/header-navigation-state.test.mjs tests/p2/cp2-staff-layout.test.mjs tests/p3/fe10-13-tenant.test.mjs tests/p6/chat-widget.test.mjs. git diff --check for the two CSS files passed. Frontend build verification is recorded below after the final type-scale adjustment.
- Live URL fetches for /timphong, /thue and /ql returned unavailable from the web tool. No authenticated production or direct browser geometry check is claimed. Source and the owner's reference screenshot were used; the browser native pipe was already unavailable in this session. Verify visually at 1920/1440 px and a narrow phone in VI/EN before acceptance.
- Manual check: refresh /thue and /ql, compare header wordmarks, page headings, form controls, tables, tabs and side navigation to /timphong. At 360 px check menu/account access and no sideways overflow. Scroll to show the larger arrow; check chat stays level when the arrow appears/disappears, opens normally and the arrow returns to the top. Entry and printed contracts retain their established sizes. The live site needs deployment of these local changes.
- Suggested commit: style(ui): align portal scale and enlarge floating actions (KIT-16, UI-21, CHAT-09). Owner verifies and commits.
- Final build after setting the portal control scale to 16–22 px exited 0: 1447 modules, 23.09 s; existing bundle-size warning only. No new assumptions. The changes remain local and uncommitted by this session.


## 2026-12-03 - shared homepage typography across application pages (KIT-16, UI-21)

- The owner reported that public search, areas, services, contact, tenant and staff/Boss screens still looked smaller and used different fonts from /timphong. The earlier portal-only adjustment missed fixed page/component sizes. No unrelated work was present at task start.
- Added the homepage's fluid type tokens to components/rooms.css and the final screen layer components/typography.css, imported after layouts/functional.css. Manrope is the body/form family, Taviraj 500 the heading family and Inter the navigation family. All four layouts opt in; entry and contract /in routes stay outside the new type scope.
- The homepage hero, reason cards and search use the same tokens. Resolving these variables reproduces their previous CSS exactly. Public content now shares those heading/body/control levels; application page headings use the homepage section level and internal card/dialog headings use its card level. Replaced legacy page copy sizes with scoped semantic variables and original fallbacks, including account, buildings, rooms, contracts, invoices, pricing, notifications, viewings and tenant records/activity. Shared dialog/search/menu text also follows the scale. Compact image-gallery controls and chat retain their own dimensions. Report axes use the shared caption size and a wider value axis.
- Changed file groups: components/rooms.css, site-theme.css, new typography.css; main.tsx; the four layouts; features/accounts, auth, buildings, contracts, dashboard, invoices, managers, meters, notifications, pricing, rooms and viewings CSS; public hero/reasons/search/catalog/area/building/room-detail/booking/services/contact CSS; ReportChart.tsx; tenant activity/profile/viewing/record CSS; docs/spec/31-ui-kit.md, docs/LESSONS.md and this progress log. No API, database, dependency or business-rule changes.
- Verification recorded before the connection interruption: frontend lint exited 0; production build passed with 1448 modules in 17.66 s and the existing chunk-size advisory. The full frontend suite and a later build lost their exec sessions when the local executor restarted; no full-suite result is claimed. After reconnection, lint exited 0 again. Final focused-test/build outcomes are recorded below.
- Static verification: after substituting shared token values, home-hero.css, home-search-stitch.css and public-home-reasons.css equal HEAD; the generated main CSS places the final shared type after functional rules (offset 193377 after 92882 in that build). Entry/print source files were not modified. git diff --check passed before the last small review fixes and is repeated at the checkpoint.
- Browser limitation: installed Chrome's headless probe exited 2147483651 without rendering; direct computed-style, screenshot and overflow verification could not be completed. No visual acceptance is claimed. Manual check: compare /timphong with /phong, /khu-vuc, /dich-vu, /lien-he, /thue and /ql in Vietnamese/English at 1920/1440 px and 360 px. Check titles, descriptions, field labels/inputs, room cards, tables, dropdowns, search/edit/confirmation dialogs and uploader hints. Confirm compact gallery arrows remain small, chat works, entry is unchanged and printed contracts retain their original typography.
- Assumptions: no new business assumptions. The same homepage semantic levels are reused according to their role rather than giving every heading the hero headline size.
- Suggested commit: style(ui): unify application typography with homepage (KIT-16, UI-21). The owner verifies and commits; no commit or push was made.

### Independent reviewer - full report on the final code snapshot

KẾT LUẬN: **DUYỆT**

Phạm vi: thay đổi chưa commit · **39 file · +301/-202 dòng**, gồm file mới typography.css.

#### Lỗi chặn

Không còn lỗi chặn được xác nhận trên snapshot cuối.

#### Nên sửa

Không có đề nghị sửa thêm bắt buộc từ lượt rà soát này.

#### Ghi chú

- Các phần thiếu được phát hiện khi rà soát đã được bổ sung: nội dung dialog, uploader, lời chào workspace và tiêu đề tìm kiếm tại Source/frontend/src/components/typography.css:29, :67, :70; menu tài khoản và lựa chọn hiển thị tại :5, :12.
- Tiêu đề request/thông báo của tenant đã dùng token body, tránh nhỏ hơn phần mô tả: Source/frontend/src/pages/tenant/tenant-activity.css:35.
- Tổng tiền tenant đã dùng token card và giữ tabular-nums: Source/frontend/src/components/typography.css:101.
- Phạm vi áp dụng phù hợp yêu cầu: layer mới nằm trong @media screen; entry không nhận marker và các route hợp đồng /in loại marker. Đã đối chiếu Source/frontend/src/components/typography.css:4, Source/frontend/src/layouts/PublicLayout.tsx:60, Source/frontend/src/layouts/TenantLayout.tsx:16, Source/frontend/src/layouts/StaffLayout.tsx:80.
- Không giữ nhận định về footer cũ: Source/frontend/src/layouts/PublicLayout.tsx:79 truyền biến thể home cho mọi public route ngoài entry; guest và tenant không render footer này.
- Không xác nhận lỗi CSS variable trên tick của biểu đồ. Recharts hiện tại đọc cỡ chữ đã tính qua getComputedStyle trước khi đo: Source/frontend/node_modules/recharts/lib/cartesian/CartesianAxis.js:345.
- Đây là **rà soát tĩnh**. Tôi không chạy lint, build, test hoặc trình duyệt theo phân công; vì vậy không xác nhận bằng thực nghiệm việc không tràn ngang ở 360 px. Cần kiểm tra trực quan desktop/mobile và trạng thái mở dialog/menu trong lượt xác minh của phiên chính.

#### Đã kiểm

- Đọc git status, toàn bộ diff của 38 file tracked và toàn bộ file mới Source/frontend/src/components/typography.css.
- Đối chiếu cascade/import trong main.tsx, components/index.ts, rooms.css, site-theme.css, layouts/functional.css, layouts.css, tenant.css, Navigation.css, AccountMenu.css.
- Đọc các call site liên quan: bốn layout, StaffQuickNav.tsx, ConfirmDialog.tsx, AppChatLayout.tsx, routes và CSS tenant/public liên quan.
- Đối chiếu docs/spec/31-ui-kit.md — KIT-02, KIT-05, KIT-16, UI-21 — và phần layout/UI của docs/spec/30-frontend.md.
- Không sửa file, không commit, không đọc PLAN.md.

### Final checkpoint verification

- Frontend lint after reconnection exited 0. Focused regression completed: node --test --test-force-exit --test-concurrency=1 tests/p2/header-navigation-state.test.mjs tests/p2/cp2-staff-layout.test.mjs tests/p2/public-contact.test.mjs tests/p2/ui-11-areas.test.mjs tests/p3/fe10-13-tenant.test.mjs tests/p6/chat-widget.test.mjs. Output: tests 78, pass 78, fail 0, cancelled 0, skipped 0, duration 14941.651 ms. This is the focused run, not a full-suite pass.
- Separately, tests/p2/ui-23-room-detail.test.mjs reported a failure in UI-23 / VIEW-01 (calendar/account sign-in gate, 69153.4192 ms). Its six preceding cases and following responsive CSS case passed, but the worker remained open and was interrupted. A retry with a runner timeout also remained open and was interrupted; no successful retry is claimed. The test mounts RoomDetailView and ViewingForm directly, without the changed layout components, and those two TSX files were not changed by this typography task. The booking case needs separate diagnosis; no test was skipped or changed to make the result green.
- Final production build and whitespace results are appended after completion below.

- Final production build exited 0 after every code/review fix: 1448 modules, 19.40 s, existing bundle-size advisory only. Generated main-ZKFBY0G1.css keeps the shared typography after the legacy functional layer (194354 after 92955). Final git diff --check exited 0. The 78-case focused run, visual limitation and unresolved UI-23 case above are the final verification status.


## 2026-12-03 - public rent price emphasis (KIT-09, UI-22, UI-23)

- Owner requested more obvious information hierarchy, especially a red advertised price on the supplied room-detail screenshot. Git was clean at task start.
- Added the shared --rooms-price-text (#C13525) token in components/rooms.css. Screen rules in components/site-theme.css apply it to room-detail rent, the base-rent fee row, preview dialogs, catalog/generic room cards, homepage room/building prices and the mobile booking price. Sage/photo price areas receive an ivory backing; the monthly unit, deposit and utility amounts stay secondary. RoomCard.tsx wraps catalog rent in strong and identifies the generic rent amount without changing its data or formatter.
- Red-to-ivory contrast calculated at 5.06:1 (#F7F5EF) and 5.21:1 (#FCF8EE). This is a numerical contrast check, not a browser screenshot check. Entry, print, staff/tenant financial amounts and header colors are outside the changed selectors. No dependency, schema or business-rule changes; no new business assumptions.
- SEO audit: the current frontend index.html has a shared title and meta description; the inspected public source has no per-room canonical/JSON-LD or dynamic metadata. This checkpoint changes visual hierarchy and semantic strong markup, not technical SEO metadata, and claims no ranking benefit.
- Files: Source/frontend/src/components/rooms.css, site-theme.css, features/public/RoomCard.tsx; docs/spec/31-ui-kit.md and this log.
- Checks: npm run lint exited 0. node --test --test-force-exit --test-concurrency=1 tests/p2/display-currency.test.mjs tests/p2/ui-22-building-filter.test.mjs tests/p2/fe-p2-15-search.test.mjs passed 26/26, failed 0, skipped 0 (6982.8299 ms). Final build result is recorded below.
- Manual review: refresh /phong and a room detail, open the room preview, compare the homepage room/building price cards, and check the narrow-screen booking bar. Confirm that only advertised rent is red, its unit is quieter, it remains readable on sage/photos, VND/USD displays still agree, and long amounts wrap within the price area. Direct browser verification is still unavailable in this session.
- Suggested commit: style(public): emphasise advertised room rent (KIT-09, UI-22, UI-23). Owner verifies and commits; no commit or push was made.

- Final build exited 0: 1448 modules, 17.91 s; existing bundle-size advisory only. Final git diff --check exited 0.

## 2026-12-04 — Public room discovery (FE-P2-14/15, UI-20..23)

Homepage inventory is localized and derived from current districts. Vacancies follow search, the illustration is labelled, and the redundant availability selector is removed. The catalog collapses filters at 700px and supports removable selections. The room preview booking link opens the booking panel. Room photos and missing-photo cards were outside scope.

Changed PublicHomePage, RoomSearch, RoomFilters, RoomPreviewDialog, RoomDetailView, page styles, VI/EN dictionaries and the homepage regression suite. Frontend lint/build exited 0. Focused homepage/catalog tests: 44 passed, 0 failed. Local browser preview timed out. Manual check: at 390px apply and remove a district, change sort, then open a room preview and follow each action.

## 2026-12-04 - Vacancy preview motion (FE-P2-14, KIT-05)

The vacancy link focuses its trigger before opening the native dialog. Pointer opening and dismissal use 180 ms and 120 ms transitions. Keyboard and reduced-motion interaction are immediate. The loading view reserves the same 4:3 photo area as the loaded room.

Changed EditDialog, HomeVacantRooms, RoomPreviewDialog and room-preview-dialog.css. Frontend lint and production build passed. Manual check: open a vacancy on /timphong with slow networking, dismiss it with the close button, then repeat with Enter/Escape and reduced motion.

Verification: the 24 homepage tests passed. The full frontend run last reported UI-22 and did not return a final count during the checkpoint. Visual timing still needs a browser check.

## 2026-12-04 — Homepage hero reference (FE-P2-14, UI-20)
Updated PublicHomePage.tsx and home-hero.css. Restored the localized intro, moved live inventory below the actions, and applied the reference ivory gradient and bronze accents to the homepage hero and header subtitle. Check /timphong on desktop and mobile. Frontend lint/build exited 0, focused homepage tests passed 24/24. No visual comparison on the updated build.

## 2026-12-04 — Homepage tomato accents (FE-P2-14, UI-20, KIT-09)
Updated home-hero.css to use the kit tomato for display text and the 3D icon, its darker red for small labels, and 3–13% tomato tints for the intro background. Frontend lint/build exited 0. Homepage tests passed 24/24. Manual check: compare the header subtitle, hero eyebrow, emphasized heading and background on /timphong.

## 05/12/2026 · Khung chat nổi (CHAT-01, KIT-16)

- Khung hội thoại ở góc phải rộng tối đa 460 px, cao tối đa 640 px. Trên điện thoại, khung chừa lề ngang và tính chiều cao theo vùng hiển thị, nút mở chat và thanh đặt lịch.
- Kiểm tra chatbot đạt 34/34. Mở chatbot trên trang tìm phòng và trang chi tiết phòng để đối chiếu kích thước.

## 05/12/2026 · Hội thoại nổi và nút Dừng (CHAT-09, CHAT-12)

- Căn tin nhắn và gợi ý ngay trên ô nhập khi khung còn khoảng trống.
- Nút Dừng hủy yêu cầu và trả ô nhập về trạng thái gửi ngay. Kết quả đến muộn của lượt đã hủy được bỏ qua. Kiểm thử chatbot đạt 34/34, gồm trường hợp phản hồi muộn.

## 05/12/2026 · Bố cục và kiểu chữ chi tiết phòng (UI-23, UI-24, KIT-16)

- Cột ảnh và cột đặt lịch chia chiều rộng theo tỷ lệ 1,85:1 trên desktop. Bố cục chuyển thành một cột ở 1.050 px trở xuống.
- Các trang chi tiết phòng dùng Manrope cho tiêu đề và nội dung. Liên kết, nút và mục mở lịch đổi màu chữ khi rê chuột. Kiểm tay tại /phong/655 với giá, đơn vị theo tháng, thời hạn và các nút chọn ngày, giờ.

## 05/12/2026 · Chữ và avatar trong khung chat nổi (CHAT-09, KIT-16)

- Cỡ chữ tin nhắn tối thiểu 17 px, câu gợi ý và ô nhập tối thiểu 16 px. Bên trái lời chào và mỗi phản hồi của trợ lý có avatar ROOMS 30 px.
- Kiểm tra CSS bằng Edge cho kết quả 17/16/16/30 px. Bộ kiểm thử chatbot đạt 34/34. Mở khung chat trên /timphong, chọn một câu gợi ý và xem avatar bên cạnh phản hồi.

## 05/12/2026 · Bỏ giới hạn lượt hỏi trợ lý (CHAT-03, CHAT-21, CHAT-31, A-29)

- Bỏ hạn mức theo giờ cho trợ lý khách, người thuê và nhân viên. Ô nhập tiếp tục hoạt động sau câu thứ mười. API nhận tối đa chín cặp hỏi đáp gần nhất cùng câu hỏi mới.
- Kiểm thử các dịch vụ trợ lý đạt 46/46, kiểm thử giao diện chat đạt 34/34. Có thể gửi câu thứ 11 trong cùng hội thoại để kiểm tra.
2026-12-06 · UI-11 / ROOM-07 · Added the DD01 exterior and four reusable five-photo sets to the public catalog. Room-specific uploads take precedence over the shared sets.
2026-12-06 · ROOM-05 / PUB-01 · Excluded 101 and 102 at Cau Giay, Dong Da and Hoang Mai in the shared public-room database query, before counts and pagination.
2026-12-06 - UI-25 / PUB-02 - Building detail uses the search result grid, room cards and favorites. Frontend lint, build and seven focused tests passed. Backend focused run: 17 passed, 50 HTTP checks blocked by local socket EACCES.
2026-12-06 - UI-25 / BLD-04 - Building detail lists available rooms by floor and natural room code. All five building detail tests passed, including ordering across floors.
2026-12-06 · UI-11 / ROOM-07 · Added CG01 and HM01 exterior photos and four shared room galleries per building, matched by floor and room position.
2026-12-06 - UI-11 - Area building dialogs group thumbnails with the main photo, show compact amenities and align both navigation actions. Area tests passed 3/3.

## 2026-12-06 — Room detail gallery overflow (UI-23, ROOM-07)
Changed public-room-detail.css to constrain desktop thumbnails to the gallery row and scroll the rail vertically. Mobile uses horizontal scrolling. A Chromium layout fixture with 20 images measured no overlap with facts at 1422px and 504px. Gallery/lightbox tests passed 2/2. Frontend lint and build exited 0. Manual check: on /phong/653 scroll the thumbnails to the last photo and select it.

## 06/12/2026 · Tổng quan quản lý theo thiết kế mới (UI-13, NOTI-06, RPT-01/02/04/06)

- `/ql` đặt ngày và lời chào cạnh bộ chọn tòa. Hàng đầu có vòng lấp đầy, số tiền đã thu và còn phải thu, cùng các lối tắt lấy số đếm từ API. Bên dưới là lịch hẹn, công việc vận hành và nhóm yêu cầu, phê duyệt. Mục duyệt giá và báo lỗi đã chuyển Boss chỉ xuất hiện với Boss.
- Thẻ công nợ dùng số tiền quá hạn do API cung cấp. Doanh thu theo tháng và tổng còn phải thu có kỳ khác nhau. Nhãn cập nhật dùng thời điểm tải dữ liệu của trang.
- Mã giao diện ở `StaffHomePage.tsx`, `DashboardCharts.tsx`, `dashboard.css`, `layouts.css`, `StaffQuickNav.tsx` và `staff.ts` trong `Source/frontend/src/`.
- Kiểm thử liên quan đạt 96/96. Bộ frontend toàn bộ đạt 1.201/1.229, còn 28 ca lỗi. Lượt xem trên trình duyệt bị ngắt. Kiểm tay ở `/ql` với Boss và Quản lý, đổi tòa và kiểm tra các lối tắt trên desktop và ở 360 px.

## 06/12/2026 · Cân chiều cao Lịch hẹn mới (UI-13, VIEW-07, NOTI-06)

- Khi có hai cột, đáy thẻ Lịch hẹn mới ngang đáy nhóm Khách cần gọi. Khung xem trước chỉ hiện những dòng vừa trọn và giữ tổng số của API. Màn hẹp hiển thị tối đa ba dòng. Thẻ lịch trùng giờ nằm dưới hai cột.
- Nút Xem tất cả lịch hẹn mở `/ql/lich-hen?status=NEW`. Danh sách bao gồm lịch quá giờ và có phân trang. Thứ tự trong phần xem trước theo API.
- Lint và build đạt. Kiểm thử nhóm tổng quan và lịch hẹn đạt 62/62, gồm thu giãn số dòng và mở trang sau của danh sách. Ba quy tắc CSS kiểm tra đều có trong bản build. Kiểm tay ở `/ql` với từ năm lịch Mới trở lên, thu hẹp cửa sổ, đối chiếu đáy hai cột và mở danh sách từ nút cuối thẻ.

## 06/12/2026 · Nhà & phòng cho Boss và quản lý tòa (UI-13, BLD-02, ROOM-01, PRC-12)

- **Tòa nhà** hiển thị từng tòa với địa chỉ, quản lý, cách tính nước và số phòng thực tế. Boss có thể mở hộp thêm tòa. Boss và quản lý phụ trách có thể lưu số tầng, số phòng dự kiến và ghi chú nội bộ.
- **Phòng** nhóm phòng theo tòa và tầng. Chọn một phòng để xem ảnh, giá, tiện ích và trang bị. Ngăn chỉnh sửa bên phải cho phép quản lý ảnh, thuộc tính và ghi chú của riêng phòng. Số phòng trống và số phòng đang thuê của tòa lấy từ API báo cáo.
- **Đơn giá và Duyệt giá** hiển thị giá đang áp dụng, đơn vị tính, các bậc điện và lịch sử. Boss đối chiếu giá cũ với đề xuất trong ba tab Chờ duyệt, Đã duyệt và Từ chối.
- **Tệp chính** gồm các trang trong `Source/frontend/src/pages/staff`, biểu mẫu tòa/phòng, `RoomGrid.tsx`, `RoomInspector.tsx`, các thành phần giá trong `features/pricing`, `property-workspace.css`, kit hộp thoại/ảnh và bản dịch. Backend thay đổi schema và migration Prisma, các module `buildings`, `rooms`, `pricing`, `reports`, phép đọc các trường nội bộ và kiểm thử liên quan. Đặc tả được cập nhật ở tài liệu 11, 12, 30 và 31.
- **[ASSUMPTION]** Hai số dùng kiểu số nguyên PostgreSQL như các trường đếm hiện có. Số phòng dự kiến là thông tin lập kế hoạch. Số phòng thực tế lấy từ các bản ghi phòng.
- **Cơ sở dữ liệu** có migration `20261206000000_staff_property_details`. Đã chạy thử trên PostgreSQL nhúng có sẵn tòa và phòng, giữ được mô tả công khai, lưu độc lập từng ghi chú, chấp nhận 0 phòng dự kiến và thực thi cả hai ràng buộc. Bộ kiểm tra database đạt 166/166. Việc áp dụng lên database đang chạy thuộc bước triển khai.
- **Trình duyệt** dùng ứng dụng thực với API mẫu ở 360 và 1440 px. Đã kiểm tra bốn tab bằng cả tiếng Việt và tiếng Anh, hộp tạo tòa, chọn phòng 602, ghi chú của đúng phòng, đơn giá nước được điền sẵn và đề xuất bị từ chối chỉ đọc. Lưới có hai cột trên điện thoại và bốn cột trên desktop. Ngăn sửa rộng tương ứng 360 và 510 px. Bốn tab vừa chiều ngang ở cả hai kích thước. Đã kiểm tra cả màu chữ của tab đang chọn, tab còn lại và nền xanh đậm của thanh bên.
- **Kiểm thử liên quan** đạt 246/246 frontend (174 ca về bố cục, tòa, phòng, ảnh và giá, cộng 72 ca về quyền, dữ liệu và trạng thái tải) và 128/128 backend chạy độc lập với kết nối HTTP (75 ca tòa/phòng/báo cáo/quyền riêng tư, 53 ca giá). Lint và build của cả hai ứng dụng trả mã 0. Backend lint báo bốn cảnh báo. Vite cảnh báo kích thước bundle.
- **Bộ toàn phần** đạt 1.204/1.232 frontend, còn 28 ca lỗi ở các màn công khai, đăng nhập, điều hướng và hợp đồng người thuê. Đợt trước ghi nhận 1.201/1.229. Backend đạt 2.041/3.363, trong đó 1.321 ca không kết nối được HTTP nội bộ (`connect EACCES`), và một ca ở hợp đồng (`CON-02`) chưa đạt.
- **Kiểm tay** ở `/ql/toa-nha`. Với tài khoản quản lý, chọn tòa được giao, lưu ba trường mới rồi mở lại. Chọn hai phòng cùng mã ở hai tòa để kiểm tra ghi chú và ảnh của từng phòng. Với Boss, mở Đơn giá, chọn Sửa, rồi đối chiếu một đề xuất trong Duyệt giá.
- **Commit đề xuất** `feat(staff): redesign property workspace (UI-13, BLD-02, ROOM-01, PRC-12)`.

### Rà soát độc lập

Số tệp và số dòng dưới đây được ghi tại thời điểm rà mã.

> **KẾT LUẬN · DUYỆT.** Đã rà 61 tệp chưa commit của UI-13, gồm 948 dòng thêm và 256 dòng bỏ. Các lỗi chặn phát hiện trong lượt rà đã được sửa. `git diff --check HEAD` trả mã 0.
>
> - **Schema và quyền riêng tư.** Migration thêm bốn cột nullable, giữ dữ liệu cũ và cho phép 0 phòng dự kiến. Prisma mặc định ẩn ghi chú và thông tin quy hoạch. API nhân viên mở đúng trường sau khi kiểm tra vai trò và phạm vi tòa. Đã đối chiếu `migration.sql:2`, `prisma.service.ts:15`, `buildings.service.ts:163` và `rooms.service.ts:225`.
> - **Tòa và phòng.** Bộ chọn tòa tải lại sau khi Boss tạo hoặc đổi tên tòa. Lưới phân biệt số phòng trên trang với số phòng hoạt động toàn tòa. Trình quản lý ảnh trong ngăn sửa đã dùng bản dịch. Đã đối chiếu `BuildingsPage.tsx:46`, `BuildingDetailPage.tsx:29`, `RoomGrid.tsx:21,37` và `RoomImages.tsx:32`.
> - **Đơn giá và duyệt giá.** Đơn vị nước theo đúng tòa, kể cả sau 100 tòa đầu. Hộp xác nhận nêu số tiền hoặc các bậc điện. Đề xuất quá hạn hiện đúng nhãn và chỉ cho từ chối. Hai tab lịch sử chỉ đọc. Đã đối chiếu `water-mode.ts:14`, `ApprovalCard.tsx:104,124` và `ApprovalsPage.tsx:46`.
>
> Đây là kết quả rà mã độc lập. Kết quả lint, test, trình duyệt và trạng thái áp migration trên cơ sở dữ liệu đang chạy cần ghi riêng trong báo cáo checkpoint.

### 06/12/2026 · Kiểm tra trên rooms.id.vn sau commit `06e6da3`

- Với tài khoản Boss, lưới phòng hiển thị dữ liệu của cả ba tòa. Danh sách tòa trả HTTP 500 ở `GET /api/v1/buildings`, kể cả sau khi bấm Thử lại. Ngăn sửa phòng 601 của Hoàng Mai cũng trả HTTP 500 ở `GET /api/v1/rooms/650`. Cả hai màn báo “Có lỗi xảy ra, vui lòng thử lại sau”. Ba danh sách Chờ duyệt, Đã duyệt và Từ chối tải được.
- Chạy lại 183/183 kiểm thử frontend liên quan và 166/166 tình huống PostgreSQL nhúng. Với dữ liệu thử có sẵn, hai truy vấn đọc cột mới báo `42703` trước migration. Sau khi áp migration trong bộ thử, cả bốn cột đọc được, hai ràng buộc tồn tại và cả hai mô tả cũ được giữ nguyên.
- Trên nhánh Production của dự án Supabase Rooms, mã dự án khớp cấu hình và phòng 601 Hoàng Mai khớp ID 650 trên website. Trước khi sửa, database thiếu cả bốn cột và hai ràng buộc mới. Lịch sử Prisma có 0 bản ghi cho migration này và 0 migration đang dang dở.
- Đã áp riêng `20261206000000_staff_property_details` theo xác nhận của chủ dự án. SQL Editor thực hiện thay đổi schema và ghi lịch sử Prisma trong cùng một giao dịch. Truy vấn sau giao dịch xác nhận đủ bốn cột nullable đúng kiểu, hai ràng buộc đã được kiểm chứng và đúng một bản ghi hoàn tất có SHA-256 khớp tệp trong commit `06e6da3`. Số bản ghi trước và sau đều là 179 tòa và 360 phòng.
- Đã kiểm lại bằng tài khoản Boss trên rooms.id.vn. `GET /api/v1/buildings` và `GET /api/v1/rooms/650` đều trả HTTP 200. Danh sách hiện Cầu Giấy, Đống Đa và Hoàng Mai. Biểu mẫu sửa tòa Hoàng Mai hiện số tầng, số phòng dự kiến và ghi chú nội bộ. Ngăn sửa phòng 601 hiện ảnh và ô ghi chú của phòng. Cả hai biểu mẫu được đóng sau khi kiểm tra.

- UI-21 · Added Thanh Xuân to the 3D explorer with its approved facade, floor picking, five cutaways and room-specific reference photos.
- UI-21 · Hiển thị mã HD01 cho Hà Đông và TX01 cho Thanh Xuân trong bộ chọn tòa và bảng thông tin mô hình 3D.
- UI-21 · Đổi tên phòng Hà Đông thành 101–103 và phòng Thanh Xuân thành 101–105 theo thứ tự tầng. Giữ liên kết đến mặt cắt, gác lửng và ảnh gốc của từng phòng.

### 08/12/2026 - Room listing layout (UI-13, UI-22, UI-25)
- Search, saved rooms and building inventory use one room card per row. Near-viewport rentable and rented rooms reuse their public detail gallery. The building sidebar holds amenities, rates and contact details. Search price shortcuts reuse the existing price presets and preserve saved mode.
- Staff room lists show the cover, area and existing status, tenant and pricing information, grouped by building and floor with the existing pinned inspector.
- Frontend eslint and production build passed. Search, building filter, building detail and staff room suites passed 69/69 in a sequential run, including a new lazy gallery case. The complete frontend suite remains red (including login, home and room detail cases). Browser layout and production deployment have not been verified.

### 08/12/2026 - Account and staff page backgrounds (KIT-09, UI-40)
- Guest, tenant and staff layout roots and main content now share the catalog background. Removed section-specific page fills for the dashboard, property, task lists and chat.
- Frontend lint and build passed. The four layout and viewport test files passed 33/33. Verified the shared #f7f2e8 declaration and its four consumers in the compiled CSS.

- UI-21 (08/12/2026): added up to 12 px on each side of the public header brand at widths of 1024 px and above. Frontend lint, production build and all four discovery header tests passed.
- UI-21 (08/12/2026): removed the Rates & Contracts link from the public category menu in both languages. Frontend lint, build and 4/4 discovery header tests passed.
- UI-22: Search and saved rooms use a white background and compact filters below the header after scrolling. The search suite passed 22/22.

### 08/12/2026 — Five buildings in public discovery (UI-21, PUB-01, LOC-01)

The Hanoi vacancy preview prioritizes one available room from each mapped building. The 3D overview includes the Hà Đông and Thanh Xuân exteriors, and their model panels link to live room inventory. Public area cards and district filters use the supplied facade photos. Both footer locales list the districts from the location catalog.

Frontend lint and production build passed. The Phase 2 suites and approved-model suite passed 542 of 561 tests. The same 19 cases failed against the prior commit. All 45 focused homepage, header and model tests passed. The two exterior GLBs loaded and their overview hitboxes passed center-ray checks.

- UI-21 (08/12/2026): Homepage vacancy cards reserve a 3:2 frame for every photo and empty placeholder. Portrait and landscape photos crop to fill the frame. Frontend build and 33/33 focused homepage tests passed.

## UI-13 / KIT-16 · White staff workspace

Moved white surface tokens from administration to the screen-only staff layout. Aligned the overview header, property panels, tenant-management tables, billing cards, meter inputs and staff inbox with the shared page surface. Lint and frontend build passed; 70 focused tests passed. An isolated browser color probe could not start Chrome, so rendered colors have not been confirmed on an authenticated page.

- UI-07 / KIT-16 (08/12/2026): Tenant screens use a white canvas and cards, a compact header with public discovery brand proportions, and tomato accents for page titles, rent and invoice totals. Lint, CSS checks and 42 focused tests passed. The production build could not be verified because its outbound telemetry request was blocked.
- UI-21: Removed the tinted circle around the public header menu icon in its default, hover and expanded states. All four discovery header tests passed.

- UI-30 / AUTH-16 (08/12/2026): Compacted the tenant login into a two-column photo and form with a form-only mobile layout. Frontend lint and build passed. Focused login checks passed 25/26. The existing image-label expectation also conflicts with HEAD. The full frontend suite remains red. Local browser preview timed out.
- UI-21 / PUB-01: Homepage vacancies now rotate in a single row of three, two or one cards. District and nearby views use the full available inventory. Previous/next wrap, and seven-second rotation pauses during interaction. TypeScript, focused lint and 34 homepage tests passed.

- UI-21 / KIT-16 (08/12/2026): Restored responsive typography for the public services hero at roughly 90% of its earlier desktop scale. Frontend lint and 37 focused tests passed.

- UI-21 / RPT-01 (08/12/2026): The homepage shows the three public buildings with the highest collected revenue in the current Hanoi calendar month to date plus the two preceding months. The public response contains card data only. Full buildings qualify, and ties use ascending ID. The map still lists every mapped location. Backend ranking, HTTP and report suites passed 12/12; homepage and map tests passed 38/38. TypeScript and focused lint passed in both apps.

## 08/12/2026 — Nearby room distance (UI-20/PUB-01)

- Distance labels on nearby vacancy cards pulse red three times over 3.6 seconds and then stay red. Reduced-motion users see a static label.

## 08/12/2026 — Room booking card (UI-23 / UI-24)

- Matched the supplied rental panel reference with a cream card, grouped lease terms, compact date controls, centered booking action and contact row.
- UI-30 / AUTH-11 / AUTH-16: General login, staff login and registration now share the tenant login layout. Desktop uses the same centered two-column frame; at 740px and below the form is shown on its own. TypeScript, focused lint and all 75 focused authentication tests passed.
- UI-21: widened the category menu for the language and currency label and kept currency codes on one line. Frontend lint, production build and all four discovery header tests passed.
- UI-21 / CHAT-01 (08/12/2026): The 3D picker uses building codes and district names consistently. Floating chat opens above the sticky header and uses white conversation surfaces in both floating and expanded views. CSS layer checks, TypeScript, focused lint and 85 related tests passed.
- CHAT-01: Reduced the floating chat panel to 368 x 480 px maximum and the launcher to 52 px (48 px on phones). The panel reserves the discovery header clearance on shorter screens. Frontend lint, production build and 66 focused chat tests passed.

## 08/12/2026 — Landmark radius search (UI-21 / UI-22 / PUB-01)

- The public header accepts 31 fixed Hanoi landmarks or device location. It ranks five buildings by straight-line distance and applies the selected radius across the full filtered room catalogue before pagination.
- UI-21 / LOC-01 (08/12/2026): The home resident story strip scrolls continuously through ten illustrative stories, two for each published building. Desktop hover and a pause button stop motion. Reduced motion uses native horizontal scrolling. Lint, production build and focused Vietnamese/English DOM checks passed.
  Full frontend suite exited 1, including FE-P3-01/LOC-01/UI-12 (TenantContractsPage:vi). Local visual verification was blocked by browser access.
- UI-21: Removed the pause/resume button from resident stories. The strip still auto-scrolls and pauses on hover.
- UI-21: The home vacancy carousel uses clickable page dots, an elongated active indicator and a round pause/play control. All 28 homepage tests, frontend lint and production build passed.

## 08/12/2026 — Active radius label (UI-22)

- The catalog radius summary pulses red three times when the origin or radius changes, then stays red. Reduced-motion users see the static red label.
- UI-21: Home vacancies now advance every four seconds. The carousel test checks the interval and wraparound. All 28 homepage tests and focused lint passed.
- CHAT-08 / LOC-01: Updated the general chatbot budget suggestion to under four million in Vietnamese and English. All 35 widget tests passed, including the outgoing message check. Focused lint passed.
- UI-23 / UI-24: The room detail booking card now uses a white surface with paper-colored lease terms, date shortcuts and contact links. Frontend lint, production build and 11 related tests passed.

### ROOM-10 / PUB-06 · CP-1 · 08/12/2026

- Added the room label array and a transactional backfill. Historical bedroom counts remain available. Updated seed, model inventory, schema checks and specs. Deployment awaits CP-2 writers and owner approval.
- Verified Prisma validation and generation, backend build, 168/168 embedded DB scenarios, the migration on 7/7 representative rows and 40/40 seed tests. Backend lint completed with four warnings in other modules.
- Model publisher projection for newly created sample rooms (Studio / Housing / Apartment / Loft): DD01 12/6/6/0 across 12 rooms, HM01 20/11/10/1 across 21, CG01 20/10/10/0 across 20. These counts include every model slot and precede public availability checks. Live totals and HD01/TX01 vacancy totals have not been measured.

**Reviewer decision: DUYỆT CP-1.** Reviewed the schema, migration, sample-label helper, two room generators, seed tests, constraint checker and ROOM-10/PUB-06/UI-22 specs. The checker syntax finding was fixed. The legacy room service still writes a single type during create/update. Coordinate the migration and CP-2 rollout so old writes cannot leave stale or missing labels. Historical bedroom counts are preserved and only former LOFT rooms receive the loft label.
- Full backend run: 2,053 passed and 1,331 failed. HTTP tests reported EACCES on localhost. This was not a green run; the updated seed suite passed separately after fixing its fixture.

### ROOM-10 / PUB-06 · CP-2 · 08/12/2026

- Staff create and update accept distinct room labels, including an empty list to clear them. Updates with the labels omitted preserve existing labels. The legacy single-type writer and shared bedroom-count URLs remain supported.
- The public catalog serves Studio, Nhà ở, Căn hộ and Có gác xép in that order. Public and saved searches match the selected array member before counting and paging. Room projections and chatbot results include the labels.
- Focused verification: 97/97 catalog, DTO, staff service and chatbot tests plus the public service regression for overlapping labels, price, saved IDs, historical URLs and pagination. Backend build passed. Lint completed with four existing warnings in notifications and pricing.
- Manual check after deployment: assign HOUSING and LOFT to the same room, save, and query /api/v1/public/rooms?roomType=HOUSING and /api/v1/public/rooms?roomType=LOFT. Both searches should include that room when it meets the other public eligibility criteria.
- Reviewer decision: DUYỆT. The initial combined payload dropped an explicit historical bedroom count. Create and PATCH now preserve it and have regression tests. Reviewed catalog, DTOs, create/update, staff and public projections, membership checks shared by list and saved rooms, and the legacy form resubmission. Coordinate migration and API rollout to prevent legacy backend instances writing stale labels. Frontend editing and rendering remain CP-3.
- Full backend run during edits: 2,010 passed, 1,334 failed, 49 skipped. The log contained 1,331 localhost EACCES errors. The two combined-field regressions passed in the final focused run.
- Final broader room, building and chatbot checks: 361 passed; the two remaining room-detail routing cases encountered EACCES on localhost.

## 08/12/2026 — Manager public contact phone (ACC-04 / BLD-04)

- Boss can edit the public phone directly in the manager account drawer. Assigned buildings and their rooms read the manager contact through BLD-04, with the default contact on clear or deactivation.
- Verification: account UI 26/26, account update and building-contact services 36/36, malformed public phone HTTP check 1/1 using the in-process transport. Both apps build and lint completes (four backend warnings). Full frontend: 1143 passed, 130 failed. Full backend: 2016 passed, 1164 failed, 217 skipped; socket-based HTTP suites include loopback EACCES failures. Review: DUYỆT.

### ROOM-10 / PUB-06 · CP-3 · 08/12/2026

- The staff room form uses the UI kit checklist and saves every selected label. An untouched edit omits roomTypes, and deselecting the last label sends an empty array. On success the public cache is invalidated.
- Homepage, building, search and detail cards show the room labels in the selected language. The main and fixed filters take the four options from the API. A shared legacy bedroom-count link keeps its original query and displays a translated selection.
- Frontend lint and production build passed. The 106 focused tests for editing, public search, home and room details passed. The 20-test filter and form suite passed again after the bilingual label check was added.
- Manual verification after deployment: assign Housing + Loft to one eligible room, reopen its form, then find it under each label separately with the same building and price filters. Switch language and inspect the labels on its detail page.
- The full frontend suite exited 1. Its output includes PublicContactPage fixture import errors, loading timeouts and a TenantContractsPage title assertion. The focused room detail, editing and filter suites passed on the final changes.

## 08/12/2026 — Account detail refresh (ACC-02 / ACC-04)

- Display the account email and its verification status alongside the linked Google identity in the shared account drawer. Apply the saved account response immediately, then refresh the account list, history and detail.

## 10/12/2026 — Forgot password by phone or account email (AUTH-07 / AUTH-09 / UI-31)

- The recovery form follows the supplied layout and accepts either identifier. Both methods send the same one-use, 30-minute reset link to the account email and share a request limit.
- Owner decision: Boss can receive and use the link without email verification. Guests, tenants and managers need the account email marked verified. Google-only accounts use their existing sign-in flow.
- Changing an email or its verification status invalidates earlier reset links. Self-service email updates recheck role and active state under the account lock.
- Backend focused tests: 62/62. Frontend recovery flows: 16/16, account hint: 1/1, API/schema/account layout: 69/69. Both apps build, frontend lint passes; backend lint passes with three unrelated warnings. Live mail, browser appearance and PostgreSQL concurrency remain unverified.
- Reviewer: DUYỆT with the owner's Boss exception. Anyone who controls the stored Boss email can receive a reset link; previous incorrect verification flags cannot be independently validated by this code change.

- 2026-12-10 · KIT-15 / NOTI-06 / BANK-05: staff sidebar and section tabs show actionable dashboard totals and Boss unmatched bank transactions. Overview includes personal tasks due. Navigation shares the selected building and dashboard cache with the overview.
- 2026-12-10 · KIT-15: The staff sidebar Rooms logo links to /timphong for Boss and managers, with a matching accessible label.

## 13/12/2026 - Public account menu by session (FE-LOGIN-10 / UI-11 / KIT-17)

- Signed-out visitors on discovery pages can choose the tenant or staff login. A signed-in guest, tenant, manager or Boss sees only Home, Account and Sign out. Home and Account lead to that role's portal.
- Focused session, navigation and logout checks passed (13/13). Frontend lint and production build passed.
- Full frontend suite passed on rerun (1421/1421). The area dialog language check also passed in isolation after it failed during the first full run.

## 14/12/2026 - Rental step hover illustrations (FE-P2-14 / UI-21)

- Added the three supplied illustrations to the matching rental steps on /timphong. Mouse movement reveals a floating landscape preview. Touch keeps the text cards and reduced motion uses a stationary image.
- Frontend lint and production build passed. Full frontend suite passed (1428/1428). Chrome checks on the production build verified all three previews, switching, pointer leave, stable card bounds, reduced motion and hidden previews under emulated Pixel 7 touch input.

### Rental step preview placement (FE-P2-14 / UI-21)

- Keep the floating illustration outside the hovered card. It follows the pointer horizontally above the card and moves below when that side has more room and the top space is insufficient.
- Chrome verified all three images stay outside the active card, both placement directions, stable layout, reduced motion and touch. Frontend lint and build passed. The full suite passed on rerun with four workers (1428/1428).

### 3D viewer compass (UI-21)

- The compass in the upper-right corner follows the camera in exterior and floor views. Directions are relative to the model axes.
- Production build, scoped lint and all eight 3D model tests passed. Six Chrome checks covered placement, front and rear navigation, and cutaway transitions on desktop and mobile.

## 14/12/2026 · Public 3D room plan (UI-21, LOC-01)

- HomeModelExplorer and its styles place the floor selector above a separate camera control row and group the room codes in the information panel by descending floor. Vacancies have a green dot and rented rooms use a muted button. Public inventory and model picking still supply room identity and status. Updated the Vietnamese and English labels and the frontend spec.
- Chrome with mock Cầu Giấy inventory confirmed floors 6 then 5, four aligned room columns, separate control rows and a plan within the viewport at 1240 px and 360 px. All 28 focused home tests passed, including room previews for matching codes in different buildings. Frontend lint and production build passed.
- Manual check: open /timphong#mo-hinh-3d, select Cầu Giấy, select a floor and open a room code. No new business assumptions.
- Full frontend suite passed 1428/1428 with two workers.
- UI-21 (14/12/2026): Corrected the room plan buttons and legend to match the green vacant and red rented 3D markers. Checked computed dot colors in Chrome at 1240 and 360 px with mock inventory. Frontend lint, build and 1432/1432 tests passed.

### 14/12/2026 · FE-P2-14 / UI-21 / KIT-05 · Chuyển động trên trang tìm phòng

Áp dụng lựa chọn từ bản HTML cho 17 nhóm nút trên `/timphong`. Nút nhún trong 319 ms khi rê chuột, lấy focus bằng bàn phím hoặc bấm. Danh sách phòng giữ trang đầu 2.646 ms; khi chuyển trang, thẻ nâng lần lượt từ 25 px trong tổng cộng 2.000 ms. Trang kế tiếp giữ 2.646 ms trước vòng chuyển tiếp. Trang cũ mờ dần và bị khóa tương tác. Chế độ giảm chuyển động dùng điều khiển chuyển trang thủ công.

Frontend lint, build và 1.432/1.432 bài test đạt. Chrome headless trên bản build cục bộ của `/timphong` với API giả lập xác nhận thời lượng nhún 319 ms, ba thẻ vào lần lượt ở 0/240/480 ms và trang cũ inert. Mẫu kiểm tra dùng mã thật xác nhận thời lượng với một, hai, ba thẻ và chế độ giảm chuyển động.
