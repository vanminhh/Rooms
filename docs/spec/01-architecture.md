# 01 · Architecture

## Stack

| Layer | Tech | Location |
|---|---|---|
| FE | React 19, Vite, TypeScript, React Router, TanStack Query, react-hook-form + zod, Recharts | `Source/frontend/` |
| BE | NestJS 12, TypeScript, Prisma 6, Vitest, oxlint | `Source/backend/` |
| DB | PostgreSQL (Neon or Supabase), pooled `DATABASE_URL` + direct `DIRECT_URL` | schema in `Source/backend/prisma/` |
| Files | Cloudinary (room photos, meter photos, contract PDF/scan; CCCD photos as private/authenticated assets) | – |
| Bank | SePay or Casso webhook ([OPEN] Q-03) | `bank` module |
| Email | transactional email provider (any SMTP/API) | `mailer` module |

## Responsibilities

| | FE | BE | DB |
|---|---|---|---|
| MUST | Render 3 apps; validate forms early for UX; hide actions by role; format money/dates; upload files directly to Cloudinary with a BE-issued signature | Authenticate; authorize role + building scope on every request; validate every input; do all money math; run multi-step flows in one transaction; cron; webhook; email; encrypt CCCD; audit log; map DB errors to error codes | Keys, FKs, unique/partial unique, CHECK, triggers as the last safety net ([02-database.md](02-database.md)) |
| MUST NOT | Compute invoice amounts; decide permissions; hold secrets | Trust FE input; write money changes outside a transaction | Hold business logic that changes often; send email |

## Repository layout

```
Rooms/                       one git repo
├─ CLAUDE.md                 agent context (root)
├─ .claude/                  settings.json, agents/ (planner, reviewer), hooks/agent-guard.mjs
├─ assets/                   raw source assets: logos, fonts, mockup PDFs, design images (not served)
├─ docs/
│  └─ spec/                  this specification
└─ Source/
   ├─ frontend/              CLAUDE.md, src/{app,layouts,pages,features,components,shared,assets}
   └─ backend/               CLAUDE.md, prisma/ (schema, constraints, DB check, migrations, seed), src/{common,modules,jobs}
```

Each feature has a task file `feature_<name>.md` in `Source/backend/src/modules/<module>/` and `Source/frontend/src/features/<module>/` (workflow in root `CLAUDE.md`).

Backend module list (one Nest module per folder in `src/modules/`): `auth`, `buildings`, `rooms`, `pricing`, `viewings`, `contracts`, `meters`, `billing`, `bank`, `requests`, `notifications`, `reports`, `settings`, `files`, `mailer`, `audit`. Cross-cutting code in `src/common/` (guards, error filter, crypto, date utils). Cron in `src/jobs/`.

## API conventions

- **API-01** REST + JSON under `/api/v1`. Paths are English plural nouns (`/contracts/:id/occupants`).
- **API-02** Success body `{ "data": ..., "meta"?: {...} }`. Lists: `meta = { page, limit, total }`, query `?page=1&limit=20&sort=-createdAt`.
- **API-03** Error body `{ "error": { "code": "ROOM_NOT_AVAILABLE", "message": "<user-readable, Vietnamese or English per LOC-02>", "fields"?: { "<field>": "<message>" } } }`.
- **API-04** HTTP status: 400 invalid input · 401 not logged in · 403 role/scope · 404 · 409 wrong state or conflict · 429 rate limit · 500 unexpected.
- **API-05** Money-changing POSTs accept header `Idempotency-Key`; the same key within 24 h returns the first result.
- **API-05 / D-71** For building creation, bulk-room creation and room/utility pricing, replay returns `CONFLICT_STATE` if the created target has since been permanently deleted. Manager price replays also recheck current building scope before returning data. A replay never recreates deleted data.
- **API-06** Dates in JSON are `YYYY-MM-DD` (business dates) or ISO 8601 with offset (timestamps). Money is integer.
- **API-07** Route groups: `/public/*` no auth · `/auth/*` · `/me/*` GUEST and TENANT, own data only (viewings, notifications, account: both; contracts, invoices, requests: TENANT only, a GUEST gets 403 `FORBIDDEN`), never cached · everything else MANAGER or BOSS with building scope · routes marked **Boss** in module specs are BOSS only · `/webhooks/bank` provider signature only.
- **API-08** Every list endpoint for staff accepts `?buildingId=`; managers get 403 `OUT_OF_SCOPE` for a building they don't manage; without it they get all their buildings.

## Languages

Owner 12/11/2026 (D-27). Built in Phase Extra part EX-3.

- **LOC-01** Two languages: `vi` (default) and `en`. English covers the public pages, the auth pages, the guest area `/toi`, the tenant area `/thue` and the staff app `/ql`. Contract documents and the contract PDF are Vietnamese only.
- **LOC-02** The FE sends `Accept-Language: vi` or `en` with every request according to the selected language (LOC-01). The BE answers in English only on `/public/*`, `/auth/*` and `/me/*`: error `message` and `fields` texts. Error `code`s never change. The first language is matched with `/^en\b/i` (including `en-US`, `en-GB`, case-insensitive); other or missing values → Vietnamese (Q-EX3-4, owner chose B on 14/11/2026).
- **LOC-03** The choice is kept in the browser and, when logged in, in `users.locale` (AUTH-15). The language switch sits in the header of the public, guest, tenant and staff layouts. Routes are the same in both languages (no `/en` prefix).
- **LOC-04** Fixed lists are translated (statuses, amenities, room types, notification texts). Text typed by people is shown as typed [ASSUMPTION A-12]. A missing English text falls back to the Vietnamese one; a raw key is never shown.
- **LOC-05** Language changes nothing else: money stays integer đồng shown as `2.984.000 đ` (G-01, no currency choice), times stay `Asia/Ho_Chi_Minh` (G-02), dates `dd/mm/yyyy`, phones Vietnamese format (G-04).
- **LOC-06** Emails to a guest or tenant use the recipient's `users.locale`; emails to staff are Vietnamese.

## Error codes

BE maps DB constraint/trigger errors to these codes. Module specs add their own.

| Code | HTTP | When |
|---|---|---|
| `VALIDATION_FAILED` | 400 | Input fails schema validation |
| `UNAUTHENTICATED` | 401 | No/expired access token |
| `PASSWORD_CHANGE_REQUIRED` | 403 | `must_change_password` and route is not change-password/logout/me |
| `FORBIDDEN` | 403 | Role not allowed |
| `OUT_OF_SCOPE` | 403 | Manager touches another building's data (a tenant touching another tenant's data gets `NOT_FOUND`, SCOPE-03; owner 29/10/2026) |
| `NOT_FOUND` | 404 | |
| `CONFLICT_STATE` | 409 | Action not allowed in current status (generic) |
| `TOO_MANY_REQUESTS` | 429 | Rate limit |
| `PHONE_TAKEN` | 409 | `users_phone_key` |
| `EMAIL_TAKEN` | 409 | `users_email_key`, at sign-up (AUTH-11) |
| `WRONG_PORTAL` | 403 | right password, but the account's role does not match the entry used to log in (AUTH-16, D-43); no session is created |
| `EMAIL_NOT_VERIFIED` | 403 | login of a self-registered account whose email has not passed the code (AUTH-12) |
| `OTP_INVALID` | 400 | email code wrong, expired, used, or out of tries (AUTH-13) |
| `MAIL_UNAVAILABLE` | 503 | no mail provider configured or the provider failed while sending a sign-up code (AUTH-13); the app still starts without one |
| `GOOGLE_UNAVAILABLE` | 503 | `GOOGLE_CLIENT_ID` missing or Google unreachable (AUTH-19); the app still starts without it |
| `GOOGLE_TOKEN_INVALID` | 401 | Google ID token or sign-up token fails the checks of AUTH-19 / AUTH-18 |
| `GOOGLE_NOT_ALLOWED` | 403 | Google sign-in for a MANAGER or BOSS account, or at the staff entry (AUTH-17) |
| `GOOGLE_ALREADY_LINKED` | 409 | the Google account is linked to another user, or this user is linked to another Google (AUTH-18, AUTH-20) |
| `CHAT_UNAVAILABLE` | 503 | chatbot key missing, provider failed or refused (CHAT-06); the app still starts without a key |
| `VIEWING_TIME_TAKEN` | 409 | a fourth distinct guest in a building/hour, or the responsible person has an open viewing in another building at that hour (VIEW-16) |
| `VIEWING_OVERLAP_WARNING` | 409 | same phone in another building at that hour; nothing saved until explicit acceptOverlap acknowledgement; fields.visitAt contains generic or different-district warning only (VIEW-16a) |
| `MANAGER_MAX_2_BUILDINGS` | 409 | trigger |
| `ROOM_NOT_AVAILABLE` | 409 | `contracts_one_open_per_room` or room not listable |
| `CONTRACT_TERM_TOO_SHORT` | 400 | `contracts_term_min_3` |
| `DEPOSIT_NOT_PAID` | 409 | move-in before deposit invoice is PAID |
| `INVOICE_NOT_UNPAID` | 409 | trigger on payment |
| `PAYMENT_AMOUNT_MISMATCH` | 409 | trigger on payment |
| `METER_VALUE_DECREASED` | 400 | reading < previous without meter replacement |
| `PRICE_NOT_APPROVED` | 409 | room has `price = null` |
| `PRICE_PROPOSAL_EXPIRED` | 409 | approving a room price or rate plan whose `effective_from` is before today; message "Đề xuất đã quá ngày hiệu lực, vui lòng đề xuất lại" (PRC-07, owner 01/11/2026) |
| `UPLOAD_NOT_CONFIGURED` | 503 | `CLOUDINARY_URL` is not set; message "Chưa cấu hình tải ảnh" (FILE-01). The app still starts without it |
| `RATE_PLAN_MISSING` | 409 | no approved rate for a needed kind/service at period start |
| `PENDING_REQUEST_EXISTS` | 409 | `requests_one_pending_moveout_renew` |
| `WEBHOOK_SIGNATURE_INVALID` | 401 | webhook signature check failed |
| `INTERNAL_ERROR` | 500 | Unexpected server error; generic Vietnamese message, no internal details (owner, 29/10/2026) |

## Auth tokens

- **AUTH-T1** Access token: JWT, 15 minutes, in `Authorization: Bearer`. Claims: `sub` (user id), `role`, and `cv` (a domain-separated HMAC of user id and current password hash, keyed by `JWT_SECRET`; never the hash itself). The guard checks `cv` against the account's current password hash, so changing the hash permanently rejects older access tokens, even after `must_change_password` is cleared. Legacy tokens without `cv` are rejected; a still-valid refresh cookie can obtain the new token format.
- **AUTH-T2** Refresh token: random 32 bytes, stored only as SHA-256 hash in `sessions.token_hash`, sent as httpOnly + Secure + SameSite=Lax cookie on path `/api/v1/auth`. Lifetime 30 days if "Ghi nhớ đăng nhập", else session cookie (browser close) with 12 h server expiry [ASSUMPTION A-07]. Rotated on every refresh.
- **AUTH-T3** Deactivating a user, deleting one's own account (AUTH-22) or resetting a password (email link or staff reset) revokes all their sessions. Changing one's own password revokes all their **other** sessions; the current one stays logged in (owner 29/10/2026).
  Password changes revoke previous access JWTs through AUTH-T1's credential version. After changing their own password, the current refresh session stays valid and obtains a fresh access token through the existing refresh-on-401 flow. Staff reset also invalidates unused password-recovery links. Credential checks, session creation/rotation and password changes are serialized under the user row lock; a previously checked password cannot create a surviving session or overwrite a later reset.

## Files

- **FILE-01** `POST /files/sign` (staff) returns a signed Cloudinary upload for one purpose. Phase 2 has one purpose, `ROOM_IMAGE` with `roomId`: the room MUST be in the caller's scope (SCOPE-02); the signature fixes `folder = rooms/<buildingId>/<roomId>`, `allowed_formats = jpg,png,webp` and an incoming transformation that limits the long side to 1920 px. Phase 3 adds two private purposes (D-37): `CONTRACT_SCAN` with `contractId` (jpg, png, webp, pdf) and `ID_PHOTO` with `contractId` (jpg, png, webp); both are signed as `type = authenticated`, the contract MUST be in the caller's scope, and they are only ever shown through signed URLs valid ≤ 5 minutes (CON-16). Without `CLOUDINARY_URL` → `UPLOAD_NOT_CONFIGURED`.
- **FILE-02** For room images, the client sends `assetId`, `publicId`, `version`, and `format` from the Cloudinary upload response, never a delivery URL. Before attaching an image, the BE retrieves Cloudinary metadata by immutable `assetId` and verifies that `asset_id`, `public_id`, `version`, `format`, `resource_type = image`, and `type = upload` match the request and the room folder. It stores `asset_id` uniquely with the image and builds the delivery URL itself. Missing or mismatched assets return 400 `VALIDATION_FAILED`; unavailable Cloudinary configuration returns 503 `UPLOAD_NOT_CONFIGURED`. The BE deletes the row, then requests Cloudinary destroy by the stored `asset_id` (not by `public_id`); a Cloudinary deletion failure is logged and does not block the request. Owner decision Q-P24-9, 03/11/2026.

**FILE-01 / FILE-02, building exterior (D-61, A-71):** Boss may sign a `BUILDING_IMAGE` without a building id for the fixed `buildings/` folder, `jpg,png,webp` and the same 1920 px long-side limit as a room image. The FE rejects files over 5 MB. POST/PATCH building submits `{ assetId, publicId, version, format }`, not a URL. The BE verifies the asset metadata and folder as for a room image, builds the URL and stores a unique immutable asset id. On replacement/removal it requests destruction of the old asset by id after the database update; failure is logged. An abandoned pre-creation upload may remain orphaned.

## Cron (Asia/Ho_Chi_Minh)

| Time | Job | Spec |
|---|---|---|
| 00:05 daily **and at app start** | Create `DRAFT` monthly invoices for billing dates in the last 7 days that have none; switch signed renewals whose start date has come (catch-up of missed runs, D-21) | [16-billing.md](16-billing.md#cron) |
| 01:00 daily **and at app start** | Sync `rooms.price` with the current approved room price (PRC-06; the start-up run fixes days missed while the server was off); auto-close incidents `RESOLVED` > 3 days | [12-pricing.md](12-pricing.md), [18-requests.md](18-requests.md) |
| 08:00 daily from the 2nd to the 10th of the month (catch-up at app start in that window, once per day) | Late-readings email to Boss while some monthly invoices still wait for readings (NOTI-10, D-42) | [19-notifications.md](19-notifications.md) |
| 08:00 daily | Invoice reminders; contract expiry notices (30 and 7 days); stale drafts > 2 days; expired unresolved contracts | [19-notifications.md](19-notifications.md) |
| 08:00 daily **and at app start** (once per day, missed days not resent) | Bot message to each active manager with open tasks (TEAM-16, D-55) | [22-team-chat.md](22-team-chat.md) |
| 03:50 daily **and at app start** | Destroy team group images older than 90 days, keep the message (TEAM-18) | [22-team-chat.md](22-team-chat.md) |

Every job MUST be idempotent (safe to run twice the same day) and log a summary line.

## Deployment

Scale: one chain of mini apartment buildings, hundreds of rooms. One server is enough; these rules keep it from going down or misbehaving behind a proxy (owner 04/11/2026).

- **DEP-01** FE and API are served from **one origin**: e.g. `https://<domain>/` serves the SPA and `https://<domain>/api/*` is forwarded to the BE, the same way the Vite proxy works in dev. Reason: the BE has no CORS and the refresh cookie is `SameSite=Lax` on path `/api/v1/auth` (AUTH-T2); on a second domain requests are blocked and users are logged out after 15 minutes.
- **DEP-02** The BE runs as **exactly one always-on instance** with at least 1 GB RAM; no free tier that sleeps (a sleeping server misses cron and webhooks). Reasons: the login and viewing IP limits are kept in memory (AUTH-04, VIEW-11) and cron runs inside the app; one argon2 check uses about 64 MB and up to 4 run at once (AUTH-03). Before a second instance: move those limits to a shared store and run cron on one instance only.
- **DEP-03** BE and DB run in the same region, Singapore (nearest to Hà Nội). The app uses the pooled `DATABASE_URL`; `DIRECT_URL` is for migrations only.
- **DEP-04** Behind a proxy or CDN, Express `trust proxy` is set to the **exact number of proxies** in front of the BE (env `TRUST_PROXY_HOPS`, default 0), so `req.ip` is the visitor's IP for the per-IP limits (AUTH-04, VIEW-02) and audit logs. Never `true`: anyone could then fake `X-Forwarded-For`. Without it every visitor shares the proxy's IP, and the whole site gets only 5 viewing bookings per hour.
- **DEP-05** `NODE_ENV` is required (`development`, `test` or `production`; added to `REQUIRED_ENV` and `.env.example`). Production runs with `production`, which makes the refresh cookie `Secure` (AUTH-T2); the app refuses to start without it instead of silently running with a non-secure cookie.
- **DEP-06** A CDN (e.g. Cloudflare) in front of the origin caches eligible public GET responses for 60 s (PUB-05) and blocks obvious bots. Its cache rule covers only `GET /api/v1/public/*` and respects the `no-store` inventory exceptions in PUB-05; CDNs do not cache JSON by default.

### Go-live checklist (owner 08/11/2026)

The dev seed (`prisma/seed.ts`) creates 6 accounts with fixed, public passwords (`0900000001` Boss, `0900000002`–`0900000003` managers, `0900000004`–`0900000005` tenants, `0900000006` a guest with the verified email `guest@example.com`) and sample data (3 buildings, rooms, contract HD000001). The seed has no production guard by decision: it is dev only, and the steps below make the production database safe instead.

- **DEP-07** Never run `prisma db seed` on the production database: it resets the password of the 5 accounts above to the public ones, even after they were changed.
- **DEP-08** Before the domain points at the production site, in this order:
  1. Change the Boss account: real phone, a new password (hashed with argon2id, never written as plain text), `must_change_password` off. There is exactly one Boss ([00-overview.md](00-overview.md) roles, [02-database.md](02-database.md)), so the existing row is edited, not replaced.
  2. Change the Boss's public contact (`contact_phone`, `zalo_url`, `facebook_url`, AUTH-09) and `settings.default_contact`: the seed uses `0900000001`, and these are shown to guests.
  3. Deactivate (`is_active = false`) the two dev managers and the two dev tenants. Do not delete them while they have history (G-05); delete rows only on a database that has no real data yet and only if foreign keys allow it.
  4. Remove the sample buildings, rooms and contract, or lock the buildings so they do not appear in public lists (BLD-06, ROOM-05).
  5. Set `NODE_ENV=production` (DEP-05) and check that no dev password logs in.
- **DEP-09** The same steps apply when the production database is created from a copy of the dev database.
- **DEP-10** The public GET /api/v1/health runs SELECT 1 on each request. Return HTTP 200 with { "status": "ok" } on success, or 503 with { "status": "unavailable" } on a failed query. Both responses use Cache-Control: no-store and contain only the status field.

## Roadmap

| Phase | Scope | Done when |
|---|---|---|
| 1 · Foundation | Move `docs/database/*` to `Source/backend/prisma/`; first migration = generated SQL + `constraints.sql`; seed (1 Boss, 2 managers, 3 buildings, rooms, services, rate plans, 1 tenant with active contract); `auth` module; scope guard; error filter; FE skeleton with 3 layouts and login | 3 roles log in and land in the right layout; `check-constraints.mjs` still 50/50; unit tests for scope guard |
| 2 · Rooms | buildings, rooms, services, pricing + approval, public pages, viewings | Guest finds a room and books a viewing; price changes only after Boss approval |
| Extra · Home101 | Fixes to what Phase 1, Phase 2 and the UI work already built, after the Home101 brief (D-23..D-34): guest accounts verified by email, entry screen, Vietnamese + English, room filters, viewings booked by hour with an account and confirmed by the manager, the new-booking email. Parts and order: `docs/phase-extra-home101/README.md` | A visitor signs up, books a free hour, the manager gets the email and confirms by phone or email; old logins and public pages still work |
| 3 · Contracts | contracts (create, print page, sign with a private scan, deposit invoice with VietQR and manual deposit payment, move-in with first readings, cancel with its settlement), tenant account (reusing the guest account, D-26), occupants, vehicles (D-35..D-37). Parts and order: `docs/phase-3-contracts/README.md` | From viewing to tenant logged in; the deposit is recorded and the tenant moves in |
| 4 · Money | meters, billing by calendar month with prorated first and last months (D-40, D-41), invoices issued on the 1st and due at the end of the billing month, the late-readings email to Boss (NOTI-10), bank webhook, manual payment for every invoice type, reissue, settlement, refund paid, reminders | Example invoice 3.119.000 đ and the BIL-22 prorated months pass as unit tests; webhook matched and unmatched cases pass; a missed 00:05 run is caught up (BIL-05, BIL-06) |
| 5 · Operations | requests (with the repair review, REQ-09), notifications inbox, renewal, reports, audit, settings | Boss compares buildings in reports |
