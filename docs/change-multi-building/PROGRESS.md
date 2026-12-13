# Multi-building implementation progress

The owner requested continuous work on 12/12/2026 and will verify and commit. No commit or push has been made by Codex. The plan and requirements are in [PLAN.md](plans/MB-1..MB-3/PLAN.md) and `docs/spec/`.

## Searchable ward and map-formatted address · 12/12/2026

- D-68: the ward/commune field filters as the Boss types, including unaccented text and keyboard selection; name-prefix matches appear first. When the Boss confirms a pin, use Geoapify's house number and street to format the address, even if the provider's result differs from the typed text. If Geoapify identifies a different ward, show a warning and let the Boss decide whether to confirm.
- **[ASSUMPTION] A-74:** if Geoapify does not return a street or omits a house number present in the entry, preserve the entered address and show a message. Do not rewrite an unchanged old building address when its pin is merely reconfirmed. A ward comparison is available only when the provider identifies a ward; map names may be outdated.
- Verification: the complete frontend suite passed 1,393/1,393. An additional existing-building PATCH scenario was then added and the affected wizard suite passed 14/14. Frontend lint and production build passed; Vite reported its existing large-chunk warning. With the configured Geoapify key and a fake local API, `185 trích sài tây hồ hà nội` became `185 Phố Trích Sài` after pin confirmation; choosing a conflicting ward showed the warning without blocking confirmation. The ward filter was also checked with a keyboard and a 360×800 viewport. No actual building or database data was changed; touch on a physical phone and the deployed site were not tested.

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

## 12/12/2026 · MB-WIZARD-RETURN / BLD-11 / BLD-12 / BANK-09

Render logs for the owner's failing create showed Prisma could not deserialize the PostgreSQL `void` result of the photo advisory lock. The creation transaction rolled back. `lockAdvisoryKey` casts the result to text in both photo-lock paths, both building-settings writers and both bank shared-lock paths; lock names, modes and ordering are unchanged. The configured PostgreSQL was used only for a random-key, transaction-scoped lock test; no rows were created or changed. The owner's production form was not resubmitted.

The wizard now lets the Boss revisit completed steps. Once created, step 1 edits the saved building and step 2 saves services, prices and settings individually; the unsaved room form remains mounted. A pending upload or save blocks navigation, fields cannot change during their save, and a version conflict can reload the building without losing the room draft, even if the building became locked. For an uncertain create response, recovery replays the same request and key while available; it can separately scan every page including locked buildings and warns that an earlier request could still finish. Only the recovery key, actor, code and start time enter tab session storage. Address lookup no longer pairs a cancelled search result with the earlier pin or treats an ambiguous old district name as a ward.

Checks actually run:

- Backend: `npm run test -- --maxWorkers=3` **4060/4060**, `npm run lint` and `npm run build` passed; lint emitted three existing array-sort warnings in `pricing.list.spec.ts`.
- Prisma/PostgreSQL: `test/advisory-lock.e2e-spec.ts` **1/1**, covering shared and exclusive modes and their exclusion using unique transient keys. This does not simulate a complete webhook/account-change or photo attach/delete race.
- Frontend: `npm run test:components` **1401/1401**, `npm run lint` and `npm run build` passed. Vite reported its existing large-chunk warning. The final focused wizard test ran **20/20** after the last copy adjustment.
- Browser: on a local API fake, checked address search and confirmation, navigating back before and after create, editing the created building, preserving a room draft, opening the nested rate form and disabled fields/navigation during a delayed save. Mobile touch selection of the ward list has not been tested on a physical device.
- `git diff --check` passed. No deployment or commit was made.

### Independent review

KẾT LUẬN: **DUYỆT**

Phạm vi: thay đổi chưa commit · 25 file đã rà · +894/-73 dòng. Không tính `PLAN.md` theo giới hạn review.

#### Lỗi chặn

Không còn phát hiện chặn trên phiên bản đã rà.

#### Nên sửa

1. `Source/frontend/src/features/buildings/BuildingWizard.tsx:136` – Sau khi kiểm tra danh sách mà chưa thấy tòa, POST cũ vẫn có thể hoàn tất sau đó. Giao diện đã cảnh báo yêu cầu có thể còn xử lý, nhưng nên nói rõ việc bắt đầu lại có thể tạo trùng và ưu tiên thử lại bằng khóa cũ.

#### Ghi chú

- Khóa ảnh và cài đặt giữ nguyên namespace và chế độ khóa; webhook vẫn lấy khóa tài khoản chung trước khóa tài khoản của tòa.
- `Source/backend/test/advisory-lock.e2e-spec.ts:10` kiểm tra loại trừ giữa hai chế độ khóa, chưa mô phỏng toàn bộ cuộc đua webhook với đổi tài khoản hoặc gắn ảnh với xóa ảnh.
- `Source/frontend/src/features/buildings/BuildingWardField.tsx:44` cần được kiểm tra thêm bằng thao tác chạm trên điện thoại thật.
- Review chỉ đọc; tôi không tự chạy kiểm thử.

#### Đã kiểm

Mã và kiểm thử liên quan đến advisory lock, webhook ngân hàng, ảnh và cài đặt tòa; wizard, form giá và dịch vụ, chọn địa chỉ, phục hồi yêu cầu tạo tòa; các spec **API-05, FILE-02, BANK-09, BLD-09..12, D-68, D-69, A-74, A-75 và KIT-05**.

The review recommendation was applied immediately afterwards: the recovery UI explicitly says abandoning the request can still lead to another building being created, and places replay first. Assumptions A-75 and A-76 describe the separate saves, session-only drafts, recovery and conservative retry window. Suggested commit for the owner: `fix(multi-building): recover creation and allow wizard edits (BLD-11/12, BANK-09)`.

## 13/12/2026 · MB-NO-3D-UI / D-70 / PUB-05 / PUB-08 / UI-21

The owner clarified that a building without a 3D model should still show the public information already available. Its explorer now shows the requested exterior-photo layout, real entered floor count when present, availability, lowest available price, amenities, room buttons and links to the building inventory and directions. It does not infer a basement count. Missing or broken exterior photos are explicitly marked as illustrative. Existing ROOM-05 and D-63 eligibility rules still apply, including hiding occupied rooms when either current utility rate is missing.

The public building detail query retrieves the floor count despite the global Prisma omit while keeping planned room count and internal notes private. The separate `/public/buildings/live-directory` route and polled inventory responses use `no-store` to avoid combining a client polling interval with a second CDN cache interval. This is documented as assumption A-77. The frontend and API must both be deployed; deploy the API first. No schema, dependency, real database data or deployment was changed for this checkpoint.

The building is created at wizard step 2; step 3 adds rooms. Public pages are rendered from the stored building and room data rather than created as separate static pages. A new active building enters the public directory even with no rooms. A room must meet ROOM-05 to count as rentable. On an already open explorer, the live directory is refreshed every 60 seconds while visible.

Checks actually run:

- Backend: `npm run test -- --maxWorkers=3` **4065/4065** across 196 files; focused public HTTP suites **51/51**; `npm run lint` and `npm run build` passed. Lint reported three pre-existing array-sort warnings in `pricing.list.spec.ts`.
- Frontend: `npm run test:components` **1412/1412**; `npm run lint` and `npm run build` passed. Vite reported its existing large-chunk warning. The focused home/public/create-flow suites ran **58/58**.
- Prisma: a read-only query against the configured PostgreSQL verified that the detail-query override can return `floorCount` while the other planning fields remain omitted. No rows were created or changed.
- Browser: a local, in-memory API fixture was used to inspect the no-model layout at desktop and mobile sizes, open a room preview, follow the building inventory link and open an occupied-room detail. This does not prove the complete wizard-to-database-to-production-browser flow.
- `git diff --check` passed before this documentation update. No commit was made.

### Independent review

KẾT LUẬN: **DUYỆT**

Phạm vi: thay đổi chưa commit liên quan MB-NO-3D-UI · 24 file · +579/-48 dòng. Số dòng gồm toàn bộ diff của các file dùng chung với công việc trước và một file test mới.

#### Lỗi chặn

Không phát hiện lỗi chặn trong phạm vi đã rà.

#### Nên sửa

1. `Source/frontend/src/pages/public/PublicBuildingPage.tsx:35`, `Source/frontend/src/features/public/HomeModelExplorer.tsx:51` – Khi tự làm mới, nội dung hoặc nút phòng đang được thay bằng trạng thái tải. Người dùng đang dùng bàn phím có thể mất vị trí focus; nên kiểm tra thủ công và cải thiện việc giữ focus.

#### Ghi chú

- `docs/spec/00-overview.md:188` – A-77 là giả định mới cho các endpoint `no-store`, điều chỉnh chính sách cache công khai trước đó. Cần nêu rõ giả định này trong báo cáo cho chủ.
- Triển khai API trước frontend vì frontend mới gọi `/public/buildings/live-directory`. CDN cần tôn trọng `no-store`.
- Tôi chỉ rà mã, không tự chạy test. Test luồng tạo tòa đến giao diện công khai dùng HTTP giả lập; nó chưa chứng minh luồng đầy đủ với backend và cơ sở dữ liệu thật. Chủ phiên báo đã kiểm tra riêng Prisma với PostgreSQL ở chế độ chỉ đọc, nhưng tôi không tự xác minh lần chạy đó.

#### Đã kiểm

Đã đọc các thay đổi ở controller, service, serializer và cấu hình cache public; explorer, preview phòng, trang `/toa/:id`, bản dịch và test liên quan. Đối chiếu `ROOM-05`, `D-63`, `D-70`, `PUB-04/05/08`, `UI-25`, `LOC-01` và `KIT-12` trong `docs/spec/`. Không thấy `.skip` hoặc `.only` trong các test đã rà.

### Manual verification

After deployment to a suitable test environment, create an active building with a confirmed location, its real floor count, current electricity and water rates, and at least one priced room. Open `/timphong#mo-hinh-3d`, select the building, inspect the exterior and public information, open available and occupied room details, follow the inventory link and check that directions use the confirmed pin. On an already open page allow up to 60 seconds for a new building to appear. An occupied room remains hidden when a current electricity or water rate is missing (D-63).

Assumptions: A-77 is the described `no-store` exception, and the entered floor count is displayed without interpreting it as above-ground floors or inventing a basement. Suggested commit for the owner: `feat(multi-building): show buildings without 3D (PUB-05/08, UI-21, D-70)`.

## 13/12/2026 · MB-BUILDING-DELETE-ARCHIVE / D-71

Boss may permanently delete a building only if it has never had a contract in any status. The confirmation previews the affected data, and the backend rechecks eligibility under transaction locks. Independent tasks and authorized preparation data are removed; tasks arising from deleted inquiries are stopped and retained, while tasks arising from surviving inquiries are retained and detached if necessary. Group messages and audits remain. Archive/restore reuses BLD-06, removes the manager on archive, records the action, preserves contract and financial history, and continues counting the building in both reports.

Image cleanup is queued after the database commit, makes durable per-asset progress and retries provider failures. It rechecks room, meter and private-chat namespaces after late uploads expire and never removes a building photo already attached elsewhere. An old meter-photo URL that cannot be identified safely stays pending for manual review. Inquiry and viewing replay protections, building identity markers and current-scope checks keep deleted or renamed buildings from transferring old information to a replacement. No migration, dependency, actual building deletion or real Cloudinary deletion was performed.

The five existing production building codes were checked read-only against their recorded names and addresses; no production rows were changed. This comparison does not itself prove their complete historical identity if a building had been replaced with an indistinguishable one before this change.

Checks completed: the full backend suite passed **4109/4109** across 201 files; backend lint and build passed, with three pre-existing `pricing.list.spec.ts` sort warnings. Focused backend suites passed **86/86**, including actual Prisma against isolated PGlite with the real schema/constraints and HTTP role guards. Seven cases in the first full backend run failed on stale fixtures or expectations, including a test that had started before its cleanup-job fix; their seven files passed **148/148** after correction before the successful full rerun.

The full frontend suite ran with `node --test --test-concurrency=2` and passed **1419/1419**; frontend lint and build passed, with the existing Vite large-chunk warning. The deletion confirmation was inspected in Chrome using an isolated frontend fixture with fake API responses, at desktop size and at a truly emulated 360×800 viewport; no real delete request was made. `git diff --check` passed. The isolated PostgreSQL bridge supports only one connection and therefore does not establish real two-transaction locking behavior. Cloudinary provider tests mock HTTP, so provider behavior has not been verified live.

### Independent review

KẾT LUẬN: **DUYỆT**

Phạm vi: thay đổi chưa commit liên quan BLD-13/D-71 · 61 file · +1629/-102 dòng tại thời điểm rà. Số dòng gồm toàn bộ diff của các file dùng chung. Không rà các thay đổi ChatWidget và wizard đang được thực hiện riêng.

#### Lỗi chặn

Không còn phát hiện lỗi chặn trên phiên bản đã rà.

#### Nên sửa

1. `Source/backend/test/fixtures/pglite-wire.mjs:76` – Bộ Prisma/PGlite chỉ dùng một kết nối, nên chưa chứng minh được tranh chấp khóa giữa các giao dịch. Nên bổ sung kiểm thử với PostgreSQL cô lập có ít nhất hai kết nối cho các cặp xóa tòa–tạo hợp đồng, đổi mã–gửi tư vấn và hai worker dọn ảnh.
2. `Source/backend/src/modules/buildings/building-deletion.postgres.spec.ts:82` – Kiểm thử quyền replay gọi trực tiếp helper. Nên bổ sung kiểm thử qua service hoặc HTTP để xác nhận toàn bộ đường gọi cũng từ chối manager đã mất quyền. (Chủ phiên đã bổ sung kiểm thử qua `PricingService` sau nhận xét này.)

#### Ghi chú

Các phát hiện trong lượt rà đã được sửa trong source: task tư vấn giao chéo, mã cũ sau đổi tên, lựa chọn tòa theo ID, quyền replay, quota lịch xem trong test, phiên bản khi lưu trữ, trạng thái dọn ảnh và kiểm kê ảnh chỉ số tải muộn. Queue dọn ảnh hiện lưu tiến độ từng mục để tiếp tục sau lỗi.

A-78 và A-79 là các giả định mới cần được nêu trong báo cáo của chủ phiên. Tôi **không tự chạy test**, không truy cập cơ sở dữ liệu thật hoặc Cloudinary. Test provider dùng HTTP giả lập; vì vậy chưa xác nhận tương tác thực tế với Cloudinary.

#### Đã kiểm

Đã đọc controller, service và helper xóa tòa; khóa và marker; logic replay, quota, nhận diện tòa; job và helper dọn ảnh; giao diện Boss và form tư vấn; các test liên quan. Đã đối chiếu D-71, BLD-06/13, VIEW-02, INQ-03, API-05, SCOPE-02, PUB-04 và RPT-04/06 trong `docs/spec/`.

#### Rà lại thay đổi bổ sung

KẾT LUẬN: **DUYỆT**

Phạm vi: hai thay đổi chưa commit được yêu cầu rà nhanh · 2 file · +213/-0 dòng; số dòng gồm toàn bộ file test mới.

**Lỗi chặn:** Không phát hiện lỗi chặn.

**Nên sửa:** `Source/backend/test/fixtures/pglite-wire.mjs:76` – PGlite dùng một kết nối nên chưa chứng minh được việc sửa cài đặt và xóa tòa tranh khóa thực tế. Nên kiểm tra thêm bằng PostgreSQL cô lập với hai kết nối.

**Ghi chú:** Test mới gọi `PricingService` thật cho cả hai loại replay và kiểm tra kết quả trước, sau khi gỡ quản lý. Bản ghi replay được tạo sẵn trong fixture. Tôi chỉ đọc mã và test, không tự chạy test.

**Đã kiểm:** `Source/backend/src/modules/settings/building-settings.controller.ts`, `Source/backend/src/modules/buildings/building-deletion.postgres.spec.ts`, cùng các hàm khóa, replay giá và luồng xóa tòa liên quan.

### Manual verification

In an isolated test environment, as Boss: create a never-rented building with rooms and a viewing, inspect its deletion preview, confirm deletion and check the resulting list and cleanup status. For a building with contract history, verify that deletion is unavailable, HOLD/ACTIVE blocks archive, and a closed contract allows archive and restore with manager reassignment if needed. Compare occupancy and revenue before/after archiving. Do not run a permanent-delete test against a real building or real Cloudinary assets.

Assumptions: A-78 is the confirmation and asynchronous photo-cleanup behavior; A-79 is the replay and immutable-building-ID protection. Suggested commit for the owner: `feat(buildings): delete unused and archive historical buildings (BLD-13/D-71)`.

## 13/12/2026 · Building creation interface (BLD-11, ROOM-12)

- Files: `BuildingWizard.tsx`, `BuildingForm.tsx`, `BuildingSetupStep.tsx`, `buildings.css`, `BulkRoomsDialog.tsx`, the rooms `schemas.ts` and `staff-rooms.css`, `EditDialog.tsx`, the staff translation dictionary, `mb-building-wizard.test.mjs` and `mb-no-model-create-flow.test.mjs`. The spec and lesson were updated in `11-buildings-rooms.md` and `LESSONS.md`.
- The Boss wizard uses the owner’s three screens. Step 2 validates its draft and advances to the room editor. Step 3 provides “Tạo tòa”, room entry by floor and first-room attribute copying. Room codes are entered manually. Room drafts survive back navigation, and an empty list still permits creating a building under A-63.
- The building and room batch use the existing two requests (A-61). A room failure leaves the saved building and room draft available for a room-only retry. The A-76 building recovery also retains the current room draft while the wizard stays open.
- Verification: 27/27 focused frontend tests after fixing a test that submitted before the active step changed. The full frontend run before that test fix was 1415/1419. The three public tests outside this workflow reproduced on isolated rerun (quick-viewing confirmation, translated floor count and public building directory). Lint and production build passed. Desktop and 360 px visual verification could not be completed because the in-app browser could not reach the local preview and Computer Use does not support URL policy enforcement in Cốc Cốc.
- Manual check: open Nhà & phòng → Thêm tòa as Boss. Confirm that step 2 shows “Tiếp tục”, then add a room by floor and verify its draft survives going back. Confirm that step 3 shows “Tạo tòa”, and check the same flow at 360 px.

## 13/12/2026 · Match the building wizard to the supplied designs (BLD-11, ROOM-12, KIT-05)

- Isolated the wizard from the property page's 660 px dialog and generic field-grid rules, restored the design's warm palette, and adjusted the information, services and room steps to match the supplied screenshots. The current step and footer remain visible while the form scrolls.
- Compacted the source services and building settings into two columns. Electricity and water rates show their current tiers in summary cards and expand for editing. Room entry shows the table at the supplied desktop width, with selectable room features, a compact photo uploader and formatted integer prices. Blank room entries remain blank.
- Files: `ImageUploader.tsx`, `rooms.css`, `BuildingForm.tsx`, `BuildingLocationPicker.tsx`, `BuildingSetupStep.tsx`, `BuildingWizard.tsx`, `buildings.css`, `fields.tsx`, `property-workspace.css`, `BulkRoomsDialog.tsx`, `staff-rooms.css`, `shared/i18n/staff.ts`, `mb-building-wizard.test.mjs`, `LESSONS.md` and this progress file.
- Checks: frontend lint and build passed. The full frontend test list passed 1421/1421 using two test workers. After the final room-feature accessibility adjustment, the related building, room and form checks passed 57/57. `git diff --check` passed.
- Browser check: exercised all three steps with fake API responses at the normal desktop size and 1006 px, expanded and edited a utility rate, entered formatted prices, and checked the room-feature controls. At 360 px the document and dialog body had no horizontal overflow. The preview used a fake map and did not write to the real database.
- Manual check: as Boss open Nhà & phòng → Thêm tòa, choose a source, review the three steps and compare them with the supplied images. Open “Chỉnh sửa” on a rate and edit it, then add a room and choose its features. “Tạo tòa” appears in step 3.
- Existing assumptions A-61, A-63 and A-75 still govern the separate building and room requests, optional rooms and retention of the room draft during navigation. Suggested commit: `fix(buildings): match creation wizard design (BLD-11, ROOM-12, KIT-05)`.

## 13/12/2026 · Building detail interface (UI-13, BLD-09, BLD-13)

- The owner supplied the detail-page reference. The page now places its identity and actions above the building information and services on the left and Boss-only setting cards on the right; the columns stack on narrow screens. Archive, restore, deletion confirmation, manager scope and the existing editors are retained. The two shared panels opt into this layout only on the detail page, so their creation-wizard layout remains separate.
- Setting cards show the existing bank and contact fields, including placeholders for missing values. A missing contract template is shown as “Chưa nhập”, not as an official template. No schema, dependency, backend or real data changed.
- Files: `BuildingDetailPage.tsx`, `BuildingLockControl.tsx`, `ServicesPanel.tsx`, `BuildingSettingsPanel.tsx`, `property-workspace.css`, the staff translation dictionary, `mb-building-settings.test.mjs`, `mb-building-deletion.test.mjs`, `ui-21-discovery-header.test.mjs` and `docs/spec/30-frontend.md`.
- Verification: frontend lint and build passed (Vite retained the existing large-chunk warning); the full frontend suite passed **1421/1421** with `--test-concurrency=2`; the focused building, settings, deletion and wizard suites passed **65/65**. The previous full run was 1420/1421 because an unrelated public-header test interacted before React had rendered the navigated route. The test now waits on a route probe, and its five tests passed in three separate runs before the successful full rerun.
- Chrome rendered the real detail component with isolated fake API data at 1280 px, 1024 px and an emulated 360 px; the information/settings cards stayed within the viewport, and archive confirmation plus the populated bank editor opened at all three widths. This was a fixture, not a production-browser walkthrough. Manual check: as Boss open Nhà & phòng → a building; inspect the cards, open and cancel the edit/archive/delete dialogs, and check the stacked layout on a phone. As a manager confirm Boss-only controls and settings stay hidden.
- New assumptions: none. Suggested commit for the owner: `style(buildings): refresh building detail layout (UI-13, BLD-09, BLD-13)`.

## 13/12/2026 · Recheck all building-creation steps (BLD-11, ROOM-12, KIT-05)

- Compared each step with its supplied reference. Removed inherited dialog padding and compacted the information fields so the complete form fits at 1006 × 720. Kept the public description and internal note as separate fields. The service step no longer shows disabled add-rate buttons for rates already present; a removed rate can still be added again.
- Gave the room step the reference's two-line heading and completed/current step indicators, a compact price-date label with an accessible hint, and tighter room-feature controls. Step 2 still has “Tiếp tục”; “Tạo tòa” is visible only in step 3. Existing navigation, draft retention and the separate building/room requests remain in place.
- Files changed in this recheck: `BuildingWizard.tsx`, `BuildingSetupStep.tsx`, `buildings.css`, `BulkRoomsDialog.tsx`, `staff-rooms.css`, `shared/i18n/staff.ts`, `mb-building-wizard.test.mjs`, `LESSONS.md` and this progress file.
- Checks: the full frontend test list passed **1421/1421** with two workers; the focused building, room and field tests passed **57/57**. `npm run lint`, `npm run build` and `git diff --check` passed; Vite reported its existing large-chunk warning.
- Browser check: all three steps were compared at 1006 × 720, and their page and dialog body had no horizontal overflow at 360 px. Tested removing and re-adding a utility rate and returning to previous steps. The isolated preview used fake API responses and a fake map, so this was not a real database or production walkthrough.
- Manual check: as Boss, open Nhà & phòng → Thêm tòa. Compare the information and services screens with the references, proceed to the room list, and confirm that only the last step shows “Tạo tòa”. Try adding a room and returning to earlier steps. Existing assumptions A-61, A-63 and A-75 still apply; no new business assumptions. Suggested commit: `fix(buildings): align three-step wizard with designs (BLD-11, ROOM-12, KIT-05)`.

## 13/12/2026 · White building wizard (BLD-11, ROOM-12)

- Updated buildings.css, staff-rooms.css and BulkRoomsDialog.tsx. The three steps share a white dialog surface and footer. The room grid places its remove action in the final column on wide screens.
- Frontend tests passed 1421/1421 with two workers. Lint and production build passed. In headless Chrome with fake API responses and map tiles, all three steps had white surfaces and no horizontal overflow at 1006 and 360 px. Adding and removing a draft room passed at both widths.
- Manual check: open Nhà & phòng → Thêm tòa and continue to the room list. No new business assumptions.
