# PLAN · MB-NO-3D-UI — Tòa chưa có mô hình 3D

## Mục tiêu và phạm vi

Theo mẫu và lời chủ: với tòa chưa có 3D, bên trái là chọn tòa và ảnh mặt tiền lớn kèm thông báo chưa có mô hình, chú thích ảnh; bên phải là thông tin thật của tòa, số tầng nếu có, số phòng đang trống, giá thấp nhất, tiện ích, lưới hai cột nút phòng xanh/đỏ, xem danh sách và chỉ đường. Khách vẫn xem được thông tin đã công khai, chỉ thiếu hình 3D. Áp dụng BLD-05/11, BLD-12, ROOM-05/12, PUB-02/04/08, UI-21/25, D-61, D-63, LOC-01, KIT-05.

Chủ đã cho phép công khai `floorCount` thật được Boss nhập; không công khai `plannedRoomCount`, `internalNote` hoặc thông tin quản lý nội bộ. Không có dữ liệu số tầng hầm thì không tự suy diễn. Không đổi schema, migration, quy tắc giá/trạng thái phòng hay phạm vi các tòa đã có mô hình.

## Kiến trúc

```mermaid
flowchart LR
  Boss["Wizard bước 1: số tầng"] --> B[("buildings.floor_count")]
  Boss --> R["Wizard bước 3: tạo nhiều phòng"]
  R --> P[("rooms + giá + trạng thái hợp đồng")]
  B --> D["GET /public/buildings/by-code/:code"]
  P --> D
  D -->|"PublicBuildingDetail.floorCount + rooms đủ quyền"| FE["HomeModelExplorer: tòa chưa có 3D"]
  FE -->|"nút phòng trống / đã thuê"| Preview["RoomPreviewDialog"]
  FE -->|"xem danh sách / chỉ đường"| Links["/toa/:id / tọa độ đã lưu"]
```

| File | Thay đổi |
|---|---|
| `docs/spec/11-buildings-rooms.md`, `docs/spec/30-frontend.md`, `docs/spec/00-overview.md` | Ghi quyết định cho phép công khai số tầng thật và bố cục no-3D; giữ ROOM-05, D-63, PUB-04. |
| `Source/backend/src/modules/rooms/public.types.ts` | Thêm `floorCount: number | null` vào **`PublicBuildingDetail`**, không thêm vào `PublicBuildingSummary` dùng trong chi tiết phòng. |
| `Source/backend/src/modules/buildings/public-buildings.service.ts`, `Source/backend/src/common/rooms/public-view.ts` | `PrismaService` toàn cục đang `omit` cả 3 trường lập kế hoạch: chỉ query building detail `findFirst` thêm `omit: { floorCount: false }` để lấy đúng số tầng; vẫn omit `plannedRoomCount` và `internalNote`. Chỉ `toPublicBuildingDetail` thêm `floorCount: building.floorCount ?? null`; không trải object Prisma vào JSON. Không sửa schema. |
| `Source/backend/src/modules/buildings/public-buildings.detail.http.spec.ts` và test public phù hợp | Test endpoint theo id/by-code trả số tầng thật hoặc null; kiểm không lộ trường nội bộ. |
| `Source/frontend/src/features/public/api.ts` | Mở rộng `PublicBuildingDetail.floorCount?: number \| null` để FE chịu được phiên bản API cũ/cache trong lúc triển khai; không thêm vào `PublicRoomDetail.building` hay directory nếu không cần. |
| `Source/frontend/src/features/public/HomeModelExplorer.tsx`, `home-model-explorer.css` | Chỉnh riêng nhánh `noModel` đúng bố cục; số tầng từ detail thật, ảnh/giá/phòng theo trạng thái tải và dữ liệu public; không tái dựng hoặc làm đổi các nhánh model đã có. |
| `Source/frontend/src/shared/i18n/{vi,en}.ts` | Nhãn số tầng thực tế, trạng thái chưa nhập/tải lỗi nếu cần. Không dùng `home.model.floors` vì nhãn đó khẳng định có một tầng hầm. |
| `Source/frontend/tests/p2/mb-public-directory.test.mjs`, các test wizard/public liên quan | Mở rộng test giao diện no-3D, quyền xem, link, chuyển dữ liệu mới từ wizard và các trường rỗng. |
| `docs/change-multi-building/PROGRESS.md` | Ghi kết quả thực tế cho nhóm thay đổi nếu dự án yêu cầu. Không tự commit. |

### Hợp đồng và ràng buộc

- `GET /api/v1/public/buildings/:id?includeInventory=true` và `GET /api/v1/public/buildings/by-code/:code` trả `{ data: PublicBuildingDetail }`, thêm **chỉ** `floorCount: number | null` lấy từ DB. Query detail phải ghi đè **chọn lọc** global omit bằng `omit: { floorCount: false }`; không bỏ global omit của `plannedRoomCount`/`internalNote`. Hai endpoint dùng `toPublicBuildingDetail`; theo code hiện tại by-code là `no-store`; các public GET khác có thể được CDN giữ tối đa 60 giây (PUB-05). Không bổ sung số tầng vào `GET /public/buildings` directory hoặc `GET /public/rooms/:id` nếu không cần.
- Không trả `plannedRoomCount`, `internalNote`, `managerId`, tài khoản/điện thoại đăng nhập, ID ảnh Cloudinary hay trường nội bộ khác ở bất kỳ endpoint công khai. API giữ active/inventory eligibility và contact resolver hiện có; tòa khóa không được lộ qua by-code.
- FE dùng `building.floorCount` nếu là giá trị thật; `null` hoặc API phiên bản cũ thiếu trường → ẩn hoặc hiện “Chưa cập nhật”, không lấy số tầng từ phòng đang hiển thị và không nói có tầng hầm. Không dùng `plannedRoomCount` làm số phòng hoặc dựng ra tầng/phòng mẫu.
- `building.rooms` là danh sách phòng thật thỏa ROOM-05: số trống = độ dài danh sách và giá thấp nhất chỉ từ các giá của danh sách này. Không có phòng trống → không hiển thị giá thấp nhất giả. `modelListings()` chỉ đưa `rooms` vào nhóm xanh và `unavailableRooms.status === 'Đang thuê'` vào nhóm đỏ; phòng cọc/bảo trì/chưa mở thuê giữ nhãn đúng hiện tại, không tô đỏ hoặc cho đặt lịch như phòng trống. Khi thiếu giá điện/nước hiện hành, D-63 vẫn ẩn phòng đang thuê. Bấm từng nút đúng `RoomPreviewDialog`/endpoint; phòng thuê chỉ xem thông tin, không có action đặt lịch.
- Nút xem tòa/danh sách nên tới `/toa/:id` để thấy trang thông tin và inventory đang được phép công khai; `/phong?buildingId=...` hiện chỉ liệt kê phòng đủ điều kiện thuê. Nút chỉ đường dùng `mapDirections(location)` từ tọa độ đã lưu; thiếu tọa độ dùng trạng thái/link khu vực hiện có, không dựng tọa độ.
- `photoUrl` có dữ liệu và tải được → ảnh thực tế; không có hoặc tải hỏng → ảnh fallback hiện có với chú thích **minh họa**, không quảng cáo là ảnh thật. Tránh vòng lặp `onError`; reset trạng thái ảnh khi đổi tòa. Trạng thái tòa chưa có phòng khác với đang tải hoặc lỗi: không hiển thị con số 0 như dữ liệu đã xác nhận nếu detail chưa tải/xảy ra lỗi/đã 404 do stale directory.
- Không thay đổi selector tòa, 3D Canvas, sắp xếp/lọc phòng hay phòng mẫu của tòa có mô hình ngoài các điều chỉnh tương thích cần thiết; giữ truy cập bằng bàn phím, chữ trạng thái bên cạnh màu và giao diện 360 px.

## Câu hỏi bỏ ngỏ và giả định

Không còn câu hỏi nghiệp vụ đang chặn: chủ đã xác định bố cục, công khai số tầng thật, không suy diễn tầng hầm và giữ các điều kiện hiển thị phòng hiện hành.

**[ASSUMPTION]** `floorCount` là số tầng được nhập, không tự gán nghĩa “tầng nổi”; trường chưa có thì hiển thị “Chưa cập nhật” hoặc ẩn. Các giá trị `description`/địa chỉ do người dùng nhập được giữ như nhập ở cả hai ngôn ngữ (LOC-04). Link xem tòa dùng `/toa/:id`, route hiện có, để cho khách đọc đủ thông tin đã được phép hiển thị.

## Checkpoints

Các checkpoint thuộc cùng nhóm việc chủ đã yêu cầu làm liên tục; không commit, không chỉnh schema hoặc dữ liệu thật.

### CP-1 · Public DTO số tầng — PUB-02/04, BLD-05

- Files: `public.types.ts`, `public-view.ts`, `public-buildings.service.ts`, test HTTP chi tiết tòa, spec liên quan.
- Done when: backend `npm run lint`, `npm run build`, test HTTP public theo id/by-code và `npm run test` đạt. Không cần migration hay truy cập DB thật.
- Test: kiểm query detail gửi `omit: { floorCount: false }` và kiểm bằng Prisma thật trên PostgreSQL cô lập nếu sẵn có, vì fake có thể vô tình trả field global omit đang giấu. `floorCount=6` trả 6, `null` trả `null` ở cả hai route chi tiết và ở inventory không có phòng; tòa khóa → 404; không có `internalNote`, `plannedRoomCount`, `managerId`, ID ảnh hoặc thông tin riêng trong JSON. Endpoint danh sách công khai và chi tiết phòng không vô tình mở thêm trường. Ở inventory, phòng trống/đã thuê/hết giá điện nước vẫn theo ROOM-05/D-63.

### CP-2 · Giao diện không 3D — UI-21, LOC-01, KIT-05

- Files: `HomeModelExplorer.tsx`, `home-model-explorer.css`, `api.ts`, i18n VI/EN, test public.
- Done when: frontend `npm run lint`, `npm run build`, `npm run test:components` đạt; kiểm trình duyệt desktop và 360 px bằng API giả/DB thử cô lập với ảnh có/không có và dữ liệu cả hai ngôn ngữ.
- Test: tòa chưa có 3D hiện ảnh thật, thông báo, số tầng 6, số trống và giá tối thiểu thực, tiện ích và hai nút phòng xanh/đỏ; bấm xem preview và xác nhận phòng đã thuê không có đặt lịch. Đã cọc/bảo trì/chưa mở thuê không mang trạng thái đỏ. Thiếu điện/nước ẩn phòng đang thuê theo D-63. Phòng không công khai và tòa khóa không bị lộ.
- Test tiếp: floorCount `null`/thiếu trường không tạo tầng hầm hoặc số tầng từ phòng; không có phòng trống không có giá giả; không có ảnh/ảnh 404 → fallback có nhãn minh họa; loading/error không nói “0 phòng”; link xem tòa/chỉ đường chính xác, thiếu tọa độ không giả vị trí. Tab/Enter và nhãn trạng thái hoạt động; chuyển model ↔ no-3D không rò trạng thái ảnh/số tầng của tòa trước; tòa đã có mô hình vẫn chạy như cũ.

### CP-3 · Từ wizard tới khách — BLD-11/12, ROOM-12, PUB-08

- Files: các test tích hợp wizard/public, nếu cần `PROGRESS.md`.
- Done when: trong môi trường giả lập hoặc DB thử cô lập, tạo tòa mới với số tầng, ảnh và tọa độ; tạo phòng bước 3 với giá/điện/nước hợp lệ; mở `/timphong`, chọn tòa không model, xem phòng và chỉ đường; kiểm lại các lệnh lint/build/full tests FE và BE nếu có thay đổi sau CP-1/2.
- Test: dữ liệu public phản ánh đúng tòa được tạo và `floorCount` thật, không lấy nhầm tòa nguồn; tạo không có phòng/tòa chưa hoàn tất giá vẫn hiện trong directory với empty state đúng; sau thay đổi phòng, invalidate/refetch truy vấn, chú ý cache public có thể trễ 60 giây. Thử đồng thời một tòa có 3D để đảm bảo không hồi quy.
