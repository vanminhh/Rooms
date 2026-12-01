# Service callback inquiries

Owner decisions, 01/12/2026 (Vietnam): accept a dedicated table; no login is required to submit. The required phone/building/room combination must match the contract signer or a registered current roommate. Continue alongside the existing uncommitted contract/settings work without changing it.

## Requirements

- **SVC-01** The `/dich-vu` popup requires service, full name, Vietnamese mobile phone, building, room code and description. Only an ACTIVE contract in an active building/room qualifies. The phone must equal the signer's phone or an occupant phone whose move-in date is on/before today and move-out is null or later than today, using Hanoi calendar dates. Incomplete forms cannot submit. An incorrect building/room/phone returns `SERVICE_ROOM_PHONE_MISMATCH`, displaying "Số điện thoại không khớp với phòng". Do not disclose which part failed or return resident details. Recheck the complete predicate after the existing mapping/room/contract lock order before persisting.
- **SVC-02** Store the verified contract/building, service, supplied name/phone/description, canonical room code, state and timestamps in `service_inquiries`. Keep history. No invoice, fee calculation or incident lifecycle is introduced. The database preserves same-building contract references.
- **SVC-03** Deliver through `/ql/yeu-cau?group=services`. Backend scope uses the building's current manager, with Boss able to see all requests including buildings without a manager. No public list/detail endpoint or public resident lookup is provided.
- **SVC-04** A manager/Boss can mark NEW → CONTACTED → DONE. Each update checks expected status, records handling user and time, and writes a status-only audit event. Provide a `tel:` action for manual callback. No email, SMS or automatic calls are sent.
- **SVC-05** The UI preserves entered data on failure, disables submission while pending, acknowledges only persisted requests, and supports Vietnamese/English. The staff inbox offers building filtering, status filtering, pagination and a 30-second refresh.
- **SVC-06 [ASSUMPTION]** The public submission endpoint reuses the existing single-instance attempt limiter defaults of five attempts per 15 minutes per IP. This bounds phone/room guessing as well as duplicate submissions. It is not a service booking quota or a cross-instance limiter.

## API

| Method | Path | Access |
|---|---|---|
| POST | `/public/service-inquiries` | Public, verified resident phone/room required |
| GET | `/service-inquiries?buildingId&status&page&limit` | Scoped manager/Boss |
| PATCH | `/service-inquiries/:id` with `{ expectedStatus, status }` | Scoped manager/Boss |

POST receives `{ serviceKey, customerName, phone, buildingCode, roomCode, note }` and returns only `{ received: true, reference }` after persistence. `buildingId`, `contractId`, manager and state are never accepted from public callers.

## Database deployment

The owner approved schema/table creation. The additive migration is `Source/backend/prisma/migrations/20261201000000_service_inquiries/migration.sql`. On 02/12/2026, the owner reported successful deployment using the project's installed Prisma CLI from `Source/backend`. This is owner-reported migration success, not an agent-run database or browser verification. Functional acceptance remains pending the owner's manual check.

The migration adds one enum and table, indexes and validation constraints. Existing tenant requests/contracts remain in their original tables. `node prisma/service-inquiries-migration-check.mjs` replays migrations in disposable embedded PostgreSQL and verifies existing rows survive; it never connects to the configured database.

## Manual verification after deployment

1. Open `/dich-vu`, request a service and confirm the Send button stays disabled until every field is completed.
2. Choose a building/room and enter a phone that is not registered there. Confirm the mismatch message and no received acknowledgement.
3. Submit with the signer's phone, then a current registered roommate's phone. Confirm a received reference without any email application opening.
4. As the building manager, open `/ql/yeu-cau?group=services`, verify room/contact/details and call through the phone link. Mark Contacted, then Done.
5. Confirm a manager for another building cannot read or update the request. Boss can see it. A former roommate or non-ACTIVE contract must fail matching.

Suggested commit message: `feat(services): add verified resident callback requests (SVC-01..06, SCOPE-02, UI-21)`.
