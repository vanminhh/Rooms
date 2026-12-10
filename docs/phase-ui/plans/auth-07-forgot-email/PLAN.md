# AUTH-07 / UI-31 — Quên mật khẩu bằng số điện thoại hoặc email

## Phạm vi

Thêm lựa chọn số điện thoại và email trong trang khôi phục theo mẫu, giữ ảnh, khung hỗ trợ và biểu mẫu đặt mật khẩu đã có. Số điện thoại hoặc email tìm tài khoản; cả hai đường cùng gửi liên kết đặt lại một lần qua email của tài khoản, thời hạn 30 phút. Đây là liên kết trong email, không phải mã OTP. Trả lời chung cho các yêu cầu hợp lệ để không tiết lộ tài khoản.

## Thực trạng và quyết định kỹ thuật

- `POST /auth/forgot-password` hiện chỉ nhận `{ phone }`. `forgotPassword()` tra số điện thoại, xử lý giới hạn, ghi token băm và gửi email bất đồng bộ. FE chưa có trường hay API cho email.
- `users.email` là địa chỉ của tài khoản và là nơi hệ thống gửi liên kết. `googleEmail` là địa chỉ Google liên kết riêng, không nhất thiết giống `email` và không có ràng buộc duy nhất. Chỉ tìm bằng `users.email`, cho phép địa chỉ email thông thường, kể cả Gmail. Không tự ghép tài khoản theo `googleEmail`.
- Tài khoản Google-only không có mật khẩu nên không nhận liên kết theo D-51. Tài khoản không hoạt động, không có email, không đủ điều kiện hoặc không tồn tại nhận cùng phản hồi thành công. Không thay đổi luồng đăng nhập bằng mã và không gửi SMS.
- Code hiện kiểm tra `emailVerifiedAt` đối với GUEST, nhưng vẫn gửi cho TENANT, MANAGER và BOSS chưa xác minh. Câu AUTH-07 nói email chưa xác minh không nhận link, trong khi A-15 và test `auth.reset.spec.ts` ghi nhận các tài khoản tạo bởi nhân viên chưa xác minh vẫn được gửi. Cần nêu sự khác biệt này khi kết luận và xem xét hành vi cho cả hai phương thức theo cùng điều kiện.
- Giới hạn hiện tại là 5 yêu cầu / 15 phút theo số, kể cả số không tồn tại. Thêm email không được tạo hai hạn mức độc lập cho cùng tài khoản. Khi tìm thấy tài khoản, hai phương án phải dùng cùng bộ đếm theo tài khoản hoặc số đã đăng ký; vẫn giới hạn các định danh không tồn tại. Không thay đổi giới hạn đăng nhập. Normalize email như các luồng tài khoản và đảm bảo các request đồng thời không vượt giới hạn.

## Checkpoint triển khai

1. **API AUTH-07**
   - DTO chấp nhận chính xác một trong `{ phone }` và `{ email }`, từ chối sai định dạng, null, thiếu cả hai, dư cả hai hoặc trường lạ. Giữ tương thích `{ phone }` của caller cũ.
   - Tra tài khoản theo `email` đã chuẩn hóa, giữ phản hồi đồng nhất và quy tắc hiện hành cho trạng thái tài khoản, kiểu mật khẩu, thời hạn, token, thu hồi token cũ, giới hạn và lỗi gửi. Giữ xử lý kiểm tra lại trên row lock khi ghi token.
   - Test cả hai đầu vào, không tồn tại, tài khoản bị khóa, Google-only, guest chưa xác minh, lỗi provider, request xen kẽ hai định danh và xác thực token chỉ dùng một lần. Bao gồm kiểm tra race khi email hoặc mật khẩu thay đổi trong khi gửi.
2. **Giao diện UI-31**
   - Dùng các component và kiểu hiện có để tạo hai lựa chọn Số điện thoại / Gmail, nội dung và nhãn theo lựa chọn, validate trường đang dùng, nút Gửi và liên kết chuyển phương án. Bố cục theo mẫu, đáp ứng mobile và vi/en. Không dùng `forgotSchema` mới phá trang đăng nhập bằng mã đang dùng schema này.
   - Thông báo gửi trung lập cho cả hai phương thức, nêu email sẽ nhận liên kết nếu tài khoản đủ điều kiện, giữ liên hệ hỗ trợ, trạng thái tải và lỗi. Test chuyển lựa chọn, gửi payload, lỗi, tiếng Việt/Anh và bố cục.
3. Chạy lint, test liên quan và build cả hai ứng dụng. Rà soát quyền, giới hạn, thông điệp tránh tiết lộ dữ liệu và báo đầy đủ khác biệt thực tế về xác minh email. Owner kiểm tra giao diện và commit.

## Câu hỏi còn mở

Không cần lựa chọn nghiệp vụ mới để triển khai hai cách tìm với cùng địa chỉ nhận và cùng chính sách hiện tại. Khác biệt giữa code và câu chữ AUTH-07 về xác minh email cần được báo rõ và xử lý theo chỉ dẫn của owner nếu muốn đổi điều kiện của các tài khoản đang sử dụng.
