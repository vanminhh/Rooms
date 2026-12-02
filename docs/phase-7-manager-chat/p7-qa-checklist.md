# Nghiệm thu chat người thuê và quản lý

## Thử trên trình duyệt

Dùng một tài khoản người thuê đang có hợp đồng và một tài khoản quản lý phụ trách đúng tòa. Mở cửa sổ thường và cửa sổ ẩn danh để giữ hai phiên Rooms riêng. Socket.IO dùng phiên Rooms hiện tại.

| Đã thử | Thao tác | Kết quả mong đợi |
|---|---|---|
| [ ] | Người thuê vào `/thue`, chọn **Liên hệ trực tiếp với quản lý**, gửi một tin. Quản lý mở `/ql/tin-nhan`. | Quản lý thấy người gửi, tòa và huy hiệu chưa đọc. Mở hội thoại thì huy hiệu giảm. |
| [ ] | Quản lý trả lời bằng chữ và một ảnh JPG, PNG hoặc WebP dưới 5 MB. Người thuê bấm xem ảnh. | Tin hiện ở cửa sổ kia mà không cần tải lại. Ảnh mở được và thông báo dẫn về đúng hội thoại. |
| [ ] | Người thuê hỏi trợ lý rồi chọn **Chuyển cho quản lý**. | Câu hỏi nằm trong ô soạn. Quản lý chỉ nhận nội dung đó sau khi người thuê bấm gửi. |
| [ ] | Chặn riêng đường dẫn `/socket.io/` trong DevTools ở cửa sổ người thuê rồi gửi tin từ quản lý. Bỏ chặn và tiếp tục nhắn. | Tin mới về qua REST trong khoảng 15 giây. Sau khi kết nối lại, mỗi tin hiện một lần. |
| [ ] | Mở link hội thoại bằng một tài khoản quản lý khác chưa từng tham gia và không phụ trách tòa. | Tài khoản này không đọc được tin hoặc mở ảnh qua API. |
| [ ] | Trên dữ liệu thử, cho người thuê giữ phòng ở B khi đang thuê A, rồi nhận phòng B trước khi kết thúc A. Cuối cùng kết thúc hợp đồng A. | Chat vẫn ở A trong hai bước đầu. Sau khi A kết thúc, người thuê có thể mở chat mới ở B. Link hội thoại A mất quyền truy cập. |

## Kiểm tra dọn dữ liệu trên môi trường dev

1. Dùng backend, cơ sở dữ liệu và Cloudinary dành cho dữ liệu thử. Gửi một ảnh thử, mở ảnh bằng tài khoản tham gia và đối chiếu ảnh riêng tư trong thư mục `chat/<id>` với tag `rooms-manager-chat-<id>`.
2. Dùng hội thoại và ảnh có thể xóa. Chủ dự án đặt `CHAT_PURGE_ENABLED=true` trong môi trường **backend dev** rồi khởi động lại. Lượt khởi động kiểm tra toàn bộ hội thoại đã đến hạn hoặc đã chuyển tòa trong DB đó. Job sau chạy lúc 03:30 giờ Việt Nam.
3. Thực hiện bước chuyển từ A sang B ở bảng trên. Xác nhận hội thoại và tin cũ đã được dọn khỏi DB, ảnh thử trong Cloudinary biến mất và ảnh của hội thoại B vẫn mở được. Nếu nhà cung cấp lỗi, hội thoại cũ vẫn mất quyền đọc, job thử xóa lại ở lượt tiếp theo.
4. Sau khi kiểm tra dev đạt, chủ dự án có thể đặt cùng biến ở backend Render để bật dọn dữ liệu thật. Gửi tin nhắn và dùng Socket.IO không cần biến này.

Mốc đúng 90 ngày, lần kiểm kê ảnh tải muộn và hạn mức 60 tin mỗi tài khoản trong một giờ đã có kiểm thử tự động trong `src/jobs/chat-purge.job.spec.ts`.
