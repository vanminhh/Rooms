# PLAN · MB-WIZARD-RETURN — Quay lại các bước sau khi tạo tòa

## Mục tiêu và phạm vi

Theo yêu cầu mới của chủ: sau khi tạo thành công ở bước 2 và đang nhập phòng ở bước 3, Boss có thể bấm bước 1 để sửa thông tin tòa hoặc bước 2 để sửa dịch vụ, đơn giá và cài đặt, sau đó trở lại bước 3 mà không mất dữ liệu phòng đang nhập. Tái sử dụng các thao tác đang có và các quy tắc BLD-01/02/06/09/11/12, ROOM-12, RATE-01/02, PRC-04/08, SVC-01..04. Không tạo tòa lần hai, không sửa schema, không cài package.

Lỗi backend được log Render xác nhận: Prisma `$queryRaw` không giải mã được kiểu `void` của kết quả `SELECT pg_advisory_xact_lock(...)` trong luồng lưu ảnh. Rà cùng mẫu trong khóa cài đặt theo tòa và khớp tiền ngân hàng. Sửa các lệnh này và kiểm chứng thật bằng PostgreSQL cô lập; không tạo giao dịch ngân hàng thật hay sửa DB thật khi chưa có phép.

## Kiến trúc và luồng dữ liệu

```mermaid
flowchart TD
    B["Boss: wizard 3 bước"] -->|"trước khi tạo"| C["POST /buildings + dịch vụ, giá, cài đặt"]
    C -->|"thành công: cố định created.id"| W["Wizard sau tạo"]
    W -->|"Bước 1"| I["BuildingForm building=created → PATCH /buildings/:id"]
    W -->|"Bước 2"| S["ServicesPanel / RatePlanList / BuildingSettingsPanel"]
    W -->|"Bước 3"| R["BulkRoomsForm: giữ mounted hoặc draft ở cha"]
    S -->|"các thao tác lưu riêng lẻ hiện có"| A["API services, rate-plans, settings"]
    R -->|"Lưu phòng"| P["POST bulk rooms theo buildingId, idempotency key"]
    DB[(PostgreSQL)] --> L["khóa advisory, cast kết quả sang text"]
    L --> Photo["ảnh tòa"]
    L --> Settings["cài đặt tòa"]
    L --> Bank["BANK-09: global shared → building shared"]
```

### Files dự kiến

| File | Mục đích |
|---|---|
| `Source/frontend/src/features/buildings/BuildingWizard.tsx` | Điều hướng bước 1/2/3 sau khi `created` có id; không gọi lại `createBuilding`; dùng `created` mới nhất sau PATCH; các màn đã có tòa dùng dữ liệu thật. |
| `Source/frontend/src/features/buildings/BuildingForm.tsx` | Dùng nhánh `building` để PATCH. Khi lưu nhiều lần phải reset/remount an toàn baseline `updatedAt`/tọa độ, để lần sửa tiếp không gửi `expectedUpdatedAt` cũ; giữ bảo vệ xung đột D-66. |
| `Source/frontend/src/features/buildings/ServicesPanel.tsx`, `BuildingSettingsPanel.tsx`, `Source/frontend/src/features/pricing/RatePlanList.tsx` | Tái sử dụng với `buildingId={created.id}`. Chỉ chỉnh props/layout tối thiểu nếu cần; bảo đảm các `EditDialog` lồng vẫn dùng được trong wizard. |
| `Source/frontend/src/features/rooms/BulkRoomsDialog.tsx` | Ưu tiên giữ `BulkRoomsForm` được mount trong suốt phiên sau tạo và chỉ ẩn khi không ở bước 3; nếu không khả thi, nâng đầy đủ draft, lỗi, date và `sent` idempotency key lên cha. Không reset form khi dữ liệu tòa được refetch. |
| `Source/frontend/tests/p2/mb-building-wizard.test.mjs` và test liên quan | Test nhiều bước sau tạo, giữ phòng và idempotency, UI cập nhật thực tế, xử lý lỗi. |
| `Source/backend/src/modules/buildings/buildings.service.ts` | Cả khóa `lockAndVerifyPhoto` và `destroyUnusedPhoto` trả về `::text AS lock` hoặc `SELECT 1 FROM ...`; giữ nguyên `hashtext`/key, scope transaction và thứ tự. |
| `Source/backend/src/modules/settings/building-settings.controller.ts` | Hai khóa exclusive PATCH/DELETE trả kiểu Prisma đọc được, giữ cùng tên khóa `building-settings:${id}` + key. |
| `Source/backend/src/modules/bank/bank.service.ts` | Hai khóa shared phải Prisma đọc được; **giữ global `rooms.settings/bank_account` trước building `building-settings:id/bank_account`**, không đổi key, loại khóa, vị trí trong transaction hay nhánh fallback. |
| Test backend cho building/settings/bank và test PostgreSQL cô lập | Xác nhận không trả kiểu `void`, khóa còn thực sự hoạt động, race trong BANK-09 đúng. Mock DB một mình không phát hiện lỗi Prisma đang gặp. |
| `docs/spec/11-buildings-rooms.md`, `docs/change-multi-building/PROGRESS.md` | Ghi thay đổi BLD-11 và bằng chứng thực tế nếu dự án cần cập nhật tiến độ. Không tự commit. |

### Hợp đồng API và state

- **Trước tạo:** `BuildingWizard` giữ `details`, `setupDraft`, `overrideDraft`, key idempotency. Bước 2 gọi **một** `POST /api/v1/buildings` với setup trong cùng transaction BLD-10/RATE-07. Trong lúc chờ, vô hiệu chuyển bước và gửi lặp. Mất mạng sau gửi: retry cùng payload dùng cùng idempotency key; không tạo lần hai.
- **Sau tạo:** có `created.id` là nguồn chân lý cho cả ba bước; tuyệt đối không đưa UI quay lại chế độ tạo hoặc hiển thị nút `Tạo tòa`. `BuildingForm({ building: created, onSaved(saved: BuildingView): void })` dùng `PATCH /buildings/:id`, cập nhật state `created`/cache sau thành công. Mỗi lần lưu sau phải dùng `updatedAt` mới; 409 `CONFLICT_STATE` giữ draft và cho chủ tải lại/xử lý, không ghi đè ngầm. Đổi đường/phường giữ BLD-12/D-66: chỉ lưu sau xác nhận lại ghim và gửi cặp tọa độ; ảnh mới qua luồng FILE-01/02 hiện có.
- Bước 2 sau tạo không chạy `createBuildingSetup` lần hai: `ServicesPanel({buildingId,canManage:true})` dùng `GET/POST /services`, `PATCH /services/:id`; đơn vị dịch vụ bất biến, xóa hiển thị là khóa mềm `isActive=false`. `RatePlanList({buildingId})` dùng `GET/POST /rate-plans`; `effectiveFrom` và lịch sử tuân RATE-01/02, PRC-04/08, Boss duyệt ngay. `BuildingSettingsPanel({buildingId})` dùng `GET/PATCH /buildings/:id/settings` và `DELETE /buildings/:id/settings/:key` để trở lại dùng chung, có audit BLD-09. Đây là các thao tác lưu **từng mục** qua API hiện có, không giới thiệu lời hứa một transaction cho toàn bộ màn; hiển thị rõ kết quả và lỗi từng mục.
- Bước 3 dùng `BulkRoomsForm({ buildingId: created.id, onSaved, onCancel })` của ROOM-12. Chuyển bước không reset `rows`, `effectiveFrom`, lỗi nhập hay idempotency key của lần đã gửi; retry cùng payload dùng key cũ, payload mới dùng key mới. Đang gửi phòng hoặc lưu/cập nhật tòa không cho thao tác chuyển bước làm mất trạng thái; cấm submit trùng. Đóng wizard tiếp tục có nghĩa kết thúc phiên như hiện tại.
- Nếu tòa đang khóa, giữ luật BLD-06/ROOM-12 hiện tại: không tạo phòng; chỉnh trạng thái qua luồng lock/unlock có kiểm hợp đồng, không bypass bằng API form. Nếu Boss đổi trạng thái từ luồng hợp lệ, đồng bộ `created` và hiển thị bước 3 tương ứng.
- `SELECT pg_advisory_xact_lock(...)::text AS lock` hoặc `SELECT 1 FROM pg_advisory_xact_lock(...)` trả kiểu `text`/số hỗ trợ Prisma. Không đổi ý nghĩa transaction-scoped lock, không chuyển exclusive thành shared hay đổi hai thành phần key. Bank ghi/đối chiếu dùng cùng quy tắc tài khoản hiệu lực như trước, sai tài khoản `UNMATCHED`, không tự ghi thanh toán.

## Câu hỏi và giả định

Không phát hiện quyết định nghiệp vụ mới cần hỏi nếu tái sử dụng nguyên các màn/API hiện có: mỗi dịch vụ, bảng giá và cài đặt được lưu riêng; đơn vị dịch vụ không đổi sau tạo; ngày áp dụng và duyệt giá tuân RATE-01/PRC-04/08. Không ngầm áp quy tắc tạo mới cho một tòa đã tồn tại. Chủ đã chọn giao diện theo xét đoán và yêu cầu quay lại ba bước.

**[ASSUMPTION]** Trong cùng một lần mở wizard, giữ draft chưa lưu khi chuyển bước; các thay đổi đã bấm lưu ở bước 1 hoặc trong từng mục bước 2 có hiệu lực ngay theo API. Khi đóng hẳn wizard, draft phòng chưa bấm lưu không được tạo. Nếu chủ muốn một nút lưu toàn bộ bước 2 theo nguyên tắc all-or-nothing, phải xác định API giao dịch mới và hỏi chủ, không giả vờ các request độc lập là atomic.

## Checkpoints

Các checkpoint cùng một nhóm việc, làm liên tục, owner tự kiểm và commit.

### CP-1 · Sửa khóa PostgreSQL — FILE-02, BLD-09, BANK-09

- Files: `buildings.service.ts`, `building-settings.controller.ts`, `bank.service.ts` và test tương ứng.
- Done when: backend `npm run lint`, `npm run build`, bộ tests building/settings/bank và `npm run test` đạt. Kiểm Prisma thật với PostgreSQL cô lập: cả sáu chỗ không còn trả `void`; transaction hoàn tất, không phải chỉ fake `$queryRaw` trả `[]`.
- Test ảnh: tạo có ảnh và thay ảnh có metadata hợp lệ; lỗi xác minh → rollback, không gắn nhầm ảnh; thay ảnh chỉ dọn ảnh cũ nếu không còn tòa nào tham chiếu; hai transaction cùng asset bị tuần tự hóa, không xóa nhầm ảnh đã được gắn.
- Test settings: PATCH/DELETE trả thành công, dữ liệu và audit đúng, fallback theo tòa → chung; manager và tenant bị 403; hai writer cùng key phải loại trừ nhau, khác key không bị khóa toàn cục sai.
- Test bank: webhook đúng tài khoản/tiền/hóa đơn một lần MATCHED và PAID; tài khoản khác UNMATCHED không có payment; nhận lại là duplicate, thiếu tài khoản thực thi chính xác quy tắc hiện hữu; race sửa global hoặc override lúc webhook chạy được tuần tự hóa đúng giá trị hiệu lực. Kiểm thứ tự global → building, release lock sau commit/rollback, không deadlock khi luồng khác đổi settings. Review độc lập theo quy định vì có tiền, kèm báo cáo reviewer trước hoàn tất.

### CP-2 · Điều hướng sau tạo — BLD-11, ROOM-12, BLD-12

- Files: wizard, building form, bulk rooms, test; UI kit hiện có.
- Done when: frontend `npm run lint`, `npm run build`, `npm run test:components` đạt; kiểm trình duyệt desktop và 360 px với API giả hoặc DB thử cô lập.
- Test: tạo một tòa → bước 3 nhập nhiều phòng và ngày → mở bước 1, sửa/lưu rồi trở lại 3 → đúng id, đủ mọi ô vẫn nguyên; lặp sửa/lưu thông tin hai lần liên tục không 409 do baseline cũ; thay địa chỉ không xác nhận ghim thì không lưu; invalid hoặc API lỗi giữ draft. Đang gửi API thì không tạo lại; network timeout retry cùng key vẫn chỉ một building và một batch phòng. Bước 1,2,3 có nhãn/bàn phím `aria-current`; các dialog lồng hoạt động và focus hợp lý.

### CP-3 · Dịch vụ, giá và cài đặt sau tạo — SVC-01..04, RATE-01/02, PRC-04/08, BLD-09

- Files: wizard, các panel sẵn có và test theo nhu cầu.
- Done when: frontend lint/build/full tests đạt, backend full tests và kiểm PostgreSQL CP-1 đạt; duyệt log network để xác nhận mọi thao tác trỏ đúng `created.id` và không có POST /buildings thứ hai.
- Test: sau tạo, mở bước 2, sửa tên/thêm/khóa dịch vụ, tạo giá dịch vụ và giá điện/nước với ngày áp dụng; Boss được duyệt ngay, giá cũ/hàng tương lai xử lý theo PRC-08; dịch vụ khóa không thêm được giá; đơn vị cũ không sửa. Cài đặt riêng lưu/đổi về mặc định và audit đúng; lỗi một mục không báo cả màn đã lưu. Chuyển 2 → 3 → 1 → 2 và bảng phòng vẫn còn nguyên, dữ liệu bước 2 mới tải đúng. Kiểm người không phải Boss không sửa được qua API; tòa đang khóa không cho tạo phòng; lỗi API/điều hướng không làm mất phòng nháp.
