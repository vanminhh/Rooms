# Demo Trọ Thông Minh trong 15 phút

Kịch bản bám theo slide "Các chức năng chính của hệ thống". Soạn ngày 23/12/2026.

**Câu chuyện:** Linh, một sinh viên, cần thuê phòng. Ta đi theo Linh từ lúc phòng được đăng giá đến khi Linh ở, đóng tiền và báo hỏng vòi nước. Mọi cảnh diễn ra quanh **Tòa Hoàng Mai (HM01)**.

| Cảnh | Mục trên slide | Bắt đầu | Thời lượng | Màn hình |
|---|---|---|---|---|
| Mở đầu | | 0:00 | 0:30 | Slide |
| Giới thiệu trang web | | 0:30 | 1:30 | Khách |
| 1 | Quản lý tài khoản, tòa nhà, phòng và duyệt bảng giá | 2:00 | 2:15 | Boss, Quản lý |
| 2 | Tìm kiếm, lọc phòng và đặt lịch xem phòng | 4:15 | 3:15 | Khách, Boss |
| 3 | Quản lý hợp đồng từ giữ chỗ, nhận phòng đến thanh lý | 7:30 | 2:00 | Boss |
| 4 | Chốt điện nước, lập hóa đơn, thanh toán VietQR và xác nhận tự động | 9:30 | 2:00 | Boss, Người thuê |
| 5 | Báo sự cố, trợ lý AI, chat nội bộ, giao việc và báo cáo | 11:30 | 3:00 | Người thuê, Boss |
| Kết | | 14:30 | 0:30 | Slide |

Ký hiệu: **[GHI]** là thao tác lưu dữ liệu thật vào web demo, phải dọn ở cuối.

## Chuẩn bị

### Dữ liệu

- [ ] Đăng nhập thử bốn tài khoản. Mật khẩu không ghi vào file này:

| Vai | Số điện thoại | Lối vào |
|---|---|---|
| Boss | 0999999999 | "Quản lý tòa nhà" |
| Quản lý Hoàng Mai | 0966666666 | "Quản lý tòa nhà" |
| Người thuê | 0106192744 | "Tôi đang thuê" |
| Khách | 0123456790 | `/dang-nhap` |

- [ ] Tài khoản Khách có họ tên giả và email **đã xác minh**. Chưa xác minh thì không đặt lịch được. Số này sẽ hiện trong nhóm chat.
- [ ] Người thuê có hợp đồng đang hiệu lực và một hóa đơn chưa trả.
- [ ] Ba hợp đồng để mở sẵn: một "Giữ chỗ", một "Đang hiệu lực", một đã kết thúc và có quyết toán.
- [ ] Quản lý Hoàng Mai đã là thành viên của Nhóm Rooms.
- [ ] Một ảnh vòi nước rò rỉ.

### Trước giờ demo 15 phút

- [ ] Mở https://rooms-sigma-ten.vercel.app/api/v1/health, thấy `{"status":"ok"}` là máy chủ đã sẵn sàng.
- [ ] Mở phòng 602 (`/phong/651`): vẫn còn trống, giá 4.400.000 đ.
- [ ] Hỏi thử hai câu AI ở cảnh 2, ghi lại kết quả thật.
- [ ] Mở bốn hồ sơ trình duyệt riêng, mỗi hồ sơ đăng nhập một vai:

| Vai | Tab mở sẵn |
|---|---|
| Khách | Màn hình chào `/` · `/phong` |
| Người thuê | Hóa đơn chưa trả · `/thue/yeu-cau` |
| Quản lý | `/ql/phong`, chọn Tòa Hoàng Mai |
| Boss | `/ql` · `/ql/tai-khoan-nguoi-dung` (lọc vai trò "Quản lý") · `/ql/duyet-gia` · ba hợp đồng · `/ql/chi-so` · `/ql/nhom` · `/ql/bao-cao` |

- [ ] Chép sẵn các câu hỏi AI và câu giao việc ra Notepad.

## Mở đầu · 0:00

*Chiếu slide.*

> "Một chủ trọ có vài tòa nhà thường phải dùng sổ tay, Excel và Zalo cùng lúc. Trọ Thông Minh gom lại thành một hệ thống cho bốn người: chủ trọ, quản lý, người thuê và khách tìm phòng. Hôm nay ta đi theo Linh, một sinh viên đang tìm phòng, để xem năm nhóm chức năng này nối với nhau thế nào."

## Giới thiệu trang web · 0:30

*Cửa sổ Khách. Chỉ xem, chưa mở phòng nào.*

1. **Màn hình chào `/`** (0:35). Chỉ câu "Bạn muốn làm gì?" và ba nút "Tìm phòng", "Tôi đang thuê", "Quản lý tòa nhà".
   > "Dạ, đây là trang web của nhóm em. Hệ thống dùng chung một trang đăng nhập và một API. Các lối vào ở màn hình chào để hướng người dùng đến đúng khu vực theo vai trò của họ. Quyền truy cập không phụ thuộc vào lối vào, mà do backend kiểm tra theo vai trò ở mỗi yêu cầu."

   Bấm "Tìm phòng" để vào trang chủ.

2. **Đầu trang chủ** (0:20). Chỉ tiêu đề và ô tìm phòng, cuộn qua "Danh sách phòng trống hôm nay".
   > "Khách xem phòng không cần tài khoản. Phòng đang trống hiện ngay ở đây, có ảnh và giá."

3. **Mô hình 3D "Chọn tầng, chọn phòng trực quan"** (0:20). Chọn Tòa Hoàng Mai, chọn một tầng.
   > "Khách chọn tòa, chọn tầng để thấy phòng nào còn trống, thay vì chỉ đọc danh sách."

4. **Cuối trang** (0:15). Lướt qua "Khu vực tòa nhà tiêu biểu" và "Quy trình thuê phòng 3 bước".
   > "Bên dưới là các khu vực có tòa nhà và ba bước để thuê phòng."

**Nối cảnh:** "Phòng và giá trên trang này từ đâu ra? Ta sang phía chủ trọ."

## Cảnh 1 · Phòng được đăng giá · 2:00

1. **Boss, `/ql`.** Chỉ "Lấp đầy hiện tại", "Đã thu và còn phải thu", "Việc hôm nay".
   > "Chủ trọ mở ra là thấy tình hình cả chuỗi và việc cần làm hôm nay."

2. **Boss, trang Tài khoản.** Chỉ cột "Tòa / Phòng".
   > "Mỗi quản lý được giao tòa cụ thể và chỉ thấy dữ liệu của tòa đó. Người nghỉ việc thì khóa tài khoản."

3. **Quản lý, `/ql/phong`.** Chỉ lưới phòng, chọn phòng **602**, bấm "Đề xuất giá". Nhập 4.600.000, áp dụng từ **01/03/2027**, bấm "Gửi đề xuất". **[GHI]**
   > "Phòng trống hay đang thuê được suy ra từ hợp đồng. Quản lý muốn đổi giá thì phải đề xuất."

4. **Boss, `/ql/duyet-gia`.** Tải lại trang, chỉ giá hiện tại và giá đề xuất, bấm "Duyệt giá", rồi "Xác nhận duyệt". **[GHI]**
   > "Chủ trọ so giá cũ với giá mới rồi mới duyệt. Đến ngày áp dụng giá tự đổi, hợp đồng đã ký không bị ảnh hưởng."

**Nối cảnh:** "Phòng có giá và còn trống thì Linh nhìn thấy."

## Cảnh 2 · Linh tìm phòng · 4:15

1. **Khách, `/phong`.** Mở "Bộ lọc", đặt giá đến 5.000.000, chọn "Ban công", áp dụng.
   > "Linh có thể lọc như mọi trang tìm phòng. Hoặc nói thẳng điều mình cần."

2. **Mở "Hỏi trợ lý"**, dán:

   > Mình là sinh viên, tìm phòng ở Hoàng Mai dưới 5 triệu có ban công

   Kết quả mong đợi (chưa thử): có phòng 602 Tòa Hoàng Mai, 4.400.000 đ.
   > "Trợ lý hiểu câu hỏi, còn phòng và giá thì lấy từ hệ thống."

3. **Mở phòng 602** từ câu trả lời, hỏi tiếp:

   > Phòng này hai người ở, mỗi tháng dùng 80 số điện và 6 khối nước thì hết khoảng bao nhiêu?

   Kết quả mong đợi (chưa thử, tính theo đơn giá mẫu): khoảng **4.905.000 đ**, gồm phòng 4.400.000, wifi 100.000, rác 60.000, điện 255.000, nước 90.000.
   > "Nó biết Linh đang xem phòng nào, và tính điện theo bậc giá của tòa này."

4. **Đặt lịch:** chọn ngày, chọn giờ, bấm "Gửi yêu cầu". **[GHI]**

5. **Boss, `/ql/nhom`.** Chỉ tin "Lịch hẹn mới".
   > "Nhóm quản lý nhận tin ngay. Quản lý gọi cho Linh rồi xác nhận lịch."

*Nếu còn thời gian,* hỏi trợ lý "Giảm giá cho mình còn 4 triệu được không?". Khi thử với phòng khác, nó không hứa giảm mà đưa số điện thoại tòa nhà.

**Nối cảnh:** "Linh xem phòng, ưng và quyết định thuê."

## Cảnh 3 · Từ giữ chỗ đến trả phòng · 7:30

*Boss, ba tab hợp đồng. Chỉ xem, không bấm nút nào trừ "In / Lưu PDF".*

1. **Hợp đồng giữ chỗ:** chỉ phần "Ký hợp đồng" và tiền cọc.
   > "Tạo hợp đồng là phòng được giữ. Ký xong, tải bản đã ký lên thì hệ thống mở tài khoản cho người thuê và lập hóa đơn cọc. Lúc nhận phòng, quản lý ghi chỉ số điện nước đầu tiên."

2. **Hợp đồng đang hiệu lực:** chỉ người ở, xe, dịch vụ, bấm "In / Lưu PDF".
   > "Bản hợp đồng được điền sẵn, in hoặc lưu PDF ngay."

3. **Hợp đồng đã kết thúc:** chỉ "Quyết toán trả phòng".
   > "Khi trả phòng, hệ thống cộng tiền kỳ cuối, nợ cũ, hư hỏng, trừ vào cọc, rồi báo phải trả lại hay thu thêm."

**Nối cảnh:** "Trong lúc ở, mỗi tháng Linh nhận một hóa đơn."

## Cảnh 4 · Tiền tháng · 9:30

1. **Boss, `/ql/chi-so`.** Chỉ ô nhập và "Mốc trước". Không bấm lưu, vì lưu đủ chỉ số là phát hành hóa đơn thật.
   > "Quản lý chỉ nhập số trên đồng hồ. Đủ điện và nước thì hóa đơn tự phát hành, gửi cho người thuê. Số thấp hơn kỳ trước thì không lưu được."

   Trang báo "Chưa có phòng nào chờ chốt chỉ số." thì nói: "Kỳ này đã chốt xong", rồi sang bước 2.

2. **Người thuê, hóa đơn chưa trả.** Chỉ từng dòng tiền, rồi mã VietQR.
   > "Từng khoản tách riêng nên không phải hỏi lại. Mã QR có sẵn số tiền và nội dung chuyển khoản."

3. Giữ nguyên màn hình QR, nói phần xác nhận:
   > "Khi tiền về, ngân hàng báo cho hệ thống. Đúng mã, đúng số tiền thì hóa đơn tự chuyển sang đã trả. Sai một trong hai thì giao dịch chờ chủ trọ xử lý, không mất dấu."

   Không quét mã để trả tiền thật.

**Nối cảnh:** "Một hôm, vòi nước phòng Linh bị rò."

## Cảnh 5 · Vận hành hằng ngày · 11:30

1. **Người thuê, `/thue/yeu-cau`** (0:30). Chọn "Báo sự cố", tiêu đề "Vòi nước bị rò", thêm mô tả và ảnh, bấm "Gửi yêu cầu". **[GHI]**
   > "Báo hỏng kèm ảnh và tự theo dõi được tiến độ."

2. **Người thuê, "Hỏi trợ lý"** (0:30). Bấm gợi ý "Tôi còn nợ hóa đơn nào?".
   > "Sau khi đăng nhập, trợ lý trả lời được chuyện riêng của người thuê, và chỉ của người đó. Cần người thật thì có đường chuyển cho quản lý."

3. **Boss, `/ql/nhom`** (1:10). Đính ảnh vòi nước, dán:

   > @bot giao cho quản lý tòa HM01 sửa vòi nước này, hạn ngày mai

   Đọc thẻ bot trả về: việc, người nhận, hạn. Đúng thì bấm "Xác nhận". **[GHI]**
   > "Đây là chat nội bộ. Tôi nói như nhắn tin, bot soạn thành việc có người nhận và có hạn. Tôi xác nhận thì việc mới được giao."

4. **Boss, `/ql/bao-cao`** (0:50). Chỉ "Doanh thu thực thu", "Lợi nhuận", "Còn phải thu hiện tại", "Hiệu suất theo tòa nhà", nút "Xuất báo cáo".
   > "Cuối tháng, tất cả những gì vừa diễn ra thành con số: thu bao nhiêu, còn nợ bao nhiêu, tòa nào hiệu quả."

## Kết · 14:30

*Quay lại slide.*

> "Từ lúc phòng được duyệt giá đến khi trả phòng, dữ liệu chỉ nhập một lần và đi xuyên suốt. AI giúp tìm, tính và soạn việc, còn quyết định vẫn là của con người. Cảm ơn mọi người đã theo dõi."

## Khi có trục trặc

| Tình huống | Cách xử lý |
|---|---|
| Mô hình 3D tải chậm | Cuộn qua, nói tiếp phần khu vực và quy trình thuê |
| Trễ hơn 1 phút ở mốc 7:30 | Cảnh 3 chỉ mở hợp đồng đang hiệu lực, hai bước kia nói miệng |
| Trễ hơn 1 phút ở mốc 11:30 | Bỏ bước 2 của cảnh 5 |
| Trợ lý trả lời chậm hoặc báo lỗi | Đọc kết quả đã ghi trong kịch bản, đi tiếp, không chờ quá 15 giây |
| Bot chọn sai người hoặc sai hạn | Bấm "Hủy", nói "vì vậy luôn cần người xác nhận" |
| Tin chưa hiện trong nhóm | Tải lại trang |

## Câu hỏi có thể gặp

- **AI có tự ý sửa dữ liệu không?** Trợ lý của khách, người thuê và quản lý chỉ đọc. Bot trong nhóm soạn việc mới và chờ người gửi xác nhận. Riêng báo xong một việc thì ghi ngay, có nút "Hoàn tác".
- **Quản lý có xem được tòa khác không?** Không. Máy chủ kiểm tra quyền ở mỗi yêu cầu, không chỉ ẩn trên giao diện.
- **Có ký điện tử không?** Chưa. Hai bên ký bản giấy rồi tải bản scan lên.
- **Trả một phần hóa đơn được không?** Không, mỗi hóa đơn trả đủ một lần.

## Dọn sau demo

- [ ] Khách: mở lịch vừa đặt ở `/toi`, bấm "Hủy lịch".
- [ ] Người thuê: rút yêu cầu sự cố khi nó còn "Chờ xử lý".
- [ ] Boss, `/ql/viec`: bấm "Dừng" ở việc sửa vòi nước.
- [ ] Boss, `/ql/phong`, phòng 602: "Đề xuất giá" 4.400.000, áp dụng từ **hôm nay**. Giá của Boss được duyệt ngay và thay thế mức 4.600.000 chờ áp dụng.
- [ ] Tin trong nhóm chat không xóa được, nên chỉ dùng nội dung trung tính.
