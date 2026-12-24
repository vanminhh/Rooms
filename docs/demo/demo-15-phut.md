# Demo Trọ Thông Minh trong 15 phút

Soạn ngày 23/12/2026. Thứ tự: giới thiệu trang web, Boss xem trang quản lý, khách đặt lịch và Boss giao việc, cuối cùng là tiền điện nước.

| Phần | Nội dung | Bắt đầu | Thời lượng | Tài khoản |
|---|---|---|---|---|
| Mở đầu | Slide | 0:00 | 0:30 | |
| 1 | Giới thiệu trang web | 0:30 | 2:15 | Khách vãng lai (chưa đăng nhập) |
| 2 | Boss đăng nhập, xem trang quản lý | 2:45 | 3:30 | Boss |
| 3 | Khách đặt lịch, tin về Nội bộ, giao việc | 6:15 | 4:45 | Khách, Boss, Người thuê, Quản lý |
| 4 | Chốt điện nước, hóa đơn, thanh toán | 11:00 | 3:30 | Boss, Người thuê |
| Kết | Slide | 14:30 | 0:30 | |

**[GHI]** là thao tác lưu dữ liệu thật vào web demo.

## Tài khoản

Mỗi vai một hồ sơ trình duyệt riêng, vì các tab trong cùng hồ sơ chung một phiên đăng nhập. Mật khẩu nằm ở `docs/demo/tai-khoan.local.md`, file này chỉ có trên máy và không được commit.

| Cửa sổ | Vai | Số điện thoại | Cách đăng nhập | Lúc demo |
|---|---|---|---|---|
| 1 | Khách | 0123456790 | Mở `/dang-nhap` | Đăng nhập sẵn |
| 2 | Người thuê | 0106192744 | "Tôi đang thuê" | Đăng nhập sẵn |
| 3 | Quản lý Hoàng Mai | 0966666666 | "Quản lý tòa nhà" | Đăng nhập sẵn |
| 4 | Boss | 0999999999 | "Quản lý tòa nhà" | **Đăng nhập trực tiếp ở phần 2** |

## Chuẩn bị

### Trước một ngày

- [ ] Đăng nhập thử cả bốn tài khoản. Khách phải có email đã xác minh thì mới đặt lịch được.
- [ ] **Không đặt lịch thử bằng tài khoản Khách trong ngày demo.** Mỗi tài khoản chỉ đặt được 3 lần một ngày, hủy rồi vẫn tính. Phần 3 dùng đủ 3 lần.
- [ ] Khách không còn lịch đang mở ở phòng 602, 604 Hoàng Mai và 501 Cầu Giấy.
- [ ] Quản lý Hoàng Mai đã ở trong Nhóm Rooms.
- [ ] Boss, `/ql/chi-so`: phòng của Người thuê (0106192744) phải đang chờ chốt chỉ số. Không có thì xem "Chưa có phòng chờ chốt" ở mục Khi có trục trặc.
- [ ] Ghi lại "Mốc trước" của điện và nước. Chuẩn bị số mới cao hơn một chút, ví dụ điện +80, nước +6.
- [ ] Chọn cách xác nhận tiền ở phần 4 và thử trước với một hóa đơn khác.
- [ ] Một ảnh vòi nước rò rỉ.

### Trước giờ demo 15 phút

- [ ] Mở https://rooms-sigma-ten.vercel.app/api/v1/health đến khi thấy `{"status":"ok"}`. Máy chủ có thể ngủ, lần đầu mở sẽ chậm.
- [ ] Cửa sổ ẩn danh (khách vãng lai, không đăng nhập): `/`
- [ ] Cửa sổ 1 (Khách): `/phong/651` · `/phong/653` · `/phong/665` · `/lien-he`
- [ ] Cửa sổ 2 (Người thuê): `/thue/yeu-cau` · `/thue/hoa-don`
- [ ] Cửa sổ 3 (Quản lý): `/ql/viec`
- [ ] Cửa sổ 4 (Boss): đăng xuất, để ở màn hình chào `/`
- [ ] Chép sẵn các câu gửi bot và câu hỏi AI ra Notepad.

## Mở đầu · 0:00

*Chiếu slide.*

> "Dạ, em xin giới thiệu Trọ Thông Minh, hệ thống quản lý chuỗi nhà trọ cho bốn người dùng: chủ trọ, quản lý, người thuê và khách tìm phòng. Em sẽ đi từ trang web, sang phần quản lý, rồi thử đặt lịch, giao việc và thu tiền ngay trên hệ thống."

## Phần 1 · Giới thiệu trang web · 0:30

*Cửa sổ ẩn danh · **Khách vãng lai**, chưa đăng nhập.*

| Mục | Làm gì | Nói gì |
|---|---|---|
| **Màn hình chào** `/` (0:35) | Chỉ ba nút "Tìm phòng", "Tôi đang thuê", "Quản lý tòa nhà", rồi bấm "Tìm phòng" | "Dạ, đây là trang web của nhóm em. Hệ thống dùng chung một trang đăng nhập và một API. Các lối vào ở màn hình chào để hướng người dùng đến đúng khu vực theo vai trò của họ. Quyền truy cập không phụ thuộc vào lối vào, mà do backend kiểm tra theo vai trò ở mỗi yêu cầu." |
| **Đầu trang chủ** (0:15) | Chỉ ô tìm phòng | "Vào trang chủ, đầu tiên là ô tìm phòng. Phần này em đang xem với vai khách vãng lai, tức là người chưa có tài khoản. Khách vãng lai vẫn tìm phòng, xem giá và hỏi trợ lý được, chỉ khi đặt lịch mới cần đăng nhập." |
| **Danh sách phòng trống hôm nay** (0:15) | Cuộn qua các thẻ phòng | "Tiếp đến là danh sách phòng trống hôm nay. Đây là phòng đang trống thật, có ảnh và giá. Phòng đã có người thuê thì tự biến mất khỏi danh sách." |
| **Mô hình 3D** "Chọn tầng, chọn phòng trực quan" (0:20) | Chọn Tòa Hoàng Mai, chọn một tầng | "Kéo xuống là mô hình 3D, mục đích để khách dễ hình dung tòa nhà trước khi đến xem: tòa có mấy tầng, phòng nằm ở vị trí nào. Khách chọn tòa, chọn tầng là thấy phòng nào còn trống." |
| **Khu vực tòa nhà tiêu biểu** (0:10) | Cuộn qua | "Tiếp theo là khu vực các tòa nhà của hệ thống tại Hà Nội, kèm địa chỉ." |
| **Quy trình thuê phòng 3 bước** (0:10) | Cuộn qua | "Ngay bên dưới là quy trình thuê phòng ba bước: chọn phòng, đặt lịch xem, rồi ký hợp đồng và nhận phòng." |
| **Đăng ký xem phòng nhanh** (0:10) | Chỉ biểu mẫu cuối trang | "Cuối trang là mục đăng ký xem phòng nhanh. Khách vãng lai vẫn để lại tên và số điện thoại được." |
| **Hỏi trợ lý** (0:20) | Dán câu hỏi bên dưới | "Ngoài ra, trang web còn có nút Hỏi trợ lý. Khách nói điều mình cần, trợ lý AI trả lời theo dữ liệu phòng thật." |

Câu hỏi:

> Mình là sinh viên, tìm phòng ở Hoàng Mai dưới 5 triệu có ban công

Đã thử ngày 23/12: trợ lý đưa ra phòng 602 Tòa Hoàng Mai, 4.400.000 đ.

**Chuyển phần:** "Đó là phía khách. Bây giờ em vào phía chủ trọ."

## Phần 2 · Boss xem trang quản lý · 2:45

*Cửa sổ 4 · **Boss** (0999999999). Phần này chỉ xem, không lưu gì.*

| Mục | Làm gì | Nói gì |
|---|---|---|
| **Đăng nhập** (0:25) | Màn hình chào, "Quản lý tòa nhà", nhập số và mật khẩu | "Em đăng nhập bằng tài khoản chủ trọ." |
| **Tổng quan** `/ql` (0:35) | Chỉ "Lấp đầy hiện tại", "Đã thu và còn phải thu", "Việc hôm nay" | "Đăng nhập xong là vào trang Tổng quan, nơi chủ trọ nắm nhanh tình hình phòng, tiền và việc cần làm hôm nay." |
| **Tòa nhà** `/ql/toa-nha` (0:15) | Chỉ tên quản lý trên thẻ tòa | "Tiếp đến là mục Tòa nhà. Mỗi tòa có một quản lý phụ trách." |
| **Phòng** `/ql/phong` (0:25) | Chọn Tòa Hoàng Mai, chỉ lưới phòng | "Trong mỗi tòa là danh sách phòng. Phòng trống hay đang thuê được suy ra từ hợp đồng, không phải đánh dấu tay." |
| **Duyệt giá** `/ql/duyet-gia` (0:15) | Mở trang | "Cùng nhóm này có mục Duyệt giá. Quản lý muốn đổi giá thì đề xuất, chủ trọ duyệt mới có hiệu lực. Hợp đồng đã ký không bị ảnh hưởng." |
| **Hợp đồng** `/ql/hop-dong` (0:35) | Mở một hợp đồng đang hiệu lực, chỉ các phần | "Sang phần khách thuê, em mở mục Hợp đồng. Hợp đồng đi từ giữ chỗ, ký, nhận phòng đến thanh lý. Khi trả phòng, hệ thống tính tiền còn nợ, hư hỏng và trừ vào cọc." |
| **Tài khoản** `/ql/tai-khoan-nguoi-dung` (0:20) | Chỉ bộ lọc vai trò, cột "Tòa / Phòng" | "Tiếp theo là mục Tài khoản. Chủ trọ quản lý mọi tài khoản. Quản lý chỉ thấy tòa mình phụ trách." |
| **Nội bộ** `/ql/nhom` (0:25) | Chỉ "Nhóm Rooms", "Bot nhắc việc", nút "Thành viên" | "Để trao đổi công việc thì vào mục Nội bộ. Đây là chat của chủ trọ và các quản lý. Có nhóm chung, nhắn riêng và một con bot giúp giao việc." |
| **Báo cáo** `/ql/bao-cao` (0:15) | Chỉ "Doanh thu thực thu" và biểu đồ | "Cuối cùng là Báo cáo: doanh thu và hiệu quả từng tòa, xuất ra file được." |

**Chuyển phần:** "Giờ em đóng vai một khách đặt lịch, để xem tin chạy về đây thế nào."

## Phần 3 · Khách đặt lịch, Boss giao việc · 6:15

### 3A. Khách đặt lịch bốn lần (2:10)

*Cửa sổ 1 · **Khách** (0123456790). Chọn cùng một ngày, ví dụ ngày mai.*

| Lần | Phòng, giờ | Kết quả | Nói gì |
|---|---|---|---|
| **1. Lần đầu** | 602 Hoàng Mai (`/phong/651`), 10:00, "Gửi yêu cầu" **[GHI]** | "Đặt lịch thành công" | "Đầu tiên, em đặt lịch xem phòng 602. Khách chọn ngày, chọn giờ là xong. Quản lý sẽ gọi lại xác nhận." |
| **2. Đúng phòng đó lần nữa** | Tải lại `/phong/651`, chọn 11:00, gửi | Bị từ chối: "Thao tác không hợp lệ ở trạng thái hiện tại" | "Tiếp theo, em thử đặt lại đúng phòng đó. Hệ thống từ chối, vì mỗi khách chỉ giữ một lịch đang mở cho một phòng, nên không bị đặt trùng." |
| **3. Cùng tòa, phòng khác** | 604 Hoàng Mai (`/phong/653`), **10:00** **[GHI]** | Thành công | "Bây giờ em đặt phòng khác nhưng vẫn ở tòa này. Cùng tòa thì xem hai phòng trong một buổi được. Hệ thống vẫn chỉ tính là một khách trong giờ đó." |
| **4. Tòa khác, cùng giờ** | 501 Cầu Giấy (`/phong/665`), **10:00**, gửi | Hiện cảnh báo "Lưu ý lịch xem cùng giờ" | "Còn nếu em đặt sang tòa Cầu Giấy, cũng 10 giờ? Khác tòa mà trùng giờ thì hệ thống nhắc cân nhắc thời gian di chuyển." |
| | Bấm "Chọn giờ khác", chọn **14:00**, gửi **[GHI]** | Thành công | "Em chọn giờ khác. Khách đổi giờ, hoặc vẫn đặt nếu muốn. Khác giờ thì không bị nhắc." |

### 3B. Khách gửi yêu cầu tư vấn (0:25)

*Cửa sổ 1, trang `/lien-he`.* Điền tên và số giả, để tòa là "Chưa chọn tòa", bấm "Gửi cho Rooms". **[GHI]**

> "Ngoài đặt lịch, khách chưa chọn được phòng thì vào trang Liên hệ gửi yêu cầu tư vấn. Đã chọn tòa thì yêu cầu về quản lý tòa đó, chưa chọn thì về chủ trọ."

### 3C. Tin về Nội bộ (0:35)

*Cửa sổ 4 · **Boss** (0999999999), `/ql/nhom`, "Nhóm Rooms".*

Chỉ ba tin "Lịch hẹn mới" và một tin "Yêu cầu tư vấn #...". Chỉ dòng **"Phụ trách"**: hai lịch Hoàng Mai ghi quản lý Hoàng Mai, lịch Cầu Giấy ghi quản lý Cầu Giấy, yêu cầu tư vấn ghi Boss.

> "Giờ em quay lại tài khoản chủ trọ, vào mục Nội bộ. Ba lịch vừa đặt đã về đây. Hệ thống tự gắn người phụ trách theo tòa và gửi email cho họ. Lần bị từ chối thì không có tin."

### 3D. Boss giao việc cho quản lý Hoàng Mai (1:20)

1. *Cửa sổ 2 · **Người thuê** (0106192744), `/thue/yeu-cau`.* Chọn "Báo sự cố", tiêu đề "Vòi nước bị rò", thêm ảnh, bấm "Gửi yêu cầu". **[GHI]**
   > "Cùng lúc đó, một người thuê báo vòi nước bị rò."

2. *Cửa sổ 4 · **Boss**, Nhóm Rooms.* Giao khách tư vấn, thay 42 bằng số trên tin:

   > @bot Giao yêu cầu #42 cho quản lý HM01

   Kiểm tra thẻ, bấm "Xác nhận". **[GHI]**
   > "Quay lại nhóm chat, trước hết em giao khách tư vấn cho quản lý Hoàng Mai."

3. *Vẫn là **Boss**.* Đính ảnh vòi nước, gửi:

   > @bot giao cho quản lý tòa HM01 sửa ống nước bị rò, hạn ngày mai

   Kiểm tra người nhận và hạn, bấm "Xác nhận". **[GHI]**
   > "Tiếp đến là việc sửa ống nước. Em nhắn như bình thường, bot soạn thành việc có người nhận và có hạn. Em xác nhận thì việc mới được giao."

### 3E. Quản lý nhận việc (0:15)

*Cửa sổ 3 · **Quản lý Hoàng Mai** (0966666666), `/ql/viec`.* Tải lại, chỉ hai việc mới.

> "Bây giờ em sang tài khoản quản lý, vào mục Việc. Quản lý Hoàng Mai thấy ngay hai việc. Làm xong thì bấm Xong."

**Chuyển phần:** "Phần cuối là tiền hằng tháng."

## Phần 4 · Chốt điện nước đến nhận tiền · 11:00

1. **Chốt điện nước** (0:55). *Cửa sổ 4 · **Boss** (0999999999), `/ql/chi-so`.* Chọn phòng của Người thuê, chỉ "Mốc trước", nhập số điện và nước mới, bấm "Lưu chỉ số", rồi xác nhận. **[GHI]**
   > "Đầu tiên là chốt điện nước. Quản lý chỉ nhập số trên đồng hồ. Số thấp hơn kỳ trước thì hệ thống không cho lưu."

2. **Hóa đơn tự lập** (0:45). *Vẫn là **Boss**, `/ql/hoa-don`.* Mở hóa đơn vừa phát hành, chỉ mục "Các khoản".
   > "Lưu xong, em sang mục Hóa đơn. Đủ số điện nước là hóa đơn tự phát hành: tiền phòng, điện theo bậc, nước và dịch vụ. Không ai phải ngồi cộng tay."

3. **Người thuê nhận hóa đơn** (0:35). *Cửa sổ 2 · **Người thuê** (0106192744), `/thue/hoa-don`.* Tải lại, mở hóa đơn, chỉ mã QR và nội dung `TT...`.
   > "Tiếp theo, em sang tài khoản người thuê. Người thuê nhận được ngay, kèm mã VietQR có sẵn số tiền và nội dung chuyển khoản."

4. **Xác nhận tiền** (0:55). Dùng một trong hai cách, chọn từ trước. **[GHI]**

   **Cách A: SePay Test mode, xem được tự động.** Tạo giao dịch thử có nội dung là mã `TT...` và số tiền **đúng bằng** hóa đơn, vào đúng tài khoản nhận tiền. Tải lại hóa đơn ở cửa sổ 2, thấy "Đã thanh toán". Sang cửa sổ 4, `/ql/giao-dich`, chọn "Đã khớp".
   > "Bước tiếp theo là thanh toán. Đây là giao dịch thử, không phải tiền thật. Ngân hàng báo về, hệ thống đối chiếu mã và số tiền rồi tự chuyển hóa đơn sang đã thanh toán. Sai một trong hai thì giao dịch nằm ở mục Chưa khớp để chủ trọ xử lý."

   **Cách B: ghi thu tay.** *Cửa sổ 4 · **Boss**,* trong hóa đơn bấm "Ghi thu tay", chọn phương thức, bấm "Đã nhận đủ tiền".
   > "Bước tiếp theo là thanh toán. Khi chuyển khoản, ngân hàng sẽ báo và hệ thống tự xác nhận. Ở đây em ghi nhận tiền mặt để thấy hóa đơn đổi trạng thái."

   Không gọi cách B là "xác nhận tự động".

5. **Kết quả** (0:20). *Cửa sổ 4 · **Boss**, `/ql`.* Chỉ "Đã thu và còn phải thu".
   > "Cuối cùng, em quay lại trang Tổng quan của chủ trọ. Tiền vừa nhận được cộng ngay vào số đã thu của tháng."

## Kết · 14:30

> "Từ lúc khách đặt lịch, giao việc, đến lúc thu tiền, dữ liệu đi trong cùng một hệ thống. AI giúp tìm phòng và soạn việc, còn quyết định vẫn là của con người. Em cảm ơn thầy cô và các bạn đã theo dõi."

## Khi có trục trặc

| Tình huống | Cách xử lý |
|---|---|
| Đăng nhập báo sai lối vào | Mở thẳng `/dang-nhap`, lối này nhận mọi vai |
| Đặt lịch báo "Bạn thao tác quá nhiều lần" | Tài khoản đã đặt đủ 3 lần hôm nay. Dùng các tin đã có trong nhóm để nói tiếp |
| Giờ 10:00 bị mờ | Đã hết chỗ hoặc người phụ trách bận ở tòa khác. Chọn giờ khác, dùng cùng giờ đó cho lần 3 và 4 |
| Chưa có phòng chờ chốt | Xem Tổng quan có mục "Kỳ chưa có hóa đơn" thì bấm "Tạo hóa đơn kỳ này". Không có thì mở một hóa đơn tháng chưa trả, dùng "Lập lại hóa đơn" để xem hệ thống tính lại |
| Hóa đơn không tự phát hành | Số điện nước tăng bất thường nên chờ kiểm tra. Mở hóa đơn, bấm "Phát hành" |
| Hóa đơn không có mã QR | Tòa chưa có tài khoản nhận tiền. Boss điền trong Cài đặt trước ngày demo |
| Bot soạn sai người hoặc sai hạn | Bấm "Hủy", nói "vì vậy luôn cần người xác nhận" |
| Tin chưa hiện trong nhóm | Tải lại trang |
| Trễ hơn 1 phút ở mốc 11:00 | Bỏ bước 5 của phần 4 |

## Câu hỏi có thể gặp

- **Hợp đồng lưu thế nào mà suy ra được phòng trống hay đang thuê?** Dạ, mỗi hợp đồng lưu mã phòng và trạng thái. Phòng nào có hợp đồng đang giữ chỗ hoặc đang hiệu lực thì là đã có người, không có thì là trống. Nhóm em không lưu trạng thái thuê riêng ở bảng phòng để tránh hai nơi bị lệch nhau.
- **Khách đặt được bao nhiêu lịch?** Tối đa 3 lần một ngày, mỗi phòng một lịch đang mở. Mỗi tòa nhận tối đa 3 khách trong một giờ.
- **Khách gửi yêu cầu tư vấn lần hai thì sao?** Mỗi lần gửi là một yêu cầu mới có số riêng. Cùng tòa thì về cùng quản lý, tòa khác thì về quản lý tòa đó.
- **Đặt lịch xong có tự tạo việc không?** Không. Lịch được gắn người phụ trách theo tòa và báo trong nhóm. Việc trong trang "Việc" chỉ có khi Boss giao.
- **AI có tự ý sửa dữ liệu không?** Bot soạn việc rồi chờ người gửi xác nhận. Riêng báo xong một việc thì ghi ngay và có nút "Hoàn tác".
- **Trả một phần hóa đơn được không?** Không, mỗi hóa đơn trả đủ một lần.

## Dọn sau demo

- [ ] Khách, `/toi`: hủy ba lịch vừa đặt.
- [ ] Người thuê: rút yêu cầu sự cố khi còn "Chờ xử lý".
- [ ] Boss, `/ql/viec`: dừng hai việc vừa giao.
- [ ] Hóa đơn đã thanh toán, chỉ số đã chốt và tin trong nhóm **không xóa được**. Chỉ dùng phòng mẫu và nội dung trung tính.
