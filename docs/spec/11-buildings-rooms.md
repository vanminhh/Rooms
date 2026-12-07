# 11 · Buildings, rooms, services

Modules: `buildings`, `rooms`. Tables: `buildings`, `rooms`, `room_images`, `services`.

## Buildings

- **BLD-01** Only Boss creates buildings and sets `code`, `name`, `address`, `district`, `ward`, `water_mode`, `due_days`, `manager_id`.
- **BLD-02** An assigned manager may edit the amenities, public description and staff planning details of their own buildings. Boss may also set these details at creation. Floor count (positive integer), planned room count (nonnegative integer) and internal note are optional. A missing PATCH field preserves its value and null clears it. Planned counts do not create or limit room records. Staff see actual room counts separately.
- **BLD-03** Assigning a manager: target must be an active MANAGER with fewer than 2 buildings (`MANAGER_MAX_2_BUILDINGS`). `manager_id = null` is allowed. The Boss may also start an assignment from a manager's account detail (ACC-13); it is the same `PATCH /buildings/:id`, with the same rules and audit.
- **BLD-04** Public contact of a building = its active manager's `contact_phone`/`zalo_url`/`facebook_url`; if none, Boss's (`settings.default_contact`). "None" also covers: no manager, an inactive manager (AUTH-08), and an active manager without `contact_phone` (owner 01/11/2026). The manager's login phone is never shown. Computed at read time, never copied.
- **BLD-05** Vacancy listings require an active building with at least one rentable room (ROOM-05). Its direct inventory page also opens when an active apartment has an ACTIVE or HOLD contract, including when zero vacancies remain (owner, 07/12/2026). Both views require approved ELECTRIC and WATER rates in effect and exclude designated parking rooms.
- **BLD-06** `code` is 2–6 characters `A-Z0-9` (DB `buildings_code_format`); the BE upper-cases input. Only Boss locks (`is_active = false`) or unlocks a building, and only when no room has a HOLD/ACTIVE contract (same as ROOM-04). Locking also sets `manager_id = null` (audit `building.manager_change`) so the manager can take another building; after unlocking, Boss assigns a manager again (owner 01/11/2026). NEW/CONFIRMED viewings are kept (VIEW-13).
- **BLD-08** (owner 12/11/2026, D-32; Phase Extra EX-5) `amenities` is chosen from one fixed list shared by all buildings, so guests can filter by it (owner 12/11/2026, Q-11): `ELEVATOR` "Thang máy", `PARKING` "Chỗ để xe", `SECURITY` "Bảo vệ", `CAMERA` "Camera", `SHARED_WASHER` "Máy giặt chung", `DRYING_AREA` "Sân phơi", `FINGERPRINT_LOCK` "Khóa vân tay", `FREE_HOURS` "Giờ giấc tự do". Each item also has an English label (LOC-04). Free text typed before the change is kept and shown to staff as "Tiện ích cũ (chưa chọn lại)" until they choose from the list; it is never converted automatically and never used by the filter.
- **BLD-07** Staff lists hide locked buildings and locked rooms by default; `?includeInactive=true` shows them: "Hiện tòa đã khóa" (Boss; managers never see locked buildings, SCOPE-02) and "Hiện phòng đã khóa" (staff in scope).

## Rooms

- **ROOM-01 / PUB-04** Boss and assigned managers may store a separate internal note for each room. Internal notes and building planning details are staff-only and never enter the public description or tenant-facing projections.

- **ROOM-01** Managers and Boss create/edit rooms in scope: `code` (unique in building), `floor`, `area_m2`, `max_occupants`, `furniture`, `description`, images. Reducing `max_occupants` below the active occupant count defined by DB-B6/CON-13 is refused in the same transaction with 409 `CONFLICT_STATE` (owner 04/11/2026).
- **ROOM-02** `rooms.price` is never written by the room form. A new room has `price = null` until a room price proposal is approved ([12-pricing.md](12-pricing.md)).
- **ROOM-03** `under_maintenance` can be toggled only when the room has no HOLD/ACTIVE contract.
- **ROOM-04** Deactivate (`is_active = false`) only when no HOLD/ACTIVE contract. Never delete.
- **ROOM-05** A room is **available to rent** iff room active, building active, not under maintenance, `price` not null, no HOLD/ACTIVE contract, **and** the building has an ELECTRIC and a WATER rate in effect today (RATE-06). Public search, saved rooms, the viewing calendar and booking use this rule. Read-only inventory details follow UI-25.
- **ROOM-05 / PUB-01** (owner, 06/12/2026): exclude exact room codes `101` and `102` in buildings CG01, DD01 and HM01 from public availability, including room counts and direct links.
- **ROOM-06** `code` stays unique in the building also for locked rooms; the duplicate error says "Mã phòng đã có trong tòa (kể cả phòng đã khóa)". A room cannot be created in a locked building (`CONFLICT_STATE`).
- **ROOM-07** Images: at most 10 per room, JPG/PNG/WebP, uploaded directly to Cloudinary with a signature from `POST /files/sign` (FILE-01, FILE-02). The FE rejects files over 5 MB before upload (Cloudinary cannot sign a size limit). Each attached image stores a unique, verified Cloudinary `asset_id` (FILE-02). Deleting an image deletes the `room_images` row (no history) and then requests Cloudinary destroy by that immutable `asset_id`; a Cloudinary failure is logged and does not block. A late destroy must not remove a new asset that reuses the old `publicId`. Order by `sort_order`. Owner decision Q-P24-9, 03/11/2026.
- **ROOM-08** Public room detail shows the deposit = 1 month of the current price, and `monthlyEstimate` (A-05, owner 01/11/2026) = `price` + every active ROOM service + every active PERSON service × 1 + water × 1 person when `water_mode = PER_PERSON`, all at today's rates (RATE-06). Electricity and per-m³ water are not added; their unit prices are listed with "chưa gồm điện, nước – tính theo đồng hồ của phòng". An active service without a rate in effect is not added and is listed as "chưa gồm: <tên> (chưa có giá)". Locked services are left out entirely. Computed by the BE only (UI-06).
- **ROOM-09** Turning on maintenance (ROOM-03) or locking (ROOM-04) a room that has NEW/CONFIRMED viewings is allowed; the response gives their count so the FE confirm dialog says "Còn N lịch hẹn chưa xử lý" (VIEW-13).
- **ROOM-10** (owner 12/11/2026, D-32; Phase Extra EX-5) The room form also has: "Loại phòng" `room_type` (owner 12/11/2026, Q-10: `STUDIO` "Studio", `LOFT` "Có gác xép", `ONE_BEDROOM` "1 phòng ngủ", `TWO_BEDROOM` "2 phòng ngủ"), "Ban công" `has_balcony`, "Cửa sổ" `has_window`, "Cho nuôi thú cưng" `pets_allowed` (set per room, Q-09). Each is optional; "chưa nhập" (null) is different from "không". Rooms created before the change stay "chưa nhập" until staff fill them in; nothing is guessed from `description` or `furniture`.
- **ROOM-11** (owner 27/11/2026, updated 03/12/2026) The staff room grid (`GET /rooms`, staff in scope) gives each "Đang thuê"/"Đã cọc" room `occupancy: { contractId, contractStatus, signerName, signerPhone, occupantCount }` from its ACTIVE contract, else its HOLD contract: the signer's name and phone, and `occupantCount` = occupants of that contract with `move_out_date IS NULL OR move_out_date >= today` (Asia/Ho_Chi_Minh; people moving in later are counted, so a HOLD room shows who will move in). Other rooms get `occupancy: null`. Never any CCCD data on the grid. The card shows the signer's name, phone and "N/max người". The room inspector opens "Thành viên phòng" to view and add occupants via the scoped contract operations (CON-13).

### Public listing

- **PUB-01** `/public/rooms` lists only public rooms (ROOM-05). Default sort: price ascending; "Mới nhất" = most recently approved current price first. `/public/featured-rooms` = the 6 public rooms whose current price was approved most recently.
- **UI-25 / PUB-04** (owner, 07/12/2026) The building page requests `GET /public/buildings/:id?includeInventory=true`. Alongside rentable `rooms`, `unavailableRooms` lists the building's other active apartments. On the room card ACTIVE reads “Đã thuê”, HOLD reads “Đã cọc”, maintenance reads “Bảo trì” and an unpriced vacant room reads “Chưa mở thuê”. A rented card opens `/phong/:id` with the apartment's photos, public description and published price. A missing price reads “Chưa có giá”. The response excludes staff notes, contracts and resident information. The parking exclusions in ROOM-05 also apply to these views. Only rentable rooms can be saved or booked.
- **PUB-02** The default `/public/rooms/:id` and `/public/buildings/:id` lookups require ROOM-05 and BLD-05 vacancy eligibility. The inventory mode follows the read-only conditions above. An ineligible or missing resource returns 404 `NOT_FOUND`.
- **PUB-03** Rates shown publicly = today's rates (RATE-06). Rates approved for a later date are shown as an extra line "Từ dd/mm/yyyy: …".
- **PUB-04** Public responses never include internal fields (user ids, phone of login, review notes, proposal data).
- **PUB-05** Successful `GET /public/*` responses carry `Cache-Control: public, max-age=0, s-maxage=60`: the CDN (DEP-06) may serve them for 60 s, browsers always ask again. Error responses and every non-GET carry `Cache-Control: no-store`. Nothing about one person (own viewings, account) is ever served under `/public/*`; it lives under `/me/*`, which is never cached. The free hours of a room (VIEW-21) are public and may be up to 60 s old; the booking itself re-checks the hour (VIEW-16) (owner 12/11/2026). So a new price, a locked room or a newly listed room may show publicly up to 60 s late, including PUB-02's 404 (owner 04/11/2026). Staff and tenant routes are never cached.

- **PUB-06** (owner 12/11/2026, D-32; Phase Extra EX-5) Extra filters on `/public/rooms`, all optional and combined with AND: `minArea`, `maxArea` (m²), `minOccupants` (`max_occupants` ≥ value), `floor`, `amenities` (building has every listed code, BLD-08), `balcony`, `window`, `pets` (`true` only), `roomType`. They run in the query before paging, on top of ROOM-05. A room whose value is "chưa nhập" does not match a filter on that field. Unknown codes → `VALIDATION_FAILED`. The filter options come from `GET /public/filters` (amenity and room-type lists with labels), not from sample data.
- **PUB-07** (UI-22) Optional `q` matches all search words across room code, building name, address, ward and district, ignoring case and Vietnamese accents. Apply it alongside ROOM-05 and all existing filters before counting, sorting and paging. The read-only `POST /public/rooms/saved` accepts device-saved room IDs in the body and applies the same search and public eligibility rules (PUB-05).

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
| GET | `/public/rooms?district&ward&buildingId&minPrice&maxPrice&sort&page` + `minArea&maxArea&minOccupants&floor&amenities&balcony&window&pets&roomType` | public – only public rooms (ROOM-05, PUB-01); extra filters PUB-06 |
| GET | `/public/filters` | public – amenity and room-type lists with labels (PUB-06) |
| GET | `/public/rooms/:id` | Public photos, room and building details, contact and rates. Rentable rooms include the deposit and `monthlyEstimate` (ROOM-08). Optional `includeInventory=true` also admits ACTIVE rooms with their rented status and published details. |
| GET | `/public/buildings/:id` | Public building, rates and rentable rooms. Optional `includeInventory=true` includes the other active apartments and keeps a fully occupied building viewable. |
| GET | `/public/featured-rooms` | public – PUB-01 |
| GET/POST/PATCH | `/buildings` | staff (POST, assignment fields, lock: **Boss**; managers: `amenities`, `description` only) |
| GET/POST/PATCH | `/rooms`, `/rooms/:id/images` | staff in scope |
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
