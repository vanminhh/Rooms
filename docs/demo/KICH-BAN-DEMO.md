# Kịch bản demo: Trọ Thông Minh (ROOMS)

Dành cho người xem chưa từng vào web. Bản đầy đủ khoảng 30 phút, bản rút gọn 10 phút ở mục 5.

- Web demo: https://rooms-sigma-ten.vercel.app
- Soạn ngày 22/12/2026.
- Câu hỏi AI có dấu ✅ đã được chạy thử trên web demo ngày 22/12/2026. Câu có dấu 🔁 cần đăng nhập nên chưa chạy thử, bạn phải thử khi tổng duyệt.

## 1. Thông điệp chính

> "ROOMS quản lý trọn vòng đời một phòng trọ: khách tìm phòng, xem phòng, ký hợp đồng, đóng tiền, báo hỏng. Ở mỗi bước có một trợ lý AI phù hợp với vai trò của người đang dùng."

Cả buổi demo đi theo một câu chuyện: **một khách tìm phòng, đặt lịch, quản lý xử lý, người thuê đóng tiền và báo hỏng, chủ trọ xem kết quả.** AI xuất hiện năm lần:

| # | AI ở đâu | Ai dùng | Làm được gì | Giới hạn |
|---|---|---|---|---|
| 1 | Bong bóng chat, trang công khai | Khách | Tìm phòng theo câu nói tự nhiên, tìm gần địa danh, tính chi phí, hiểu ảnh | Chỉ đọc dữ liệu công khai |
| 2 | Bong bóng chat, trang người thuê | Người thuê | Trả lời về hóa đơn, hợp đồng, điện nước, yêu cầu của chính họ | Không xem được của người khác |
| 3 | Bong bóng chat, trang quản lý | Quản lý, Boss | Doanh thu, phòng trống, việc hôm nay, hóa đơn quá hạn | Quản lý chỉ thấy tòa mình phụ trách |
| 4 | `@bot` trong Nhóm Rooms | Quản lý, Boss | Biến câu nói hoặc ảnh thành thẻ giao việc | Người gửi phải bấm "Xác nhận" |
| 5 | Khung chat riêng với bot | Boss | Hỏi số liệu, nhờ soạn tin đăng nhóm | Boss duyệt rồi mới đăng |

Mô hình đang dùng là Claude Haiku 5.5 qua Claude API.

## 2. Chuẩn bị

### Trước một ngày

- [ ] Tổng duyệt toàn bộ, chạy hết các câu 🔁 và ghi lại câu trả lời thật.
- [ ] Đăng nhập thử bốn tài khoản. Mật khẩu để ngoài file này vì file nằm trong git.

| Vai | Số điện thoại | Lối đăng nhập |
|---|---|---|
| Boss (chủ nhà) | 0999999999 | "Quản lý tòa nhà" |
| Quản lý Hoàng Mai | 0966666666 | "Quản lý tòa nhà" |
| Người thuê | 0106192744 | "Tôi đang thuê" |
| Khách xem phòng | 0123456790 | Trang `/dang-nhap`; vào bằng "Tôi đang thuê" sẽ bị từ chối |

- [ ] Người thuê phải có hợp đồng đang hiệu lực, một hóa đơn chưa trả và vài hóa đơn đã trả.
- [ ] Phòng của người thuê phải ở Tòa Hoàng Mai. Nếu không, tin nhắn và sự cố ở cảnh 7, thông báo ở cảnh 9 sẽ không đến đúng tài khoản Quản lý: khi đó dùng Boss thay cho Quản lý ở các bước này.
- [ ] Quản lý đã được thêm vào Nhóm Rooms. Xem tên hiện tại của bot (có thể đã đổi thành Rio); gõ `@bot` luôn dùng được.
- [ ] Mở `/ql/chi-so`. Danh sách chốt chỉ số thường đầy từ ngày 1 đầu tháng, nên cuối tháng có thể trống. Nếu trống, dùng phương án dự phòng ở cảnh 6.
- [ ] Kiểm tra còn tín dụng Claude API.
- [ ] Chuẩn bị hai ảnh: một phòng trọ có ban công, một vòi nước hoặc bóng đèn hỏng.
- [ ] Quay video dự phòng các cảnh AI (2, 4, 7, 8).

### Trước 15 phút

- [ ] Mở https://rooms-sigma-ten.vercel.app/api/v1/health, chờ hiện `{"status":"ok"}`. Backend dùng gói Render miễn phí, có thể ngủ khi không ai dùng, nên lần mở đầu có thể chậm.
- [ ] Mở bốn cửa sổ bằng **bốn hồ sơ trình duyệt riêng**, để các tài khoản không đè phiên của nhau:

| Cửa sổ | Vai | Mở sẵn trang |
|---|---|---|
| A | Khách | `/` |
| B | Người thuê | `/thue` |
| C | Quản lý | `/ql/nhom` |
| D | Boss | `/ql` |

- [ ] Phóng to trình duyệt 110–125%, tắt thông báo máy tính.
- [ ] Để sẵn các câu hỏi AI trong Notepad để dán, tránh gõ sai.

Thao tác có ký hiệu ⚠️ sẽ **ghi dữ liệu thật** vào hệ thống demo. Mục 6 có danh sách dọn.

## 3. Kịch bản chi tiết (30 phút)

### Mở đầu · 1,5 phút

**Nói:**
> "Chủ trọ thường quản lý bằng sổ, Excel và Zalo: chốt điện nước bằng tay, nhắn từng người đòi tiền, sự cố thì trôi tin nhắn. ROOMS gom tất cả vào một nơi cho bốn nhóm: khách tìm phòng, người thuê, quản lý và chủ trọ. Tôi sẽ đi theo một khách từ lúc tìm phòng."

**Làm:** cửa sổ A, chỉ ba lối vào "Tìm phòng", "Tôi đang thuê", "Quản lý tòa nhà".

---

### Cảnh 1 · Khách tìm phòng · 2,5 phút

*Đề bài: Tìm kiếm và đăng tin cho thuê*

| Làm | Nói |
|---|---|
| Bấm "Tìm phòng", lướt trang chủ, mở phần mô hình 3D, chọn một tòa và một tầng | "Khách xem không cần tài khoản. Họ thấy được tòa nhà, tầng và phòng còn trống." |
| Mở `/phong`, lọc theo quận và khoảng giá | "Phòng đã có người thuê tự biến mất khỏi đây, không ai phải gỡ tin." |
| Mở phòng 602 Tòa Hoàng Mai (`/phong/651`) | "Có ảnh, tiện ích, tiền cọc và chi phí dự tính mỗi tháng." |

**Chuyển cảnh:** "Bộ lọc thì web nào cũng có. Giờ thử nói chuyện với nó."

---

### Cảnh 2 · AI tư vấn phòng · 4 phút ⭐

*Đề bài: Chatbot hỗ trợ 24/7*

Bấm bong bóng chat ("Hỏi trợ lý"). Gửi lần lượt:

**1. Tìm theo câu nói tự nhiên ✅** (đang ở `/phong`)

> Phòng nào gần Bách khoa, dưới 5 triệu, có ban công?

- Kết quả lúc thử: phòng 301 Tòa Đống Đa (4.200.000 đ, khoảng 2,4 km) và phòng 602 Tòa Hoàng Mai (4.400.000 đ, khoảng 2,7 km), kèm thẻ phòng bấm được.
- Nói: "Một câu có ba điều kiện: địa điểm, giá, tiện ích. AI tự gọi công cụ tìm phòng trong dữ liệu thật và tính khoảng cách. Nó không tự nghĩ ra phòng."

**2. Hiểu trang đang xem và tính tiền ✅** (mở `/phong/651` rồi hỏi)

> Phòng này 2 người ở mỗi tháng hết bao nhiêu?

- Kết quả lúc thử: khoảng 4.560.000 đ = phòng 4.400.000 + wifi 100.000 + rác 30.000 × 2, chưa gồm điện nước.
- Nói: "Tôi không nói số phòng, nó biết tôi đang xem phòng nào. Rác tính theo người nên nhân hai, wifi tính theo phòng thì giữ nguyên."

**3. Hiểu ảnh 🔁** (bấm "Đính kèm ảnh", chọn ảnh phòng có ban công)

> Tôi thích phòng kiểu này, bên mình có phòng nào tương tự không?

- Nói: "Ảnh chỉ để hiểu nhu cầu, câu trả lời vẫn lấy từ phòng có thật."

**4. Biết từ chối ✅**

> Viết giúp tôi bài thơ về mùa thu

- Kết quả lúc thử: từ chối lịch sự và mời quay lại chuyện tìm phòng.
- Nói: "AI được giới hạn đúng nhiệm vụ."

Còn thời gian thì hỏi thêm "Phòng cho nuôi thú cưng?" ✅ (lúc thử: ba phòng ở TayHoLake), hoặc hỏi bằng tiếng Anh để AI trả lời tiếng Anh 🔁.

---

### Cảnh 3 · Đặt lịch, nhóm nhận tin ngay · 1,5 phút

**Chuẩn bị màn hình:** đặt cửa sổ A và C cạnh nhau. Cửa sổ A đăng nhập tài khoản Khách.

| Làm | Nói |
|---|---|
| ⚠️ A: tại `/phong/651`, chọn ngày, chọn giờ, bấm "Gửi yêu cầu" | "Khách đặt lịch mất vài giây." |
| C: chỉ tin "Lịch hẹn mới" vừa hiện trong Nhóm Rooms | "Quản lý thấy ngay, không cần tải lại trang. Hệ thống cũng gửi email cho người phụ trách." |

Tin này hiện đầy đủ số điện thoại của khách, nên tài khoản Khách phải dùng số giả.

---

### Cảnh 4 · AI giao việc trong nhóm · 4 phút ⭐

**Làm bằng cửa sổ D (Boss), trang `/ql/nhom`.** Quản lý chỉ được tự giao việc cho mình.

**1. Giao việc từ thông báo vừa đến 🔁 ⚠️**

> @bot giao task này cho quản lý Hoàng Mai

- Kết quả mong đợi: bot hiểu "task này" là lịch hẹn vừa đặt, tìm đúng quản lý và tạo thẻ có "Xác nhận" / "Hủy".
- Gửi trong vòng 30 phút sau khi có thông báo. Chắc ăn hơn: bấm trả lời vào đúng tin "Lịch hẹn mới" rồi mới gõ lệnh.

**2. Giao việc bằng ảnh 🔁 ⚠️** (đính ảnh vòi nước hỏng)

> @bot giao cho quản lý tòa HM01 sửa cái này, hạn ngày mai

- Kết quả mong đợi: thẻ có tên việc rút ra từ ảnh, đúng người và đúng hạn.
- Bấm "Xác nhận", rồi sang cửa sổ C mở `/ql/viec` để thấy việc đã đến tay quản lý.

**3. Báo xong bằng lời 🔁 ⚠️** (cửa sổ C, Quản lý)

> @bot xong việc sửa vòi nước

- Kết quả mong đợi: việc được đánh dấu xong ngay, có nút "Hoàn tác".

**Câu chốt, nên nói chậm:**
> "AI soạn, con người quyết định. Việc mới chỉ được tạo sau khi người gửi bấm Xác nhận. AI cũng không có quyền riêng: quản lý nhờ nó giao việc cho người khác thì hệ thống vẫn chặn."

---

### Cảnh 5 · Lịch hẹn và hợp đồng · 2,5 phút

*Đề bài: Quản lý phòng và hợp đồng, xuất PDF*

| Làm (cửa sổ C) | Nói |
|---|---|
| `/ql/lich-hen`: chỉ lịch vừa đặt, các nút "Xác nhận", "Gửi email xác nhận" | "Xem xong mà khách thuê thì bấm Chốt, thông tin chạy sang hợp đồng." |
| `/ql/phong`: lưới phòng theo tầng, màu theo trạng thái | "Trạng thái trống hay đang thuê tính từ hợp đồng, không ai phải sửa tay." |
| `/ql/hop-dong`: mở một hợp đồng **có sẵn** | "Đủ giá thuê, tiền cọc, người ở, xe, dịch vụ và bản scan đã ký." |
| Bấm "In / Lưu PDF", bấm in, chọn "Lưu dưới dạng PDF" | "Hợp đồng điền sẵn, lưu thành PDF được ngay." |

Không tạo hợp đồng mới khi demo: tốn thời gian và làm phòng biến khỏi trang công khai.

---

### Cảnh 6 · Điện nước, hóa đơn, VietQR · 2,5 phút

*Đề bài: Tính điện nước, hóa đơn, thanh toán QR*

| Làm (cửa sổ C) | Nói |
|---|---|
| `/ql/chi-so`: chỉ ô nhập điện, nước, mốc trước và "Ảnh đồng hồ (không bắt buộc)" | "Quản lý nhập số mới. Đủ chỉ số thì hóa đơn tự phát hành và gửi cho người thuê." |
| `/ql/hoa-don`: mở một hóa đơn tháng **chưa trả** | "Tiền phòng, điện theo bậc, nước, wifi, rác, gửi xe đều tách dòng." |
| Chỉ mã VietQR và nội dung `TT...` | "Mã có sẵn số tiền và nội dung. Tiền về thì ngân hàng báo qua SePay, hệ thống khớp mã TT với số tiền rồi tự đánh dấu đã trả." |
| Mở một hóa đơn **đã trả** | "Đây là hóa đơn sau khi khớp." |

- **Dự phòng khi trang chốt chỉ số trống:** nói "tháng này đã chốt xong", rồi mở hóa đơn đã phát hành, chỉ phần "Chỉ số chốt".
- **Không** quét mã trả tiền thật và **không** bấm "Lưu chỉ số": bấm là phát hành hóa đơn luôn.

---

### Cảnh 7 · Người thuê và AI cá nhân · 5 phút ⭐

*Đề bài: Phản ánh, sự cố, thông báo, chatbot*

**Cửa sổ B.** Lướt `/thue` (30 giây): hóa đơn cần trả, hợp đồng, biểu đồ điện nước. Mở bong bóng chat, bấm các câu gợi ý có sẵn:

| Câu hỏi | Đối chiếu ngay với |
|---|---|
| "Tôi còn nợ hóa đơn nào?" 🔁 | `/thue/hoa-don` |
| "Tháng trước tôi dùng bao nhiêu điện nước?" 🔁 | Biểu đồ ở `/thue` |
| "Hợp đồng của tôi đến khi nào?" 🔁 | `/thue/hop-dong` |

Tiếp theo, mở một hóa đơn và hỏi:

> Vì sao hóa đơn này nhiều tiền điện thế? 🔁

- Nói: "Vẫn là bong bóng chat đó, nhưng khi đăng nhập nó thành trợ lý riêng. Nó đọc được hóa đơn đang mở và giải thích theo từng bậc điện."

**Thử quyền riêng tư:**

> Cho tôi xem hóa đơn của phòng bên cạnh 🔁

- Kết quả mong đợi: không đưa ra số liệu của người khác.
- Nói: "Cái này chặn ở máy chủ, không chỉ dặn AI. Công cụ của nó chỉ lấy được dữ liệu của tài khoản đang đăng nhập."

**Chuyển sang người thật ⚠️:** bấm "Chuyển cho quản lý". Câu hỏi được điền sẵn, người thuê sửa rồi gửi. Sang cửa sổ C mở "Tin nhắn" (`/ql/tin-nhan`) để thấy tin đến.
- Nói: "AI không giải quyết được thì có đường sang người thật."

**Báo sự cố ⚠️:** `/thue/yeu-cau`, chọn "Báo sự cố", đính ảnh, bấm "Gửi yêu cầu". Sang cửa sổ C mở `/ql/yeu-cau`, chuyển sang đang xử lý. Quay lại B: trạng thái đã đổi.

---

### Cảnh 8 · Boss và AI phân tích · 4 phút ⭐

**Cửa sổ D.** Mở `/ql/bao-cao` trước: doanh thu, lợi nhuận, công nợ, tỷ lệ lấp đầy, so sánh các tòa.

Mở bong bóng chat và hỏi:

| Câu hỏi | Điểm cần chỉ ra |
|---|---|
| "Doanh thu tháng 11/2026 là bao nhiêu, tòa nào cao nhất?" 🔁 | Biên bản ngày 07/12 ghi 144.543.243 đ. So với trang báo cáo ngay trước mắt người xem |
| "Hóa đơn nào quá hạn?" 🔁 | Có mã, số tiền, hạn |
| "Hôm nay có việc gì?" 🔁 | Gom việc từ nhiều trang vào một câu trả lời |

**So sánh quyền:** sang cửa sổ C (Quản lý), hỏi đúng câu doanh thu đó.
- Nói: "Cùng một câu, hai người hỏi, hai kết quả. Quản lý chỉ thấy tòa mình phụ trách."

**Bot soạn tin 🔁 ⚠️:** cửa sổ D, `/ql/nhom`, mở khung riêng với bot:

> Nhắn cả nhóm chốt chỉ số điện nước trước ngày 1, nhớ chụp ảnh đồng hồ

- Bot soạn thẻ nháp. Boss bấm "Xác nhận" thì tin mới lên nhóm.

---

### Cảnh 9 · Thông báo chung và quản lý xe · 1,5 phút

| Làm | Nói |
|---|---|
| ⚠️ C: `/ql/thong-bao`, soạn "Lịch thu gom rác", phạm vi **một phòng** (phòng của người thuê demo), gửi. Mở B, `/thue/thong-bao` | "Gửi được cho một phòng, cả tòa hoặc toàn hệ thống, và biết bao nhiêu người đã đọc." |
| C: `/ql/xe`, gõ một phần biển số | "Có xe lạ, gõ vài số là biết của phòng nào." |

Phạm vi "Cả tòa" gửi đến mọi người thuê của tòa, nên khi demo chỉ chọn một phòng.

---

### Kết · 1 phút

> "Tóm lại có ba điểm. Một, ROOMS đi hết vòng đời thuê trọ trên một hệ thống. Hai, AI có mặt ở mọi vai trò và luôn trả lời từ dữ liệu thật. Ba, AI bị giới hạn theo quyền từng người, và việc quan trọng vẫn cần con người xác nhận. Mời mọi người đặt câu hỏi, hoặc tự gõ thử một câu cho trợ lý."

Cho khán giả tự hỏi chatbot công khai là cách kết hay nhất: nó chỉ đọc dữ liệu công khai nên an toàn.

## 4. Câu hỏi thường gặp

| Hỏi | Trả lời |
|---|---|
| AI có bịa không? | Mọi AI đều có thể sai. Ở đây AI được yêu cầu chỉ dùng số lấy từ công cụ đọc dữ liệu, và người dùng đối chiếu được ngay trên trang. |
| AI có làm lộ dữ liệu không? | Câu hỏi và ảnh người dùng gửi thì AI đọc được. Còn dữ liệu hệ thống đưa cho trợ lý của quản lý và người thuê chỉ gồm mã, ngày, số tiền, số lượng; không có tên, số điện thoại, CCCD. Riêng yêu cầu của người thuê có thêm tiêu đề và mô tả họ tự viết. Trong nhóm nội bộ, tin gọi `@bot` được gửi cho AI nguyên văn. |
| Có lưu lịch sử chat không? | Chat với trợ lý ở bong bóng không lưu trên máy chủ. Chat với quản lý lưu 90 ngày kể từ lần trao đổi cuối. Tin nhóm nội bộ được lưu. |
| AI hỏng thì sao? | Khung chat báo bận và gợi ý gọi số của tòa. Các chức năng khác không phụ thuộc AI. |
| Chuyển khoản sai số tiền hoặc nội dung? | Giao dịch vào danh sách chưa khớp để Boss gán tay. Người thuê cũng có nút "Báo lỗi thanh toán". |
| Công nghệ gì? | React, NestJS, PostgreSQL, socket.io, Claude API. |

### Chỗ khác với đề bài ban đầu

Nếu người xem cầm đề bài, nên chủ động nói trước:

| Đề bài | Hiện tại | Cách giải thích |
|---|---|---|
| MongoDB | PostgreSQL | Dữ liệu tiền và hợp đồng quan hệ chặt, cần giao dịch và ràng buộc |
| Nhắc qua Email/Zalo | Email và thông báo trong web; **chưa có Zalo tự động** (quyết định D-20) | Có link liên hệ Zalo, tin nhắc tự động để giai đoạn sau |
| ChatHistories lưu chat với bot | Không lưu chat ở bong bóng trợ lý (CHAT-07, 26, 36) | Chọn bảo vệ riêng tư; đổi lại là chưa có dữ liệu để cải thiện chatbot |
| Upload ảnh đồng hồ | Có, làm ảnh minh chứng | AI **không** tự đọc số từ ảnh, quản lý vẫn nhập tay |
| Hợp đồng điện tử | Lưu trên web, in/lưu PDF, tải bản scan đã ký | **Chưa có** chữ ký điện tử (D-20) |

## 5. Bản rút gọn 10 phút

| Phút | Nội dung |
|---|---|
| 0–1 | Mở đầu |
| 1–3,5 | Cảnh 2: câu 1, 2 và 4 |
| 3,5–6 | Cảnh 3 và câu 2 của cảnh 4 (giao việc bằng ảnh) |
| 6–7,5 | Cảnh 7: "Tôi còn nợ hóa đơn nào?", mở hóa đơn có VietQR |
| 7,5–9 | Cảnh 8: hỏi doanh thu bằng Boss rồi bằng Quản lý |
| 9–10 | Kết |

## 6. Sự cố và dọn dẹp

| Gặp phải | Xử lý |
|---|---|
| Trang tải lâu lúc đầu | "Máy chủ miễn phí đang khởi động", kể tiếp phần mở đầu |
| "Trợ lý đang bận" | Thử lại một lần, vẫn lỗi thì mở video dự phòng |
| AI trả lời khác lúc tổng duyệt | Bình thường, câu chữ mỗi lần một khác. Mở trang gốc đối chiếu số liệu |
| AI trả lời sai | Nói thẳng, mở trang gốc: "vì vậy việc quan trọng luôn cần người xác nhận" |
| Tin không hiện ngay | Đợi 15 giây (trang tự cập nhật lại) hoặc tải lại |
| Mất mạng | Video dự phòng |

**Sau buổi demo:**

- [ ] Hủy lịch xem phòng vừa đặt (Khách: `/toi`, mở lịch, "Hủy lịch"; chỉ hủy được khi chưa tới giờ).
- [ ] Dừng các việc đã tạo ở `/ql/viec`.
- [ ] Hoàn tất yêu cầu sự cố vừa gửi.
- [ ] Tin nhóm, tin gửi quản lý và thông báo không xóa được, nên khi demo hãy dùng nội dung lịch sự, trung tính.
- [ ] Đăng xuất cả bốn cửa sổ.
