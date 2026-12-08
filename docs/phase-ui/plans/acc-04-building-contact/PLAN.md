# Sửa số liên hệ công khai của quản lý

Boss sửa số ngay trong hồ sơ quản lý. Các tòa đang giao cho quản lý dùng số mới theo BLD-04. Số đăng nhập là một trường độc lập. Phạm vi gồm ACC-02, ACC-04, ACC-10 và BLD-04.

```mermaid
flowchart TD
  A[Hồ sơ nhân sự] --> B[PATCH tài khoản]
  B --> C[users.contact_phone]
  B --> D[Lịch sử tài khoản]
  C --> E[BuildingContactService]
  F[Liên hệ mặc định] --> E
  E --> G[Chi tiết tòa]
  E --> H[Chi tiết phòng]
```

| Tệp | Thay đổi |
| --- | --- |
| `Source/backend/src/modules/auth/dto/accounts.dto.ts`, `accounts.service.ts` trong module auth | Mở rộng PATCH /accounts/:id với `contactPhone?: string \| null`. Tái sử dụng quy tắc số công khai AUTH-09. Trong giao dịch ACC-04, kiểm tra đích là MANAGER, ghi số và audit user.update khi giá trị đổi. Trả AccountDetailView hiện có. |
| `Source/frontend/src/features/accounts/AccountDetail.tsx`, `api.ts` | Bên cạnh số có nút sửa dành cho quản lý có canEdit. Gửi riêng contactPhone. Tải lại hồ sơ, lịch sử và làm mới cache liên hệ tòa/phòng liên quan. |
| `Source/frontend/src/shared/i18n/staff.ts` | Nhãn Việt/Anh cho trường, thao tác, tác dụng tới tòa được giao. |
| Spec auth, kiểm thử auth/accounts và FE accounts | Cập nhật hợp đồng ACC-04 và kiểm tra hồi quy. |

Giá trị null xóa số công khai theo AUTH-09, BLD-04 dùng liên hệ mặc định. Không gửi trường này thì giữ nguyên. API hiện hành từ chối người gọi ngoài Boss, Boss đích và tài khoản đã xóa. Trả lỗi validation cho số sai hoặc trường không áp dụng cho vai trò đích. Giữ nguyên schema, phân công tòa và quy tắc khóa tài khoản.

## Câu hỏi

Không có lựa chọn nghiệp vụ mới. Quy tắc dự phòng, quyền sửa, định dạng số và audit đã có trong đặc tả.

## Checkpoint

**CP-1 · ACC-04 / BLD-04** — Hoàn tất luồng từ hồ sơ tới liên hệ công khai. Chạy lint và test hai ứng dụng, build FE. Kiểm tra Boss sửa và xóa số, số đăng nhập giữ nguyên, sau khi sửa hai tòa cùng quản lý đều trả số mới, tòa quản lý khác giữ số cũ. Kiểm tra BLD-04 khi quản lý bị khóa hoặc thiếu số. Thử số sai, vai trò không hợp lệ, tài khoản đã xóa, request giữ nguyên số và lịch sử ACC-10. Khi lỗi, giữ bản nháp để người dùng sửa. Kiểm tra thủ công bằng chi tiết tòa và nút gọi trên trang phòng.
