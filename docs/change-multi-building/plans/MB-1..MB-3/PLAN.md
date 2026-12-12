# PLAN – Multi-building: mở tòa mới nhanh và cho phép khác biệt theo tòa (MB-1..MB-6)

> Thư mục plan tên `MB-1..MB-3` nhưng kế hoạch này phủ **MB-1..MB-6** theo yêu cầu ngày 12/12/2026.
> MB-1..MB-5: chủ đã trả lời toàn bộ câu hỏi trong 2 lượt ngày 12/12/2026. **MB-6** (vị trí, ảnh tòa, tòa chưa
> có mô hình 3D) được chủ gộp vào sau, cùng ngày (lượt 4, từ phiên "Mô hình 3D thêm tòa mới"); không còn câu hỏi mở (Q-MB-13..16 chốt ở quyết định 22..25). Chưa có file `feature_<name>.md` cho change này; các task ID dưới đây (`BE-MB-xx`,
> `FE-MB-xx`, `DOC-MB-xx`) là nguồn để chủ tạo feature file hoặc dùng trực tiếp trong commit.
> Item nào bị bỏ đều ghi rõ "**đã bỏ**" và giữ nguyên số, không đánh số lại.
>
> Ghi chú thi công 12/12: BIL-22 đã được dùng cho ví dụ tính tháng lẻ nên MB-5 dùng **BIL-23**. Để lô 60 phòng
> không vượt timeout DB xa, phần tạo phòng/giá và dịch vụ/đơn giá mới được ghi theo lô trong cùng transaction;
> vẫn validate và tạo đủ trạng thái/audit PRC-04. Các gợi ý tách `propose*InTx` tuần tự bên dưới được thay bằng
> `approveNewRoomPricesInTx` và `createBuildingSetup`; phương thức báo giá hiện hữu giữ nguyên.
>
> Quyết định bổ sung ngày 12/12: **D-62** cho phép ký và phát hành/xem hóa đơn không có QR nếu cả tòa và hệ thống
> chưa có tài khoản nhận; **D-63** ẩn phòng đang thuê khỏi danh mục công khai khi tòa thiếu giá điện hoặc nước hiện hành.
>
> Sửa lỗi kết nối 12/12: khi nguồn OpenStreetMap hoặc Nominatim không truy cập được, picker thử lần lượt
> OpenTopoMap và Photon, vẫn dùng dữ liệu OpenStreetMap, lọc kết quả tìm tại Việt Nam và hiện ghi công theo nguồn bản đồ.
>
> **D-64, chủ 12/12:** đổi picker sang Google Maps; sau khi nhập địa chỉ, tự tìm vị trí, cho kéo ghim rồi xác nhận.
> Chủ tự cấu hình Google Maps API key và Map ID; tìm địa chỉ vẫn dùng Nominatim/Photon. Quyết định này thay phần
> "không dùng Google Maps API key" và phần nền OpenStreetMap/OpenTopoMap của kế hoạch gốc.
>
> **D-65, chủ 12/12:** thay nhà cung cấp của D-64 bằng Geoapify cho cả bản đồ và tìm địa chỉ; vẫn tự tìm sau khi nhập,
> cho kéo ghim rồi xác nhận. Chủ tự cấu hình API key của Geoapify; hiện đầy đủ ghi công và dùng gói miễn phí.

## 1. Mục tiêu và phạm vi

Mục tiêu: thêm một tòa mới nhanh (wizard 3 bước: thông tin tòa → dịch vụ và giá → danh sách phòng kèm giá,
mọi thứ đều **điền sẵn nhưng sửa được**) và cho phép mỗi tòa khác nhau ở tài khoản ngân hàng, mẫu hợp đồng,
liên hệ công khai.

| Mục | Nội dung | Decision mới | Requirement ID mới |
|---|---|---|---|
| MB-1 | Cấu hình theo tòa: `bank_account`, `contract_template`, `default_contact` có thể ghi đè theo tòa; không có ghi đè thì dùng setting chung. `email_templates`, `webhook` vẫn chỉ toàn hệ thống | **D-56** | `BLD-09`, `BANK-09` |
| MB-2 | "Tạo nhiều phòng" (**chỉ Boss**): nhập phòng đầu, "Thêm phòng" thêm dòng trống (mã nhập tay), "Áp dụng giống phòng đầu" điền mọi dòng trừ mã, sửa tự do, gửi 1 lần, 1 transaction all-or-nothing, mỗi dòng có thể kèm giá | **D-57** | `ROOM-12` |
| MB-3 | Wizard "Thêm tòa nhà mới" 3 bước, chỉ Boss. "Áp dụng từ tòa" là **điền sẵn ở FE**: tiện ích, cách tính nước, số ngày thu, dịch vụ + giá hiện hành (kèm giá điện/nước nếu tích chọn) và ghi đè cấu hình riêng của tòa nguồn. BE chỉ nhận giá trị cuối cùng do người dùng xác nhận | **D-58** | `BLD-10`, `BLD-11`, `RATE-07` |
| MB-4 | Mã hợp đồng mới `<mã tòa>-<id 6 chữ số>` (vd `CG01-000123`); hợp đồng cũ giữ mã cũ | **D-59** | `CON-24` |
| MB-5 | Hiện mã tòa trước mã phòng ở UI staff và tenant (`CG01 · P203`); nội dung chuyển khoản `TT{id}` **không đổi** | **D-60** | `BIL-23` (BIL-22 đã dùng cho ví dụ tính tháng lẻ) |
| MB-6 | Tòa mới tự hiện ở mọi trang công khai, không sửa code: mỗi tòa lưu **vĩ độ, kinh độ, ảnh ngoài tòa**; Boss chọn vị trí bằng bản đồ kéo ghim (OpenStreetMap). Trang công khai đọc danh sách tòa từ API thay cho file cố định `building-locations.ts`; khung bản đồ và link chỉ đường Google sinh từ tọa độ. Tòa chưa có mô hình 3D hiện ảnh + thông báo + danh sách phòng ở mục 3D | **D-61** | `BLD-12`, `PUB-08`, `UI-41` (sửa `UI-21`) |

Ngoài phạm vi: import Excel; ghi đè `email_templates`/`webhook` theo tòa; nhiều tài khoản nhận cho cùng một
tòa; đổi mã hợp đồng cũ; đổi nội dung chuyển khoản; copy sang một tòa **đã có sẵn** (không có endpoint copy);
**copy ở phía server** (đã bỏ, quyết định 13); sinh phòng tự động từ Số tầng × Số phòng dự kiến (đã bỏ,
quyết định 16); MANAGER dùng tạo nhiều phòng (chỉ Boss). Riêng MB-6: tự sinh hoặc upload mô hình 3D (mô hình
GLB vẫn dựng tay và gắn trong code); tự điền quận/phường từ bản đồ (quyết định 21); Google Maps API key;
danh sách 31 địa điểm mốc ở `nearby-search.ts` và ảnh khu vực ở `district-images.ts` (giữ trong code).

D mới nối tiếp **D-55** (số D cao nhất hiện có). A mới nối tiếp **A-53**.

### 1.1 File spec phải sửa

| File | Sửa gì |
|---|---|
| `docs/spec/00-overview.md` | Thêm D-56..D-61 vào bảng Decisions; thêm A-54..A-73 (mục 1.3), ghi rõ A-58 và A-62 là đã bỏ; D-10 ("tất cả tiền vào một tài khoản của Boss") ghi chú bị D-56 thay đổi |
| `docs/spec/01-architecture.md` | `FILE-01`: thêm mục đích `BUILDING_IMAGE` (A-71); `FILE-02`: kiểm ảnh tòa như ảnh phòng |
| `docs/spec/02-database.md` | Bảng mới `building_settings`; quy tắc DB vs BE cho bảng mới; thêm scenario vào DB check. MB-6: cột mới trên `buildings` (mục 2.6) + 2 CHECK mới |
| `docs/spec/11-buildings-rooms.md` | `BLD-04` (liên hệ công khai: ghi đè theo tòa trước `settings.default_contact`), `BLD-09`, `BLD-10`, `BLD-11` (bước 1 có chọn vị trí), `BLD-12`, `PUB-08`, `ROOM-12` (chỉ Boss) |
| `docs/spec/12-pricing.md` | `RATE-07`; ghi chú `PRC-04`/`RATE-01` được dùng lại bởi `ROOM-12` và `BLD-10` |
| `docs/spec/14-contracts.md` | `CON-24` (mã hợp đồng), `CON-22` (mẫu in lấy theo tòa), bảng API: `q` của `GET /contracts` khớp thêm `contracts.code` |
| `docs/spec/16-billing.md` | `BIL-10` (VietQR lấy `bank_account` hiệu lực của tòa hóa đơn), `BIL-23` |
| `docs/spec/17-bank.md` | `BANK-09`; sửa `BANK-07a` (câu "A credit to another account than `settings.bank_account`…") và phần Adapter ("Keep a credit to a different receiving account UNMATCHED") |
| `docs/spec/20-reports-audit-settings.md` | Mục Settings: khóa nào ghi đè được theo tòa, API `GET/PATCH/DELETE /buildings/:id/settings`, "Theo form chung" = xóa dòng ghi đè; `AUD-01` thêm audit ghi đè theo tòa |
| `docs/spec/30-frontend.md` | `/ql/toa-nha` (wizard 3 bước, `BLD-11`, nguyên tắc "điền sẵn, sửa được"), `/ql/toa-nha/:id` (thẻ cấu hình riêng), `/ql/phong` ("Tạo nhiều phòng", Boss, 2 nút điền nhanh), `/ql/hoa-don`, `/ql/hoa-don/:id`, `/thue/hoa-don`, `/thue/hoa-don/:id` (mã tòa), `/ql/cai-dat` (nhãn "mặc định toàn hệ thống"). MB-6: `UI-41` (trang công khai đọc tòa từ `PUB-08`, bản đồ nhúng theo tọa độ) và sửa `UI-21` (tòa chưa có mô hình 3D) |

### 1.2 Quyết định của chủ (12/12/2026) – đã chốt, không hỏi lại

**Lượt 1**

1. **Chỉ Boss** tạo tòa và dùng "Tạo nhiều phòng". Giá do Boss nhập được duyệt ngay (PRC-04). MANAGER giữ
   nguyên tạo phòng lẻ (ROOM-01) và chỉ đề xuất giá (PRC-01) – không thay đổi gì.
2. Tối đa **60 phòng** mỗi request.
3. **All-or-nothing**: một dòng sai → không tạo gì, trả lỗi của **mọi** dòng, FE tô đỏ các dòng sai.
4. Tiền vào một tài khoản của hệ thống nhưng **không phải** tài khoản hiệu lực của tòa của hóa đơn →
   `UNMATCHED` + note, Boss gán tay (BANK-05). Không tự khớp.
5. Dữ liệu lấy từ tòa nguồn **luôn** gồm dịch vụ + bảng giá dịch vụ; giá **ELECTRIC và WATER** chỉ lấy khi
   tích "Áp dụng cả giá điện, nước".
6. Giá được lấy từ tòa nguồn hiệu lực **từ hôm nay** (ngày tạo tòa), để tòa mở thuê được ngay.
7. Việc "áp dụng từ tòa" chỉ xảy ra **trong luồng tạo tòa** (tòa đích mới), chỉ Boss. Không có endpoint copy
   riêng và không có nhánh "tòa đã có dịch vụ".
8. `GET /contracts?q=` khớp thêm `contracts.code`.
9. "Theo form chung" = **xóa** dòng ghi đè trong `building_settings`; lịch sử nằm ở `audit_logs`.
10. Mã tòa hiện **trước** mã phòng: `CG01 · P203`. `TT{id}` không đổi.
11. "Áp dụng từ tòa" cũng lấy **ghi đè cấu hình riêng** của tòa nguồn (`bank_account`, `contract_template`,
    `default_contact`); khóa nào tòa nguồn dùng setting chung thì tòa mới cũng dùng setting chung. Sau đó sửa
    được bình thường ở `/ql/toa-nha/:id`.
12. Modal "Thêm tòa nhà mới" thành **wizard 3 bước** (UX ở mục 2.5).

**Lượt 2**

13. **Nguyên tắc chung: mọi thứ lấy từ tòa nguồn hoặc từ phòng đầu chỉ là "điền sẵn" ở frontend.** Mọi field
    sửa được tới khi người dùng bấm "Tạo tòa" (hết bước 2) hoặc "Lưu phòng" (bước 3). **Backend không copy
    gì cả**: bỏ `fromBuildingId` / `includeUtilityRates` và bỏ phần server copy `building_settings`
    (`BE-MB-14` cũ). FE đọc dữ liệu tòa nguồn, hiện ra sửa được, rồi `POST /buildings` nhận **giá trị cuối
    cùng tường minh** (`services[]`, bảng giá, ghi đè cấu hình) trong **một** transaction cùng
    `building.create`. Chỉ Boss; giá được duyệt ngay (PRC-04); giá hiệu lực hôm nay.
14. **Q-MB-11 đã chốt**: không nhắc, không xóa trắng. Giá nước được điền sẵn y nguyên như mọi field khác kể
    cả khi `water_mode` của tòa mới khác tòa nguồn; Boss tự sửa tay nếu cần. **Rủi ro đã được chấp nhận**:
    đơn giá WATER có nghĩa khác nhau giữa `PER_M3` (đ/m³) và `PER_PERSON` (đ/người/kỳ) theo RATE-03, nên một
    giá nước điền sẵn từ tòa khác chế độ có thể sai số tiền nếu Boss không sửa. **Không** hiện cảnh báo trên UI.
15. **Q-MB-12 đã chốt**: điền sẵn ở bước 1 chỉ gồm **tiện ích, cách tính nước, số ngày thu** (phương án a).
    Mô tả không điền sẵn. Mã tòa, Tên tòa, Địa chỉ, Quận/huyện, Phường/xã, Quản lý phụ trách, Số tầng,
    Số phòng dự kiến, Ghi chú nội bộ: nhập tay.
16. **Bỏ bộ sinh phòng từ Số tầng × Số phòng dự kiến** và bỏ A-62 (chia lệch tầng). Ở bước 3 và ở dialog
    "Tạo nhiều phòng" độc lập: người dùng nhập **phòng đầu tiên**; nút "**Áp dụng giống phòng đầu**" điền
    các dòng còn lại theo dòng 1 (diện tích, số người tối đa, nội thất, loại phòng, ban công/cửa sổ/thú nuôi,
    giá – **không** điền mã phòng); nút "**Thêm phòng**" thêm một **dòng trống** (owner 12/12/2026, lượt 3:
    không điền sẵn, không tự tăng mã). **Mã phòng luôn nhập tay.** Mọi dòng sửa được.
17. Không đổi: tối đa 60 dòng, all-or-nothing, chỉ Boss, wizard gửi 2 request (A-61), nút "Để sau" ở bước 3 (A-63).

**MB-6 (lượt 4):**

18. Tòa mới phải tự hiện ở trang công khai mà **không sửa code**; chỉ mô hình 3D (GLB) là vẫn dựng tay và gắn trong code.
19. Chọn vị trí tòa bằng **bản đồ OpenStreetMap kéo ghim** (phương án B): nhập địa chỉ → "Tìm trên bản đồ" →
    kéo ghim tới đúng cổng tòa → "Xác nhận vị trí". Không dùng Google Maps API key.
20. Khung bản đồ công khai sinh từ **tọa độ** (`google.com/maps?q={lat},{lng}&hl={lang}&z=16&output=embed`);
    chấp nhận mất ô thông tin trắng của Google vì trang đã hiện dòng địa chỉ. Nút chỉ đường:
    `google.com/maps/dir/?api=1&destination={lat},{lng}`.
21. Tòa chưa có mô hình 3D: mục 3D hiện **ảnh ngoài tòa + thông báo + danh sách phòng** (mẫu chủ gửi, TX01).
    Quận/phường **không** tự điền từ bản đồ (Boss chọn như hiện nay).
22. (Q-MB-13, chủ 12/12/2026) Ảnh ngoài tòa: **nút upload ảnh ngay trong form tạo tòa** (bước 1 của wizard) và trong form
    sửa tòa; một ảnh mỗi tòa, upload thẳng lên Cloudinary như ảnh phòng. Không dán link, không nhiều ảnh.
23. (Q-MB-16, chủ 12/12/2026) Tòa có **công tắc "Hoạt động / Không hoạt động"** (đã có: BLD-06). Tòa hoạt động hiện ở mọi
    danh sách công khai; tòa không hoạt động thì ẩn. Trong tòa hoạt động, phòng **đủ thông tin cho thuê** (ROOM-05) thì hiện
    để thuê; phòng **không đủ** thì không hiện để thuê và **không chọn được** (không đặt lịch, không mở hợp đồng từ trang công khai).
24. (Q-MB-14, chủ 12/12/2026) 5 tòa cũ: **script chạy một lần** chép tọa độ từ link bản đồ đang có trong code và đưa ảnh
    ngoài tòa lên Cloudinary rồi ghi vào DB. Script chạy trên DB thật **chỉ sau khi chủ đồng ý** (CLAUDE.md quy tắc 7).
25. (Q-MB-15, chủ 12/12/2026) **Vị trí bắt buộc khi tạo tòa mới** (wizard); tòa cũ được để trống cho tới khi có vị trí.
    Sửa tòa không bắt buộc. Ảnh tòa vẫn không bắt buộc (tòa chưa có ảnh dùng ảnh mặc định, A-69).

### 1.3 `[ASSUMPTION]` dùng trong plan (đưa vào 00-overview.md, nối tiếp A-53)

- **A-54** [D-56] Chỉ 3 khóa ghi đè được theo tòa (`bank_account`, `contract_template`, `default_contact`);
  khóa khác trong `PATCH /buildings/:id/settings` hoặc trong `settingOverrides` của `POST /buildings`
  → 400 `VALIDATION_FAILED`. Giá trị của mỗi khóa dùng đúng validator của setting chung (cùng chữ, cùng field).
- **A-55** [D-57] Tối đa 60 dòng một lần `POST /rooms/bulk` (chủ chốt 12/12/2026).
- **A-56** [D-57] Giá trong lô dùng một `effectiveFrom` chung cho mọi dòng, mặc định hôm nay; dòng không
  điền giá thì không sinh `room_prices` (ROOM-02: phòng mới `price = null`).
- **A-57** [D-58] FE điền sẵn **dịch vụ `is_active = true`** của tòa nguồn và **bảng giá đang áp dụng hôm nay**
  của chúng (dùng `groupRatePlans(rows, todayHanoi()).current` đã có sẵn ở FE). Dịch vụ nguồn chưa có giá
  được điền sẵn với ô giá trống và nhãn "chưa có giá"; Boss điền hoặc xóa dòng. Dịch vụ nguồn đã khóa
  (SVC-04) không được điền sẵn.
- **A-58** *(**đã bỏ** – nhánh "dịch vụ trùng tên ở tòa đích" không còn tồn tại sau quyết định 7; giữ số)*
- **A-59** [D-56] Trang "Giao dịch ngân hàng" của Boss không thêm cột mới: tài khoản nhận và lý do đã nằm
  trong `accountNumber` và `note`.
- **A-60** [D-59] Mã hợp đồng mới `<mã tòa>-<id 6 chữ số>`; hợp đồng cũ `HD\d{6}` giữ nguyên, nên hệ thống
  phải chịu được **hai** dạng mã (không validate format mã hợp đồng ở đâu cả).
- **A-61** [D-58] **Wizard gửi 2 request, không gộp 1 transaction duy nhất.** Bước 1+2 gửi `POST /buildings`
  (tòa + dịch vụ + bảng giá + ghi đè cấu hình, **một** transaction); bước 3 gửi `POST /rooms/bulk` (phòng +
  giá phòng, **một** transaction all-or-nothing). Lý do: trên DB xa, mỗi query ~0,3–0,8 s (LESSONS) và
  transaction tương tác của Prisma hết hạn ở 30 s; 60 phòng kèm giá là hơn 200 query nên không thể nằm cùng
  transaction với phần còn lại. Nếu bước 3 lỗi: tòa đã tồn tại nhưng **không có phòng nào**, nên không có
  phòng công khai cho thuê (BLD-05), dù tòa hoạt động vẫn hiện trong danh sách tòa công khai (PUB-08); không
  sinh hóa đơn/hợp đồng nào – Boss sửa danh sách rồi gửi lại ngay ở bước 3,
  hoặc thêm phòng sau ở `/ql/phong`, hoặc khóa tòa (BLD-06). FE phải hiện rõ "Đã tạo tòa {mã}; chưa tạo
  phòng" và không được gọi `POST /buildings` lần hai.
- **A-62** *(**đã bỏ** – bộ sinh phòng từ Số tầng × Số phòng dự kiến và luật chia lệch tầng bị bỏ theo
  quyết định 16; giữ số)*
- **A-63** [D-58] Bước 3 **bỏ qua được** ("Để sau"): tòa được tạo không có phòng, Boss thêm phòng sau ở
  `/ql/phong`.
- **A-64** [D-58] FE điền sẵn ghi đè cấu hình = đọc đúng các **ghi đè đang tồn tại** của tòa nguồn
  (`GET /buildings/:id/settings`, `source = 'BUILDING'`); khóa nào `source = 'GLOBAL'` thì không điền sẵn và
  tòa mới dùng setting chung. Giá trị hiện ra ở dạng chỉ đọc kèm nút "Sửa"/"Dùng form chung"; BE validate lại
  mọi giá trị nhận được như một `PATCH /settings` thường (A-54).
- ~~**A-65**~~ *(đã bỏ – owner 12/12/2026 lượt 3: "Thêm phòng" thêm dòng trống, mã phòng nhập tay; giữ số)*
- **A-66** [D-61] Chỉ Boss đặt/sửa vị trí và ảnh tòa (như địa chỉ, BLD-01). Manager không sửa.
- **A-67** [D-61] FE gọi Nominatim trực tiếp, **chỉ khi bấm nút** (không tìm theo từng ký tự – chính sách
  Nominatim tối đa 1 request/giây), tham số `format=jsonv2&countrycodes=vn&limit=1&accept-language=vi`.
  Không tìm thấy → ghim đặt ở trung tâm Hà Nội kèm dòng "Không tìm thấy địa chỉ, hãy kéo ghim tới vị trí tòa".
  Lớp bản đồ OSM `tile.openstreetmap.org` có dòng ghi công "© OpenStreetMap contributors" (bắt buộc).
- **A-68** [D-61] Tọa độ lưu `Decimal(9,6)` (~0,1 m), không dùng float; API trả số. Hai cột cùng có hoặc cùng null.
- **A-69** [D-61] Tòa **chưa có tọa độ** vẫn hiện ở danh sách tòa, form liên hệ, footer; chỉ vắng ở bản đồ khu
  vực và tìm phòng gần (không có khoảng cách). Tòa chưa có ảnh dùng ảnh mặc định chung (`/images/rooms-hanoi-exterior.webp`).
- **A-70** [D-61] Ghép mã tòa ↔ mô hình 3D giữ trong code (`model-catalog.ts`: `{ CG01: 'CG03', DD01: 'DD01', … }`)
  vì file GLB nằm trong code. Tòa không có trong bảng ghép = "chưa có mô hình 3D".
- **A-71** [D-61] Tòa chưa tồn tại lúc người dùng bấm upload ảnh (bước 1, trước `POST /buildings`), nên `FILE-01` có thêm mục
  đích `BUILDING_IMAGE` (chỉ Boss, **không cần id**), ký thư mục cố định `buildings/` + `allowed_formats = jpg,png,webp` +
  giới hạn cạnh dài 1920 px như `ROOM_IMAGE`. Ảnh đi theo `POST/PATCH /buildings` dưới dạng `photo: { assetId, publicId,
  version, format }`; BE kiểm lại với Cloudinary bằng `assetId` (FILE-02) rồi tự dựng URL. Đóng wizard sau khi đã upload mà chưa
  tạo tòa → ảnh mồ côi trên Cloudinary (chấp nhận, không dọn tự động). Thay ảnh → xóa ảnh cũ theo `assetId` (lỗi xóa chỉ ghi log).
  FE từ chối file > 5 MB trước khi upload (như ROOM-07).
- **A-72** [D-61, D-63] Tòa hoạt động = `is_active` (BLD-06, chỉ khóa được khi không còn hợp đồng HOLD/ACTIVE); phòng thuê được =
  ROOM-05; các thẻ không thuê được vẫn theo UI-25 và không bấm đặt được. Ngoại lệ D-63: phòng đang thuê bị ẩn khỏi danh mục công khai
  khi thiếu một trong hai giá điện/nước hiện hành; tòa hoạt động vẫn xuất hiện trong danh mục tòa.
- **A-73** [D-61] Quyết định 25 do **BE** ép, không chỉ FE: `POST /buildings` thiếu `latitude`/`longitude` → 400 `VALIDATION_FAILED`
  (`fields.latitude`, `fields.longitude`); `PATCH /buildings/:id` không bắt buộc (giữ nguyên nếu thiếu, như BLD-02). Hệ quả: các test
  tạo tòa hiện có (unit, e2e `buildings.e2e-spec.ts`, seed, `check-constraints.mjs`) phải gửi thêm tọa độ — grep `POST /buildings`
  trong `test/` trước lần chạy đầu (bài học BE-EX-14).

## 2. Kiến trúc

```
                      ┌──────────────────────────────────────────┐
   settings (global)   │  getSetting(db, key, buildingId?)        │   common/settings/get-setting.ts
   building_settings  ─┤  1) building_settings(buildingId, key)   │   (MỚI – 1 helper duy nhất)
      (ghi đè)         │  2) settings(key)        ← fallback      │
                      └───────────────┬──────────────────────────┘
                                      │ bank_account / contract_template / default_contact
        ┌──────────────┬──────────────┼───────────────┬──────────────────┬─────────────────┐
        │              │              │               │                  │                 │
  billing.service  invoice-queries  issue-monthly  settlement     contracts.service   contract-
   (deposit QR)     (BIL-10 detail)   (BIL-10)      (BIL-10)      (270, 494: QR)      documents
        │              │              │               │                  │          (CON-22 print)
        └──────────────┴──────────────┴───────────────┴──────────────────┘                 │
                                      │                                      building-contact.service
                               deposit-invoice.ts                                  (BLD-04)
                             (depositInvoiceView – không đổi)
                                      │
                               bank.service.processOne  ──► invoice.contract.buildingId
                                      │                     ──► getSetting('bank_account', buildingId)
                                      └──► khớp (BANK-03) hoặc UNMATCHED + note (BANK-04/09)

  Wizard "Thêm tòa nhà mới" (BLD-11, chỉ Boss) – quyết định 13: BE không copy, FE điền sẵn
    ĐỌC tòa nguồn (GET đã có, Boss đọc được mọi tòa):
      GET /buildings (list đã tải)  → amenities, water_mode, due_days          (bước 1)
      GET /services?buildingId=     → dịch vụ + hasCurrentRate                 (bước 2)
      GET /rate-plans?buildingId=&kind=  + groupRatePlans(..., todayHanoi())    (bước 2)
            → bảng giá "Đang áp dụng" (SERVICE, và ELECTRIC/WATER nếu tích ô)
      GET /buildings/:id/settings   → ghi đè đang có (source = 'BUILDING')      (bước 2, từ CP-6)
  ┌ Bước 1: field tòa + select "Áp dụng từ tòa" → điền sẵn tiện ích/water_mode/due_days ┐
  │ Bước 2: dịch vụ + giá + ghi đè cấu hình, TẤT CẢ sửa được, ô tích giá điện/nước      │ 1 request
  └────────────────────────────────────────────────────────────────────────────────────────┘
      POST /buildings { …fields, services[], utilityRates[], settingOverrides[] }
          ──1 transaction──► building.create → tạo dịch vụ + bảng giá theo lô (PRC-04 ⇒ APPROVED)
                             → buildingSetting.create × ≤3
  ┌ Bước 3: nhập phòng đầu · "Áp dụng giống phòng đầu" · "Thêm phòng" (dòng trống) · "Để sau" ┐  1 request
  └──────────────────────────────────────────────────────────────────────────────────────┘
      POST /rooms/bulk { buildingId, rows[], effectiveFrom? } ──1 transaction all-or-nothing──►
          tạo phòng + giá theo lô → audit đề xuất/duyệt (PRC-04)

  MB-4  ContractsService.create/renew: code = `${building.code}-${id 6 số}`
  MB-5  FE: InvoicesPage / InvoiceDetailPage / TenantInvoices(Detail)Page đọc contract.building.code (API đã trả)
```

**Không có endpoint đọc nào mới cho wizard.** Staff không có `GET /buildings/:id` (chỉ có `GET /buildings` list,
trả cả bản ghi tòa: `buildings.controller.ts:23`, `buildings.service.ts:60`); bước 1 lấy tòa nguồn từ list đó.
`GET /services?buildingId=`,
`GET /rate-plans?buildingId=&kind=` đã có và Boss đọc được mọi tòa (SCOPE-02 chỉ giới hạn manager).
Việc chọn "bảng giá đang áp dụng hôm nay" dùng lại helper FE `groupRatePlans` mà `RatePlanList.tsx` đang
dùng cho `/ql/don-gia`, nên **không thêm phép tính nghiệp vụ nào vào FE** (UI-06). `GET /buildings/:id/settings`
là route mới của CP-6, dùng cho cả đọc tòa nguồn và trang `/ql/toa-nha/:id`.

### 2.1 File thêm / sửa

**Backend**

| File | Việc |
|---|---|
| `prisma/schema.prisma` | THÊM model `BuildingSetting` (@@map `building_settings`) |
| `prisma/migrations/<ts>_building_settings/migration.sql` | THÊM – xin phép chủ trước khi apply |
| `prisma/check-constraints.mjs` | THÊM scenario: PK ghép + FK `building_id` |
| `src/common/settings/get-setting.ts` (+ `.spec.ts`) | THÊM – `getSetting`, `OVERRIDABLE_KEYS` |
| `src/modules/settings/building-settings.controller.ts` | THÊM – `GET/PATCH/DELETE /buildings/:id/settings` (Boss), dùng lại validator của `admin-settings.controller.ts` |
| `src/modules/settings/admin-settings.controller.ts` | SỬA – tách hàm validate theo key ra để controller mới và `POST /buildings` cùng gọi (không copy) |
| `src/modules/settings/settings.service.ts` | SỬA – `getDefaultContact(buildingId?)` qua `getSetting` |
| `src/modules/buildings/building-contact.service.ts` | SỬA – BLD-04 truyền `buildingId` |
| `src/modules/billing/invoice-queries.service.ts` | SỬA – `detail()` lấy `bank_account` theo `row.contract.building.id` (đã có trong `SUMMARY`) |
| `src/modules/billing/billing.service.ts` (198), `issue-monthly.ts` (98), `settlement.service.ts` (219) | SỬA – `getSetting('bank_account', buildingId)` |
| `src/modules/contracts/contracts.service.ts` (270, 494) | SỬA – như trên |
| `src/modules/contracts/contract-documents.service.ts` (61) | SỬA – `getSetting('contract_template', contract.buildingId)` |
| `src/modules/bank/bank.service.ts` | SỬA – BANK-09 (mục 2.4) |
| `src/modules/contracts/contracts.service.ts` (356, 426 + câu đọc room/source) | SỬA – CON-24, thêm `building: { select: { code: true } }` |
| `src/modules/contracts/contracts.service.ts` (121–131) | SỬA – thêm `code` vào `q` |
| `src/modules/rooms/dto/rooms.dto.ts` | THÊM `BulkRoomRowDto`, `BulkCreateRoomsDto`, `BULK_ROWS_MAX = 60` |
| `src/modules/rooms/rooms.service.ts` | THÊM `createMany` (Boss only) |
| `src/modules/rooms/rooms.controller.ts` | THÊM `POST /rooms/bulk` |
| `src/modules/pricing/new-room-prices.ts` | THÊM – tạo/duyệt giá cho phòng vừa tạo theo lô trong transaction, giữ audit PRC-04 |
| `src/modules/buildings/dto/buildings.dto.ts` | SỬA – `CreateBuildingDto` thêm `services?`, `utilityRates?`, `settingOverrides?` (giá trị tường minh, **không** có `fromBuildingId`) |
| `src/modules/buildings/building-setup.ts` (+ `.spec.ts`) | THÊM – `createBuildingSetup(tx, actor, buildingId, dto, ip)`: tạo dịch vụ và bảng giá theo lô; ghi đè cấu hình bổ sung tại CP-6 |
| `src/modules/buildings/buildings.service.ts` | SỬA – `create()` bọc `$transaction` và gọi `createSetup` khi payload có phần thiết lập |
| `scripts/seed-chat-tenant-contract.mjs` (91), `test/contracts.e2e-spec.ts` (191) | SỬA – mã hợp đồng mới |

Không thêm module mới vào `AppModule`; không thêm route đọc mới cho wizard; **không** có route
`POST /buildings/:id/copy-setup` (đã bỏ) và **không** có tham số `fromBuildingId` ở BE (đã bỏ, quyết định 13).

**Frontend**

| File | Việc |
|---|---|
| `src/features/buildings/api.ts`, `schemas.ts` | THÊM – `services`/`utilityRates`/`settingOverrides` trong `createBuilding`; `getBuildingSettings`, `putBuildingSetting`, `clearBuildingSetting`; hàm đọc tòa nguồn dùng lại `getBuilding`, `listServices`, `listRatePlans`, `groupRatePlans` (không endpoint mới) |
| `src/features/buildings/BuildingWizard.tsx` | THÊM – vỏ 3 bước + trạng thái "đã tạo tòa, chưa tạo phòng" (A-61) |
| `src/features/buildings/BuildingForm.tsx` | SỬA – bước 1: select "Áp dụng từ tòa" + điền sẵn tiện ích/`water_mode`/`due_days` (quyết định 15) |
| `src/features/buildings/BuildingSetupStep.tsx` | THÊM – bước 2: bảng dịch vụ (tên, đơn vị, giá) **sửa/thêm/xóa được**, ô tích "Áp dụng cả giá điện, nước", bảng giá điện bậc thang và giá nước sửa được, thẻ ghi đè cấu hình (`bank_account`, `contract_template`, `default_contact`) với nút "Dùng form chung" |
| `src/features/buildings/BuildingSettingsPanel.tsx` | THÊM – 3 thẻ ghi đè + "Theo form chung" (trên `/ql/toa-nha/:id`); dùng lại trong bước 2 nếu khớp UI |
| `src/pages/staff/BuildingsPage.tsx` | SỬA – modal "Thêm tòa nhà mới" → `BuildingWizard` |
| `src/pages/staff/BuildingDetailPage.tsx` | SỬA – gắn `BuildingSettingsPanel` |
| `src/features/rooms/api.ts`, `schemas.ts` | THÊM – `bulkCreateRooms`, `bulkRoomsFormSchema`, `applyFirstRoom` (hàm thuần, có test) |
| `src/features/rooms/BulkRoomsDialog.tsx` | THÊM – bảng phòng sửa được + "Áp dụng giống phòng đầu" + "Thêm phòng"; dùng ở `/ql/phong` **và** ở bước 3 của wizard |
| `src/pages/staff/RoomsPage.tsx` | SỬA – nút "Tạo nhiều phòng" (chỉ Boss) |
| `src/pages/staff/InvoicesPage.tsx`, `InvoiceDetailPage.tsx` | SỬA – BIL-23 |
| `src/pages/tenant/TenantInvoicesPage.tsx`, `TenantInvoiceDetailPage.tsx` | SỬA – BIL-23 |
| `src/pages/staff/SettingsPage.tsx` | SỬA – nhãn "Mặc định toàn hệ thống; từng tòa có thể ghi đè ở /ql/toa-nha/:id" |
| **MB-6** | File của MB-6 (cột `buildings`, `GET /public/buildings`, `BuildingLocationPicker.tsx`, 14 file FE công khai đọc tòa từ API, xóa `building-locations.ts`) liệt kê ở mục 2.6, không lặp lại ở đây |

### 2.2 Schema và migration (⚠ **hỏi chủ trước khi apply** – CLAUDE.md quy tắc 7)

```prisma
model BuildingSetting {
  buildingId  Int      @map("building_id")
  key         String   @db.VarChar(50)   // bank_account | contract_template | default_contact
  value       Json
  updatedById Int?     @map("updated_by_id")
  updatedAt   DateTime @updatedAt @map("updated_at")
  building    Building @relation(fields: [buildingId], references: [id])
  updatedBy   User?    @relation(fields: [updatedById], references: [id])
  @@id([buildingId, key])
  @@map("building_settings")
}
```

Migration SQL: `CREATE TABLE building_settings (...)`, PK `(building_id, key)`, FK `building_id → buildings(id)`
(mặc định `ON DELETE RESTRICT` – không bao giờ xóa tòa, G-05), FK `updated_by_id → users(id)`.
Không có CHECK trên `key`: danh sách khóa cho phép do BE kiểm (`OVERRIDABLE_KEYS`), DB là lưới an toàn.
Không cần migration cho MB-2/3/4/5: `contracts.code` là `VarChar(20)`, mã mới dài nhất `6+1+6 = 13` ký tự,
không có CHECK format nào trên `contracts.code` (`constraints.sql` chỉ có `buildings_code_format`).

**So sánh phương án MB-1** (chọn B):

- **A. 3 cột Json nullable trên `buildings`.** Không thêm bảng, đọc kèm tòa trong 1 query. Nhưng mỗi khóa
  mới sau này là 1 migration, và `contract_template` (văn bản dài) nằm trong hàng `buildings` mà mọi
  list/public query đều đọc.
- **B. `building_settings(building_id, key, value)` + 1 helper `getSetting(key, buildingId)`.** ✅ Chọn.
  Dùng lại nguyên validator theo key đã có trong `admin-settings.controller.ts`, 1 helper cho mọi consumer,
  thêm khóa mới về sau không cần migration. Đúng lựa chọn "c" của chủ.
- **C. Thêm `building_id` nullable vào `settings`.** Phải đổi khóa chính của `settings` (đang là `key` chuỗi),
  ảnh hưởng audit (`entity = 'setting'`, entityId 0) và mọi `findUnique({ where: { key } })`. Loại.

### 2.3 Hợp đồng kỹ thuật (signature, route – không có thân hàm)

```ts
// src/common/settings/get-setting.ts
export const OVERRIDABLE_KEYS = ['bank_account', 'contract_template', 'default_contact'] as const;
export type OverridableKey = typeof OVERRIDABLE_KEYS[number];
/** BLD-09: ghi đè của tòa, nếu không có thì setting chung; undefined = cả hai đều không có. */
export function getSetting(
  db: Prisma.TransactionClient, key: OverridableKey, buildingId?: number | null,
): Promise<Prisma.JsonValue | undefined>;
```

| Method | Path | Ai | Body / Query | Trả về | Lỗi |
|---|---|---|---|---|---|
| GET | `/buildings/:id/settings` | Boss | – | `{ bank_account: { value, source: 'BUILDING' \| 'GLOBAL' }, contract_template: {…}, default_contact: {…} }` | 404 `NOT_FOUND` |
| PATCH | `/buildings/:id/settings` | Boss | `{ key: OverridableKey, value: unknown }` | như GET | 400 `VALIDATION_FAILED` (key lạ / value sai dạng), 404 |
| DELETE | `/buildings/:id/settings/:key` | Boss | – | như GET | 400 (key lạ), 404 |
| POST | `/buildings` (đã có, mở rộng) | Boss | các field hiện tại + `services?`, `utilityRates?`, `settingOverrides?` | `BuildingView & { setup?: { services: Array<{ id, name, unit, ratePlanId \| null }>, utilityRates: Array<{ kind, ratePlanId }>, overrides: OverridableKey[] } }` | 400 `VALIDATION_FAILED` (`fields['services[2].name']`, tiers sai RATE-02, key lạ), 403 `FORBIDDEN` |
| POST | `/rooms/bulk` | **Boss** | `BulkCreateRoomsDto` | `{ created: RoomView[], prices: Array<{ roomId, roomPriceId, status }> }` | 400 `VALIDATION_FAILED` (`fields['rows[3].code']`), 403 `FORBIDDEN`, 404, 409 `CONFLICT_STATE` (tòa đã khóa) |

```ts
// src/modules/buildings/dto/buildings.dto.ts – MB-3 (giá trị tường minh, không có fromBuildingId)
export class SetupRateTierDto { tierNo: number; upTo: number | null; unitPrice: number }
export class SetupServiceDto { name: string; unit: ServiceUnit; unitPrice?: number }   // 1 bậc (RATE-02)
export class SetupUtilityRateDto { kind: 'ELECTRIC' | 'WATER'; tiers: SetupRateTierDto[] }
export class SetupOverrideDto { key: OverridableKey; value: unknown }
// thêm vào CreateBuildingDto:
//   services?: SetupServiceDto[]; utilityRates?: SetupUtilityRateDto[]; settingOverrides?: SetupOverrideDto[]
// effectiveFrom không nhận từ client: BE luôn dùng todayHanoi() (quyết định 6, RATE-05).

// src/modules/rooms/dto/rooms.dto.ts – MB-2
export class BulkRoomRowDto {           // mỗi dòng = CreateRoomDto bỏ buildingId, thêm price
  code: string; floor: number; areaM2: number; maxOccupants?: number;
  furniture?: string[]; description?: string | null; internalNote?: string | null;
  roomTypes?: string[]; hasBalcony?: boolean | null; hasWindow?: boolean | null; petsAllowed?: boolean | null;
  price?: number;                        // nguyên, đồng; dùng effectiveFrom chung của cả lô (A-56)
}
export class BulkCreateRoomsDto { buildingId: number; rows: BulkRoomRowDto[]; effectiveFrom?: string }
export const BULK_ROWS_MAX = 60;         // A-55

// Các bản ghi mới không có lịch sử: gom insert/update/audit theo lô để giảm round trip,
// nhưng vẫn duyệt ngay giá của Boss và ghi cả price.propose + price.approve.
approveNewRoomPricesInTx(tx: Prisma.TransactionClient, actor: AuthUser, entries: NewRoomPrice[], effectiveFrom: Date, ip?: string);

// src/modules/buildings/building-setup.ts – MB-3 (BLD-10)
createBuildingSetup(tx: Prisma.TransactionClient, actor: AuthUser, buildingId: number,
                    dto: Pick<CreateBuildingDto, 'services' | 'utilityRates'>, ip?: string): Promise<BuildingSetupResult>;
```

```ts
// MB-4 – CON-24. contracts.service.ts create() và renew()
const code = `${building.code}-${String(id).padStart(6, '0')}`;   // vd CG01-000123
// create(): thêm building: { select: { code: true } } vào câu đọc room
// renew():  thêm code: true vào select building của source

// FE – MB-2 / BLD-11, hàm thuần có test riêng (quyết định 16)
export function applyFirstRoom(rows: BulkRoomRow[]): BulkRoomRow[];   // copy mọi field của dòng 1 trừ code
```

### 2.4 BANK-09 – webhook với nhiều tài khoản nhận (phần tiền, cần reviewer)

Thứ tự mới trong `bank.service.ts`:

1. `processWebhook`: giữ kiểm tra secret và **giữ nguyên** yêu cầu `settings.bank_account` chung hợp lệ,
   nếu không → 503 `WEBHOOK_NOT_CONFIGURED`, không lưu gì (BANK-07a). Setting chung là fallback nên phải có.
   Bỏ việc truyền `accountNo` xuống `processOne`; thay bằng tập `knownAccounts` = accountNo chung + mọi
   accountNo trong `building_settings` (1 query, chỉ dùng cho note của giao dịch không có mã TT).
2. `processOne`: chèn `bank_transactions` trước (BANK-02, không đổi).
3. Tìm `/TT(\d+)/i`, `SELECT … FOR UPDATE` hóa đơn (không đổi), đọc thêm `contract.buildingId`.
4. Tài khoản kỳ vọng = `getSetting('bank_account', invoice.contract.buildingId).accountNo`.
   `tx.accountNumber !== kỳ vọng` → `UNMATCHED`, note:
   `"Tiền vào tài khoản {tx.accountNumber}; hóa đơn TT{id} (tòa {mã tòa}) nhận ở tài khoản {kỳ vọng}"`.
   Không bao giờ khớp. Số tiền/trạng thái hóa đơn chỉ kiểm **sau** khi tài khoản đúng (giữ `matchOutcome` nguyên vẹn).
5. Không có mã TT hoặc hóa đơn không tồn tại → không suy ra được tòa: `UNMATCHED` như BANK-04; nếu
   `tx.accountNumber` không thuộc `knownAccounts` thì note thêm `"không thuộc tài khoản nhận nào"`.
6. BANK-05 (Boss gán tay) **không đổi**: vẫn chỉ cần hóa đơn `UNPAID` và `total = amount`. Đây là đường xử lý
   cho mọi ca lệch tài khoản (quyết định 4).

Ca biên đã tính:

- **Đổi tài khoản giữa lúc khách chuyển và lúc webhook về**: `UNMATCHED` + note nói rõ tài khoản nào nhận,
  Boss gán tay bằng BANK-05. Không tự khớp theo tài khoản cũ.
- **Hai tòa dùng chung một tài khoản**: không ảnh hưởng, việc khớp do hóa đơn quyết định.
- **Tòa không có ghi đè**: `getSetting` trả setting chung → hành vi y như hôm nay.
- **Lock**: không thêm lock mới. Đọc `building_settings` không lock, sau khi đã `FOR UPDATE` hóa đơn.
  Sửa ghi đè chạy song song webhook cho hậu quả xấu nhất là 1 dòng `UNMATCHED` mà Boss gán tay.
  Ghi comment: `// shortcut: ghi đè đọc không lock; nâng cấp nếu làm khớp lại tự động (BANK-08)`.
- **Audit**: đổi ghi đè theo tòa ghi `audit_logs` entity `setting`, `entity_id = buildingId`, snapshot chứa
  `key` + `buildingId` (settings chung đang dùng `entity_id = 0`); cần sửa `AUD-01`.
- **Boss thấy gì với giao dịch không khớp**: trang "Giao dịch ngân hàng" đã hiện `note` + `accountNumber`;
  không thêm cột mới (A-59).

### 2.5 UX wizard "Thêm tòa nhà mới" (BLD-11, chỉ Boss)

Nguyên tắc xuyên suốt (quyết định 13): **mọi giá trị điền sẵn đều sửa được**; BE chỉ nhận cái người dùng
thấy trên màn hình khi bấm nút.

| Bước | Nội dung | Gửi gì |
|---|---|---|
| 1 · Thông tin tòa | Các field hiện tại: Mã tòa, Tên tòa, Địa chỉ, Quận/huyện, Phường/xã, Cách tính nước, Số ngày thu, Quản lý phụ trách, Trạng thái hoạt động, Tiện ích (checkbox), Mô tả, Số tầng, Số phòng dự kiến, Ghi chú nội bộ. **Thêm** select "Áp dụng từ tòa" (tùy chọn): chọn tòa nguồn → tự tích **tiện ích** và điền **Cách tính nước**, **Số ngày thu** (quyết định 15); mọi thứ khác nhập tay, Mô tả **không** điền sẵn | – |
| 2 · Dịch vụ và giá | Bảng dịch vụ điền sẵn từ tòa nguồn (tên, đơn vị, đơn giá đang áp dụng – A-57), **sửa/thêm/xóa dòng được**; dịch vụ chưa có giá để ô giá trống + nhãn "chưa có giá". Ô tích "**Áp dụng cả giá điện, nước**" (mặc định bật) → hiện bảng giá điện bậc thang và giá nước điền sẵn, sửa được; bỏ tích thì không gửi `utilityRates`. Thẻ cấu hình riêng: `bank_account`, `contract_template`, `default_contact` điền sẵn từ ghi đè của tòa nguồn (A-64), mỗi thẻ có "Dùng form chung" để không gửi khóa đó. Không chọn tòa nguồn → bảng rỗng, tự thêm dòng. Nút "**Tạo tòa**" | `POST /buildings` (1 transaction: tòa + dịch vụ + bảng giá + ghi đè cấu hình) |
| 3 · Danh sách phòng | Một dòng trống để nhập **phòng đầu tiên** (Mã phòng, Tầng, Diện tích, Số người tối đa, nội thất/loại phòng/ban công/cửa sổ/thú nuôi, **Giá**). Nút "**Thêm phòng**" thêm một dòng trống; mã phòng luôn nhập tay. Nút "**Áp dụng giống phòng đầu**" điền mọi dòng theo dòng 1 trừ mã. Sửa/xóa dòng tự do, tối đa 60 dòng. Nút "**Lưu phòng**" và "**Để sau**" (A-63). Lỗi trả về tô đỏ đúng dòng, không tạo gì (quyết định 3) | `POST /rooms/bulk` (1 transaction all-or-nothing) |

Giữa bước 2 và 3 tòa **đã tồn tại** (A-61). FE phải: đổi tiêu đề thành "Đã tạo tòa {mã} – bước 3/3: phòng";
vô hiệu hóa nút quay lại bước 1–2; nếu người dùng đóng wizard thì `invalidate` query danh sách tòa để tòa mới
hiện ra ngay; không gửi `POST /buildings` lần hai.

**Rủi ro đã được chủ chấp nhận (quyết định 14)**: giá nước điền sẵn từ tòa nguồn có thể mang nghĩa khác khi
`water_mode` của tòa mới khác (RATE-03: đ/m³ vs đ/người/kỳ). Không cảnh báo trên UI; Boss tự sửa.

**Bước 1 sẽ có thêm vị trí và ảnh tòa (MB-6, làm ở CP-8, không phải CP-5):** bộ chọn vị trí trên bản đồ kéo ghim (`BuildingLocationPicker`, quyết định 19) và **nút upload ảnh ngoài tòa** (quyết định 22, A-71). Vì cùng là "điền sẵn, sửa được", "Áp dụng từ tòa" **không** điền vị trí/ảnh (quyết định 15 chỉ điền sẵn tiện ích, cách tính nước, số ngày thu). Có bắt buộc hay không: Q-MB-15.

### 2.6 MB-6 – vị trí, ảnh tòa, danh sách tòa công khai

Schema (⚠ hỏi chủ trước khi apply – migration riêng ở CP-8, tách khỏi migration `building_settings` của CP-6):

```prisma
// thêm vào model Building
latitude      Decimal? @db.Decimal(9, 6)
longitude     Decimal? @db.Decimal(9, 6)
photoUrl      String?  @map("photo_url")        // ảnh ngoài tòa (quyết định 22); BE tự dựng URL (FILE-02)
photoPublicId String?  @map("photo_public_id")  // id Cloudinary, như RoomImage.publicId
photoAssetId  String?  @unique @map("photo_asset_id") // asset_id bất biến của Cloudinary, như RoomImage.assetId
```

`constraints.sql`: `buildings_coords_pair CHECK ((latitude IS NULL) = (longitude IS NULL))`,
`buildings_coords_range CHECK (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)`; thêm 2 scenario DB check.

API:

| Method | Path | Ai | Ghi chú |
|---|---|---|---|
| POST/PATCH | `/buildings`, `/buildings/:id` (đã có) | Boss | thêm `latitude?`, `longitude?` (cùng có hoặc cùng vắng → 400 `VALIDATION_FAILED`) và `photo?: { assetId, publicId, version, format } \| null` (PATCH: thiếu = giữ, `null` = xóa ảnh, BLD-02) |
| POST | `/files/sign` (đã có) | Boss | thêm mục đích `BUILDING_IMAGE` không cần id (A-71); `ROOM_IMAGE`/`CONTRACT_SCAN`/`ID_PHOTO` không đổi |
| GET | `/public/buildings` (**PUB-08**, mới) | public | tòa đang hoạt động (quyết định 23): `id, code, name, address, ward, district, latitude, longitude, photoUrl`; PUB-04 không field nội bộ; PUB-05 cache |

FE – thay `publicBuildingLocations` (file cố định) bằng hook `usePublicBuildings()` đọc PUB-08 ở các chỗ:
`HomeModelExplorer.tsx`, `area-buildings.ts`, `AreaMap.tsx`, `nearby-search.ts` (lấy lat/lng từ API thay cho regex
trên link `pb=`), `district-images.ts`, `HomeVacantRooms.tsx`, `HomeViewingInvitation.tsx`, `InquiryReceipt.tsx`,
`PublicDiscoveryHeader.tsx`, `ServiceInquiryDialog.tsx` (validate mã tòa theo danh sách API), `PublicLayout.tsx`
(footer), `PublicContactPage.tsx`, `api.ts:184`, `HomeResidentStories.tsx` (kiểu `code` thành `string`).
`building-locations.ts` bị xóa sau khi hết chỗ dùng (xóa file → hỏi chủ, quy tắc 7).

Staff: `BuildingLocationPicker.tsx` (mới, `features/buildings/`) dùng `leaflet` thuần (không `react-leaflet`),
nút từ kit; gắn vào bước 1 của wizard (BLD-11) và form sửa tòa ở `/ql/toa-nha/:id`. **Cài `leaflet` + `@types/leaflet`
là dependency mới → hỏi chủ trước khi cài** (quy tắc 7).

3D (`HomeModelExplorer.tsx`, `HomeModelCanvas.tsx`): select tòa liệt kê mọi tòa từ PUB-08; tòa không có trong bảng
ghép (A-70) → khung 3D hiện ảnh tòa + chú thích "Ảnh thực tế - {mã} {tên}" + thông báo
"Tòa này hiện chưa có mô hình 3D" / "Bạn vẫn có thể xem thông tin chi tiết và chọn phòng ở danh sách bên cạnh."
(EN: "This building has no 3D model yet" / "You can still see its details and choose a room from the list beside it.");
ẩn nút tầng/góc nhìn; cột phải và danh sách phòng giữ nguyên (đã đọc từ API).

Dữ liệu 5 tòa cũ (Q-MB-14): tọa độ lấy từ link `pb=` đang có (`!2d` = kinh độ, `!3d` = vĩ độ); ảnh từ
`public/images/<slug>/exterior.jpg`. Ghi vào DB bằng script một lần – **hỏi chủ trước khi chạy trên DB**.

## 3. Câu hỏi bỏ ngỏ cho chủ

**Hiện không còn câu hỏi nào.** MB-1..MB-5: Q-MB-1..Q-MB-10 chốt ở lượt 1, Q-MB-11 và Q-MB-12 chốt ở lượt 2 (quyết định 14 và
15). Những điểm chủ chưa phát biểu trực tiếp đã ghi thành `[ASSUMPTION]` A-54..A-73 (mục 1.3) và phải được
liệt kê lại trong báo cáo checkpoint: A-61 (wizard gửi 2 request), A-63 (bỏ qua bước 3), A-64 (điền sẵn ghi
đè cấu hình), A-57 (chỉ điền sẵn dịch vụ đang hoạt động và giá đang áp dụng), A-66..A-73 (MB-6).
A-58, A-62 và A-65 là **đã bỏ**, giữ số để không đánh số lại.

**MB-6: không còn câu hỏi.** Q-MB-13 (ảnh), Q-MB-14 (5 tòa cũ), Q-MB-15 (bắt buộc vị trí) và Q-MB-16 (tòa nào hiện công khai)
chốt ở quyết định 22, 24, 25 và 23. A-71..A-73 là điểm chủ chưa phát biểu trực tiếp, phải liệt kê lại trong báo cáo CP-8.

## 4. Checkpoints

### CP-1 · Spec và decisions (chỉ tài liệu)

- Task: `DOC-MB-01` (00-overview: D-56..D-61, A-54..A-73, ghi rõ A-58/A-62/A-65 đã bỏ) ·
  `DOC-MB-02` (9 file module theo bảng 1.1)
- Files: 9 file trong `docs/spec/`.
- **Done when**: `rg "D-61" docs/spec/00-overview.md` có quyết định D-61; `rg "BLD-09|BLD-10|BLD-11|BLD-12|ROOM-12|CON-24|BIL-23|BANK-09|RATE-07|PUB-08|UI-41" docs/spec` ra ít nhất 1 dòng cho mỗi ID.
- Kịch bản test: không có test tự động. Kiểm tay: mỗi D mới có ngày 12/12/2026 và trỏ tới plan này; D-10 có
  ghi chú bị D-56 thay đổi; `ROOM-12` nói rõ "chỉ Boss"; `BLD-10` nói rõ "điền sẵn ở FE, BE không copy";
  `BLD-11` ghi rủi ro giá nước đã được chấp nhận (quyết định 14); `BLD-12`/`PUB-08`/`UI-41` khớp quyết định 18..21;
  `UI-21` có thêm dòng "tòa chưa có mô hình 3D hiện ảnh + thông báo + danh sách phòng" (spec cũ chưa có câu này).

### CP-2 · MB-4 mã hợp đồng (CON-24)

- Task: `BE-MB-01` sinh mã mới trong `create()` và `renew()` · `BE-MB-02` cập nhật test/script dùng mã sinh ra ·
  `BE-MB-03` thêm `code` vào `q` (quyết định 8)
- Files: `contracts.service.ts` (121–131, 320–360, 407–427), `test/contracts.e2e-spec.ts:191`,
  `scripts/seed-chat-tenant-contract.mjs:91`. Không sửa `prisma/seed.ts` và `check-constraints.mjs`:
  mã `HD000001` ở đó là hợp đồng cũ, giữ mã (A-60).
- **Done when**: `cd Source/backend && npm run test -- contracts` xanh; `npx tsc --noEmit -p tsconfig.build.json`
  sạch (đừng chạy `npm run build`, nó xóa `dist` của chủ – LESSONS).
- Kịch bản test:
  - `CON-24`: tạo hợp đồng ở tòa `CG01`, id 123 → `code = "CG01-000123"` (happy path).
  - `CON-24`: gia hạn hợp đồng ở tòa `HM01` → mã mới theo tòa của hợp đồng nguồn, không phải `HD`.
  - `CON-24`: tòa có mã 2 ký tự (`buildings_code_format` cho 2–6) → `AB-000123`, dài 9 ≤ 20 ký tự.
  - `CON-24`: hợp đồng cũ `HD000001` trong seed vẫn đọc/in/tìm được (không validate format).
  - `CON-22`: trang in hiện `contract.code` mới lấy từ DB, không tự ghép lại.
  - `SCOPE-02`: manager tòa khác vẫn 403/404 như trước.
  - `CON` + quyết định 8: `GET /contracts?q=CG01-000123` trả đúng 1 hợp đồng; `q=CG01` trả các hợp đồng tòa
    đó; `%`/`_` trong `q` vẫn được escape.

### CP-3 · MB-5 mã tòa cạnh hóa đơn (BIL-23) – chỉ frontend

- Task: `FE-MB-01` danh sách + chi tiết hóa đơn staff · `FE-MB-02` danh sách + chi tiết hóa đơn tenant
- Files: `pages/staff/InvoicesPage.tsx`, `pages/staff/InvoiceDetailPage.tsx`,
  `pages/tenant/TenantInvoicesPage.tsx`, `pages/tenant/TenantInvoiceDetailPage.tsx`.
  **Không sửa backend**: `invoice-queries.service.ts` `SUMMARY` đã trả `contract.building { id, code, name }`
  cho cả staff và tenant (`listMine`/`getMine` chỉ bỏ `tenant`).
- **Done when**: `cd Source/frontend && npm run lint && npm run test:components` xanh (chạy build riêng,
  không song song – LESSONS).
- Kịch bản test:
  - `BIL-23`: danh sách hóa đơn staff hiện `CG01 · P203`, **mã tòa trước mã phòng** (quyết định 10).
  - `BIL-23`: trang chi tiết hóa đơn tenant hiện mã tòa, và chuỗi copy nội dung chuyển khoản đúng `TT123`,
    **không** chứa `CG01` – ranh giới quan trọng của MB-5.
  - `BIL-10`: ảnh VietQR vẫn dùng `addInfo=TT{id}`.
  - `UI-02`: hóa đơn của hai tòa khác nhau trong cùng danh sách hiện đúng mã tòa của mình (fixture 2 tòa).
  - `LOC-01`: trang tenant tiếng Anh vẫn hiện mã tòa (mã là dữ liệu, không dịch).

### CP-4 · MB-2 tạo nhiều phòng, chỉ Boss (ROOM-12)

- Task: `BE-MB-04` ghi giá phòng mới theo lô trong transaction · `BE-MB-05` `BulkCreateRoomsDto` + `BULK_ROWS_MAX` ·
  `BE-MB-06` `RoomsService.createMany` + route (Boss only) · `FE-MB-03` `applyFirstRoom` +
  schema · `FE-MB-04` `BulkRoomsDialog` + nút trên `/ql/phong` (chỉ Boss)
- Files: `pricing/new-room-prices.ts`, `rooms/dto/rooms.dto.ts`, `rooms.service.ts`, `rooms.controller.ts`,
  `features/rooms/api.ts`, `features/rooms/schemas.ts`, `features/rooms/BulkRoomsDialog.tsx`,
  `pages/staff/RoomsPage.tsx`, + `rooms.bulk.spec.ts`, `tests/.../bulk-rooms.test.mjs`.
- Ràng buộc: 1 `prisma.$transaction`; lock `buildings` `FOR UPDATE` **một lần** trước khi tạo (như `create()`
  hiện tại, bài học BE-P2-17); kiểm trùng mã trong payload **và** với mã đã có trong tòa (kể cả phòng đã khóa,
  ROOM-06) bằng 1 query trước khi tạo, để trả hết lỗi một lượt; helper giá phòng mới ghi đủ đề xuất và duyệt
  (Boss → APPROVED ngay, PRC-04) theo lô để tránh vượt timeout DB xa.
- **Done when**: `npm run test -- rooms` và `npm run test -- pricing` xanh; `npm run lint` xanh ở cả hai app;
  kiểm tay: Boss nhập phòng 101 có giá, bấm "Thêm phòng" 3 lần → 3 dòng trống, gõ mã 102, 103, 104, bấm
  "Áp dụng giống phòng đầu" → cùng thông số và giá, mã giữ nguyên; lưu → 4 phòng
  có giá đã duyệt ở `/ql/phong`; nút "Tạo nhiều phòng" **không** hiện với manager.
- Kịch bản test:
  - `ROOM-12` happy path: Boss gửi 6 dòng hợp lệ → 6 phòng, HTTP 201, phòng không gửi giá có `price = null`.
  - `ROOM-12` + `PRC-04`: Boss gửi 3 dòng có `price`, `effectiveFrom` = hôm nay → 3 `room_prices` `APPROVED`,
    `rooms.price` bằng giá gửi lên, audit có `price.propose` + `price.approve` cho từng dòng.
  - `ROOM-12` quyền (quyết định 1): MANAGER gọi `POST /rooms/bulk` → 403 `FORBIDDEN`, không tạo gì, kể cả
    với tòa trong scope của mình; `POST /rooms` một phòng của manager vẫn 201 (ROOM-01 không đổi).
  - `ROOM-06`: dòng 3 có mã trùng một phòng **đã khóa** trong tòa → 400 `VALIDATION_FAILED`,
    `fields['rows[2].code'] = "Mã phòng đã có trong tòa (kể cả phòng đã khóa)"`, **không** phòng nào được tạo.
  - `ROOM-12` (quyết định 3): hai dòng trong payload trùng mã nhau **và** một dòng thiếu `areaM2` → 400 với
    lỗi của **cả ba** dòng trong `fields`, không tạo gì.
  - `ROOM-01`: `floor` lớn hơn `Int` của Postgres → 400 (không 500, bài học BE-P2-17); `areaM2 = 0` → 400;
    `areaM2` 2 chữ số thập phân → 400.
  - Biên: `rows = []` → 400; `rows` = 60 → 201; 61 dòng → 400 (A-55).
  - Biên ngày (`Asia/Ho_Chi_Minh`): `effectiveFrom` = hôm qua theo giờ Hà Nội → 400 "Ngày hiệu lực không được
    trước hôm nay"; `effectiveFrom` = ngày cuối tháng → nhận.
  - `SCOPE-02`/`ROOM-06`: Boss gửi tòa không tồn tại → 404; tòa đã khóa → 409 `CONFLICT_STATE`.
  - Xung đột: 2 request bulk song song cùng mã phòng → đúng 1 thành công, cái kia 400/409, tổng số phòng
    tăng đúng một lô (chạy song song thật, bài học BE-LOGIN-12).
  - FE `ROOM-12` (quyết định 16, lượt 3): nhập dòng 1 `101`, 25 m², 2 người, giá 2.500.000 → bấm "Thêm phòng"
    2 lần → 2 dòng mới **hoàn toàn trống** (kể cả mã); gõ mã `102`, `103`, bấm "Áp dụng giống phòng đầu" →
    3 dòng cùng diện tích/số người/giá, mã vẫn `101, 102, 103`; sửa diện tích dòng 2 rồi áp dụng lại → về
    25 m², **mã phòng không bị ghi đè**.
  - FE `UI-05` (quyết định 3): `fields['rows[2].code']` tô đỏ đúng dòng 3 và hiện thông báo của API.
  - FE: xóa dòng 1 rồi bấm "Áp dụng giống phòng đầu" → lấy theo dòng đầu **hiện tại**, không lỗi.

### CP-5 · MB-3 wizard tạo tòa + thiết lập tường minh (BLD-10, BLD-11, RATE-07)

- Task: `BE-MB-07` tạo/duyệt đơn giá mới theo lô · `BE-MB-08` `createBuildingSetup` + 3 field tùy
  chọn của `CreateBuildingDto` + bọc `buildings.service.create()` trong `$transaction` ·
  `FE-MB-05` `BuildingWizard` + bước 1 (select "Áp dụng từ tòa", điền sẵn tiện ích/water_mode/due_days) ·
  `FE-MB-07` bước 2 (`BuildingSetupStep`: bảng dịch vụ + giá sửa được, ô tích điện/nước) ·
  `FE-MB-08` bước 3 (dùng lại `BulkRoomsDialog` của CP-4, "Để sau", trạng thái "đã tạo tòa")
- Files: `buildings/building-setup.ts` (+ `.spec.ts`), `buildings/dto/buildings.dto.ts`,
  `buildings.service.ts`, `features/buildings/api.ts`, `BuildingWizard.tsx`,
  `BuildingForm.tsx`, `BuildingSetupStep.tsx`, `pages/staff/BuildingsPage.tsx`.
- Ràng buộc: toàn bộ thiết lập nằm **trong cùng transaction** với `building.create`; không lock tòa nguồn
  (BE không đọc tòa nguồn nữa – quyết định 13); dịch vụ và đơn giá mới tạo theo lô, dùng **đúng**
  thông báo lỗi trùng tên và validator bậc giá hiện có, lưu đủ audit PRC-04; `effectiveFrom` do BE đặt bằng
  `todayHanoi()`, không nhận từ client. Tòa mới không có giá cũ để áp dụng PRC-08.
  Phần ghi đè cấu hình (`settingOverrides`) chỉ bật ở **CP-6** vì bảng `building_settings` mới có từ đó –
  trước CP-6, DTO bỏ qua field này (hoặc trả 400 nếu được gửi).
- **Done when**: `npm run test -- buildings` và `npm run test -- pricing` xanh; `npm run lint`/`test:components`
  xanh; kiểm tay: Boss chạy wizard với "Áp dụng từ tòa" = CG01 → bước 2 hiện đúng dịch vụ và giá của CG01,
  sửa một giá rồi "Tạo tòa" → tòa mới dùng **giá đã sửa**; `GET /public/buildings/:id` hiện phòng (BLD-05)
  sau khi bước 3 tạo phòng có giá.
- Kịch bản test:
  - `BLD-10` happy path: `POST /buildings` với 3 dịch vụ + 1 ELECTRIC + 1 WATER → 3 dịch vụ mới,
    5 `rate_plans` `APPROVED` hiệu lực hôm nay, tòa + tất cả nằm trong một transaction.
  - `BLD-10` (quyết định 13): BE **không** đọc tòa nào khác; gửi `fromBuildingId` → bị `forbidNonWhitelisted`
    chặn 400 (field không tồn tại), chứng minh không còn copy ở server.
  - `BLD-10` (quyết định 13): giá dịch vụ gửi lên **khác** giá của tòa nguồn → tòa mới dùng đúng giá gửi lên.
  - `RATE-07` + `PRC-04` (quyết định 6): mọi bảng giá có `effective_from` = hôm nay (giờ Hà Nội),
    `status = APPROVED`, `reviewed_by_id = proposed_by_id`, audit `price.propose` + `price.approve` từng bảng.
  - `RATE-05`: client gửi `effectiveFrom` quá khứ → field bị từ chối/ bỏ qua, BE vẫn dùng hôm nay.
  - `RATE-02`: ELECTRIC 3 bậc với `up_to` không tăng dần → 400 `VALIDATION_FAILED` trên `utilityRates[0].tiers`;
    WATER hoặc SERVICE gửi 2 bậc → 400; bậc cuối `up_to` khác `null` → 400.
  - `SVC-01`: hai dịch vụ cùng tên trong payload → 400 `fields['services[1].name']`, không tạo gì.
  - `BLD-10` không gửi phần thiết lập → `POST /buildings` hành vi y như hôm nay (hồi quy), `setup` vắng mặt.
  - Quyền: MANAGER gọi `POST /buildings` → 403 (không đổi, BLD-01).
  - Transaction: giả lập lỗi ở bảng giá thứ 2 → **không** tòa, dịch vụ, bảng giá nào được tạo (all-or-nothing);
    `buildings_code_format`/unique mã tòa vẫn báo lỗi thân thiện như trước.
  - FE `BLD-11` (quyết định 15): chọn "Áp dụng từ tòa" ở bước 1 → tiện ích của tòa nguồn được tích,
    `water_mode` và `due_days` được điền; Mã tòa/Tên/Địa chỉ/Quận/Phường/Quản lý/Mô tả/Số tầng/Số phòng dự
    kiến/Ghi chú vẫn trống; bỏ tích một tiện ích rồi gửi → payload **không** có tiện ích đó.
  - FE `BLD-11` + `A-57`: bước 2 hiện dịch vụ đang hoạt động của tòa nguồn với **giá đang áp dụng hôm nay**
    (fixture: 1 bảng giá cũ + 1 bảng giá tương lai + 1 đang áp dụng → hiện cái đang áp dụng);
    dịch vụ chưa có giá hiện ô giá trống + "chưa có giá"; dịch vụ đã khóa không xuất hiện.
  - FE `BLD-11` (quyết định 13): sửa tên và giá một dòng, xóa một dòng, thêm một dòng mới → `POST /buildings`
    gửi đúng danh sách cuối cùng (assert body), không gửi dòng đã xóa.
  - FE `BLD-11` (quyết định 5): bỏ tích "Áp dụng cả giá điện, nước" → payload không có `utilityRates`;
    tích lại → có đủ ELECTRIC + WATER.
  - FE `BLD-11` (quyết định 14): `water_mode` của tòa mới khác tòa nguồn → giá nước vẫn được điền sẵn y nguyên
    và **không** có cảnh báo nào trên màn hình (assert không có text cảnh báo).
  - FE `BLD-11` + `A-61`: sau bước 2 thành công, tiêu đề hiện "Đã tạo tòa {mã}", nút quay lại bước 1–2 bị vô
    hiệu, bấm gửi lại ở bước 3 **không** gọi `POST /buildings` lần nữa (assert số lần gọi), đóng wizard thì
    danh sách tòa đã có tòa mới.
  - FE `A-63`: bấm "Để sau" ở bước 3 → không gọi `POST /rooms/bulk`, wizard đóng, tòa mới không có phòng.

### CP-6 · MB-1 phần cấu hình theo tòa (BLD-09) – chưa chạm webhook

- Task: `BE-MB-09` schema + migration (**hỏi chủ trước khi apply**) + scenario cho `check-constraints.mjs` ·
  `BE-MB-10` `getSetting` + `OVERRIDABLE_KEYS` · `BE-MB-11` API `GET/PATCH/DELETE /buildings/:id/settings` + audit ·
  `BE-MB-12` chuyển 7 chỗ đọc setting sang `getSetting` (VietQR ×5, mẫu in, liên hệ) ·
  `BE-MB-14` bật `settingOverrides` trong `POST /buildings` / `createSetup` (validate như `PATCH /settings`,
  A-54; **không** còn là "server copy từ tòa nguồn" – phần copy đã bỏ theo quyết định 13) ·
  `FE-MB-06` `BuildingSettingsPanel` trên `/ql/toa-nha/:id` + nhãn ở `/ql/cai-dat` ·
  `FE-MB-09` bước 2 của wizard điền sẵn ghi đè của tòa nguồn qua `GET /buildings/:id/settings` (A-64)
- Files: như bảng 2.1 (trừ `bank.service.ts`), cộng `building-setup.service.ts`, `BuildingSetupStep.tsx`.
- Lưu ý thứ tự: bảng `building_settings` chỉ tồn tại từ CP-6, nên cả phần ghi đè của wizard (BE và FE) nằm ở
  CP-6, không ở CP-5.
- **Done when**: `node prisma/check-constraints.mjs . prisma` xanh toàn bộ (báo đúng số scenario mà checker in
  ra, không copy con số cũ); `npm run test` backend xanh; kiểm tay: đặt ghi đè `bank_account` cho CG01 →
  hóa đơn UNPAID của CG01 hiện QR tài khoản mới, hóa đơn của HM01 vẫn QR tài khoản chung.
- Kịch bản test:
  - `BLD-09` happy path: tòa có ghi đè → `getSetting` trả giá trị của tòa; tòa không có → setting chung;
    không có cả hai → `undefined`, consumer xử lý như hôm nay (VietQR = null, BIL-10).
  - `BIL-10`: hóa đơn `UNPAID` của tòa có ghi đè → `vietqr.accountNo` và `qrImageUrl` theo tài khoản của tòa;
    `content` vẫn `TT{id}`.
  - `BIL-10`: hóa đơn `DEPOSIT` (contracts.service 270/494), hóa đơn kỳ (`issue-monthly`), hóa đơn quyết toán
    (`settlement.service`) – cả 4 đường lấy tài khoản của tòa hợp đồng.
  - `CON-22`: hợp đồng ở tòa có ghi đè in theo mẫu của tòa; tòa chọn "Theo form chung" in theo mẫu chung;
    mẫu chung vắng → mẫu mặc định có sẵn `isDraft: false` (Q-15 đã chốt); ghi đè là văn bản thuần →
    `isDraft: true` + dòng `BẢN NHÁP – chưa dùng để ký`.
  - `BLD-04`: thứ tự manager đang hoạt động → ghi đè của tòa → `settings.default_contact`; không bao giờ lộ
    số điện thoại đăng nhập của manager; `PUB-04` không có field nội bộ mới.
  - Quyền: MANAGER `PATCH /buildings/:id/settings` → 403 `FORBIDDEN`; Boss với tòa không tồn tại → 404;
    `key = "email_templates"` hoặc `"webhook"` → 400 `VALIDATION_FAILED` (A-54); `bank_account` thiếu
    `bankBin` hoặc `bankBin` không phải 6 chữ số → 400 với đúng field như `/settings`.
  - `AUD-01`: PATCH ghi `audit_logs` entity `setting`, `entity_id = buildingId`, before → after có `key`;
    DELETE (quyết định 9) cũng ghi audit; đọc không ghi audit.
  - Biên (quyết định 9): ghi đè rồi DELETE → đọc lại ra setting chung, `source = 'GLOBAL'`; DELETE khi không
    có ghi đè → vẫn 200, không lỗi.
  - DB: scenario mới – PK ghép chặn 2 dòng cùng `(building_id, key)`; FK chặn `building_id` không tồn tại.
  - `BLD-10` + `BE-MB-14`: `POST /buildings` với `settingOverrides` = 2 khóa hợp lệ → đúng 2 dòng
    `building_settings`, `setup.overrides` liệt kê 2 khóa đó, khóa thứ ba đọc ra setting chung;
    `settingOverrides` chứa khóa lạ hoặc giá trị sai dạng → 400, **không** tạo tòa (cùng transaction).
  - FE `A-64` (`FE-MB-09`): tòa nguồn có ghi đè `bank_account` + `contract_template`, `default_contact` dùng
    chung → bước 2 điền sẵn 2 thẻ, thẻ thứ ba hiện "Dùng form chung"; bấm "Dùng form chung" ở một thẻ →
    payload không gửi khóa đó; sửa `accountNo` rồi gửi → payload mang giá trị đã sửa (quyết định 13).

### CP-7 · MB-1 webhook ngân hàng (BANK-09) – ⚠ tiền, bắt buộc chạy **reviewer** trước khi dừng

- Task: `BE-MB-13` BANK-09 trong `bank.service.ts` + note cho giao dịch lệch tài khoản
- Files: `bank/bank.service.ts`, `bank/bank.service.spec.ts` (hoặc `sepay-webhook.spec.ts`); không sửa
  `match-invoice.ts` (giữ nguyên logic số tiền/trạng thái).
- **Done when**: `npm run test -- bank` xanh; `npm run test` backend đầy đủ xanh; reviewer (Sonnet 5) đã chạy
  trên diff chưa commit và báo cáo đầy đủ nằm trong checkpoint report.
- Kịch bản test (giá trị mong đợi lấy từ `17-bank.md`):
  - `BANK-03` happy path (hồi quy): hóa đơn của tòa **không** ghi đè, tiền vào tài khoản chung, nội dung
    `TT1523 P203`, đúng `total` → `MATCHED`, 1 `payments`, hóa đơn `PAID`, tenant được thông báo.
  - `BANK-09`: hóa đơn của tòa có ghi đè, tiền vào **tài khoản của tòa**, đúng số tiền → `MATCHED`.
  - `BANK-09` (quyết định 4): hóa đơn của tòa có ghi đè, tiền vào **tài khoản chung** → `UNMATCHED`, note nêu
    cả hai số tài khoản và mã tòa, hóa đơn vẫn `UNPAID`, không có `payments`.
  - `BANK-09`: hóa đơn của tòa **không** ghi đè, tiền vào tài khoản ghi đè của tòa khác → `UNMATCHED` + note.
  - `BANK-04`: nội dung không có mã `TT` → `UNMATCHED`; tài khoản không thuộc tài khoản nào đã cấu hình →
    note thêm "không thuộc tài khoản nhận nào".
  - `BANK-04`: mã `TT` của hóa đơn không tồn tại / đã `PAID` / `CANCELLED` / lệch 1 đ → `UNMATCHED` với đúng
    lý do cũ (thứ tự kiểm: tài khoản trước, rồi `matchOutcome`).
  - `BANK-02`: cùng webhook gửi 2 lần → 1 `bank_transactions`, 1 `payments` (kể cả ca lệch tài khoản).
  - `BANK-01`: sai chữ ký → 401, không lưu gì; `BANK-07a`: thiếu/sai `settings.bank_account` chung → 503
    `WEBHOOK_NOT_CONFIGURED`, không lưu gì, dù tòa đã có ghi đè.
  - `BANK-05`: Boss gán giao dịch `UNMATCHED` lệch tài khoản vào hóa đơn `UNPAID` cùng số tiền → `ASSIGNED`,
    `payments.source = ASSIGNED`, `recorded_by_id` = Boss (không đổi hành vi).
  - Đổi tài khoản giữa đường: tạo hóa đơn → đọc QR (tài khoản A) → Boss đổi ghi đè sang B → webhook về với
    tài khoản A → `UNMATCHED` + note, rồi BANK-05 gán tay được.
  - Song song: 2 webhook cho cùng hóa đơn (một đúng tài khoản, một sai) → đúng 1 `payments`, cái sai
    `UNMATCHED` (chạy song song thật, bài học BE-LOGIN-12).
  - `AUD-03`: payment do webhook ghi `actor_id = null`.

### CP-8 · MB-6 vị trí và ảnh tòa (BLD-12, PUB-08, UI-41, UI-21) – sau CP-5 (bước 1 wizard đã có)

- Task: `BE-MB-15` cột + CHECK + migration (hỏi chủ) + scenario DB check · `BE-MB-16` DTO tọa độ (bắt buộc khi tạo, A-73) + `photo` + mục đích `BUILDING_IMAGE` ở `FILE-01`/`FILE-02` ·
  `BE-MB-17` `GET /public/buildings` (PUB-08) · `BE-MB-18` script điền 5 tòa cũ (hỏi chủ trước khi chạy) ·
  `FE-MB-10` `BuildingLocationPicker` + nút upload ảnh tòa (cài `leaflet` – hỏi chủ) · `FE-MB-11` `usePublicBuildings` thay file cố định ·
  `FE-MB-12` bản đồ nhúng + chỉ đường từ tọa độ · `FE-MB-13` 3D: tòa chưa có mô hình.
- **Done when**: DB check xanh (báo đúng số scenario checker in ra); `npm run test` + lint ở cả hai app xanh; kiểm tay:
  Boss tạo tòa TEST01 với vị trí kéo ghim + ảnh → không sửa code, TEST01 hiện ở footer, `/lien-he`, bản đồ khu vực
  (ghim đúng chỗ đã chọn), tìm phòng gần, form hẹn xem; ở mục 3D hiện ảnh + "Tòa này hiện chưa có mô hình 3D".
- Kịch bản test:
  - Quyết định 25 + `A-73`: `POST /buildings` không có tọa độ → 400 `VALIDATION_FAILED`; `PATCH /buildings/:id` không gửi tọa độ trên tòa cũ chưa có vị trí → 200, tọa độ vẫn null.
  - Quyết định 24 (`BE-MB-18`): chạy script trên DB thử → 5 tòa cũ có tọa độ khớp `!3d` (vĩ độ) / `!2d` (kinh độ) của link `pb=` trong code và có ảnh; chạy lần hai không đổi gì (idempotent); script **không** chạy khi chủ chưa đồng ý.
  - `BLD-12`: Boss gửi lat/lng hợp lệ → lưu đúng 6 chữ số thập phân; chỉ gửi `latitude` → 400; `latitude = 91` → 400; manager sửa tọa độ → 403 (A-66).
  - `FILE-01` + `A-71`: Boss ký `BUILDING_IMAGE` không cần id → `folder = buildings/`, `allowed_formats = jpg,png,webp`; MANAGER → 403; không có `CLOUDINARY_URL` → 503 `UPLOAD_NOT_CONFIGURED`.
  - `FILE-02` + `A-71`: `photo` có `assetId` không khớp Cloudinary (hoặc khác thư mục `buildings/`) → 400 `VALIDATION_FAILED`; `photo: null` ở PATCH xóa ảnh và gọi xóa theo `assetId` cũ; thiếu `photo` giữ nguyên; `photo_asset_id` trùng ở tòa khác → bị từ chối.
  - Quyết định 23 + `A-72`: tắt "Hoạt động" của tòa → tòa biến khỏi `GET /public/buildings` và mọi danh sách công khai; bật lại → hiện lại; tòa còn hợp đồng HOLD/ACTIVE vẫn không khóa được (BLD-06); phòng thiếu giá/điều kiện (ROOM-05) không đặt được lịch từ trang công khai.
  - FE nút upload: chọn file > 5 MB bị từ chối trước khi gọi Cloudinary; upload xong hiện ảnh xem trước; `POST /buildings` gửi đúng `photo`; chọn lại ảnh không gửi lần hai (assert số lần gọi).
  - DB: `buildings_coords_pair` chặn 1 cột null 1 cột có; `buildings_coords_range` chặn ngoài khoảng.
  - `PUB-08`: trả tòa đang hoạt động, không trả tòa đã khóa; không có `managerId`, `internalNote`, số điện thoại đăng nhập (PUB-04); header cache PUB-05.
  - `UI-41`: khung bản đồ `src` chứa `q={lat},{lng}`; nút chỉ đường chứa `destination={lat},{lng}`; tòa không tọa độ không có ở bản đồ khu vực nhưng vẫn ở footer (A-69).
  - `UI-41`: tìm phòng gần dùng tọa độ từ API; 5 tòa cũ cho cùng thứ tự khoảng cách như trước khi đổi (hồi quy).
  - `UI-21`: chọn tòa không có mô hình → không tải GLB, hiện ảnh + thông báo vi/en, không có nút tầng/góc nhìn, danh sách phòng xanh/đỏ vẫn mở xem trước được.
  - FE picker: không tìm thấy địa chỉ → ghim ở trung tâm Hà Nội + thông báo; kéo ghim rồi xác nhận → form có tọa độ mới; không gọi Nominatim khi gõ phím (assert số lần gọi).
  - `ServiceInquiryDialog`: mã tòa mới từ API được nhận; mã không tồn tại bị từ chối.

## 5. Thứ tự và lưu ý khi thi công

Thứ tự: **CP-1 → CP-2 (MB-4) → CP-3 (MB-5) → CP-4 (MB-2) → CP-5 (MB-3 + wizard) → CP-6 + CP-7 (MB-1) → CP-8 (MB-6)**.
CP-8 phải sau CP-5 vì bộ chọn vị trí gắn vào bước 1 của wizard; CP-8 độc lập với CP-6/CP-7.
CP-4 phải xong trước CP-5 vì bước 3 của wizard dùng lại `POST /rooms/bulk` và `BulkRoomsDialog`.
Phần ghi đè cấu hình của wizard nằm ở CP-6 (`BE-MB-14`, `FE-MB-09`) vì bảng `building_settings` mới có từ đó.

- Trước CP-1: `git status` phải sạch (CLAUDE.md quy tắc 1). CP-6 và CP-8 có migration → **hỏi chủ trước khi apply**. CP-8 còn 3 việc phải hỏi riêng: cài `leaflet` +
  `@types/leaflet` (dependency mới), chạy script điền dữ liệu 5 tòa cũ vào DB, xóa file `building-locations.ts`.
- Plan này **không** thêm module vào `AppModule` (route mới nằm trong `settings`, `rooms`, `buildings` đã có)
  và **không** thêm error code mới (chỉ dùng `VALIDATION_FAILED`, `FORBIDDEN`, `OUT_OF_SCOPE`,
  `CONFLICT_STATE`, `NOT_FOUND`), nên không làm đỏ test đếm trong `prisma.service.spec.ts` /
  `app.setup.spec.ts`; vẫn kiểm lại sau khi code.
- Không thêm route FE mới (wizard và dialog nằm trong trang đã có) → `auth-guards.test.mjs` và
  `p2/cp1-routes.test.mjs` không phải sửa; nếu phải sửa thì route mới đặt ở **cuối** mảng (bài học FE-EX-03).
- Dùng `npx tsc --noEmit -p tsconfig.build.json` thay cho `npm run build` ở backend (nó xóa `dist` của chủ).
- Mỗi checkpoint báo cáo: file đã sửa, output thật của lệnh kiểm, cách kiểm tay, `[ASSUMPTION]` đã dùng, và
  câu lệnh commit đề xuất kèm task ID + spec ID. Không tự `git commit`.
