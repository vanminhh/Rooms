# Kế hoạch MB-ADDRESS-LOCATION · Địa chỉ và vị trí tòa

## Mục tiêu và phạm vi

Mở rộng MB-6, BLD-01/02/12, PUB-07/08, UI-41 và VIEW-16a. Boss chọn phường/xã Hà Nội hiện hành, không chọn quận/huyện; nhập số nhà, ngõ và đường, tìm trên Geoapify rồi kéo và xác nhận ghim trước khi lưu. Khi địa chỉ thay đổi, tọa độ phải được xác nhận lại. Ghim đã lưu dùng cho bản đồ `/khu-vuc` và đường dẫn chỉ đường hiện có. Chủ đã cho phép tự chọn thiết kế giao diện; giữ UI kit và hỗ trợ bàn phím, di động.

Giữ nguyên tọa độ, địa chỉ và quận/phường đã lưu của tòa cũ cho đến khi Boss chủ động sửa. Không tự suy ra phường mới từ tên cũ: địa giới mới có thể chia một phường cũ. Không tự gán tên phường vào trường `district`. Không đụng dữ liệu thật, khóa Geoapify, schema hay cài thư viện khi chưa có chấp thuận tương ứng. Không tự cam kết lại tên đơn vị hành chính nếu chưa đối chiếu nguồn hiện hành.

## Kiến trúc

```mermaid
flowchart LR
  Boss --> Form["BuildingForm: phường/xã + địa chỉ"]
  Form --> Search["Geoapify: tìm kiếm địa chỉ"]
  Search --> Picker["BuildingLocationPicker: kéo + xác nhận"]
  Picker -->|"tọa độ + địa chỉ đã xác nhận"| API["POST/PATCH /buildings"]
  API --> DB[("buildings: address, ward, district, latitude, longitude")]
  DB --> Public["GET /public/buildings và /public/locations"]
  Public --> Area["/khu-vuc: bản đồ, chỉ đường, bộ lọc"]
  DB --> Viewing["VIEW-16a: cảnh báo trùng lịch"]
  DB --> Contract["CON-22: in hợp đồng"]
```

| File | Mục đích |
|---|---|
| `docs/spec/00-overview.md`, `11-buildings-rooms.md`, `13-viewings.md`, `30-frontend.md` | Ghi quyết định thực tế của chủ và điều chỉnh BLD/PUB/VIEW/UI liên quan trước code. |
| `Source/frontend/src/features/buildings/BuildingForm.tsx`, `schemas.ts`, `api.ts`, `BuildingWizard.tsx` | Danh sách phường/xã mới, địa chỉ đường; giữ draft khi quay lại wizard; vô hiệu hóa xác nhận vị trí sau khi sửa địa chỉ. |
| `Source/frontend/src/features/buildings/BuildingLocationPicker.tsx`, `building-location.ts`, `geoapify-building-map.ts` | Tìm địa chỉ, xử lý trạng thái bất đồng bộ/không có kết quả/lỗi, kéo ghim và xác nhận; có thể dùng gợi ý địa chỉ Geoapify nhưng vẫn cho nhập tay. |
| `Source/frontend/src/features/buildings/hanoi-wards.*` hoặc dữ liệu tương đương | Danh sách phường/xã theo nguồn được phép sử dụng và có ghi nguồn, phiên bản, ngày kiểm; không dùng nhãn quận cũ làm đơn vị hành chính hiện hành. |
| `Source/backend/src/modules/buildings/dto/buildings.dto.ts`, `buildings.service.ts`, `buildings.types.ts` | Chấp nhận biểu diễn không có district theo lựa chọn Q1; trong giao dịch khóa tòa, yêu cầu đủ tọa độ nếu địa chỉ thay đổi; giữ BLD-02 và BLD-12. |
| `Source/backend/prisma/schema.prisma`, migration, `prisma/constraints.sql` | Không sửa schema, không tạo hoặc áp migration: `district` dùng chuỗi rỗng khi không có quận. |
| `Source/backend/src/modules/buildings/public-buildings.service.ts`, `Source/backend/src/modules/rooms/public-rooms.service.ts`, `public.types.ts` và chatbot tools | Tương thích dữ liệu thiếu district, trả danh sách/đếm/lọc theo quyết định Q2; giữ lọc ward và links cũ theo chính sách được chốt. |
| `Source/backend/src/modules/viewings/viewing-reservations.ts`, `viewing-capacity.ts`, `viewing-validation.ts` | Áp dụng Q3 cho cảnh báo trùng tòa, không nới các giới hạn cứng VIEW-16 hay làm lộ thông tin lịch khác. |
| `Source/backend/src/modules/contracts/contract-documents.service.ts`, `contract-print.ts`, `contract-template.ts` | Địa chỉ hợp đồng không có dấu phân cách thừa khi district thiếu; bảo vệ các mẫu đã lưu và thay thế một lượt theo CON-22, không thay đổi tùy tiện các vùng văn bản khác. |
| `Source/frontend/src/pages/public/PublicAreasPage.tsx`, `Source/frontend/src/features/public/AreaMap.tsx`, `AreaBuildingDialog.tsx`, `RoomFilters.tsx`, home/header/cards và `usePublicBuildings.ts` | Hiển thị địa chỉ và bộ lọc phù hợp Q2, không tạo chip trống/trùng; map/directions tiếp tục dùng tọa độ lưu, mọi tòa đang hoạt động vẫn có trong directory PUB-08. |
| Các test hiện có trong `Source/frontend/tests/`, `Source/backend/src/modules/{buildings,rooms,viewings,contracts}/` | Kiểm tra hành vi và tương thích dữ liệu cũ theo các kịch bản dưới đây. |

### Hợp đồng cần giữ

- `POST /api/v1/buildings`, BOSS: `code`, `name`, `address: string`, `ward: string`, `waterMode`, `latitude: number`, `longitude: number`; `district` tùy Q1. Thiếu vị trí, phường hoặc đường bắt buộc → HTTP 400 `VALIDATION_FAILED` với trường tương ứng. Giới hạn vĩ độ `[-90,90]`, kinh độ `[-180,180]`, tối đa sáu chữ số thập phân theo DTO hiện có.
- `PATCH /api/v1/buildings/:id`, BOSS: các trường trên đều tùy chọn; nếu `address` hoặc `ward` thực sự thay đổi thì phải kèm **cả hai** tọa độ đã được xác nhận; một tọa độ, giá trị ngoài miền hoặc thay địa chỉ mà không gửi đủ vị trí → `400 VALIDATION_FAILED`. So sánh với dữ liệu đang khóa trong transaction để tránh đọc cũ; gửi lại cùng tọa độ được phép vì Boss có thể xác nhận ghim cũ vẫn đúng. Trường không gửi giữ nguyên; sửa mô tả của tòa cũ không có tọa độ vẫn được. API chỉ kiểm đủ cặp tọa độ, không thể chứng minh thao tác người dùng đã nhìn bản đồ; FE chịu trách nhiệm bắt xác nhận.
- MANAGER chỉ được sửa các trường BLD-02 đã cho phép và trong phạm vi; sửa địa chỉ/tọa độ → `403`, không làm thay đổi dữ liệu. `GET /api/v1/public/buildings` tiếp tục trả mọi tòa đang hoạt động và cặp tọa độ dạng số hoặc `null` (PUB-08), không trả thông tin nội bộ. `/public/locations` và query `/public/rooms?district=&ward=` thay đổi theo Q2, phải giữ tương thích các liên kết cũ theo lựa chọn đã chốt.
- Component `BuildingLocationPicker({ address: string, value: BuildingPoint | null, onChange(value: BuildingPoint): void, disabled?: boolean })`, với `BuildingPoint = { latitude: number; longitude: number }`. FE gắn lần xác nhận với đúng địa chỉ được xác nhận; đổi địa chỉ vô hiệu hóa kết quả, response tìm kiếm cũ không được cập nhật ghim, đóng/bỏ chọn không xác nhận. Không bật xác nhận khi bản đồ chưa hiển thị tile dưới ghim. Giữ thông báo Geoapify lỗi/không có kết quả và ghi nguồn dữ liệu theo A-67.
- `/khu-vuc` và nút chỉ đường tiếp tục dùng `latitude`/`longitude` từ API; tòa không có vị trí không có map/directions, nhưng vẫn có mặt trong danh mục theo PUB-08. Cache công khai tối đa 60 giây theo PUB-05.

## Quyết định đã chốt

- **Q1:** Không đổi schema; dùng `district = ''` cho tòa mới hoặc địa chỉ đã được Boss chuyển sang phường mới, giữ nguyên giá trị cũ khi chưa chỉnh. Không lưu quận giả, không sửa dữ liệu cũ tự động.
- **Q2:** Chỉ lọc công khai theo phường/xã, vẫn hiện tên phường cũ của tòa chưa cập nhật; có thể giữ API query quận cũ để không làm hỏng liên kết đã chia sẻ.
- **Q3:** Luôn nhắc cân nhắc thời gian di chuyển nếu một khách trùng giờ ở hai tòa. Vẫn cần khách xác nhận và không bỏ các giới hạn cứng VIEW-16.

Không còn câu hỏi nghiệp vụ đang chặn theo các câu trả lời mới nhất.

**[ASSUMPTION]** Mẫu phường cũ của tòa chưa sửa vẫn có thể hiển thị như giá trị cũ riêng trong biểu mẫu, không ép sửa khi chỉ cập nhật mô tả; chủ được thông báo cần tự chọn phường mới khi sửa địa chỉ. Có thể tìm kiếm mà không phụ thuộc gợi ý và Boss quyết định ghim cuối cùng. Địa chỉ nhập tự do giữ nguyên, không tự diễn dịch dữ liệu các tòa cũ.

## Checkpoints

Các checkpoint sau là thứ tự kỹ thuật của cùng một nhóm việc chủ đã yêu cầu làm liên tục; không tự commit. Không đổi schema hoặc chạy migration.

### CP-1 · Hợp đồng dữ liệu và địa chỉ — BLD-01/02/12, API-03

- File: spec, BE DTO/service/types; kiểm thử buildings. Không sửa schema/migration.
- Done when: tại `Source/backend`, `npm run test -- buildings`, `npm run lint`, `npm run build` đạt.
- Test: tạo tòa với ward mới, đường, tọa độ hợp lệ và district thiếu theo Q1 → thành công; thiếu một tọa độ, vĩ độ ngoài ±90 hoặc kinh độ ngoài ±180, thiếu ward/địa chỉ → 400; sửa address/ward mà thiếu cặp tọa độ → 400 không ghi; gửi lại vị trí cũ để xác nhận → được; sửa mô tả tòa cũ tọa độ null → được và không làm mất địa chỉ; manager đổi địa chỉ/ngoài phạm vi → 403; transaction so sánh theo dữ liệu hiện tại dưới row lock.

### CP-2 · Chọn địa chỉ và ghim — BLD-12, A-67, KIT-05

- File: dữ liệu phường/xã, `BuildingForm`, schema FE, picker, Geoapify, wizard và test.
- Done when: `npm run test:components`, `npm run lint`, `npm run build` tại `Source/frontend` đạt; kiểm thủ công ở desktop và 360 px với key chủ đã cấu hình mà không in key.
- Test: danh sách phường có nguồn, không có quận; chọn phường và nhập nhà/đường → tìm địa chỉ → kéo ghim → xác nhận → wizard tiếp tục và quay lại vẫn giữ; đổi phường/địa chỉ sau xác nhận → phải xác nhận lại trước lưu; sửa, trả lại tên cũ, đóng/hủy picker hoặc geocoding phản hồi trễ không làm dùng ghim đã hết hiệu lực; lỗi mạng/không tìm thấy/tiles lỗi không xác nhận được bản đồ chưa nhìn thấy; thao tác bàn phím, touch; tòa cũ giữ phường và tọa độ cũ khi sửa trường khác, không tự ánh xạ.

### CP-3 · Lịch hẹn và hợp đồng — VIEW-16/16a, CON-22

- File: viewing, contract renderer/template/service và test liên quan; phụ thuộc Q1, Q3.
- Done when: các bộ test viewing/contracts đạt, thêm test in với mẫu mặc định và mẫu tùy chỉnh đã lưu; backend lint/build và full `npm run test` đạt.
- Test: cùng số điện thoại, cùng giờ, hai tòa: cảnh báo đúng Q3; chưa chấp thuận thì không lưu/không gửi mail, chấp thuận thì kiểm lại giới hạn cứng; hai tòa cũ, hai tòa mới và một cũ một mới đều đúng lựa chọn; đủ ba khách và người phụ trách hai tòa vẫn chặn VIEW-16. In hợp đồng tòa thiếu district không xuất hiện dấu phẩy thừa; tòa có district nguyên trạng; mẫu tùy chỉnh và placeholder khác không bị xóa/sửa ngoài ý định; quyền/tenant scope CON-22 giữ nguyên.

### CP-4 · Khu vực và kiểm thử xuyên luồng — PUB-05/07/08, UI-41, LOC-01

- File: API public, trang/phần lọc và test; phụ thuộc Q2.
- Done when: frontend `npm run lint`, `npm run build`, `npm run test:components`; backend `npm run lint`, `npm run build`, `npm run test` đều đạt; thử trình duyệt dùng mock API/DB thử, không ghi DB thật ngoài chấp thuận.
- Test: tòa mới không có district và tòa cũ cùng hiện trong danh mục/lọc đúng Q2, không chip rỗng/trùng, tìm theo phường/đường không dấu hoạt động; phòng không công khai vẫn ẩn; tọa độ ghim sau khi tạo/sửa khớp URL nhúng bản đồ và đường dẫn chỉ đường; tòa thiếu tọa độ vẫn hiển thị directory nhưng không có chỉ đường; tòa không có phòng vẫn hiện ở bản đồ PUB-08; nội dung VI/EN và bàn phím/360 px; báo rõ giới hạn cache PUB-05 60 giây.
