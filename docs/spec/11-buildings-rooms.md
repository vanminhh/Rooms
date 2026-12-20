# 11 · Buildings, rooms, services

Modules: `buildings`, `rooms`. Tables: `buildings`, `rooms`, `room_images`, `services`.

## Buildings

- **BLD-01** Only Boss creates buildings and sets `code`, `name`, `address`, `ward`, `water_mode`, `due_days`, `manager_id`. New addresses use a current Hà Nội ward/commune and no district; old district/ward values remain until Boss edits the address (D-66).
- **BLD-02** An assigned manager may edit the amenities, public description and staff planning details of their own buildings. Boss may also set these details at creation. Floor count (positive integer), planned room count (nonnegative integer) and internal note are optional. A missing PATCH field preserves its value and null clears it. Planned counts do not create or limit room records. Staff see actual room counts separately.
- **BLD-03** Assigning a manager: target must be an active MANAGER. A manager can manage any number of buildings. Each building has at most one manager (D-18). `manager_id = null` is allowed. The Boss may also start an assignment from a manager's account detail (ACC-13); it is the same `PATCH /buildings/:id`, with the same rules and audit.
- **BLD-04** Public contact of a building = its active manager's `contact_phone`/`zalo_url`/`facebook_url`; if none, the building's `default_contact` override, then `settings.default_contact` (D-56). "None" also covers: no manager, an inactive manager (AUTH-08), and an active manager without `contact_phone` (owner 01/11/2026). The manager's login phone is never shown. Computed at read time, never copied.
- **BLD-05** Vacancy listings require an active building with at least one rentable room (ROOM-05). An active building's inventory page remains available even with no vacancies or rooms (PUB-08). Rented apartments are shown and open for public details only when approved ELECTRIC and WATER rates are in effect; otherwise they are hidden (owner, 12/12/2026, D-63). Designated parking rooms are excluded.
- **BLD-06** `code` is 2–6 characters `A-Z0-9` (DB `buildings_code_format`); the BE upper-cases input. Only Boss locks (`is_active = false`) or unlocks a building, and only when no room has a HOLD/ACTIVE contract (same as ROOM-04). Locking also sets `manager_id = null` (audit `building.manager_change`); after unlocking, Boss assigns a manager again (owner 01/11/2026). NEW/CONFIRMED viewings are kept (VIEW-13).
- **BLD-08** (owner 12/11/2026, D-32; Phase Extra EX-5) `amenities` is chosen from one fixed list shared by all buildings, so guests can filter by it (owner 12/11/2026, Q-11): `ELEVATOR` "Thang máy", `PARKING` "Chỗ để xe", `SECURITY` "Bảo vệ", `CAMERA` "Camera", `SHARED_WASHER` "Máy giặt chung", `DRYING_AREA` "Sân phơi", `FINGERPRINT_LOCK` "Khóa vân tay", `FREE_HOURS` "Giờ giấc tự do". Each item also has an English label (LOC-04). Free text typed before the change is kept and shown to staff as "Tiện ích cũ (chưa chọn lại)" until they choose from the list; it is never converted automatically and never used by the filter.
- **BLD-07** Staff lists hide locked buildings and locked rooms by default; `?includeInactive=true` shows them: "Hiện tòa đã khóa" (Boss; managers never see locked buildings, SCOPE-02) and "Hiện phòng đã khóa" (staff in scope).
- **BLD-09** The Boss may override `bank_account`, `contract_template`, and `default_contact` per building; all other settings stay global. Missing overrides fall back to the global value. The building settings API validates each value like the global API, rejects other keys, and audits changes. "Dùng form chung" removes the override (D-56, A-54).
- **BLD-10** A Boss may create a building together with an explicit list of services, current-day rates and settings overrides in one transaction. If any item is invalid none are created. The BE never reads or copies a source building; it validates the final values submitted by the FE. Boss prices are approved immediately (D-58, PRC-04, RATE-07).
- **BLD-11** Building creation uses three steps: information, editable services and prices, and rooms. An optional source only prefills amenities, water mode and due days in step 1, active services and their current rates in step 2, and its explicit building overrides. ELECTRIC and WATER rates are included only when selected. Everything remains editable; names, address, location, image, manager, planning fields and description are not copied. Water price is left as prefilled even if water modes differ, without a warning (owner decision, 12/12/2026). After creating the building, the separate bulk-room step can be retried or deferred without creating the building again (A-61, A-63). Completed steps can be reopened: after creation, the Boss edits the saved building and saves service, price or settings changes through their existing individual workflows, while the unsaved room draft remains available when returning to step 3 (D-69, A-75). An uncertain creation result is recovered using the original idempotency key or checked against the building list before starting again (A-76).
  Steps 1 and 2 use “Tiếp tục”. Step 3 lets the Boss edit the room draft by floor and is the first step to offer “Tạo tòa” (owner 13/12/2026, BLD-11). Validate any drafted rooms before submitting the building and setup. After successful building creation, submit the room batch when present. If the room batch fails, keep the draft and offer “Lưu phòng” for the saved building. “Tạo nhanh theo tầng” adds draft rows with the selected floor and leaves room codes for the Boss to enter (ROOM-12).
- **BLD-12** Boss enters the building address, sees its automatically searched position on Geoapify, adjusts the pin and confirms the coordinates, and may upload one exterior photo. Both coordinates are required on creation and together must be in range. Existing buildings may have no coordinates; a PATCH that omits them preserves them. Image metadata is verified by FILE-02 and only Boss may change location or photo (D-61, D-64, D-65, A-66..A-73).
- **BLD-12 / D-66** Boss selects the current ward/commune, enters the house number and street and confirms the searched or manually adjusted position. Any real change of street, ward or legacy district requires both coordinates on PATCH; sending the same coordinates after explicit confirmation is valid. An unchanged old address and its coordinates remain intact when other fields change.
- **BLD-12 / D-68** Boss can type without accents to filter ward/commune names. When confirming a location, apply the house number and street identified by the map even if they differ from the typed text. Warn about a different map ward but allow confirmation; the selected ward stays under Boss control. Apply A-74 for incomplete matches and unchanged old addresses.
- **BLD-12 / D-66** The Boss editor sends the building's `updatedAt` as `expectedUpdatedAt` when saving. Under the building row lock, a stale version returns `CONFLICT_STATE` with a reload instruction; an open draft is not reset by background refetches. Older API clients may omit this optional version field.
- **BLD-13 / D-71** Only Boss can permanently delete a building that has never had a contract in any status. Recheck this inside the deletion transaction. Rooms, room prices, services, rate plans, building settings, viewings, public inquiries, independent tasks, announcements, meter readings and building conversations may be removed with it. Stop and retain tasks originating in deleted inquiries, detaching them from the deleted building if necessary; retain group messages and audit records. Images are cleaned up after commit. A building with any contract history may only be archived/restored through BLD-06; its contracts and financial history remain intact. Codes of deleted buildings may be reused.

## Rooms

- **ROOM-01 / PUB-04** Boss and assigned managers may store a separate internal note for each room. Internal notes and building planning details are staff-only and never enter the public description or tenant-facing projections. Under D-70, the entered building floor count is also returned by public building detail; planned room count and internal notes remain staff-only.

- **ROOM-01** Managers and Boss create/edit rooms in scope: `code` (unique in building), `floor`, `area_m2`, `max_occupants`, `furniture`, `description`, images. Reducing `max_occupants` below the active occupant count defined by DB-B6/CON-13 is refused in the same transaction with 409 `CONFLICT_STATE` (owner 04/11/2026).
- **ROOM-02** `rooms.price` is never written by the room form. A new room has `price = null` until a room price proposal is approved ([12-pricing.md](12-pricing.md)).
- **ROOM-03** `under_maintenance` can be toggled only when the room has no HOLD/ACTIVE contract.
- **ROOM-04** Deactivate (`is_active = false`) only when no HOLD/ACTIVE contract. Never delete a room separately; D-71 permits deleting the rooms of an eligible building together with it.
- **ROOM-05** A room is **available to rent** iff room active, building active, not under maintenance, `price` not null, no HOLD/ACTIVE contract, **and** the building has an ELECTRIC and a WATER rate in effect today (RATE-06). Public search, saved rooms, the viewing calendar and booking use this rule. Read-only inventory details follow UI-25.
- **ROOM-05 / PUB-01** (owner, 06/12/2026): exclude exact room codes `101` and `102` in buildings CG01, DD01 and HM01 from public availability, including room counts and direct links.
- **ROOM-05 / D-71** The three parking exclusions, historic models and sample photos follow the original building identity rather than a reusable code. A replacement building with the same code does not inherit them; a renamed original retains its identity.
- **ROOM-06** `code` stays unique in the building also for locked rooms; the duplicate error says "Mã phòng đã có trong tòa (kể cả phòng đã khóa)". A room cannot be created in a locked building (`CONFLICT_STATE`).
- **ROOM-07** Images: at most 10 per room, JPG/PNG/WebP, uploaded directly to Cloudinary with a signature from `POST /files/sign` (FILE-01, FILE-02). The FE rejects files over 5 MB before upload (Cloudinary cannot sign a size limit). Each attached image stores a unique, verified Cloudinary `asset_id` (FILE-02). Deleting an image deletes the `room_images` row (no history) and then requests Cloudinary destroy by that immutable `asset_id`; a Cloudinary failure is logged and does not block. A late destroy must not remove a new asset that reuses the old `publicId`. Order by `sort_order`. Owner decision Q-P24-9, 03/11/2026.
- **ROOM-08** Public room detail shows the deposit = 1 month of the current price, and `monthlyEstimate` (A-05, owner 01/11/2026) = `price` + every active ROOM service + every active PERSON service × 1 + water × 1 person when `water_mode = PER_PERSON`, all at today's rates (RATE-06). Electricity and per-m³ water are not added; their unit prices are listed with "chưa gồm điện, nước – tính theo đồng hồ của phòng". An active service without a rate in effect is not added and is listed as "chưa gồm: <tên> (chưa có giá)". Locked services are left out entirely. Computed by the BE only (UI-06). A PERSON service is listed as "<tên> (1 người)" like water, so a reader can see what to multiply (owner 20/12/2026).
- **ROOM-09** Turning on maintenance (ROOM-03) or locking (ROOM-04) a room that has NEW/CONFIRMED viewings is allowed; the response gives their count so the FE confirm dialog says "Còn N lịch hẹn chưa xử lý" (VIEW-13).
- **ROOM-10** (owner, 08/12/2026) Staff may assign any subset of Studio (`STUDIO`), Nhà ở (`HOUSING`), Căn hộ (`APARTMENT`), Có gác xép (`LOFT`) to a room. An empty list means unclassified. Retain the historical single type and bedroom-count data for compatibility. Balcony, window and pets remain optional per-room flags with null distinct from false.
- **ROOM-11** (owner 27/11/2026, updated 03/12/2026) The staff room grid (`GET /rooms`, staff in scope) gives each "Đang thuê"/"Đã cọc" room `occupancy: { contractId, contractStatus, signerName, signerPhone, occupantCount }` from its ACTIVE contract, else its HOLD contract: the signer's name and phone, and `occupantCount` = occupants of that contract with `move_out_date IS NULL OR move_out_date >= today` (Asia/Ho_Chi_Minh; people moving in later are counted, so a HOLD room shows who will move in). Other rooms get `occupancy: null`. Never any CCCD data on the grid. The card shows the signer's name, phone and "N/max người". The room inspector opens "Thành viên phòng" to view and add occupants via the scoped contract operations (CON-13).
- **ROOM-12** Only Boss may create 1–60 rooms in one request for an active building. Codes are entered by hand and must be unique within the request and against all existing rooms, including locked rooms. Validate all rows and return all row errors; on any error create none. Room and optional approved prices are atomic, use the existing room and pricing validation and audit, and share one effective date (A-55/56). The UI adds an empty row with "Thêm phòng" and copies editable attributes and price, never room code, with "Áp dụng giống phòng đầu" (D-57).

### Public listing

- **PUB-01** `/public/rooms` lists only public rooms (ROOM-05). Default sort: price ascending; "Mới nhất" = most recently approved current price first. `/public/featured-rooms` = the 6 public rooms whose current price was approved most recently.
- **UI-25 / PUB-04** (owner, 07/12/2026; D-63, 12/12/2026) The building page requests `GET /public/buildings/:id?includeInventory=true`. Alongside rentable `rooms`, `unavailableRooms` lists the building's other active apartments, except that ACTIVE rooms are hidden while either current utility rate is missing. On the room card ACTIVE reads “Đã thuê”, HOLD reads “Đã cọc”, maintenance reads “Bảo trì” and an unpriced vacant room reads “Chưa mở thuê”. A visible rented card opens `/phong/:id` with the apartment's photos, public description and published price. A missing price reads “Chưa có giá”. The response excludes staff notes, contracts and resident information. The parking exclusions in ROOM-05 also apply to these views. Only rentable rooms can be saved or booked.
- **PUB-02** The default `/public/rooms/:id` and `/public/buildings/:id` lookups require ROOM-05 and BLD-05 vacancy eligibility. Building inventory mode accepts any active building, including one without rooms, and lists its active apartments with non-rentable ones unavailable (UI-25, PUB-08). An ineligible or missing resource returns 404 `NOT_FOUND`.
- **PUB-03** Rates shown publicly = today's rates (RATE-06). Rates approved for a later date are shown as an extra line "Từ dd/mm/yyyy: …".
- **PUB-04** Public responses never include internal fields (user ids, phone of login, review notes, proposal data).
- **PUB-05** Successful `GET /public/*` responses carry `Cache-Control: public, max-age=0, s-maxage=60`: the CDN (DEP-06) may serve them for 60 s, browsers always ask again. Exception: `/public/buildings/live-directory`, the by-code building inventory and room/building detail with `includeInventory=true` carry `no-store` because the interface polls them (A-77). Error responses and every non-GET carry `Cache-Control: no-store`. Nothing about one person (own viewings, account) is ever served under `/public/*`; it lives under `/me/*`, which is never cached. The free hours of a room (VIEW-21) are public and may be up to 60 s old; the booking itself re-checks the hour (VIEW-16) (owner 12/11/2026). So a new price, a locked room or a newly listed room may show publicly up to 60 s late, including PUB-02's 404 (owner 04/11/2026). Staff and tenant routes are never cached.

- **PUB-06** (owner 12/11/2026, D-32; Phase Extra EX-5) Extra filters on `/public/rooms`, all optional and combined with AND: `minArea`, `maxArea` (m²), `minOccupants` (`max_occupants` ≥ value), `floor`, `amenities` (building has every listed code, BLD-08), `balcony`, `window`, `pets` (`true` only), `roomType`. The single roomType selection matches any room containing that label. Shared legacy bedroom-count links still filter by the historical type. Filters run in the query before paging, on top of ROOM-05. A room whose value is "chưa nhập" does not match a filter on that field. Unknown codes → `VALIDATION_FAILED`. The filter options come from `GET /public/filters` (amenity and room-type lists with labels), not from sample data.
- **PUB-07** (UI-22) Optional `q` matches all search words across room code, building name, address, ward and district, ignoring case and Vietnamese accents. Apply it alongside ROOM-05 and all existing filters before counting, sorting and paging. The read-only `POST /public/rooms/saved` accepts device-saved room IDs in the body and applies the same search and public eligibility rules (PUB-05).
- **PUB-08** `GET /public/buildings` lists all active buildings with their public id, code, name, address, ward, district, coordinates and exterior photo URL. It never returns staff-only fields. Active buildings without rentable rooms or coordinates remain in this directory; BLD-05 and ROOM-05 still govern rental listings and bookings. PUB-05 caching applies (D-61, A-69).
- **PUB-08 / A-77** `GET /public/buildings/live-directory` returns the same public directory without shared caching for the model explorer's regular refresh.
- **PUB-08 / D-70** Public building detail, including the by-code inventory view, returns the entered `floorCount` or `null`. It never returns the planned room count or internal notes. It does not imply any basement count.
- **PUB-08 / D-66** Public location controls filter by ward/commune. Existing ward names remain selectable until Boss updates the corresponding building. Legacy district fields and district-filter URLs remain supported for older clients.

### Room status

Derived, never stored. Priority top to bottom:

| Status | Vietnamese | Condition |
|---|---|---|
| ACTIVE contract exists | "Đang thuê" | contract status ACTIVE |
| HOLD contract exists | "Đã cọc" | contract status HOLD |
| Maintenance | "Bảo trì" | `under_maintenance` |
| Otherwise | "Trống" | |

## Services

- **SVC-01** Each building has its own service catalog: `name` unique in building, `unit` = `ROOM` (per room), `PERSON` (per occupant), `VEHICLE` (per vehicle). Example seed: "Wifi" ROOM, "Rác" PERSON, "Gửi xe máy" VEHICLE, "Gửi xe điện" VEHICLE.
- **SVC-02** Boss creates/deactivates services. Their prices are rate plans of kind `SERVICE` (approval flow).
- **SVC-03** Water per person is NOT a service; it is the WATER rate plan when `water_mode = PER_PERSON`.
- **SVC-04** A locked service (`is_active = false`) is hidden publicly, left out of ROOM-08, and cannot get a new rate plan (`VALIDATION_FAILED`). A service without a rate in effect shows "Chưa có giá" to staff.
- **SVC-05** Seed adds "Gửi xe điện" (VEHICLE) at 150.000 đ/xe/kỳ to every seeded building as an approved rate plan (owner 01/11/2026, temporary – Boss can change it through the approval flow).

## API

| Method | Path | Who |
|---|---|---|
| GET | `/public/locations` | public – districts/wards that have public rooms, with counts |
| GET | `/public/buildings` | public – all active buildings with public location/photo fields (PUB-08) |
| GET | `/public/rooms?district&ward&buildingId&minPrice&maxPrice&sort&page` + `minArea&maxArea&minOccupants&floor&amenities&balcony&window&pets&roomType` | public – only public rooms (ROOM-05, PUB-01); extra filters PUB-06 |
| GET | `/public/filters` | public – amenity and room-type lists with labels (PUB-06) |
| GET | `/public/rooms/:id` | Public photos, room and building details, contact and rates. Rentable rooms include the deposit and `monthlyEstimate` (ROOM-08). Optional `includeInventory=true` also admits ACTIVE rooms with their rented status and published details. |
| GET | `/public/buildings/:id` | Public building, rates and rentable rooms. Optional `includeInventory=true` includes the other active apartments and keeps a fully occupied building viewable. |
| GET | `/public/featured-rooms` | public – PUB-01 |
| GET/POST/PATCH | `/buildings` | staff (POST, assignment fields, lock: **Boss**; managers: `amenities`, `description` only) |
| GET/DELETE | `/buildings/:id/deletion-preview`, `/buildings/:id` | Boss – preview counts and permanently delete only when D-71 permits; archive/restore uses PATCH |
| GET | `/buildings/deletion-cleanups` | Boss – pending photo cleanup status without asset identifiers or URLs |
| GET/POST/PATCH | `/rooms`, `/rooms/:id/images` | staff in scope |
| POST | `/rooms/bulk` | Boss – 1–60 rows, all-or-nothing (ROOM-12) |
| GET/PATCH/DELETE | `/buildings/:id/settings` (`DELETE /:key`) | Boss – per-building overrides (BLD-09) |
| GET | `/rooms/:id` | staff in scope – chi tiết phòng: như `/rooms` + `furniture`, `description`, `images` (ROOM-07) và `pendingViewingCount` (ROOM-09, VIEW-13) |
| GET/POST/PATCH | `/services` | GET staff; POST/PATCH **Boss** |
| POST | `/files/sign` | staff in scope (FILE-01) |

Public controllers live in the module that owns the data (`buildings`, `rooms`); there is no `public` module.

## Acceptance

- [ ] A room with `price = null` never appears in `/public/rooms`.
- [ ] Creating a HOLD contract removes the room from public lists in the same transaction.
- [ ] Manager cannot change a building's `code`, `address` or `manager_id` (403).
- [ ] Building with manager deactivated shows Boss's contact publicly.
- [ ] A building without an ELECTRIC or WATER rate in effect has no public rooms (ROOM-05).
- [ ] Locking a building sets `manager_id = null`; that manager can then be assigned another building (BLD-06).
- [ ] A manager cannot get an upload signature for a room in another building (FILE-01); a `publicId` outside the room's folder is rejected (FILE-02).
- [ ] `monthlyEstimate` for a PER_M3 and a PER_PERSON building matches ROOM-08 by hand.
- [ ] `/public/rooms?balcony=true&minArea=25` returns only public rooms with a balcony and ≥ 25 m²; a room with "chưa nhập" balcony is not returned; `meta.total` counts after filtering (PUB-06).
- [ ] A filter never returns a non-public room, and an unknown amenity code returns `VALIDATION_FAILED` (PUB-06, ROOM-05).
- [ ] A building's old free-text amenities are still shown to staff and are not used by the filter (BLD-08).
