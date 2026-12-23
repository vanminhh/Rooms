# 02 · Database

Source files (verified): [schema.prisma](../../Source/backend/prisma/schema.prisma) · [constraints.sql](../../Source/backend/prisma/constraints.sql) · [check-constraints.mjs](../../Source/backend/prisma/check-constraints.mjs). Read `schema.prisma` for exact columns; this file explains the rules. Historical counts are not a count of the current schema.

## Conventions

- **DB-01** Primary key `id Int @default(autoincrement())` on every table (`audit_logs` uses BigInt). `contract_services` has composite PK `(contract_id, service_id)`; `settings` PK is `key`.
- **DB-02** Tables and columns are snake_case in PostgreSQL (`@@map`/`@map`); Prisma fields are camelCase.
- **DB-03** FKs default to `ON DELETE RESTRICT`. Only pure child data cascades: `sessions`, `password_reset_tokens`, `room_images`, `rate_tiers`, `invoice_lines`, `occupants`, `contract_services`, `notifications`, `chat_messages`, `team_messages`, `team_message_photos`, `team_read_marks`, `task_completions`.
- **DB-04** "Same building" is enforced with composite FKs: the child stores `building_id` and references `(id, building_id)` of the parent (`rooms`, `services`, `contracts` each have `@@unique([id, buildingId])`). Applies to `contracts→rooms`, `contract_services→contracts/services`, `vehicles→contracts/services`, `rate_plans→services`, `announcements→rooms`.
- **DB-05** Money `Int` (đồng). Business dates `@db.Date`. Timestamps `@db.Timestamptz`.
- **DB-06** Statuses are Postgres enums. Derived states (room status, overdue) are never stored.
- **DB-07** Prisma cannot declare partial unique indexes, CHECKs or triggers. They live in `constraints.sql`, appended to the first migration. Any later migration that touches those tables MUST keep them.

## Tables

| Group | Table | Purpose | Key rules |
|---|---|---|---|
| Accounts | `users` | Boss, managers, tenants | UK phone, email; only 1 BOSS; phone format CHECK. A deleted account (AUTH-22, D-51) stays as a locked, anonymised row: phone `00` + id on 8 digits, no email or Google link; no schema change |
| | `sessions` | Refresh tokens | UK token_hash |
| | `password_reset_tokens` | Email reset links | UK token_hash, single use |
| Buildings | `buildings` | Mini apartment buildings | UK code (`^[A-Z0-9]{2,6}$`); trigger: manager is active MANAGER without an assignment limit |
| | `rooms` | Rooms | UK (building_id, code); `price` null = not approved, not public |
| | `room_images` | Photos | |
| Pricing | `room_prices` | Proposals + history of room price | 1 PENDING per room |
| | `services` | Per-building service catalog | UK (building_id, name); unit ROOM / PERSON / VEHICLE |
| | `rate_plans` | Dated rate for ELECTRIC, WATER or a SERVICE | service_id iff kind = SERVICE; 1 PENDING per (building, kind, service); 1 APPROVED per day |
| | `rate_tiers` | Tiers of a rate plan | UK (rate_plan_id, tier_no); `up_to` null = last tier |
| Contracts | `viewings` | Viewing appointments | UK contract_id; phone CHECK |
| | `contracts` | Central table | UK code; composite FK to room; trigger tenant is TENANT; term ≥ 3; ACTIVE needs signed_at + moved_in_at; one non-cancelled renewal per previous_contract_id (D-72). M1 limits each room to one ACTIVE or initial HOLD contract and lets a renewal on HOLD coexist with its ACTIVE predecessor. |
| | `contract_services` | Services chosen at signing | same building |
| | `occupants` | People living in the room incl. signer | 1 signer per contract |
| | `vehicles` | Registered vehicles | same building; plate unique while active |
| | `requests` | Incidents and requests | status valid per type; cost only on INCIDENT; 1 pending MOVE_OUT/RENEW per contract |
| Money | `meter_readings` | Electric/water readings | BE-P3-20: one opening per contract/kind; ordinary readings unique per contract/room/kind/day, unassigned per room/kind/day. Replaced meter needs old final value. Phase 4 adds an optional indexed invoice_id referencing invoices with ON DELETE RESTRICT. Owner acceptance and deployment evidence recorded in the BE-P3-20 checkpoint |
| | `invoices` | DEPOSIT / MONTHLY / FINAL | 1 non-cancelled per (contract, type, period_no); issued needs dates; a late MONTHLY invoice can keep a due date before issue only when it is the last day of the month following period_end; cancelled needs reason; SETTLED ⇔ settlement_id |
| | `invoice_lines` | Lines | amount = quantity × unit_price; only DEPOSIT_OFFSET may be negative |
| | `bank_transactions` | Webhook payloads | UK (provider, provider_tx_id); invoice_id iff MATCHED/ASSIGNED |
| | `payments` | Exactly one per paid invoice | UK invoice_id, UK bank_transaction_id; source/column consistency; trigger: invoice UNPAID + exact total, then sets PAID |
| | `settlements` | Termination statement | UK contract_id; net = deposit − parts; final invoice iff net < 0 |
| Messages | `announcements` | Staff announcements | room must be in building |
| | `notifications` | Per-user inbox | 1 per (announcement, user) |
| | `chat_conversations` | Tenant ↔ building staff chat (D-53) | UK (tenant_id, building_id); the application exposes one current chat per account (CHAT-50); purge on transfer or 90 days after `last_exchange_at` (CHAT-56, G-05 exceptions) |
| | `chat_messages` | Messages of a chat conversation | cascade with conversation; TEXT ⇔ sender; TEXT needs body or image; SYSTEM has no image |
| | `team_threads` | Group, private bot and staff-to-staff conversations (D-55, TEAM-23) | One GROUP, one BOT_DM per owner, and one STAFF_DM per distinct pair of staff IDs with the lower ID first. Account eligibility is checked by the backend. The former `bot_memory` is retained for the Boss nickname fallback. `memory_after_id` retains the bot DM's earlier context cutoff (TEAM-20/22). |
| | `team_messages` | Messages of a team thread | TEXT ⇔ sender; TEXT needs body or image; BOT and TASK_PROPOSAL have no sender and no image; TASK_PROPOSAL ⇔ `proposal_state` set, and it needs `payload`; body not blank when set; `image_deleted_at` only with an image; rows never deleted (A-45), images destroyed after 90 days (TEAM-18) |
| | `team_message_photos` | Ordered team photos and their individual purge timestamps (TEAM-18/23) | PK (message_id, position), positions 1–5, asset ID unique across all positions. Slot 1 follows the existing message photo and purge fields. Slots 2–5 require a staff direct message with a first photo. |
| | `team_read_marks` | Per-user read mark of a team thread | PK (thread_id, user_id). The optional `last_read_message_id` must belong to the same thread. Existing marks keep their original timestamp. |
| | `team_group_members` | Managers the Boss added to the team group (TEAM-19); the Boss is implicit | PK `user_id`; `is_active`, `updated_by_id`, `updated_at`; no hard delete |
| Work | `tasks` | Tasks given to staff (D-55) | title not blank; UK `source_message_id`; no hard delete (`is_active`, TEAM-13) |
| | `task_completions` | Daily ticks of a DAILY task | PK (task_id, on_date); cascade with the task |
| System | `settings` | Key/value config (no secrets) | `team_bot_memory` stores the shared note map, next note number, context cutoff and bot name (TEAM-20/22). |
| | `audit_logs` | Who did what | |

## Planned changes

The EX-1, EX-5 and EX-6 changes below are included in the owner-accepted Phase Extra (16/11/2026). Applied migration evidence for Phase Extra is in `docs/phase-extra-home101/PROGRESS.md`. Later phases record migration and deployment evidence in their own progress files. Future schema changes still require approval before application, and every change adds scenarios to `check-constraints.mjs`.

| Part | Table | Change | Rule |
|---|---|---|---|
| EX-1 | `users` | enum `Role` gets `GUEST`; `email_verified_at timestamptz null`; `locale` (`vi` / `en`, default `vi`). The first EX-1 migration (`guest_accounts`, applied to the dev database on 12/11/2026) added `phone_verified_at`, which is no longer used; a second migration adds `email_verified_at` | AUTH-11..15 |
| EX-1 | email codes (the table the first EX-1 migration created as `phone_otps`) | email, code hash, tries, expiry, used time | AUTH-13 |
| EX-5 | `rooms` | **Done 13/11/2026** (migration `room_attributes`): `room_type`, `has_balcony`, `has_window`, `pets_allowed`; null = not entered yet | ROOM-10 |
| EX-5 | `buildings` | **No migration.** `amenities` stays one jsonb array: an item in the fixed list is a code, any other item is old free text; the API splits them (`amenities` and `legacyAmenities`) and a save keeps the old text until staff clear it (BLD-08) | BLD-08 |
| EX-6 | `viewings` | Add only `user_id Int null` (owner FK users, ON DELETE RESTRICT), `visit_at timestamptz null`, and status `DONE`; make `visit_date`/`time_slot` nullable; CHECK exact time or both legacy fields; indexes `(user_id, created_at)` and `(visit_at, status)`; partial unique `(user_id, room_id)` for non-null owner and NEW/CONFIRMED. Keep existing rows unchanged. No confirmation/cancellation metadata columns or enums. Guest cancellation clears existing `handled_by_id`; staff sets it. Capacity and cross-building checks are BE transactions, not additional schema | VIEW-01, VIEW-02a, VIEW-04, VIEW-08, VIEW-15, VIEW-16, VIEW-18 |
| Phase 3 | `contracts` | trigger "tenant is TENANT" stays; the BE switches a `GUEST` to `TENANT` in the same transaction before the insert | CON-07 |
| Phase 3 | `contracts`, `occupants` | the signed scan and the two CCCD photos are private Cloudinary assets (D-37): store their verified asset ids instead of URLs (the exact columns and what happens to `signed_scan_url`, `id_front_url`, `id_back_url` are fixed in the part's PLAN.md; ask the owner before the migration) | CON-06, CON-16 |
| Phase 3 | `viewings` | who pressed "Đã gọi" and when, for the viewings cancelled by a deposit (D-39); ask the owner before the migration | VIEW-06 |
| Phase 3 | `meter_readings` | Owner approved schema/migration creation and dev DB application 20/11, then accepted BE-P3-20 after checking without errors: `is_opening` default false; preserve existing rows; partial indexes for one opening per contract/kind and ordinary readings per contract/day (or per room/day when unassigned). Same-day old closing/new opening/new closing coexist. Migration `20261120000000_contract_meter_openings` validated on full offline schema; acceptance and evidence in [checkpoint](../phase-3-contracts/plans/P3-4/CHECKPOINT-BE-P3-20.md). No independent deploy/status output was supplied to Codex | CON-10, MTR-02, BIL-07 |
| Phase 3 | `contracts` | `billing_day` is no longer used: every period is a calendar month (D-40). Whether to drop the column or fix it to 1 is decided in P3-1's PLAN.md; dropping needs the owner's OK before the migration | CON-03 |
| Phase 5 · P5-2 | `contracts` | M1 `20261124000000_renewal_open_room` changes `contracts_one_open_per_room` to `WHERE status = 'ACTIVE' OR (status = 'HOLD' AND previous_contract_id IS NULL)`. A remaining renewal on HOLD reserves the room through the BE guard in BE-P5-06. The status of deployment to dev is recorded in [Phase 5 progress](../phase-5-operations/PROGRESS.md). | D-45 (1), DB-07, CON-17 |
| Change · renew after cancel | `contracts`, `requests` | `20261223000000_renewal_after_cancel` replaces the full unique index on `previous_contract_id` with `contracts_one_live_renewal` (`WHERE status <> 'CANCELLED'`) and removes `payload.contractId` from `RENEW` requests that point at a cancelled renewal. Apply it before deploying the code that relies on it. Applied to dev 23/12/2026; production not yet. | D-72, CON-17, REQ-04 |
| Phase 5 M2 | `requests` | `review_rating` (1–5, INCIDENT), `review_comment`, `review_at`, `review_updated_at`, `review_hidden_reason`, `review_hidden_at`, `review_hidden_by_id` (users FK, SET NULL). Hide requires a rating and paired reason/time. The review API requires CLOSED. | REQ-09 |
| Phase 5 M3 | `invoices` | `archived_at` and `archived_by_id` (users FK) must both be present or both be null. An archived invoice retains its financial status. The pair check prevents physical deletion of a referenced archiver; staff deactivation preserves the link. | D-45 (7), RPT-02 |
| Google login (D-50) | `users` | `google_sub varchar(255) null` unique (`users_google_sub_key`) and `google_email varchar(255) null`; CHECK `users_google_pair` (both null or both set) and CHECK `users_google_sub_not_staff` (`google_sub IS NULL OR role IN ('GUEST','TENANT')`). No backfill. Ask the owner before creating and again before applying the migration | AUTH-17, AUTH-20 |

QA-P5-02 (25/11/2026): 128/128 constraint scenarios passed on embedded PostgreSQL, including M1, M2 and M3. Dev concurrency results are tracked in the [M9 checklist](../phase-5-operations/p5-9-qa-checklist.md).
| Phase 7 · CHAT-50 | `chat_conversations`, `chat_messages`, enum `NotificationKind` | New tables and enum `ChatMessageKind` (TEXT, SYSTEM); `NotificationKind` gets `CHAT_MESSAGE`; CHECKs in `constraints.sql`. Ask the owner before applying the migration; evidence in `docs/phase-7-manager-chat/PROGRESS.md` | CHAT-51, CHAT-56, D-53 |
| Phase 7 · Manager chat replies | `chat_messages` | Optional `reply_to_message_id`. The pair (conversation, source ID) references a message in the same conversation. A CHECK prevents self-replies. Conversation deletion removes sources and replies together. Migration file prepared on 13/12/2026. | CHAT-52, CHAT-56 |
| Account profile · ACC-14 | `users`, enum `Gender` | Enum `Gender` (MALE, FEMALE, OTHER); `users.gender` and `users.date_of_birth date`, both nullable and null on existing rows; CHECK `users_dob_range` (null, or 1900-01-01 up to CURRENT_DATE + 1: CURRENT_DATE is the server's day, the BE checks today in Asia/Ho_Chi_Minh). Migration `20261204000000_user_profile`, applied to the dev DB with the owner's approval on 04/12/2026; offline checker 161/161 | ACC-14, D-54 |
| Phase 8 · TEAM-19 | `team_group_members` | New table (owner 08/12/2026); the migration inserts every MANAGER active at that time. Ask the owner before applying | TEAM-01, TEAM-19 |
| Phase 8 · TEAM | `team_threads`, `team_messages`, `team_read_marks`, `tasks`, `task_completions` | New tables and enums `TeamThreadKind` (GROUP, BOT_DM), `TeamMessageKind` (TEXT, BOT, TASK_PROPOSAL), `TeamProposalState` (PENDING, CONFIRMED, CANCELLED, EXPIRED), `TaskRepeat` (NONE, DAILY); CHECKs and partial unique indexes in `constraints.sql`. Migration `20261208010000_team_chat_tasks` also inserts the single GROUP row. Ask the owner before applying the migration; evidence in `docs/phase-8-team-chat/PROGRESS.md` | TEAM-02, TEAM-12, D-55 |
| Multi-building · MB-1 | `building_settings` | Composite primary key `(building_id, key)`, JSON value, optional updater, update timestamp, FKs to buildings/users. The public settings API permits only the three overridable keys and validates values. The DB enforces the primary and foreign keys; it has no key whitelist CHECK (verified read-only on the configured DB on 13/12/2026). An internal identity marker may be used under D-71 and is never exposed as an override. Ask the owner before schema/migration changes and before applying. | D-56, BLD-09, D-71 |
| Multi-building · MB-6 | `buildings` | Planned nullable `latitude`/`longitude` as Decimal(9,6), exterior photo URL, public ID and unique asset ID. Add paired-coordinate and latitude/longitude range CHECKs and checker scenarios. Existing buildings may keep null coordinates; the BE requires coordinates when creating a new building. Ask the owner before schema/migration changes and before applying. | D-61, BLD-12 |
| Multi-building · address | `buildings` | No schema change. New-format addresses store an empty `district` string; old district values are retained until the Boss edits the address. | D-66, BLD-01/12 |

## Enforced by DB (the BE still validates first and returns a friendly code)

Latest offline `check-constraints.mjs` result is **252/252** on 23/12/2026 with D-72. Older counts below are history.

Latest offline `check-constraints.mjs` result is **115/115** on 24/11/2026 for BE-P5-05 with M1. The 110-case baseline gained five renewal scenarios. The migration chain was also replayed in embedded PostgreSQL with a contract already in the database.

Original coverage includes: second Boss; bad/duplicate phone; 3rd building for a manager (allowed); tenant as manager; delete building with rooms; duplicate room code; 2 pending price proposals; service rate without service; cross-building service rate; contract < 3 months; 2 open contracts per room; room/building mismatch; manager as signer; ACTIVE without move-in; re-rent after end (allowed); tenant with 2 rooms (allowed); 2 renewals from 1 contract; cross-building contract service; 2 signers; cross-building vehicle; duplicate active plate; re-register removed plate (allowed); duplicate unassigned readings same day; meter replacement without old value; 2 invoices same period; cancel + reissue (allowed); cancel without reason; issue without due date; wrong line amount; negative unit price; underpayment; exact payment sets PAID; second payment; webhook payment without transaction; valid webhook (allowed); duplicate webhook; matched transaction without invoice; wrong settlement math; negative net without final invoice; positive net (allowed); 2 pending move-out/renew; incident APPROVED; cost on non-incident; announcement to other building's room; duplicate notification.

## Enforced only by BE (each MUST have a unit test)

- **DB-B1** Contract `rent` = `rooms.price` at creation; renewal `rent` = previous contract rent.
- **DB-B2** `end_date` and period dates follow [16-billing.md#periods](16-billing.md#periods).
- **DB-B3** New reading ≥ previous reading of the same room and kind, unless `is_meter_replaced`.
- **DB-B4** `invoices.total` = sum of its lines. Tiers ascend by `up_to`, last tier `up_to = null`.
- **DB-B5** `contract_services` only reference services with unit ROOM or PERSON; `vehicles.service_id` only unit VEHICLE.
- **DB-B6** Active occupants ≤ `rooms.max_occupants`. When changing a room's limit, count occupants of ACTIVE contracts with `move_in_date <= today` and `move_out_date IS NULL OR move_out_date >= today`, using the business date in `Asia/Ho_Chi_Minh`. An occupant whose move-out date is today still counts through that day. The BE checks and updates the room in one transaction; a lower limit returns 409 `CONFLICT_STATE` (owner 04/11/2026; CON-13).
  - BE-P3-23 / A-26 implementation default for DB-B6 (pending separate owner confirmation): retain the current-day limit check and additionally reject a decrease below the peak of existing HOLD/ACTIVE stay plans from today onward. Occupant writes check their affected date range and move-in checks current/future plans; all keep the room lock. Past peaks do not prevent a limit decrease. This does not change BIL's separate billing departure boundary.
- **DB-B7** Renewal `start_date` = previous `end_date` + 1 day (periods are calendar months, D-40).
- **DB-B8** Building scope and tenant ownership on every read and write.
- **DB-B9** CCCD photo URLs are signed per request and expire in ≤ 5 minutes; each view writes `audit_logs` (`occupant.view_id`).

## Run the DB check

With the backend's existing Prisma/PGlite dependencies installed:

```bash
cd Source/backend
node prisma/check-constraints.mjs . prisma
```

The checker generates fresh SQL from `schema.prisma` with the local Prisma CLI (`migrate diff --from-empty --to-schema-datamodel ... --script`) and applies it plus `constraints.sql` only inside embedded PGlite. It substitutes dummy connection URLs in the CLI child and does not connect to Supabase, apply a migration, overwrite `schema.sql` or edit `.env`. When generation fails it stops rather than testing a stale snapshot. A deliberately supplied SQL-only directory may still provide `schema.sql`. Verified after the QA-P3-02 fix on20/11/2026: **107/107**,exit0. The prior command failed42703 on `called_by_id` because the tracked snapshot predated Phase3; this is separate from migration status on the dev database.

Any schema change MUST keep every scenario passing and SHOULD add a scenario for the new rule. The list above names the first 50; later migrations added theirs (Phase 2: 54, Phase Extra so far: 66).
