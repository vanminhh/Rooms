# Chỉnh tài khoản và xác minh email thủ công

## Mục tiêu

Nút Sửa thông tin ở chi tiết tài khoản mở cùng kiểu bảng trượt bên phải với Sửa phòng. Người có quyền được đánh dấu địa chỉ email hiện tại là đã xác minh hoặc chưa xác minh. Áp dụng ACC-01, ACC-02, ACC-04, ACC-15, AUTH-11..13 và AUD-01.

## Kiến trúc

```mermaid
flowchart TD
    F["Biểu mẫu tài khoản"] --> P["API cập nhật"]
    P --> R{"Quyền và phạm vi"}
    R -->|Được phép| T["Giao dịch tài khoản và audit"]
    R -->|Từ chối| E["FORBIDDEN"]
    T --> V["Chi tiết và danh sách"]
    T --> M["Gửi mã khi cần"]
```

| Tệp hoặc nhóm tệp | Thay đổi |
| --- | --- |
| Source/frontend/src/features/accounts/AccountDetail.tsx, api.ts, schemas.ts, audit-labels.ts | Dùng EditDialog với placement="side", tiêu đề theo tài khoản, thân cuộn, chân có Hủy/Lưu. Gửi trường trạng thái khi người dùng chủ động sửa. Hiển thị kết quả ở hàng danh sách, chi tiết và lịch sử. |
| Source/frontend/src/shared/i18n/staff.ts, Source/frontend/tests/ad/accounts.test.mjs | Nhãn Việt/Anh, kiểm tra đóng, hủy, lưu, lỗi và quyền. |
| Source/backend/src/modules/auth/dto/accounts.dto.ts, accounts.controller.ts, accounts.service.ts | Nhận giá trị boolean tùy chọn, khóa hàng để kiểm tra email và quyền ở thời điểm ghi, cập nhật và ghi audit trong một giao dịch. |
| docs/spec/10-auth.md, docs/spec/00-overview.md, tài liệu tính năng | Ghi quyết định của chủ dự án, cập nhật ACC-01 và ACC-04 theo phạm vi đã chốt. |

## Quyền và hợp đồng cập nhật

| Người thao tác | Tài khoản đích | Quyền |
| --- | --- | --- |
| BOSS | TENANT, MANAGER chưa xóa | Sửa trạng thái email hiện tại. Khi đổi địa chỉ, mặc định chưa xác minh, có thể chủ động xác minh email mới ngay trong lần lưu. |
| MANAGER | TENANT chưa xóa với ít nhất một hợp đồng ACTIVE tại tòa được giao | Chỉ sửa trạng thái xác minh của email hiện tại. Kiểm tra lại hợp đồng và tòa ở máy chủ khi lưu. |
| BOSS hoặc MANAGER | GUEST, BOSS, tài khoản đã xóa | Không có quyền xác minh thủ công. |

Boss dùng PATCH /accounts/:id với emailVerified?: boolean cùng các trường ACC-04/15. GET danh sách và chi tiết quản trị giữ quyền Boss. Luồng quản lý tòa có API riêng cho người thuê trong phạm vi, chỉ nhận trạng thái xác minh cùng địa chỉ email kỳ vọng để phát hiện dữ liệu cũ. Từ chối các trường sửa hồ sơ, số điện thoại, địa chỉ email, mật khẩu và trạng thái hoạt động qua luồng này.

Dùng users.email_verified_at hiện có. Đánh dấu đã xác minh khi địa chỉ trống bị từ chối (VALIDATION_FAILED). Trong giao dịch, đối chiếu email kỳ vọng, quyền, tài khoản đích, và trạng thái hiện hành. Ghi audit user.update với giá trị cũ và mới khi có thay đổi thực tế. Khi địa chỉ thay đổi, kiểm soát biểu mẫu đặt lại lựa chọn về chưa xác minh để trạng thái của địa chỉ cũ không vô tình chuyển sang địa chỉ mới. Khách tiếp tục theo ACC-04/A-35 và AUTH-12/13.

[ASSUMPTION] Nút Chi tiết giữ hành vi cũ, chỉ nút Sửa thông tin mở bảng trượt.

## Checkpoints

1. **CP-1 · BE-AD-04, ACC-01/04, AUTH-12, AUD-01.** Cập nhật đặc tả, API và kiểm thử quyền theo bảng. Kiểm tra trạng thái ACTIVE so với hợp đồng đã kết thúc, tòa khác, chuyển quản lý, tài khoản đã xóa, email trống, email đã thay đổi sau khi tải, hai lần lưu giống nhau và audit. Kiểm tra Boss đổi email mặc định chưa xác minh và chủ động xác minh trong một lần lưu, cả hai vai trò đều bị từ chối khi gửi cờ xác minh cho khách. Chạy lint, unit tests và build trong Source/backend.
2. **CP-2 · ACC-02/04/15, LOC-01.** Dùng bảng trượt cho sửa thông tin ở quản trị và cung cấp thao tác xác minh riêng cho quản lý tòa trong phạm vi. Kiểm tra trường và hành động hiển thị theo vai trò, bộ chọn đặt lại khi đổi địa chỉ, lưu cập nhật đúng tài khoản, lỗi lưu giữ biểu mẫu và dữ liệu nhập. Kiểm tra desktop/mobile, tiếng Việt/Anh và hành vi Hủy, Escape. Chạy lint, test:components, bộ accounts và build trong Source/frontend. Rà soát phân quyền trước báo cáo cuối.
