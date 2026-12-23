# Kịch bản demo 5 phút: Trọ Thông Minh (ROOMS)

Đi theo đúng năm mục của slide "Các chức năng chính của hệ thống". Bản đầy đủ, danh sách tài khoản và câu hỏi thường gặp: [KICH-BAN-DEMO.md](KICH-BAN-DEMO.md).

✅ đã chạy thử ngày 22/12/2026 · 🔁 cần thử khi tổng duyệt · ⚠️ ghi dữ liệu thật

| Thời gian | Chức năng trên slide | Cửa sổ |
|---|---|---|
| 0:00–0:20 | Mở đầu, chiếu slide | Slide |
| 0:20–0:55 | 1. Tòa nhà, phòng, dịch vụ, bảng giá | D |
| 0:55–2:05 | 2. Tìm kiếm, lọc phòng, đặt lịch ⭐ AI | A → D |
| 2:05–2:40 | 3. Hợp đồng từ giữ chỗ đến thanh lý | D |
| 2:40–3:20 | 4. Điện nước, hóa đơn, VietQR | D → B |
| 3:20–4:40 | 5. Sự cố, nhắn tin, trợ lý AI ⭐ AI | B → D |
| 4:40–5:00 | Kết | D |

## Mở sẵn trước giờ demo

- [ ] Mở https://rooms-sigma-ten.vercel.app/api/v1/health, chờ hiện `{"status":"ok"}`.
- [ ] Ba cửa sổ, mỗi cửa sổ một hồ sơ trình duyệt, đã đăng nhập. Mở tab theo đúng thứ tự dùng:

| Cửa sổ | Vai | Tab mở sẵn, từ trái sang |
|---|---|---|
| A | Khách | `/phong` · `/phong/651` (đã chọn ngày, giờ xem, **chưa gửi**) |
| B | Người thuê | Một hóa đơn **chưa trả** có mã VietQR · `/thue/yeu-cau` · `/thue` |
| D | Boss | `/ql/phong` (chọn Tòa Hoàng Mai) · `/ql/don-gia` (cùng tòa; để "Tất cả tòa" thì trang trống) · một hợp đồng **đang hiệu lực** · `/ql/chi-so` · `/ql/nhom` |

- [ ] Ảnh vòi nước hỏng để ngoài màn hình nền. Các câu hỏi để trong Notepad để dán.
- [ ] Video dự phòng cho mục 2 và mục 5.

## Kịch bản

### Mở đầu · 0:00–0:20

Chiếu slide năm chức năng.

> "ROOMS giúp chủ trọ quản lý chuỗi nhà trọ trên một hệ thống. Tôi sẽ đi qua năm chức năng chính này trên trang web thật. Trợ lý AI xuất hiện ở mục hai và mục năm."

### 1. Quản lý tòa nhà, phòng, dịch vụ và bảng giá · 0:20–0:55

| Làm (cửa sổ D) | Nói |
|---|---|
| `/ql/phong`: chỉ lưới phòng theo tầng và màu trạng thái | "Mỗi tòa có sơ đồ phòng theo tầng. Phòng trống hay đang thuê được tính từ hợp đồng, không ai phải sửa tay." |
| `/ql/don-gia`: chỉ bảng đơn giá của tòa | "Mỗi tòa có dịch vụ và đơn giá riêng: điện, nước, wifi, rác, gửi xe. Quản lý đề xuất giá, chủ trọ duyệt rồi mới áp dụng." |

**Chuyển:** "Phòng trống thì khách nhìn thấy ngay ở trang công khai."

### 2. Tìm kiếm, lọc phòng và đặt lịch · 0:55–2:05 ⭐

**Cửa sổ A.** Chỉ nhanh bộ lọc ở `/phong`:

> "Khách có thể lọc theo quận, giá, tiện ích. Hoặc chỉ cần hỏi."

Mở bong bóng chat, dán:

> Phòng nào gần Bách khoa, dưới 5 triệu, có ban công? ✅

Nói trong lúc chờ:
> "AI hiểu câu hỏi rồi gọi hàm tìm phòng gần địa danh. Phòng, giá và khoảng cách đều lấy từ hệ thống."

Chỉ thẻ phòng 602 Tòa Hoàng Mai trong câu trả lời, chuyển sang tab `/phong/651`, bấm "Gửi yêu cầu" 🔁 ⚠️. Sang D, tab `/ql/nhom`, chỉ tin "Lịch hẹn mới".

> "Khách đặt lịch, nhóm quản lý nhận tin ngay."

### 3. Quản lý hợp đồng từ giữ chỗ, nhận phòng đến thanh lý · 2:05–2:40

**Cửa sổ D**, tab hợp đồng đang hiệu lực. Chỉ xem, không bấm nút ghi dữ liệu.

| Làm | Nói |
|---|---|
| Chỉ nút "In / Lưu PDF", trạng thái, giá thuê, tiền cọc | "Hợp đồng in hoặc lưu PDF được ngay. Khách đồng ý thuê thì tạo hợp đồng, phòng được giữ chỗ. Ký xong và thu cọc rồi mới nhận phòng, ghi chỉ số điện nước đầu tiên." |
| Kéo xuống phần "Quyết toán trả phòng" | "Khi trả phòng, hệ thống tính tiền kỳ cuối, nợ cũ, hư hỏng và tiền cọc để ra số phải trả lại hoặc thu thêm." |

### 4. Chốt điện nước, lập hóa đơn và thanh toán VietQR · 2:40–3:20

| Làm | Nói |
|---|---|
| D, `/ql/chi-so`: chỉ ô nhập điện, nước. Trang trống thì nói "tháng này đã chốt xong" | "Quản lý nhập số mới, đủ chỉ số thì hóa đơn tự phát hành." |
| B, hóa đơn chưa trả: chỉ các dòng tiền rồi mã VietQR | "Người thuê thấy từng khoản tiền. Mã QR có sẵn số tiền và nội dung, tiền về thì hệ thống tự đánh dấu đã trả." |

**Không** bấm "Lưu chỉ số" (sẽ phát hành hóa đơn) và **không** quét mã trả tiền thật.

### 5. Báo sự cố, nhắn tin và trợ lý AI · 3:20–4:40 ⭐

**Báo sự cố và nhắn tin (15 giây).** Cửa sổ B, `/thue/yeu-cau`: chỉ mục "Báo sự cố", không gửi.

> "Đồ hỏng thì người thuê báo kèm ảnh và theo dõi được trạng thái. Cần nói chuyện thì nhắn thẳng cho quản lý."

**Trợ lý của người thuê (25 giây).** Tab `/thue`, mở bong bóng chat, dán:

> Tôi còn nợ hóa đơn nào? 🔁

> "Vẫn là khung chat đó, nhưng giờ là trợ lý riêng, chỉ đọc được dữ liệu của người đang đăng nhập." Chỉ nút "Chuyển cho quản lý": "AI không giải quyết được thì chuyển sang người thật."

**AI giao việc từ ảnh (40 giây).** Cửa sổ D, `/ql/nhom`, đính ảnh vòi nước, dán:

> @bot giao cho quản lý tòa HM01 sửa cái này, hạn ngày mai 🔁 ⚠️

Thẻ hiện ra: chỉ tên việc, người nhận, hạn, rồi bấm "Xác nhận".

> "AI nhìn ảnh để đặt tên việc, tìm đúng quản lý và điền hạn. Nhưng nó chỉ soạn, tôi xác nhận thì việc mới được tạo."

### Kết · 4:40–5:00

> "Năm chức năng này đi hết vòng đời thuê trọ, từ tìm phòng đến trả phòng. AI trả lời từ dữ liệu thật, bị giới hạn theo quyền từng người, và việc quan trọng vẫn do con người xác nhận. Cảm ơn mọi người."

## Khi bị trễ giờ

- Quá 2:20 mà chưa xong mục 2: ở mục 3 bỏ câu về PDF, chỉ nói ba bước giữ chỗ, nhận phòng, thanh lý.
- Quá 3:35 mà chưa xong mục 4: ở mục 5 bỏ câu hỏi của người thuê, sang thẳng giao việc từ ảnh.
- AI chưa trả lời sau khoảng 15 giây: mở video dự phòng, nói tiếp, không chờ.

## Sau demo

- [ ] Khách: `/toi`, mở lịch vừa đặt, bấm "Hủy lịch".
- [ ] `/ql/viec`: dừng việc sửa vòi nước.
