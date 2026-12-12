# Multi-building implementation progress

The owner requested continuous work on 12/12/2026 and will verify and commit. No commit or push has been made by Codex. The plan and requirements are in [PLAN.md](plans/MB-1..MB-3/PLAN.md) and `docs/spec/`.

## Current Hanoi address and confirmed location · 12/12/2026

- D-66/D-67: Boss selects a current Hanoi ward/commune, enters the house and street, locates the address with Geoapify, adjusts the pin and confirms it. The 126 ward/commune names are based on the official Hanoi administrative list. Changing the address invalidates the confirmation. The public room and area filters use ward/commune names, including old ward names of buildings that have not yet been updated. Same-time viewings at different buildings always receive the travel-time reminder.
- Existing district and ward values remain unchanged until Boss changes a building's address. A changed address stores an empty district without a schema change; the public area map and directions use the confirmed coordinates. The Boss form sends the version from when editing started, so a concurrent update is rejected instead of silently overwriting it. No production data or database schema was changed for this follow-up.
- **[ASSUMPTION]** An old ward can remain selected when editing other building information; it is not automatically mapped to a current ward. A confirmed pin may be unchanged after the Boss inspects an edited address.
- Verification: the complete frontend suite passed 1,387/1,387. The complete backend suite passed 4,060/4,060 before the final conflict-message/version refinement; the affected backend suites passed 279/279 afterward. Frontend and backend lint and production builds passed; backend lint reported three existing pricing-test warnings and Vite reported large-chunk warnings. In a real local browser using a fake API, Geoapify tiles loaded, an example Hanoi address was located, the pin was dragged and nudged, and an address edit invalidated the confirmed position. At an emulated 360×800 viewport, the address fields, map and pin controls were visible and the point was adjusted and confirmed. No actual building was created. Touch input on a physical device and production end-to-end verification were not completed.
- Independent review: **DUYỆT**, no blocking findings after fixes. Final follow-up report: “`BuildingForm` giữ bản chụp địa chỉ và phiên bản lúc mở; `BuildingDetailPage` dùng khóa theo ID nên refetch không làm mất bản nháp. Mọi PATCH của Boss gửi phiên bản ban đầu để backend kiểm tra trong giao dịch. Test mới bao phủ refetch khi đang sửa và từ chối phiên bản cũ. Review chỉ đọc; tôi không tự chạy test.”

## Geoapify location picker · 12/12/2026

- The owner chose Geoapify after Google billing could not be configured. The existing Leaflet dependency renders Geoapify tiles and its geocoder searches the entered address within Vietnam. The Boss can adjust and confirm the pin; existing selected positions are preserved when reopening an unchanged address.
- The owner supplies `VITE_GEOAPIFY_API_KEY` in `.env.local` and the frontend build environment, without adding the key to git. The free plan does not require a payment card and requires provider/data attribution; tile and geocoder requests share its quota. No new dependency or database change is needed.
- Verification: all 1,373 frontend tests passed before the key-format follow-up; afterward the 23 focused cases, lint, and production build passed. A production build using a synthetic URL embedded its key only, not the rest of the URL. With the owner's key and a fake local API, real Geoapify tiles loaded, an example Hà Nội address was located automatically, a previously confirmed position was reopened, and dragging the pin changed the coordinates in the form. No real building was created. A missing key showed an error and disabled confirmation.
- The configuration accepts either the key alone or a copied Geoapify URL: only its `apiKey` parameter is embedded at build time. The owner can use the same configuration in Vercel and restrict allowed referrers to the deployed domains.

## Google Maps location picker · 12/12/2026 (superseded by Geoapify)

- The owner chose Google Maps with a draggable pin. The existing address fields are searched automatically after typing pauses; the result is adjustable before confirming. Existing confirmed positions are preserved when reopening an unchanged address. Search remains Vietnam-filtered Nominatim/Photon and displays its attribution.
- The owner supplies `VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAPS_MAP_ID` in the frontend build environment (for example, Vercel); no key is stored in the repository. Enable Maps JavaScript API and restrict the key to the site's allowed HTTP referrers and API. A production Google Cloud project requires billing enabled even within the free usage allowance. A Google Maps Demo Key and `DEMO_MAP_ID` can be used only for testing.
- The Google SDK is loaded on demand without a new npm dependency. A missing configuration, authentication failure or loading failure prevents confirming an unseen location and gives a retry/error message.
- Verification: all 1,371 frontend tests passed, lint and production build passed, and `git diff --check` found no whitespace errors. In a browser with a fake API and no map key, the picker showed the missing-configuration message and disabled location confirmation. A live Google map still requires the owner's key and Map ID.

## Map connectivity follow-up · 12/12/2026

- The owner reported the deployed picker showing a grey map. The browser reported `ERR_NAME_NOT_RESOLVED` for both the OpenStreetMap tile server and Nominatim; a public OpenTopoMap tile and the Photon geocoder were reachable from the same machine.
- The picker now falls back to OpenTopoMap with attribution when the primary tiles fail or take too long. The address search falls back to a Vietnam-filtered Photon query if Nominatim fails. Both providers are best-effort services. Zoom animation is disabled so a pending Leaflet animation cannot access a removed map during failover.
- On the local frontend with a fake API, the real browser loaded the fallback tiles, searched an example Hà Nội address, dragged the pin, confirmed the resulting coordinates and zoomed to the maximum. No real building was created.
- The complete frontend suite passed 1365/1365 after the fallback and zoom-animation fixes; frontend lint and production build passed.

## Implementation

- CP-1 through CP-3: requirements D-56..D-63 are reflected in the spec; new/renewed contract codes carry the building prefix and staff/tenant invoices show the building code before the room code. The payment transfer content remains unchanged.
- CP-4 and CP-5: Boss can create up to 60 rooms atomically, with editable prices and per-row errors. The three-step building wizard can prefill editable building setup, services, current prices and overrides; a failed room step can be retried without recreating the building.
- CP-6 and CP-7: building-level bank account, contract template and default contact override system settings; their effective values are used by invoices, contracts, public contact and the bank webhook. Audit records identify the building. D-62 permits signing and issuing/viewing invoices without QR if no effective account is configured.
- CP-8: new buildings use coordinates and optional verified exterior photos; the public directory and dependent pages use the API. Buildings without a model show their exterior and public rooms. D-63 hides rented rooms when current electricity or water prices are missing. The owner-approved removal of `Source/frontend/src/features/public/building-locations.ts` is complete, and `leaflet` / `@types/leaflet` were installed with approval.
- Changes are in `Source/backend/prisma/`, `Source/backend/src/common/` and the affected buildings, rooms, pricing, settings, contracts, billing, bank, files and public modules; in `Source/frontend/src/features/`, `src/pages/`, `src/layouts/` and translations; and in the related tests, migration/backfill scripts, spec and plan.

## Database and external assets

- Before applying, `prisma migrate status` showed exactly the two owner-approved pending migrations: `20261212000000_building_settings` and `20261212010000_building_location_photo`. `prisma migrate deploy` applied both successfully to the configured Supabase database; a subsequent status reported `Database schema is up to date!`.
- The owner-approved backfill ran once and reported `Buildings updated: 5`. A read-only query confirmed both coordinates and a photo for CG01, DD01, HD01, HM01 and TX01. The five Cloudinary image URLs each returned HTTP 200. The script does not replace pre-existing photos or coordinates.
- The embedded PostgreSQL constraint checker passed 247/247 scenarios. Offline migration replay, effective-setting SQL and backfill checks passed 6/6.

## Checks

- Backend: the full unit/HTTP suite passed 4049/4049 across 195 files; backend lint passed with 0 errors and 3 pre-existing array-sort warnings. `npx tsc --noEmit -p tsconfig.build.json` passed.
- Frontend: the full suite passed 1362/1362 after the map readiness and address-search race fixes, including four new picker tests. Frontend lint, TypeScript and the production build passed. Vite reported its chunk-size warning for bundles above 500 kB.
- Browser review used a local fake API and fake building data. The wizard, editable fields, location controls and fallback on map failure were exercised; no real building was created. In this environment both OpenStreetMap tile and Nominatim DNS lookups returned `ENOTFOUND`, so successful map tiles and address search were not visually verified. The picker now displays an error and retry action and does not confirm an unseen map position.
- PostgreSQL lock and bulk concurrency were covered with simulated transactions; a separate two-session PostgreSQL concurrency run remains unverified. E2E tests using the configured remote database were not run.

## Independent review

KẾT LUẬN: **DUYỆT**

Phạm vi: thay đổi chưa commit · 158 file · +3.700/-358 dòng, gồm 33 file chưa được Git theo dõi.

### Lỗi chặn

Không còn phát hiện chặn trên bản mã đã rà.

### Nên sửa

- `Source/backend/src/modules/bank/sepay-webhook.spec.ts:91` – Test kiểm tra thứ tự gọi khóa bằng database giả lập; nên bổ sung test với hai phiên PostgreSQL độc lập để kiểm tra khóa shared/exclusive thực sự chờ nhau và giao dịch thanh toán giữ cấu hình ổn định đến commit.

### Ghi chú

Các vấn đề đã báo trong lúc review đã được sửa trên mã hiện tại, gồm đọc cấu hình theo một snapshot, khóa xử lý webhook, tránh ghi đè cache cài đặt, audit override, ảnh và backfill. D-63 đã giải quyết trường hợp thẻ phòng thuê dẫn tới 404 khi thiếu giá điện hoặc nước.

Review này chỉ đọc; tôi không tự chạy test. Lệnh kiểm thử D-63 đang được phiên chính chạy lại.

### Đã kiểm

- Backend: thiết lập theo tòa, webhook, hóa đơn và VietQR, tạo tòa và phòng hàng loạt, idempotency, quyền, API công khai và xử lý ảnh.
- Frontend: wizard, cài đặt theo tòa, tải ảnh, danh mục và thông tin phòng công khai.
- Migration, constraint, backfill và các test liên quan.
- Spec: `00-overview`, `01-architecture`, `02-database`, `11-buildings-rooms`, `12-pricing`, `14-contracts`, `16-billing`, `17-bank`, `20-reports-audit-settings` và `30-frontend`.

The first review preceded the isolated map UI fixes and accompanying fixture/documentation adjustments. The same reviewer then checked those changes:

KẾT LUẬN: **DUYỆT**

Phạm vi: picker, CSS và test liên quan · 3 file · +289/-1 dòng so với HEAD; hai file mới được tính toàn bộ nội dung.

### Lỗi chặn

Không còn phát hiện chặn trên bản mã đã rà.

### Nên sửa

`Source/frontend/tests/p2/mb-building-location-picker.test.mjs:23` – Test dùng Leaflet giả lập, nên chưa xác nhận phép chiếu và tải tile trong trình duyệt thật. Nên kiểm tra thủ công thêm việc kéo, zoom, lỗi tile tại ghim và thử tải lại.

### Ghi chú

Bản sửa theo dõi tile tại vị trí ghim, giữ trạng thái tile đã tải khi di chuyển, bỏ qua event cũ và kết quả tìm từ lần mở trước. Điều kiện xác nhận cũng khóa khi đang tìm địa chỉ. Nút thử lại dùng chuỗi đã có bản dịch tiếng Anh.

Review chỉ đọc; tôi không tự chạy test.

### Đã kiểm

`BuildingLocationPicker.tsx`, `property-workspace.css`, test picker mới, mã Leaflet liên quan và spec BLD-12, A-67, LOC-01.

## Manual verification and assumptions

In a test environment, sign in as Boss, open `/ql/toa-nha`, create a building using the location picker and optional image, edit the prefilled settings and rates, and try the room step including a validation error and retry. Check building-specific settings, public directory/footer, a building without a 3D model, invoice labels and QR fallback. A public rented room is hidden if either current utility rate is absent. Verify the OpenStreetMap picker and address search on a network where those services resolve.

The plan's existing assumptions A-54..A-57, A-59..A-61, A-63..A-64 and A-66..A-73 were used; A-58, A-62 and A-65 were removed by earlier owner decisions. See the plan and `docs/spec/00-overview.md` for their full wording and the D-63 qualification of A-72.

Suggested commit message for the owner: `feat(multi-building): implement MB-1..MB-6 (BLD-09/12, ROOM-12, BANK-09, BIL-23, PUB-08)`.
