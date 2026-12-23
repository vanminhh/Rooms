import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';

// CHAT-40: how to use each page, written from docs/spec/30-frontend.md (owner reviews the wording, 30/11/2026).
// The assistants answer "how do I…" questions only from this file. Edit the text here; keep paths in sync with the routes.
export type GuideArea = 'public' | 'guest' | 'tenant' | 'staff' | 'boss';

export interface PageGuide {
  path: string; // route pattern, ":id" = any number
  area: GuideArea;
  title: string;
  steps: string[];
}

export const PAGE_GUIDES: readonly PageGuide[] = [
  // ---------- Công khai ----------
  { path: '/', area: 'public', title: 'Màn hình chọn lối vào', steps: [
    'Chọn "Tìm phòng" để xem phòng trống, "Tôi đang thuê" để vào trang người thuê, hoặc "Quản lý tòa nhà" cho nhân sự.',
    'Hai lối "Tôi đang thuê" và "Quản lý tòa nhà" sẽ hỏi đăng nhập nếu bạn chưa đăng nhập; mỗi lối chỉ cho đúng vai trò đăng nhập.',
    'Lựa chọn được nhớ trong trình duyệt; nút "Chọn lại" trên đầu trang đưa bạn về màn hình này.',
  ] },
  { path: '/timphong', area: 'public', title: 'Trang chủ', steps: [
    'Ô tìm kiếm cho chọn quận và khoảng giá rồi mở danh sách phòng.',
    'Mục "Khu vực" cho biết số phòng trống ở từng quận; mục phòng nổi bật dẫn tới trang chi tiết phòng.',
    'Thông tin liên hệ nằm ở chân trang.',
  ] },
  { path: '/phong', area: 'public', title: 'Tìm phòng', steps: [
    'Gõ từ khóa hoặc lọc theo quận, phường, tòa, khoảng giá, diện tích, số người tối đa, tầng, tiện ích tòa, ban công, cửa sổ, nuôi thú cưng, loại phòng.',
    'Bộ lọc nằm trên đường dẫn nên có thể gửi link cho người khác; "Xóa bộ lọc" để bỏ hết.',
    'Bấm hình trái tim để lưu phòng trong trình duyệt này, rồi xem riêng các phòng đã lưu.',
    'Bấm vào một phòng để xem chi tiết và đặt lịch xem.',
  ] },
  { path: '/toa/:id', area: 'public', title: 'Chi tiết tòa nhà', steps: [
    'Xem thông tin tòa, đơn giá điện theo bậc, nước, các dịch vụ và số liên hệ.',
    'Danh sách phòng đang cho thuê của tòa ở cuối trang; bấm vào phòng để xem chi tiết.',
  ] },
  { path: '/phong/:id', area: 'public', title: 'Chi tiết phòng và đặt lịch xem', steps: [
    'Xem ảnh, giá thuê, tiền cọc (1 tháng), thời hạn tối thiểu 3 tháng và tiền dự tính mỗi tháng.',
    'Để đặt lịch xem cần đăng nhập; chưa có tài khoản thì đăng ký, xong sẽ quay lại đúng phòng này.',
    'Trong khung đặt lịch: chọn ngày trên lịch (ngày mờ là không đặt được), chọn giờ còn trống, ghi chú nếu cần, bấm "Gửi yêu cầu".',
    'Đặt xong sẽ thấy "Đặt lịch thành công. Vui lòng đợi Rooms xác nhận." và link tới lịch hẹn của bạn.',
    'Nếu báo trùng giờ với lịch khác của bạn, có thể chọn giờ khác hoặc vẫn đặt.',
  ] },
  { path: '/dang-nhap', area: 'public', title: 'Đăng nhập', steps: [
    'Nhập số điện thoại và mật khẩu, có thể chọn "Ghi nhớ đăng nhập".',
    'Có thể đăng nhập bằng Google hoặc bằng mã gửi qua email ("Đăng nhập bằng mã qua email").',
    'Quên mật khẩu thì bấm "Quên mật khẩu?"; chưa có tài khoản thì bấm "Đăng ký".',
  ] },
  { path: '/dang-nhap-ma', area: 'public', title: 'Đăng nhập bằng mã', steps: [
    'Nhập số điện thoại, rồi nhập mã 6 số được gửi tới Gmail của tài khoản.',
    'Chưa nhận được mã thì đợi 60 giây rồi bấm "Gửi lại mã".',
  ] },
  { path: '/dang-ky', area: 'public', title: 'Đăng ký', steps: [
    'Nhập họ tên, số điện thoại, email và mật khẩu (hoặc đăng ký bằng Google).',
    'Sau đó nhập mã 6 số gửi tới email để xác minh tài khoản.',
  ] },
  { path: '/hoan-tat-google', area: 'public', title: 'Hoàn tất đăng ký bằng Google', steps: [
    'Nhập số điện thoại (bắt buộc) và kiểm tra họ tên; email lấy từ Google.',
    'Nếu số điện thoại đã có tài khoản, chọn đăng nhập tài khoản đó để liên kết Google.',
    'Quá 15 phút thì phiên hết hạn, cần đăng nhập Google lại.',
  ] },
  { path: '/xac-minh-email', area: 'public', title: 'Xác minh email', steps: [
    'Nhập mã 6 số gửi tới email; chưa nhận được thì đợi 60 giây rồi bấm "Gửi lại mã".',
  ] },
  { path: '/quen-mat-khau', area: 'public', title: 'Quên mật khẩu', steps: [
    'Nhập thông tin tài khoản để nhận email đặt lại mật khẩu.',
    'Mở link trong email để đặt mật khẩu mới.',
  ] },
  { path: '/doi-mat-khau', area: 'public', title: 'Đổi mật khẩu', steps: [
    'Nhập mật khẩu hiện tại và mật khẩu mới. Lần đăng nhập đầu với mật khẩu tạm bắt buộc phải đổi ở đây.',
  ] },

  // ---------- Người xem phòng (cả người thuê) ----------
  { path: '/toi', area: 'guest', title: 'Lịch hẹn của tôi', steps: [
    'Lịch sắp tới ở trên (chờ xác nhận, rồi đã xác nhận), lịch đã qua ở dưới, kèm phòng, giờ và trạng thái.',
    'Bấm vào một lịch để xem chi tiết; chưa có lịch thì bấm "Tìm phòng".',
  ] },
  { path: '/toi/lich-hen/:id', area: 'guest', title: 'Chi tiết lịch hẹn', steps: [
    'Xem phòng, tòa, địa chỉ, giờ hẹn, trạng thái và số liên hệ.',
    'Muốn hủy thì bấm "Hủy lịch" và xác nhận; chỉ hủy được lịch chưa tới giờ.',
    'Muốn đổi giờ thì gọi quản lý.',
  ] },
  { path: '/toi/tai-khoan', area: 'guest', title: 'Tài khoản', steps: [
    'Xem họ tên, số điện thoại, email; đổi ngôn ngữ; đổi mật khẩu.',
    'Có thể liên kết hoặc bỏ liên kết Google.',
    'Tài khoản người xem phòng có thể "Xóa tài khoản" (phải nhập lại số điện thoại để xác nhận).',
  ] },

  // ---------- Người thuê ----------
  { path: '/thue', area: 'tenant', title: 'Tổng quan người thuê', steps: [
    'Trước khi vào ở: hóa đơn tiền cọc với mã VietQR và nội dung chuyển khoản in trên trang (TT kèm mã hóa đơn, ví dụ TT10), kèm ngày vào ở.',
    'Sau khi vào ở: tóm tắt hợp đồng, hóa đơn cần trả, ngày thu kế tiếp, thông báo chưa đọc, yêu cầu đang mở, biểu đồ điện nước 6 kỳ.',
    'Thuê nhiều phòng thì đổi phòng bằng ô chọn phòng.',
  ] },
  { path: '/thue/hoa-don', area: 'tenant', title: 'Hóa đơn', steps: [
    'Danh sách hóa đơn, chưa trả và quá hạn ở trên cùng. Bấm vào một hóa đơn để xem và trả tiền.',
  ] },
  { path: '/thue/hoa-don/:id', area: 'tenant', title: 'Chi tiết hóa đơn và trả tiền', steps: [
    'Xem các dòng tiền (phòng, điện theo bậc, nước, dịch vụ) và chỉ số công tơ.',
    'Trả tiền: quét mã VietQR trên trang, chuyển khoản đúng số tiền và đúng nội dung in trên trang (TT kèm mã hóa đơn, ví dụ TT10; có nút sao chép).',
    'Trạng thái tự cập nhật khi ngân hàng báo về; chuyển rồi mà chưa cập nhật thì bấm "Báo lỗi thanh toán".',
  ] },
  { path: '/thue/hop-dong', area: 'tenant', title: 'Hợp đồng', steps: [
    'Danh sách hợp đồng hiện tại và đã qua; bấm vào để xem chi tiết.',
  ] },
  { path: '/thue/hop-dong/:id', area: 'tenant', title: 'Chi tiết hợp đồng', steps: [
    'Xem thời hạn và tiến độ, tiền cọc, bản in, bản scan đã ký, người ở và xe.',
    'Các nút "Báo trả phòng", "Xin gia hạn", "Cập nhật người ở", "Cập nhật xe" gửi yêu cầu cho quản lý duyệt.',
  ] },
  { path: '/thue/yeu-cau', area: 'tenant', title: 'Yêu cầu và sự cố', steps: [
    'Xem các yêu cầu theo loại và trạng thái.',
    'Báo sự cố: tạo yêu cầu mới, mô tả và đính kèm ảnh.',
  ] },
  { path: '/thue/yeu-cau/:id', area: 'tenant', title: 'Chi tiết yêu cầu', steps: [
    'Xem các bước xử lý theo thời gian.',
    'Khi quản lý báo đã sửa: bấm "Đã sửa xong" nếu ổn, hoặc "Chưa ổn" để mở lại.',
  ] },
  { path: '/thue/thong-bao', area: 'tenant', title: 'Thông báo', steps: [
    'Thông báo chưa đọc có chấm đánh dấu; bấm "Đánh dấu đã đọc tất cả" để đọc hết.',
  ] },
  { path: '/thue/tai-khoan', area: 'tenant', title: 'Tài khoản người thuê', steps: [
    'Đổi mật khẩu và email.',
    'Liên kết Google để đăng nhập bằng Google, hoặc "Bỏ liên kết".',
  ] },

  // ---------- Quản lý (Boss và quản lý) ----------
  { path: '/ql', area: 'staff', title: 'Việc hôm nay', steps: [
    'Các nhóm việc kèm số lượng: lịch hẹn mới, cọc chưa trả, chỉ số cần chốt, hóa đơn quá hạn, hợp đồng sắp hết hạn, yêu cầu chờ xử lý…',
    'Thẻ đỏ "Kỳ chưa có hóa đơn": bấm "Tạo hóa đơn kỳ này", xác nhận, rồi chốt chỉ số.',
    'Vòng lấp đầy và cột đã thu / còn nợ cho biết nhanh tình hình.',
  ] },
  { path: '/ql/toa-nha', area: 'staff', title: 'Tòa nhà', steps: [
    'Danh sách tòa; bấm vào để xem và sửa.',
    'Boss tạo tòa mới, gán quản lý, cài dịch vụ và khóa tòa.',
  ] },
  { path: '/ql/toa-nha/:id', area: 'staff', title: 'Chi tiết tòa nhà', steps: [
    'Quản lý sửa tiện ích và mô tả tòa.',
    'Boss gán quản lý, sửa dịch vụ, khóa tòa (hộp xác nhận báo quản lý sẽ bị bỏ gán và số lịch hẹn đang mở).',
  ] },
  { path: '/ql/phong', area: 'staff', title: 'Phòng', steps: [
    'Lưới phòng theo tòa và tầng, màu theo trạng thái; bật "Hiện phòng đã khóa" để xem phòng đã khóa.',
    'Tạo, sửa phòng và ảnh phòng.',
    'Đổi giá: quản lý bấm "Đề xuất giá" và chờ Boss duyệt, đề xuất quá hạn thì bấm "Đề xuất lại"; Boss bấm "Sửa giá", không cần duyệt.',
  ] },
  { path: '/ql/lich-hen', area: 'staff', title: 'Lịch hẹn xem phòng', steps: [
    'Danh sách theo ngày giờ; thêm lịch tay; gọi điện hoặc Zalo cho khách.',
    'Lịch mới: bấm "Xác nhận" hoặc "Gửi email xác nhận".',
    'Sau giờ hẹn: "Đã xem" hoặc "Hủy" (hủy phải ghi chú). Đổi giờ sau khi đã thống nhất qua điện thoại.',
    'Khách đồng ý thuê thì bấm "Chốt" để tạo hợp đồng.',
  ] },
  { path: '/ql/hop-dong', area: 'staff', title: 'Hợp đồng', steps: [
    'Danh sách hợp đồng và người thuê; tạo hợp đồng mới bằng trình hướng dẫn.',
  ] },
  { path: '/ql/hop-dong/:id', area: 'staff', title: 'Chi tiết hợp đồng', steps: [
    'Thứ tự: in hợp đồng → tải bản scan đã ký → đưa mật khẩu tạm cho người thuê (chỉ hiện một lần) → ghi nhận tiền cọc (hộp xác nhận số tiền) → chốt chỉ số lúc vào ở.',
    'Quản lý người ở (ảnh CCCD), xe, dịch vụ; đặt lại mật khẩu cho người thuê.',
    'Hủy hợp đồng: trước khi xác nhận sẽ thấy tiền cọc giữ lại và tiền hoàn.',
    'Gia hạn và quyết toán trả phòng (có xem trước số tiền) cũng làm ở đây.',
  ] },
  { path: '/ql/chi-so', area: 'staff', title: 'Chốt chỉ số', steps: [
    'Từ ngày 1 hằng tháng, danh sách phòng cần chốt hiện ra; nhập số điện, số nước, có thể chụp ảnh công tơ.',
    'Số bất thường sẽ có cảnh báo; phòng chưa chốt sau ngày 1 được tô đỏ.',
  ] },
  { path: '/ql/hoa-don', area: 'staff', title: 'Hóa đơn', steps: [
    'Lọc theo tòa, trạng thái, quá hạn, kỳ; bấm vào hóa đơn để xem chi tiết.',
  ] },
  { path: '/ql/hoa-don/:id', area: 'staff', title: 'Chi tiết hóa đơn', steps: [
    'Ghi nhận thanh toán tay: chọn hình thức, xác nhận đúng số tiền.',
    'Phát hành lại hóa đơn khi có sai sót; gửi nhắc nợ; chuyển lỗi thanh toán lên Boss.',
  ] },
  { path: '/ql/don-gia', area: 'staff', title: 'Đơn giá', steps: [
    'Xem đơn giá điện theo bậc, nước, dịch vụ của từng tòa và lịch sử.',
    'Muốn đổi: quản lý gửi đề xuất và theo dõi trạng thái duyệt; Boss bấm "Sửa" rồi "Lưu và áp dụng", không cần duyệt.',
  ] },
  { path: '/ql/yeu-cau', area: 'staff', title: 'Yêu cầu và sự cố', steps: [
    'Bảng 3 cột: Chờ / Đang xử lý / Hoàn thành.',
    'Duyệt hoặc từ chối yêu cầu thay đổi (gia hạn, trả phòng, người ở, xe); ghi chi phí sửa chữa.',
  ] },
  { path: '/ql/xe', area: 'staff', title: 'Tra cứu xe', steps: ['Gõ biển số để tìm xe thuộc hợp đồng nào.'] },
  { path: '/ql/thong-bao', area: 'staff', title: 'Gửi thông báo', steps: [
    'Gửi thông báo cho cả tòa hoặc từng phòng (Boss gửi được cho mọi tòa) và xem số người đã đọc.',
  ] },
  { path: '/ql/bao-cao', area: 'staff', title: 'Báo cáo', steps: [
    'Doanh thu theo tháng (cột) và lợi nhuận (đường), công nợ, tỷ lệ lấp đầy.',
    'Boss xem thêm so sánh giữa các tòa.',
  ] },
  { path: '/ql/tai-khoan', area: 'staff', title: 'Tài khoản nhân sự', steps: [
    'Đổi mật khẩu; sửa thông tin liên hệ công khai (điện thoại, Zalo, Facebook) và xem trước.',
  ] },
  { path: '/ql/nhom', area: 'staff', title: 'Nhóm', steps: [
    'Tab "Nhóm Rooms" là nhóm chat chung của Boss và các quản lý được Boss thêm vào. Mỗi tin kèm được một ảnh; ảnh tự hết hạn sau 90 ngày, tin nhắn vẫn còn.',
    'Gõ @ trong tin nhắn nhóm rồi chạm hoặc chọn tên của một thành viên khác. Bạn có thể tìm tên có dấu hoặc không dấu. Người được chọn sẽ thấy tên mình in đậm trong tin nhắn.',
    'Chỉ Boss thấy nút “Đổi tên bot” trong khung chat riêng với bot. Boss đặt tên Rio thì mọi người đều thấy Rio ở tab và trên tin của bot, kể cả tin cũ. Gõ @Rio hoặc @bot ở đầu, giữa hoặc cuối tin trong nhóm để gọi bot. Boss có thể để trống rồi bấm “Lưu tên” để dùng lại tên mặc định.',
    'Khi có lịch hẹn xem phòng mới, bot tự đăng lên nhóm: tên và số điện thoại đầy đủ của khách, phòng, tòa, giờ hẹn, ghi chú nếu có, người phụ trách và link mở lịch hẹn.',
    'Gõ "@bot" ở đầu, giữa hoặc cuối tin để nhờ bot giao, sửa hoặc dừng việc, báo xong việc, hỏi cách dùng trang, nhắn chung cho nhóm hoặc tóm tắt tin trong nhóm. Ví dụ: "@bot giao anh Huy sửa vòi P302 hạn thứ 6".',
    'Giao, sửa hoặc dừng việc qua bot sẽ hiện một thẻ; chỉ người gửi lệnh thấy "Xác nhận" và "Hủy", thẻ hết hạn sau 24 giờ. Báo xong việc thì bot ghi nhận ngay; bấm nhầm thì dùng "Hoàn tác" trong cùng ngày theo giờ Hà Nội.',
    'Quản lý chỉ giao việc cho chính mình; Boss giao được cho chính mình hoặc các quản lý đang hoạt động.',
    'Trong nhóm, bot không trả lời số liệu tòa nhà như doanh thu, hóa đơn, phòng; hãy hỏi ở tab "Bot nhắc việc".',
    'Bấm "Thành viên" để xem ai đang trong nhóm. Boss bấm biểu tượng người có dấu + bên cạnh để thêm hoặc xóa quản lý khỏi nhóm.',
    'Tab "Bot nhắc việc" là khung chat riêng của bạn với bot, chỉ gửi chữ và không cần gõ "@bot". Quản lý có việc đang mở nhận danh sách việc lúc 08:00 giờ Hà Nội. Cả Boss và quản lý đều hỏi được số liệu theo quyền của mình, tìm việc và hỏi cách dùng trang. Để sửa, dừng hoặc báo xong việc, mở nhóm hoặc trang Việc.',
    'Bot dùng chung ghi nhớ cho Boss và các quản lý. Trong khung riêng, quản lý có thể nhắn “Lưu vào memory: Họp giao ca vào thứ Hai”. Ai cũng có thể gõ “Xem bộ nhớ”. Chỉ Boss được “Sửa mục 1 thành …”, “Xóa mục 1 khỏi bộ nhớ” hoặc “Xóa hết bộ nhớ”. Hội thoại gần đây của mỗi người chỉ dùng cho câu hỏi tiếp theo của người đó.',
    'Boss có thể nhờ bot đăng tin lên nhóm từ "Bot nhắc việc": bot soạn thẻ nháp, Boss bấm "Xác nhận" thì tin mới lên nhóm, kèm "(Boss nhờ)". Hủy hoặc để thẻ quá 24 giờ thì không đăng.',
    'Khi một yêu cầu tư vấn hoặc xem phòng được giao cho Boss, Boss có thể nhắn “Giao yêu cầu #42 cho quản lý Huy” trong chat riêng với bot, hoặc thêm @bot ở đầu, giữa hoặc cuối tin trong nhóm. Thay #42 bằng mã trên tin báo của bot. Kiểm tra mã yêu cầu và tên quản lý trên thẻ rồi bấm “Xác nhận” để chuyển hồ sơ khách và tạo việc cho quản lý đó.',
    'Số trên mục "Nhóm" ở menu là tổng số tin chưa đọc trong các khung chat của bạn.',
  ] },
  { path: '/ql/viec', area: 'staff', title: 'Việc', steps: [
    '"Hôm nay" gồm việc hằng ngày đang chạy, việc một lần chưa xong có hạn hôm nay hoặc không có hạn, và việc một lần đã xong hôm nay. "Quá hạn" gồm việc một lần đã qua hạn mà chưa xong. "Sắp tới" gồm việc một lần chưa xong có hạn sau hôm nay.',
    'Người nhận việc hoặc Boss bấm "Xong" khi làm xong; việc hằng ngày được tích riêng từng ngày. Bấm nhầm thì "Hoàn tác" trong cùng ngày theo giờ Hà Nội.',
    'Người giao việc hoặc Boss sửa được tên việc, hạn, tòa, hoặc bấm "Dừng". Không đổi được người nhận: dừng việc cũ rồi giao việc mới. Việc không xóa được.',
    'Bấm "Giao việc" để tạo việc: người nhận, tên việc, tòa nếu có, "Một lần" hoặc "Hằng ngày", và hạn nếu có. Hạn phải từ hôm nay trở đi; với việc hằng ngày, đây là ngày cuối cùng việc còn chạy. Quản lý chỉ giao cho chính mình.',
    'Quản lý chỉ thấy việc của mình; Boss thấy việc của mọi người và lọc theo người. Việc của quản lý đã khóa tài khoản hiện kèm "(tài khoản đã khóa)" để Boss dừng hoặc giao lại thành việc mới.',
    'Mỗi lần giao, sửa, dừng, tích xong hoặc hoàn tác ở trang này, bot đều báo một dòng lên nhóm.',
    'Số trên mục "Việc" ở menu là số việc của chính bạn đang quá hạn cộng việc hôm nay chưa xong.',
  ] },

  // ---------- Riêng Boss ----------
  { path: '/ql/giao-dich', area: 'boss', title: 'Giao dịch ngân hàng', steps: [
    'Giao dịch chưa khớp ở trên cùng, cùng các lỗi thanh toán được chuyển lên.',
    'Gán giao dịch vào đúng hóa đơn hoặc đánh dấu đã hoàn tiền.',
  ] },
  { path: '/ql/duyet-gia', area: 'boss', title: 'Duyệt giá', steps: [
    'Xem đề xuất giá phòng và đơn giá: giá cũ → mới và % thay đổi.',
    'Duyệt hoặc từ chối kèm ghi chú; đề xuất đã quá hạn để riêng và chỉ từ chối được.',
  ] },
  { path: '/ql/nhan-su', area: 'boss', title: 'Nhân sự', steps: [
    'Tạo tài khoản quản lý (mật khẩu tạm chỉ hiện một lần), khóa hoặc mở lại quản lý.',
    'Gán tòa cho quản lý ở trang chi tiết tòa nhà.',
  ] },
  { path: '/ql/cai-dat', area: 'boss', title: 'Cài đặt', steps: [
    'Tài khoản ngân hàng nhận tiền, webhook ngân hàng (chỉ xem), mẫu hợp đồng, mẫu email, liên hệ mặc định.',
  ] },
  { path: '/ql/nhat-ky', area: 'boss', title: 'Nhật ký thao tác', steps: ['Xem ai đã làm gì, lúc nào trên hệ thống.'] },
];

// Which areas each assistant may read (CHAT-41).
export const GUIDE_AREAS = {
  public: ['public', 'guest'],
  tenant: ['tenant', 'guest', 'public'],
  manager: ['staff'],
  boss: ['staff', 'boss'],
} as const satisfies Record<string, readonly GuideArea[]>;

const pattern = (path: string) => new RegExp(`^${path.replace(/:id/g, '\\d+')}/?$`);

// CHAT-40: the guide of one page (an exact path, ids allowed), or the list of pages this assistant has guides for.
export function findGuide(areas: readonly GuideArea[], path?: string) {
  const allowed = PAGE_GUIDES.filter(g => areas.includes(g.area));
  const clean = path?.split(/[?#]/)[0];
  const guide = clean ? allowed.find(g => pattern(g.path).test(clean)) : undefined;
  if (guide) return { path: guide.path, title: guide.title, steps: guide.steps };
  return { pages: allowed.map(g => ({ path: g.path, title: g.title })) };
}

// One read-only tool, the same for the three assistants; each only sees its own areas (CHAT-41).
export function pageGuideTool(areas: readonly GuideArea[]) {
  return betaTool({
    name: 'page_guide',
    description: 'How to use a page of the Rooms website: pass the page path (e.g. the page the user is on, or /thue/hoa-don/12). Returns the steps for that page, or the list of pages with a guide when the path is missing or unknown. Answer how-to questions only from this.',
    inputSchema: { type: 'object', properties: { path: { type: 'string', maxLength: 200 } }, additionalProperties: false },
    run: async (input) => JSON.stringify(findGuide(areas, typeof input.path === 'string' ? input.path : undefined)),
  });
}
