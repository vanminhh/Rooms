# PLAN — Tra cứu tài khoản cho người ký hợp đồng (CON-23)

Yêu cầu chủ sở hữu 30/11/2026, trang `/ql/hop-dong/moi`, khối "Người ký hợp đồng".

## 1. Mục tiêu và phạm vi

- Thêm **một ô tìm kiếm tài khoản** phía trên các field người ký; chọn một gợi ý sẽ điền `Họ và tên`, `Số điện thoại`, `Email` (vẫn sửa được). Ngày sinh và CCCD vẫn gõ tay.
- Một endpoint đọc mới cho BOSS + MANAGER, tìm **mọi** tài khoản GUEST/TENANT toàn hệ thống (không giới hạn toà nhà).
- ID quy tắc mới: **CON-23** (CON-01..22 đã dùng; đã grep `docs/`, CON-23+ còn trống).
- Ngoài phạm vi: luồng tạo hợp đồng (CON-01/CON-07) **không đổi** — BE vẫn tìm tài khoản theo số điện thoại người ký và vẫn hiện dialog "Xác nhận tài khoản người ký" cho GUEST. Không sửa prefill từ Lịch hẹn (`features/contracts/prefill.ts`, VIEW-05). Không tạo tài khoản, không sửa `/accounts` (ACC-01 vẫn chỉ Boss).

## 2. Kiến trúc

```
ContractCreatePage (CreateForm)
  └─ SignerLookup (features/contracts/) ── useQuery ──► GET /contracts/signer-lookup?q=
        │ chọn 1 dòng                                        │ ContractsController (BOSS+MANAGER)
        └─ setValue('signer.fullName'|'phone'|'email')        └─ ContractsService.lookupSigners()
                                                                  prisma.user.findMany (GUEST|TENANT)
  (submit vẫn như cũ → POST /contracts → CON-07 dialog)
```

| File | Việc |
|---|---|
| `docs/spec/14-contracts.md` | thêm CON-23, một dòng bảng API, một dòng Acceptance |
| `docs/spec/30-frontend.md` | dòng `/ql/hop-dong/moi`: ghi chú ô tra cứu tài khoản (CON-23) |
| `Source/backend/src/modules/contracts/dto/contract-dates.dto.ts` | thêm `SignerLookupQueryDto` (cùng file dto nhỏ, không tạo file mới) |
| `Source/backend/src/modules/contracts/contracts.controller.ts` | `@Get('signer-lookup')`, đặt **trước** `@Get(':id')` (cạnh `end-date`) |
| `Source/backend/src/modules/contracts/contracts.service.ts` | `lookupSigners(actor, dto)` |
| `Source/backend/src/modules/contracts/contracts.read.http.spec.ts` | test CON-23 (thêm vào spec đọc đã có) |
| `Source/frontend/src/features/contracts/api.ts` + `types.ts` | `lookupSigners(q)` + `SignerOption` |
| `Source/frontend/src/features/contracts/SignerLookup.tsx` | ô tìm + gợi ý (chỉ dùng kit: `TextField`, `FormError`, `Spinner`) |
| `Source/frontend/src/pages/staff/ContractCreatePage.tsx` | đặt `SignerLookup` đầu fieldset "Người ký hợp đồng" |
| `Source/frontend/src/shared/i18n/staff.ts` | bản dịch tiếng Anh các chuỗi mới |
| `Source/frontend/tests/p3/fe04-create.test.mjs` | test FE CON-23 (thêm vào file đã có) |
| `Source/frontend/src/features/contracts/contracts.css` | vài dòng cho danh sách gợi ý (token của kit) |

### Hợp đồng API

`GET /api/v1/contracts/signer-lookup?q=<string>` — `@Roles('BOSS','MANAGER')` (cấp class đã có), `Cache-Control: no-store`.

- Query: `q` bắt buộc, string, `trim()`, `maxLength 100`. Sau trim **< 3 ký tự → trả mảng rỗng** (không 400, giảm dò quét).
- Where: `role IN (GUEST, TENANT)` AND `passwordHash != DELETED_ACCOUNT_PASSWORD_HASH` (AUTH-22/ACC-06) AND `OR[ phone contains, email contains insensitive, fullName contains insensitive ]`, keyword escape `[\\%_]` → `\\$&` như `AccountsService.list` và danh sách hợp đồng.
- `orderBy [{ fullName: 'asc' }, { id: 'asc' }]`, `take 10`.
- Response: `{ data: { id: number; fullName: string; phone: string; email: string | null; role: 'GUEST'|'TENANT'; isActive: boolean }[] }` — chọn field từng cái một; **không bao giờ** `passwordHash`, `googleSub`, CCCD, toà nhà, hợp đồng.
- Lỗi: TENANT/GUEST gọi → `FORBIDDEN`; không auth → 401; `q` thiếu/quá dài → `VALIDATION_FAILED`.
- **Không audit**: đây là đọc, giống ACC-09 ("looking writes no audit"). Không rate limit mới (ngoài giới hạn chung của API).

### FE

- `SignerLookup({ onPick })`: `TextField` (state cục bộ, **không** nằm trong react-hook-form), debounce 300ms (`setTimeout` trong `useEffect`), `useQuery({ queryKey: ['signer-lookup', q], enabled: q.trim().length >= 3 })`.
- Gợi ý: `<ul role="listbox">` + `<li role="option">`, input có `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`; phím ↑/↓/Enter/Escape; mỗi dòng là `<button type="button">` để chuột và bàn phím dùng chung; `aria-live` thông báo số kết quả.
- Chọn → `onPick(option)` → `setValue('signer.fullName'|'signer.phone'|'signer.email', ..., { shouldDirty: true, shouldValidate: true })`; `email` null → `''`. Đóng danh sách, xoá ô tìm.
- Tài khoản `isActive: false` hiện nhãn "đang bị khóa" (CON-07 vẫn từ chối lúc tạo) — xem câu hỏi bỏ ngỏ.
- Chữ tiếng Việt; thêm bản dịch English vào `staff.ts` (LOC-01, app nhân viên có English).
- Prefill từ Lịch hẹn không bị ảnh hưởng: `defaultValues` giữ nguyên, lookup chỉ gọi `setValue`.

## 3. Câu hỏi bỏ ngỏ

1. **Tài khoản đang bị khóa (`is_active = false`)**: (a) hiện kèm nhãn "đang bị khóa" để nhân viên biết sớm; (b) ẩn hẳn; (c) hiện nhưng không cho chọn. Chặn CP-2/CP-3. `[ASSUMPTION A-S1]`: làm theo (a) nếu không có trả lời.

`[ASSUMPTION A-S2]`: tối thiểu 3 ký tự, tối đa 10 kết quả, debounce 300ms (chủ sở hữu gợi ý limit 10).

## 4. Checkpoints

**CP-1 — Spec.** Files: `docs/spec/14-contracts.md`, `docs/spec/30-frontend.md`.
*Done when*: `rg -n "CON-23" docs/spec` cho thấy CON-23 ở mục Create, một dòng bảng API và một dòng Acceptance; không file code nào thay đổi (`git status`).

**CP-2 — BE + tests.** Files: dto, controller, service, `contracts.read.http.spec.ts`.
*Done when*: `cd Source/backend && npm run test -- contracts.read` xanh, `npm run lint` xanh.
*Kịch bản test* (tên test ghi `CON-23`):
- happy: MANAGER tìm `q=0900` → tối đa 10 dòng GUEST/TENANT, mỗi dòng đúng 6 field; không có `passwordHash`/`googleSub`.
- phạm vi: MANAGER thấy tài khoản của tenant **thuộc toà nhà khác** (chủ sở hữu đã chấp nhận, ngoại lệ SCOPE-02); BOSS cũng vậy.
- lọc: tài khoản đã xóa (phone `00…`, hash `!deleted-account`) **không** xuất hiện; MANAGER/BOSS **không** xuất hiện.
- khớp: tìm theo phần số điện thoại, theo email không phân biệt hoa thường, theo phần tên; `q=%` hoặc `q=_` không khớp toàn bảng (escape).
- biên: `q=""`/1/2 ký tự → `[]`; `q` có khoảng trắng hai đầu vẫn khớp; `q` 101 ký tự → `VALIDATION_FAILED`; dữ liệu 11 bản khớp → đúng 10 dòng, thứ tự theo `fullName` rồi `id`.
- quyền: TENANT và GUEST → `FORBIDDEN`; không token → 401.
- header: `Cache-Control: no-store`.
- route order: `GET /contracts/signer-lookup` không bị `:id` bắt (không trả `NOT_FOUND`/`VALIDATION_FAILED` của id).
- không audit: `audit_logs` không tăng sau khi gọi (ACC-09).

**CP-3 — FE + tests.** Files: `api.ts`, `types.ts`, `SignerLookup.tsx`, `ContractCreatePage.tsx`, `staff.ts`, `contracts.css`, `fe04-create.test.mjs`.
*Done when*: `cd Source/frontend && npm run test:components` xanh, `npm run lint` và `npm run build` xanh.
*Kịch bản test*:
- happy (CON-23): gõ 4 ký tự → sau debounce có đúng 1 request; bấm gợi ý → `signer.fullName/phone/email` được điền; submit gửi đúng 3 giá trị đó.
- sửa tay: sau khi chọn, sửa `signer.phone` → giá trị đã sửa được gửi đi (lookup không ghi đè lại).
- biên: 2 ký tự → không request; `email: null` → field email rỗng; 0 kết quả → thông báo "Không tìm thấy tài khoản", không crash; lỗi API → `FormError`, form vẫn submit được bằng gõ tay.
- prefill (VIEW-05/CON-01): mount với `state.viewing` → các field vẫn prefill như test hiện có và lookup không xoá chúng khi chưa chọn.
- CON-07: dùng rule POST trả `PHONE_TAKEN` + `guestAccountId` → dialog "Xác nhận tài khoản người ký" vẫn hiện.
- a11y: input có `role="combobox"`/`aria-expanded`, `↓` rồi `Enter` chọn được dòng đầu, `Escape` đóng danh sách.

**CP-4 — Reviewer + đi tay.** Không sửa file. Chạy reviewer (Sonnet 5) trên diff chưa commit; đi tay `/ql/hop-dong/moi` bằng một manager: tìm tenant toà nhà khác, chọn, sửa tay, tạo hợp đồng cho một guest → vẫn hiện dialog xác nhận.
*Done when*: báo cáo reviewer đầy đủ trong báo cáo checkpoint + ảnh/ghi chú của lượt đi tay; `docs/LESSONS.md` thêm dòng nếu có lỗi phải làm lại.

## 5. Rủi ro

- **Riêng tư**: manager đọc được tên/sđt/email tài khoản ngoài toà nhà mình — đây là ngoại lệ có chủ ý với SCOPE-02, chủ sở hữu đã chấp nhận 30/11/2026; ghi rõ trong CON-23 để không bị coi là lỗi phạm vi.
- **Dò quét (enumeration)**: endpoint cho phép dò danh bạ theo tiền tố; giảm bằng tối thiểu 3 ký tự, limit 10, chỉ GUEST/TENANT, chỉ nhân viên đã đăng nhập. Nếu cần siết hơn: rate limit riêng (chưa làm).
- **Thứ tự route**: `signer-lookup` phải khai báo trước `:id`, như `end-date`; có test riêng.
- **Rò field**: select từng field; không dùng lại `DETAIL_INCLUDE` của accounts.

## 6. Tiến độ

- 30/11/2026 · Câu hỏi 1 (tài khoản bị khóa): chủ dự án chọn (a) hiện kèm nhãn "đang bị khóa", chọn được. A-S2 (3 ký tự, 10 kết quả, debounce 300ms) giữ nguyên.
- 30/11/2026 · CP-1 xong: CON-23 trong `14-contracts.md` (luật, 1 dòng API, 1 dòng Acceptance) và dòng `/ql/hop-dong` trong `30-frontend.md`. Chỉ sửa docs.
- 01/12/2026 · CP-2 xong: `GET /contracts/signer-lookup?q` (`SignerLookupQueryDto` trong `dto/contract-dates.dto.ts`, `ContractsService.lookupSigners`, route đặt trước `:id`). `npm run test` 164 file / 3193 test (11 ca CON-23 mới trong `contracts.read.http.spec.ts`), lint 0 lỗi (4 cảnh báo cũ), `tsc --noEmit -p tsconfig.build.json` sạch, check-constraints 132/132, không migration. Thử phá: bỏ điều kiện loại tài khoản đã xóa làm 2 test đỏ. Sự cố: tôi lỡ chạy `npm run build` lần nữa, làm hỏng backend `start:dev` của chủ dự án (thư mục `dist` bị xóa); đã ghi bổ sung vào LESSONS.
- 01/12/2026 · CP-3 xong: `features/contracts/SignerLookup.tsx` (ô tìm + danh sách nút gợi ý, chờ 300ms, Enter không gửi form), gắn vào phần người ký của `ContractCreatePage.tsx` (setValue tên/SĐT/email, vẫn sửa tay), `lookupSigners` trong `api.ts`, CSS, 6 cặp vi→en. BE đổi trường `isActive` thành `locked` (người thuê chờ ký hợp đồng đầu tiên không bị gắn nhãn khóa), spec CON-23 sửa theo; BE spec 40/40. FE: lint sạch, build qua, `test:components` 1152/1152 (2 ca CON-23 mới trong `fe04-create.test.mjs`). Thử phá: bỏ điều kiện 3 ký tự làm 1 test đỏ. Chưa xem trên trình duyệt (backend của chủ dự án cần khởi động lại).
- 01/12/2026 · CP-4 reviewer: **CHẶN** — `lookupSigners` dùng `listPath`, tự thêm `page`/`limit` nên backend trả 400 trên môi trường thật. Đã sửa: dựng URL bằng `URLSearchParams` (chỉ `q`); test FE kiểm đúng chuỗi query (đưa lại `listPath` thì test đỏ). FE create 11/11, lint và tsc sạch. Không còn phát hiện khác.
- 01/12/2026 · Kiểm trên backend thật (start:dev của chủ dự án, Boss seed): `GET /contracts/signer-lookup?q=090` trả 10 dòng, chỉ có các khóa id,fullName,phone,email,role,locked, vai GUEST/TENANT; URL cũ có page/limit trả 400 (đúng như reviewer chỉ ra, nay FE không gửi nữa).
- 01/12/2026 · CP-4 kiểm tay: chủ dự án đi 6 bước và báo đúng hết. CON-23 xong.
