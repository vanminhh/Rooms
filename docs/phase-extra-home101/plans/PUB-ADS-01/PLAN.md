# PUB-ADS-01 · Ưu đãi tân sinh viên

## Mục tiêu và phạm vi

Trên riêng `/timphong`, hai banner giống nhau ở hai lề giữ nguyên vị trí khi cuộn theo mẫu Thế Giới Di Động. Dùng linh vật chủ nhà cung cấp, nút đóng và “Đặt lịch ngay” dẫn tới biểu mẫu `#dat-lich` ngay trên trang. Nội dung quảng bá giảm 500.000đ tháng đầu cho tân sinh viên đặt lịch xem hôm nay, hợp đồng tối thiểu 6 tháng. Boss điều khiển cả hai bằng một công tắc ngay trên `/ql`, mặc định bật. Chỉ hiển thị quảng cáo, giữ nguyên lịch hẹn, hợp đồng và hóa đơn. Áp dụng UI-21, UI-40, KIT-01/03/05/16, LOC-01, AUD-01 và D-56.

## Kiến trúc

```mermaid
flowchart TD
  A["Boss · /ql"] -->|PATCH /settings| B["AdminSettingsController"]
  B --> C["settings"]
  B --> D["AuditService"]
  C --> E["SettingsService"]
  E -->|GET /public/student-promo| F["PublicHomePage"]
  E -->|GET /public/student-promo| A
  F --> G["Hai banner"]
```

Đường dẫn dưới đây tính từ `Source/backend/src/modules/settings/` cho BE và `Source/frontend/src/` cho FE.

| Tệp | Thay đổi |
| --- | --- |
| BE `admin-settings.controller.ts`, `settings.service.ts` | Thêm khóa toàn hệ thống, dùng chung bộ đọc và giá trị mặc định. Giữ khóa giao dịch và audit hiện có. |
| BE `settings.controller.ts`, `../../app.setup.ts` | Trả riêng cờ hiển thị, dùng no-store. |
| FE `pages/staff/StaffHomePage.tsx`, `features/dashboard/dashboard.css`, `shared/i18n/staff.ts` | Một công tắc dùng kit, khóa khi lưu, báo lỗi và giữ trạng thái đã lưu nếu thất bại. |
| FE `features/public/api.ts`, `pages/public/PublicHomePage.tsx` | Đọc cờ qua React Query, ẩn khi lỗi hoặc chưa có kết quả. |
| FE `features/public/HomeStudentPromo.tsx`, `features/public/home-student-promo.css`, `shared/i18n/vi.ts`, `shared/i18n/en.ts` | Dùng cùng một mẫu cho hai bên, ảnh trang trí, liên kết và nút đóng có tên truy cập. |
| FE `../public/images/student-promo.png` | Linh vật dùng chung cho hai bên. |
| BE `operations.http.spec.ts`, FE `../tests/p2/fe-p2-14-home.test.mjs`, `../tests/p2/fe12-dashboard.test.mjs` | Kiểm tra API, hiển thị và điều khiển. Cập nhật dữ liệu giả cho truy vấn mới. |
| `docs/spec/20-reports-audit-settings.md`, `docs/spec/30-frontend.md`, `docs/phase-extra-home101/PROGRESS.md` | Ghi quyết định được duyệt và kết quả CP-1. |

**Hợp đồng**

- `GET /settings` thêm `student_promo: { enabled: boolean }`. `PATCH /settings` nhận và trả `{ key: 'student_promo', value: { enabled: boolean } }` (200). Từ chối kiểu sai hoặc trường thừa bằng 400 VALIDATION_FAILED. Cả hai yêu cầu Boss (401 thiếu phiên, 403 sai vai trò).
- `settings.key = 'student_promo'`, `value` JSON, `updated_by_id`, `updated_at`. Upsert và audit `settings.change`, entity `setting`, ID 0 trong cùng giao dịch. Không đổi schema, seed hay danh sách khóa cho từng tòa.
- `GET /public/student-promo` công khai, 200 `{ enabled: boolean }`, mặc định bật khi thiếu khóa, `no-store`. Không trả cấu hình khác.
- `HomeStudentPromo()` và `StudentPromoSwitch()` cùng đọc `studentPromoQuery`. Công tắc ghi qua `PATCH /settings` và cập nhật bộ nhớ đệm bằng giá trị máy chủ trả về.

## Giả định cho CP-1

- [ASSUMPTION] Hiện hai banner cố định khi đủ chỗ ở cả hai lề, tối thiểu 900 × 580 px. Ẩn khi thiếu chỗ.
- [ASSUMPTION] × chỉ đóng bên được chọn cho đến khi rời trang hoặc tải lại.
- [ASSUMPTION] Dùng bộ định dạng tiền công khai hiện tại cho 500.000 đồng theo lựa chọn VND/USD.
- [ASSUMPTION] Đọc lại khi mở trang, khi quay lại tab và mỗi 60 giây khi đang xem.

[ASSUMPTION] A-54 giữ nguyên ba khóa được ghi đè theo tòa. Cấu hình quảng cáo chỉ dùng chung toàn chuỗi.

## CP-1 · PUB-ADS-01

Kiểm tra BE trước, sau đó kiểm tra công tắc và trang công khai cùng nhau.

**Done when** BE chạy `npm run lint`, `npm run test`, `npx tsc --noEmit -p tsconfig.build.json`. FE chạy `npm run lint`, `npm run test:components`, `npm run build`. Tất cả thành công và xác minh trực tiếp các trường hợp sau.

- PUB-ADS-01 / AUD-01 / BLD-09. Boss bật rồi tắt, đọc lại đúng sau tải lại, audit trước/sau đúng. Manager, guest, tenant và người chưa đăng nhập không ghi được. Thử ghi theo tòa, thiếu enabled, chuỗi, số 0, null và trường thừa đều bị từ chối. Lỗi lưu không báo thành công.
- PUB-ADS-01 / UI-21. Kiểm tra khóa vắng, bật, tắt, lỗi mạng, đóng rồi tải lại và đổi trang. Chỉ hiển thị trên trang yêu cầu. Kiểm tra công khai không lộ khóa khác.
- KIT-05 / LOC-01 / UI-40. Cuộn đầu, giữa, cuối trang ở hai ngôn ngữ, thử ngay hai phía ngưỡng đủ lề, màn thấp và điện thoại. Không che tìm kiếm, mô hình, chat, nút lên đầu, footer hoặc hộp thoại. Dùng bàn phím đóng và mở đúng đích từ mỗi bên.
