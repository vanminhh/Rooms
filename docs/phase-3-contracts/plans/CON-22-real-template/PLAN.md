# PLAN — CON-22: mẫu hợp đồng thật (đóng Q-15)

Phase 3 · Contracts · nhiệm vụ: CON-22, Q-15, D-36, cùng dòng `contract_template` của 20-reports-audit-settings.md.

## 1. Mục tiêu và phạm vi

**Trong phạm vi**

- Thay nội dung mẫu hợp đồng mặc định bằng biểu mẫu thật "HỢP ĐỒNG THUÊ NHÀ" của chủ (quốc hiệu, tiêu đề, căn cứ, Bên A / Bên B, Điều 1..10, khối ký hai cột), viết lại Điều 1, 5.2 và 6 cho mô hình phòng trọ trả sau theo tháng dương lịch (D-40, D-41).
- Thêm 5 placeholder: `room.areaM2`, `contract.signedDate`, `contract.rentInWords`, `contract.depositInWords`, `landlord.fullName`.
- Helper backend `moneyInWords` (số tiền → chữ Việt) + unit test.
- Một cú pháp markup theo dòng rất nhỏ trong template text, FE render thành React element (không HTML injection).
- Cho Boss đánh dấu mẫu là **bản chính thức** (`isDraft: false`) trong Cài đặt → nhãn "BẢN NHÁP" biến mất. Hôm nay `settingValue` **chặn** `isDraft: false` (`admin-settings.controller.ts` dòng 67: `data.isDraft !== true` → 400), phải mở.
- Cập nhật spec: CON-22, Q-15 đóng, dòng `contract_template`, danh sách placeholder, ghi chú markup trong 30-frontend.md.

**Ngoài phạm vi (không làm)**

- Không thêm thư viện PDF/docx, không thêm dependency, không đổi schema (D-36 giữ nguyên: in từ trình duyệt).
- Không sửa `Source/frontend/src/shared/i18n/en.ts`, `vi.ts`, `tests/ex/ex3-i18n.test.mjs` (việc chưa commit của người khác). Chuỗi Vietnamese mới trong SettingsPage dùng `useStaffText()` như code xung quanh; trang in không cần khóa i18n mới (banner nháp đã có `contracts.printDraft`).
- Không in CCCD của Bên A hay Bên B (giữ quy tắc riêng tư; `tenant.idNumberLast4` vẫn là placeholder hợp lệ nhưng mẫu thật **không dùng**).
- Không thêm bảng giá điện/nước vào trang in (Điều 5.2 chỉ dẫn chiếu bảng giá niêm yết của tòa nhà).
- Không đổi hợp đồng API `GET /contracts/:id/print` (vẫn `{ content, isDraft }`).

## 2. Kiến trúc

```
                    ┌─────────────────────────────────────────────┐
settings row        │ settings.contract_template                  │
(Boss sửa)          │   { content: string, isDraft: boolean }      │
                    └───────────────┬─────────────────────────────┘
                                    │ (vắng mặt → DEFAULT_CONTRACT_TEMPLATE)
  contracts tbl ─┐                  v
  rooms.area_m2  ├──> ContractDocumentsService.print()  ──> renderContractPrint(setting, values)
  buildings      │      - PRINT_SELECT (+ areaM2, signedAt)        (1 lượt thay thế, key lạ → 500)
  occupants(sgn) │      - user BOSS → landlord.fullName
  users(BOSS)  ──┘      - moneyInWords(rent/deposit)
                                    │  { content, isDraft }
                                    v
            GET /contracts/:id/print · GET /me/contracts/:id/print
                                    │
                                    v
                    ContractPrintView.tsx  ──> tách dòng, marker đầu dòng
                      "= " căn giữa + đậm · "~ " căn giữa · "* " đậm · "| " hai cột
                      dòng khác → text thuần  (chỉ tạo text node, không dangerouslySetInnerHTML)
```

### Tệp thêm/sửa

| Tệp | Việc |
|---|---|
| `Source/backend/src/modules/contracts/contract-print.ts` | Đổi `DRAFT_CONTRACT_TEMPLATE` → nội dung biểu mẫu thật (xem Phụ lục A), **bỏ** tiền tố nhãn nháp trong hằng số (hàm render đã tự thêm khi `isDraft`), thêm 5 key vào `CONTRACT_PRINT_KEYS`. Logic render **không đổi** |
| `Source/backend/src/modules/contracts/money-words.ts` (mới) | `export function moneyInWords(amount: number): string` — số nguyên đồng → "Hai triệu năm trăm nghìn đồng"; `RangeError` nếu không phải số nguyên ≥ 0 |
| `Source/backend/src/modules/contracts/money-words.spec.ts` (mới) | Unit test theo CON-22 (bảng ở §4) |
| `Source/backend/src/modules/contracts/contract-documents.service.ts` | `PRINT_SELECT` thêm `room: { code, areaM2 }` và `signedAt`; truy vấn `tx.user.findFirst({ where: { role: 'BOSS', isActive: true }, orderBy: { id: 'asc' }, select: { fullName: true } })`; thêm 5 giá trị |
| `Source/backend/src/modules/settings/admin-settings.controller.ts` | `case 'contract_template'`: `typeof data.isDraft !== 'boolean'` → 400 (thay vì chỉ cho `true`) |
| `Source/backend/src/modules/contracts/contract-print.spec.ts` | Thêm case mẫu thật + marker (xem §4) |
| `Source/backend/src/modules/contracts/contracts.documents.http.spec.ts` | Fake state: `room.areaM2`, `contract.signedAt`, user BOSS; assert giá trị mới và vẫn không lộ dữ liệu riêng tư |
| `Source/backend/src/modules/settings/operations.http.spec.ts` | `['contract_template', { content: 'x', isDraft: false }]` chuyển từ danh sách 400 sang case 200 |
| `Source/backend/prisma/seed.ts` + `seed.spec.ts` | Bỏ `contract_template` khỏi map `settings` (xem ASSUMPTION A-1) |
| `Source/frontend/src/features/contracts/ContractPrintView.tsx` | Thay `<pre>` bằng parser dòng → `<div>`/`<span>` |
| `Source/frontend/src/features/contracts/contracts.css` | Lớp `.contracts-print-body`, `-center`, `-bold`, `-cols` + giữ `@media print` |
| `Source/frontend/src/pages/staff/SettingsPage.tsx` | Checkbox "Đánh dấu là bản chính thức…" → `{ content, isDraft: !official }`; 1 dòng hướng dẫn marker |
| `Source/frontend/tests/p3/fe05-07-detail-print.test.mjs` | Cập nhật test `<pre>` → marker/cột; thêm case không injection |
| `Source/frontend/tests/p5/admin.test.mjs` | Thêm case lưu `isDraft: false` |
| `docs/spec/14-contracts.md` (CON-22), `docs/spec/20-reports-audit-settings.md` (dòng setting + đoạn placeholder), `docs/spec/00-overview.md` (Q-15 đóng), `docs/spec/30-frontend.md` (trang in render marker) | Spec |

### Hợp đồng kỹ thuật (chỉ kiểu, không thân hàm)

```ts
// contract-print.ts — danh sách khóa sau khi thêm (22 khóa)
export const CONTRACT_PRINT_KEYS = [
  'contract.code', 'contract.startDate', 'contract.endDate', 'contract.termMonths',
  'contract.rent', 'contract.deposit', 'contract.terms',
  'contract.signedDate', 'contract.rentInWords', 'contract.depositInWords',
  'building.name', 'building.code', 'building.address', 'building.ward', 'building.district',
  'room.code', 'room.areaM2', 'landlord.fullName',
  'tenant.fullName', 'tenant.phone', 'tenant.dateOfBirth', 'tenant.idNumberLast4',
] as const;

// money-words.ts
export function moneyInWords(amount: number): string; // 0..2_147_483_647 (int4), chữ hoa đầu câu, kết "đồng"
```

Giá trị mới trong `print()`:

| Khóa | Nguồn | Khi thiếu |
|---|---|---|
| `room.areaM2` | `rooms.area_m2` (Decimal(5,1)) → `Number(...)` qua `Intl.NumberFormat('vi-VN')` → `25,5` | luôn có (NOT NULL) |
| `contract.signedDate` | `formatDateVn(todayHanoi(signedAt))` — `signed_at` là timestamptz, đổi sang Asia/Ho_Chi_Minh trước khi lấy ngày | `..../..../........` |
| `contract.rentInWords` | `moneyInWords(contract.rent)` | — |
| `contract.depositInWords` | `moneyInWords(contract.deposit)` | `0` → "Không đồng" |
| `landlord.fullName` | `users` role `BOSS`, `is_active`, `id` nhỏ nhất | `................................` (dòng kẻ để điền tay) |

Không thêm route, không thêm DTO, không đổi response shape. Không ghi `audit_logs` mới (in vẫn không audit như hiện tại).

### Cú pháp markup (tối giản, theo dòng)

| Marker (2 ký tự đầu dòng) | Nghĩa | Dùng cho |
|---|---|---|
| `= ` | căn giữa + in đậm | quốc hiệu, tiêu đề "HỢP ĐỒNG THUÊ NHÀ" |
| `~ ` | căn giữa | "Hà Nội, ngày …", "Số: …" |
| `* ` | in đậm, canh trái | "Điều 1. …", "BÊN CHO THUÊ (BÊN A)" |
| `| ` | hàng hai cột, tách bằng `|`, mỗi ô căn giữa | khối ký tên |
| khác | đoạn text thuần | thân hợp đồng |

- Dòng rỗng giữ nguyên chiều cao (render ` `).
- Không có escape; nếu Boss cần một dòng bắt đầu bằng `=`/`~`/`*`/`|` theo nghĩa chữ thì thêm một dấu cách ở đầu. Ghi comment `shortcut: không có escape marker, nâng cấp khi có mẫu cần ký tự này ở đầu dòng`.
- Hàng `| ` chỉ lấy tối đa 2 ô (phần thừa nối vào ô 2) để một giá trị chứa `|` không phá bố cục.
- Backend **không** kiểm tra marker: marker là text thuần, một lượt thay thế duy nhất vẫn giữ nguyên (CON-22 an toàn). Rủi ro còn lại: giá trị tự do `{{contract.terms}}` chứa `\n= …` có thể tạo một dòng căn giữa — chỉ ảnh hưởng trình bày, không chạy HTML/JS; ghi vào spec như hạn chế đã biết.

## 3. Câu hỏi bỏ ngỏ

- **Q-A — Căn cứ pháp lý ở đầu hợp đồng.** Bản chủ gửi dẫn Bộ luật Dân sự 91/2015 và **Luật Thương mại 36/2005**; thuê nhà ở để ở thường dẫn Luật Nhà ở thay vì Luật Thương mại.
  (a) giữ nguyên 3 căn cứ đúng như bản chủ gửi (kế hoạch mặc định theo phương án này);
  (b) thay dòng Luật Thương mại bằng "Căn cứ Luật Nhà ở số 27/2023/QH15 ngày 27/11/2023";
  (c) bỏ hẳn dòng Luật Thương mại, chỉ còn Bộ luật Dân sự + thỏa thuận các bên.
  → Chặn **CP-1** (nội dung hằng số template).
- **Q-B — Cách đọc số 0 ở hàng chục.** Chuẩn Bắc Bộ "một trăm **linh** một" hay "một trăm **lẻ** một"?
  (a) "linh" (kế hoạch mặc định, giọng Hà Nội);
  (b) "lẻ".
  → Chặn **CP-1** (giá trị mong đợi của test `moneyInWords`, ví dụ 101.000 đ).

**[ASSUMPTION] đã dùng**

- **A-1 — Seed không ghi mẫu hợp đồng nữa.** `prisma/seed.ts` chạy bằng `node prisma/seed.ts` (Node type stripping, không có bước rewrite đuôi `.js`), nên nó **không thể** import hằng số từ `src/`; muốn seed ghi mẫu "chính thức" thì phải nhân bản ~100 dòng văn bản trong seed. Thay vào đó: bỏ `contract_template` khỏi seed; khi không có row, API dùng mẫu thật có sẵn (`isDraft: true`, vẫn hiện nhãn nháp), và Boss chỉ cần mở **Cài đặt → Mẫu hợp đồng** (ô nội dung đã được điền sẵn đúng mẫu thật qua `readableSetting`), tích "bản chính thức", bấm Lưu. DB dev đã có row nháp cũ thì Boss dán/lưu lại trong Cài đặt, hoặc xóa row đó. Nếu chủ muốn seed ghi sẵn bản chính thức, phương án thay thế là nhân bản văn bản trong `seed.ts` (chủ xác nhận thì đổi).
- **A-2 — Thỏa thuận bổ sung đặt sau Điều 10.** Để giữ đúng cấu trúc Điều 1..10 của bản chủ gửi, `{{contract.terms}}` in thành một khối riêng "THỎA THUẬN BỔ SUNG (nếu có)" ngay trước khối ký, không thành "Điều 11".
- **A-3 — Nhãn nháp hiện hai lần trên bản nháp** (banner của FE + dòng đầu do backend chèn): hành vi này đã có từ trước, kế hoạch không sửa; bản chính thức không bị ảnh hưởng.
- **A-4 — Diện tích in theo dấu phẩy thập phân** (`25,5 m2`) theo LOC/UI-01.

## 4. Checkpoints

### CP-1 · Backend: mẫu thật, placeholder mới, số thành chữ, cho phép bản chính thức

Nhiệm vụ: CON-22, Q-15, D-36, dòng `contract_template` (20-reports-audit-settings.md §Settings).

Tệp: `contract-print.ts`, `money-words.ts` (mới), `money-words.spec.ts` (mới), `contract-documents.service.ts`, `admin-settings.controller.ts`, `contract-print.spec.ts`, `contracts.documents.http.spec.ts`, `operations.http.spec.ts`, `prisma/seed.ts`, `prisma/seed.spec.ts`, `docs/spec/14-contracts.md`, `docs/spec/20-reports-audit-settings.md`, `docs/spec/00-overview.md`.

**Done when**

```bash
cd Source/backend && npm run test && npm run lint
```
→ tất cả xanh, không `.skip`/`.only`; số test tăng đúng số case thêm. Không chạy migration, không đổi schema (`git status` chỉ có các tệp trên).

**Kịch bản test**

| # | Case | Spec ID | Kết quả mong đợi |
|---|---|---|---|
| 1 | `moneyInWords(0)` | CON-22 | `Không đồng` |
| 2 | `moneyInWords(2_500_000)` | CON-22 | `Hai triệu năm trăm nghìn đồng` (ví dụ của chủ) |
| 3 | `moneyInWords(3_119_000)` | CON-22 / BIL-09 | `Ba triệu một trăm mười chín nghìn đồng` |
| 4 | `moneyInWords(15_000)` / `(21_000)` / `(25_000)` | CON-22 | `Mười lăm nghìn đồng` / `Hai mươi mốt nghìn đồng` / `Hai mươi lăm nghìn đồng` (quy tắc lăm/mốt/mươi) |
| 5 | `moneyInWords(101_000)` | CON-22, Q-B | `Một trăm linh một nghìn đồng` (đổi theo trả lời Q-B) |
| 6 | `moneyInWords(5_050_000)` | CON-22 | `Năm triệu không trăm năm mươi nghìn đồng` (nhóm giữa thiếu hàng trăm) |
| 7 | `moneyInWords(1_000_500)` | CON-22 | `Một triệu năm trăm đồng` (nhóm nghìn toàn 0 bị bỏ) |
| 8 | `moneyInWords(1_000_000_000)` | CON-22 | `Một tỷ đồng` |
| 9 | `moneyInWords(2_147_483_647)` (biên int4) | CON-22 | `Hai tỷ một trăm bốn mươi bảy triệu bốn trăm tám mươi ba nghìn sáu trăm bốn mươi bảy đồng` |
| 10 | `moneyInWords(-1)`, `(1.5)`, `(NaN)` | CON-22 | `RangeError`, không trả chuỗi rác |
| 11 | Mẫu mặc định (setting vắng) điền đủ, không còn `{{` | CON-22, Q-15 | `isDraft: true`, content mở đầu bằng `BẢN NHÁP – chưa dùng để ký`, chứa `HỢP ĐỒNG THUÊ NHÀ`, `Điều 10`, tên Bên A, tên Bên B, `2.500.000 đ`, `Hai triệu năm trăm nghìn đồng` |
| 12 | Mọi khóa trong `CONTRACT_PRINT_KEYS` được chấp nhận; `{{room.areaM2}}`, `{{landlord.fullName}}`, `{{contract.signedDate}}`, `{{contract.rentInWords}}`, `{{contract.depositInWords}}` render đúng | CON-22 | giá trị đúng, một lượt thay thế |
| 13 | Khóa lạ `{{landlord.idNumber}}`, `{{room.price}}`, `{{__proto__}}` | CON-22 | `InternalServerErrorException` `INTERNAL_ERROR`, không lộ nội dung template |
| 14 | Giá trị chứa marker/HTML (`= <b>x</b>`, `$&`) | CON-22 | giữ nguyên nguyên văn, không bị hiểu là placeholder |
| 15 | `print()` khi `signed_at` null | CON-22 | `contract.signedDate` = dòng kẻ `..../..../........`, không `null`/`undefined` |
| 16 | `print()` khi `signed_at = 2026-11-30T17:30:00Z` | CON-22, G-02 | `01/12/2026` (Asia/Ho_Chi_Minh), không phải `30/11/2026` |
| 17 | `print()` khi không có user BOSS active | CON-22 | dòng kẻ cho `landlord.fullName`, HTTP 200, không 500 |
| 18 | `print()` với `deposit = 0` | CON-22, D-35 | `0 đ` và `Không đồng` |
| 19 | `print()` của hợp đồng gia hạn (signer lấy từ hợp đồng trước) | CON-22, D-46 | vẫn in tên signer snapshot và `terms` của hợp đồng gia hạn |
| 20 | `PRINT_SELECT` không chứa `tenant`, `signedScanAssetId`, `idNumberEnc`, `idPhoto*`; content không chứa CCCD đầy đủ, hash, URL scan | CON-22, CON-16, SEC | như hiện tại, vẫn pass sau khi thêm field |
| 21 | TENANT gọi `/me/contracts/:id/print` của hợp đồng mình | CON-22, SCOPE-03 | 200 |
| 22 | TENANT gọi hợp đồng của người khác | SCOPE-03 | 404 `NOT_FOUND` |
| 23 | MANAGER gọi hợp đồng tòa ngoài phạm vi | SCOPE-02 | 403 `OUT_OF_SCOPE` |
| 24 | `PATCH /settings { key: 'contract_template', value: { content, isDraft: false } }` bởi BOSS | CON-22, Q-15, settings | 200, lưu `isDraft: false`, audit `settings.change` entity `setting` id 0 có key trong snapshot |
| 25 | `PATCH` cùng payload bởi MANAGER | SCOPE-01 | 403 `FORBIDDEN`, không upsert |
| 26 | `PATCH` với `isDraft: 'false'` (chuỗi), `{ content: '' , isDraft: false }`, `{ content, isDraft: false, extra: 1 }`, `{{tenant.password}}` | CON-22 | 400 `VALIDATION_FAILED`, `fields.value`, không upsert |
| 27 | `PATCH` dạng chuỗi thuần | CON-22, Q-15 | vẫn 200 và lưu `isDraft: true` |
| 28 | Seed chạy 2 lần | D5 seed | không còn ghi `contract_template`; `seed.spec.ts` không assert row này nữa; các setting khác không đổi |

### CP-2 · Frontend: trang in theo biểu mẫu + nút đánh dấu bản chính thức

Nhiệm vụ: CON-22 (phần FE, `docs/spec/30-frontend.md` `/ql/hop-dong/:id/in`, `/thue/hop-dong/:id/in`, `/ql/cai-dat`).

Tệp: `ContractPrintView.tsx`, `contracts.css`, `SettingsPage.tsx`, `tests/p3/fe05-07-detail-print.test.mjs`, `tests/p5/admin.test.mjs`, `docs/spec/30-frontend.md`.

**Done when**

```bash
cd Source/frontend && npm run lint && npm run build && npm run test:components
```
→ xanh (nền tảng gần nhất 997/997 + case mới). `git status` không được chạm `shared/i18n/en.ts`, `vi.ts`, `tests/ex/ex3-i18n.test.mjs`.

**Kịch bản test**

| # | Case | Spec ID | Kết quả mong đợi |
|---|---|---|---|
| 1 | Content có `= CỘNG HÒA…`, `~ Hà Nội, ngày 22/11/2026`, `* Điều 1. …`, dòng thường | CON-22, UI-01 | mỗi dòng là một element; marker **không** xuất hiện trong text; lớp căn giữa/đậm đúng |
| 2 | Dòng `| BÊN CHO THUÊ (BÊN A)|BÊN THUÊ (BÊN B)` | CON-22 | một hàng, 2 ô, text đúng, không còn ký tự `|` |
| 3 | Dòng `| a|b|c` | CON-22 | đúng 2 ô (`a`, `b|c`), không phá bố cục |
| 4 | Content chứa `<b>x</b>` và `<script>…</script>` | CON-22, SEC | hiện nguyên văn như text, `container.querySelector('b')` là `null` |
| 5 | Dòng rỗng | CON-22 | giữ khoảng trống, không bị gộp dòng |
| 6 | `isDraft: true` | Q-15 | banner "BẢN NHÁP – chưa dùng để ký" hiện (luôn tiếng Việt) |
| 7 | `isDraft: false` | CON-22 | không có banner nháp |
| 8 | Nút "In hợp đồng" | CON-22 | `window.print()` được gọi đúng 1 lần |
| 9 | ID không hợp lệ / 404 | UI-05 | "Không tìm thấy hợp đồng", không gọi print |
| 10 | Lỗi API 500 | UI-05 | hiện `error.message` + nút thử lại |
| 11 | Trang in của tenant (`/thue/hop-dong/:id/in`) | CON-22, SCOPE-03 | cùng cách render, liên kết quay lại `/thue/hop-dong/:id` |
| 12 | Cài đặt: `contract_template.isDraft` true → tích "Đánh dấu là bản chính thức" → Lưu | CON-22, Q-15 | PATCH body `{ key: 'contract_template', value: { content, isDraft: false } }` |
| 13 | Cài đặt: không tích | Q-15 | PATCH body `isDraft: true` (hành vi hiện tại giữ nguyên) |
| 14 | Cài đặt: nội dung rỗng | UI-05 | lỗi "Nhập nội dung mẫu hợp đồng.", không gọi PATCH |
| 15 | Cài đặt: PATCH trả 400 `fields.value` | UI-05 | hiện lỗi trên ô nội dung, các block cài đặt khác không bị reset |
| 16 | Cài đặt: `isDraft: false` đang lưu → mở lại | Q-15 | checkbox đã tích, dòng trạng thái nói "Bản chính thức" thay cho "BẢN NHÁP" |

---

## Phụ lục A · Toàn văn mẫu đề xuất (`DEFAULT_CONTRACT_TEMPLATE`)

Lưu nguyên văn dưới đây làm hằng số (không có tiền tố nhãn nháp — `renderContractPrint` tự chèn khi `isDraft`). Căn cứ pháp lý theo phương án (a) của **Q-A**; nếu chủ chọn (b)/(c) thì chỉ sửa dòng căn cứ thứ hai.

```text
= CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
= Độc lập - Tự do - Hạnh phúc
~ ---o0o---

~ Hà Nội, ngày {{contract.signedDate}}

= HỢP ĐỒNG THUÊ NHÀ
~ Số: {{contract.code}}

- Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015;
- Căn cứ Luật Thương mại số 36/2005/QH11 ngày 14/06/2005;
- Căn cứ vào nhu cầu và sự thỏa thuận của các bên tham gia Hợp đồng;

Hôm nay, ngày {{contract.signedDate}}, các Bên gồm:

* BÊN CHO THUÊ (BÊN A)
Ông/Bà: {{landlord.fullName}}
CMND/CCCD số: ...................... Ngày cấp: .................. Nơi cấp: ..............................
Nơi ĐKTT: ..............................................................................................

* BÊN THUÊ (BÊN B)
Ông/Bà: {{tenant.fullName}}
CMND/CCCD số: ...................... Ngày cấp: .................. Nơi cấp: ..............................
Nơi ĐKTT: ..............................................................................................

Bên A và Bên B sau đây gọi chung là "Hai Bên" hoặc "Các Bên".
Sau khi thảo luận, Hai Bên thống nhất đi đến ký kết Hợp đồng thuê nhà ("Hợp Đồng") với các điều khoản và điều kiện dưới đây:

* Điều 1. Phòng cho thuê và tài sản kèm theo
1.1. Bên A đồng ý cho Bên B thuê và Bên B đồng ý thuê phòng {{room.code}} thuộc tòa nhà {{building.name}} ({{building.code}}), địa chỉ: {{building.address}}, {{building.ward}}, {{building.district}}, Hà Nội, để sử dụng làm nơi để ở.
1.2. Diện tích phòng thuê: {{room.areaM2}} m2.
1.3. Phòng được bàn giao kèm các trang thiết bị ghi trong Biên bản bàn giao tài sản lập khi Bên B nhận phòng. Biên bản bàn giao là một phần không tách rời của Hợp Đồng.
1.4. Bên A cam kết phòng cho thuê nêu trên là tài sản Bên A có quyền cho thuê hợp pháp. Mọi tranh chấp phát sinh từ tài sản cho thuê, Bên A hoàn toàn chịu trách nhiệm trước pháp luật.

* Điều 2. Bàn giao và sử dụng phòng thuê
2.1. Thời điểm Bên A bàn giao phòng thuê cho Bên B: ngày {{contract.startDate}}.
2.2. Bên B được toàn quyền sử dụng phòng thuê kể từ thời điểm bàn giao nêu tại Mục 2.1 trên đây.

* Điều 3. Thời hạn thuê
3.1. Thời hạn thuê là {{contract.termMonths}} tháng, từ ngày {{contract.startDate}} đến ngày {{contract.endDate}}.
3.2. Hết thời hạn thuê nêu trên, nếu Bên B có nhu cầu tiếp tục thuê thì Bên A ưu tiên cho Bên B tiếp tục thuê.

* Điều 4. Đặt cọc
4.1. Bên B giao cho Bên A một khoản tiền là {{contract.deposit}} (bằng chữ: {{contract.depositInWords}}) ngay sau khi ký Hợp Đồng này. Số tiền này là tiền đặt cọc để bảo đảm thực hiện Hợp Đồng.
4.2. Nếu Bên B đơn phương chấm dứt Hợp Đồng mà không thực hiện nghĩa vụ báo trước tới Bên A thì Bên A không phải hoàn trả lại Bên B số tiền đặt cọc này. Nếu Bên A đơn phương chấm dứt Hợp Đồng mà không thực hiện nghĩa vụ báo trước tới Bên B thì Bên A phải hoàn trả lại Bên B số tiền đặt cọc và bồi thường thêm một khoản bằng chính tiền đặt cọc.
4.3. Tiền đặt cọc không được dùng để thanh toán tiền thuê. Nếu Bên B vi phạm Hợp Đồng làm phát sinh thiệt hại cho Bên A thì Bên A có quyền khấu trừ tiền đặt cọc để bù đắp chi phí khắc phục thiệt hại. Mức chi phí bù đắp thiệt hại được Các Bên thống nhất bằng văn bản.
4.4. Khi kết thúc thời hạn thuê hoặc kể từ ngày chấm dứt Hợp Đồng, Bên A hoàn lại cho Bên B số tiền đặt cọc sau khi đã khấu trừ các khoản tiền còn phải thanh toán và chi phí khắc phục thiệt hại (nếu có).

* Điều 5. Tiền thuê phòng
5.1. Tiền thuê phòng nêu tại Mục 1.1 Điều 1 là {{contract.rent}}/tháng (bằng chữ: {{contract.rentInWords}} mỗi tháng).
5.2. Tiền thuê phòng không bao gồm tiền điện, tiền nước và các khoản phí dịch vụ khác. Các khoản này do Bên B trả theo khối lượng, công suất sử dụng thực tế hàng tháng, tính theo bảng giá dịch vụ niêm yết của tòa nhà {{building.name}} tại thời điểm phát sinh.

* Điều 6. Kỳ thanh toán và phương thức thanh toán
6.1. Tiền thuê và các khoản chi phí sử dụng được thanh toán sau, theo từng tháng dương lịch, tính từ ngày 01 đến ngày cuối cùng của tháng.
6.2. Tháng đầu tiên và tháng cuối cùng của thời hạn thuê được tính theo số ngày Bên B thực tế thuê trong tháng đó, chia theo số ngày của chính tháng dương lịch ấy.
6.3. Đầu mỗi tháng, Bên A phát hành hóa đơn của tháng liền trước và gửi cho Bên B trên ứng dụng quản lý và qua email. Hóa đơn đến hạn thanh toán vào ngày cuối cùng của tháng phát hành hóa đơn; sau ngày đến hạn mà chưa thanh toán thì hóa đơn bị tính là quá hạn.
6.4. Bên B thanh toán bằng đồng Việt Nam theo một trong hai hình thức: chuyển khoản bằng mã VietQR in trên hóa đơn, hoặc trả tiền mặt cho quản lý tòa nhà và được quản lý ghi nhận vào hệ thống.

* Điều 7. Quyền và nghĩa vụ của Bên cho thuê
7.1. Quyền của Bên A
- Yêu cầu Bên B thanh toán tiền thuê và các chi phí khác đầy đủ, đúng hạn theo thỏa thuận trong Hợp Đồng;
- Yêu cầu Bên B sửa chữa phần hư hỏng, thiệt hại do lỗi của Bên B gây ra.
7.2. Nghĩa vụ của Bên A
- Bàn giao phòng thuê cho Bên B đúng thời gian quy định trong Hợp Đồng;
- Đảm bảo việc cho thuê theo Hợp Đồng này là đúng quy định của pháp luật;
- Đảm bảo cho Bên B sử dụng phòng thuê một cách độc lập và liên tục trong suốt thời hạn thuê, trừ trường hợp Bên B vi phạm pháp luật và/hoặc các quy định của Hợp Đồng này;
- Không xâm phạm trái phép đến tài sản của Bên B trong phòng thuê. Nếu Bên A có hành vi vi phạm gây thiệt hại cho Bên B trong thời gian thuê thì Bên A phải bồi thường;
- Tuân thủ các nghĩa vụ khác theo thỏa thuận tại Hợp Đồng này và/hoặc các văn bản kèm theo Hợp Đồng này, và/hoặc theo quy định của pháp luật Việt Nam.

* Điều 8. Quyền và nghĩa vụ của Bên thuê
8.1. Quyền của Bên B
- Nhận bàn giao phòng thuê đúng thỏa thuận trong Hợp Đồng;
- Được sử dụng phòng thuê làm nơi ở và các hoạt động hợp pháp khác;
- Yêu cầu Bên A sửa chữa kịp thời những hư hỏng không phải do lỗi của Bên B trong phòng thuê để bảo đảm an toàn;
- Được tháo dỡ và đem ra khỏi phòng thuê các tài sản, trang thiết bị của Bên B đã lắp đặt khi hết thời hạn thuê hoặc khi chấm dứt Hợp Đồng.
8.2. Nghĩa vụ của Bên B
- Sử dụng phòng thuê đúng mục đích đã thỏa thuận, giữ gìn phòng thuê và chịu trách nhiệm sửa chữa những hư hỏng do mình gây ra;
- Thanh toán tiền đặt cọc, tiền thuê và các chi phí sử dụng đầy đủ, đúng thời hạn đã thỏa thuận;
- Trả lại phòng thuê cho Bên A khi hết thời hạn thuê hoặc khi chấm dứt Hợp Đồng;
- Mọi việc sửa chữa, cải tạo, lắp đặt bổ sung trang thiết bị làm ảnh hưởng đến kết cấu của phòng thuê, Bên B phải thông báo bằng văn bản cho Bên A và chỉ được tiến hành sau khi có sự đồng ý bằng văn bản của Bên A;
- Tuân thủ chặt chẽ quy định tại Hợp Đồng này, nội quy tòa nhà và các quy định của pháp luật Việt Nam.

* Điều 9. Đơn phương chấm dứt Hợp Đồng
Trường hợp một trong Hai Bên muốn đơn phương chấm dứt Hợp Đồng trước hạn thì phải thông báo bằng văn bản cho Bên kia trước 30 (ba mươi) ngày so với ngày mong muốn chấm dứt. Nếu một trong Hai Bên không thực hiện nghĩa vụ thông báo cho Bên kia thì phải bồi thường cho Bên đó một khoản tiền thuê tương đương với thời gian không thông báo và các thiệt hại khác phát sinh do việc chấm dứt Hợp Đồng trái quy định.

* Điều 10. Điều khoản thi hành
- Hợp Đồng này có hiệu lực kể từ ngày Hai Bên cùng ký kết;
- Các Bên cam kết thực hiện nghiêm chỉnh và đầy đủ các thỏa thuận trong Hợp Đồng này trên tinh thần hợp tác, thiện chí;
- Mọi sửa đổi, bổ sung đối với bất kỳ điều khoản nào của Hợp Đồng phải được lập thành văn bản, có đầy đủ chữ ký của mỗi Bên. Văn bản sửa đổi, bổ sung có giá trị pháp lý như Hợp Đồng và là một phần không tách rời của Hợp Đồng này;
- Hợp Đồng được lập thành 02 (hai) bản có giá trị như nhau, mỗi Bên giữ 01 (một) bản để thực hiện.

* THỎA THUẬN BỔ SUNG (nếu có)
{{contract.terms}}

| BÊN CHO THUÊ (BÊN A)|BÊN THUÊ (BÊN B)
| (ký và ghi rõ họ tên)|(ký và ghi rõ họ tên)



| {{landlord.fullName}}|{{tenant.fullName}}
```
