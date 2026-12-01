# Service callback requests

Status: implementation authorized by the owner on 01/12/2026. The owner approved a dedicated table and public popup verification against the signer's or current roommate's phone plus building/room. Continue alongside existing contract/settings edits. These decisions supersede the proposed sender-eligibility alternatives below; see `../../README.md` for the final requirements. Applying the prepared migration to the intended configured database remains a separate deployment step.

Recommendation: keep callback inquiries in their own `ServiceInquiry` table. Do not classify them as INCIDENT because that would introduce repair-cost, tenant-confirmation and repair-review semantics into a callback request. Sender eligibility and the new schema remain owner decisions.

## Proposed requirement IDs

| ID | Outcome, subject to the owner decisions |
|---|---|
| SVC-01 | Submit a service inquiry from `/dich-vu` with the approved sender eligibility |
| SVC-02 | Persist the service, building, customer contact, room label and note |
| SVC-03 | Show inquiries to the building's current manager and to Boss using SCOPE-02 |
| SVC-04 | Record staff callback/progress status without automatic calls or email |
| SVC-05 | Show pending, failure and success form states and a scoped staff telephone action in both languages |

## Confirmed outcome

- The public `/dich-vu` page keeps its five service cards and request dialog.
- Submitting a request saves it in Rooms so the responsible building manager can view it and call the supplied phone number.
- This flow does not open an email application or send email. The separately approved home-page consultation email flow is outside this change.
- Building scope is enforced by the backend. Boss has access to all buildings; a building with no active manager falls back to Boss, as already specified in the overview.
- Keep the existing quote wording until the owner decides a service price policy. This task does not calculate a fee or create an invoice.

## Existing code and constraints

- `docs/spec/18-requests.md` REQ-01 permits tenant requests only for their own ACTIVE contract, except deposit payment issues.
- `Source/backend/prisma/schema.prisma` requires both `Request.contractId` and `Request.createdById`. `RequestType` has no independent service inquiry type.
- `CreateRequestDto` and `RequestsService.create` enforce the tenant/contract requirements. The INCIDENT payload currently accepts no properties.
- INCIDENT handling has existing semantics beyond a callback. REQ-06 includes repair cost paid by the owner, IN_PROGRESS/RESOLVED/CLOSED, tenant confirmation/reopening and automatic closure; REQ-09 permits repair reviews after closing.
- The existing staff `/ql/yeu-cau` page lists tenant requests in three status columns. It already uses the selected building and server-side SCOPE-02 filtering.
- The service dialog currently accepts a name, phone, optional building, optional room and note, then composes an email. Its building options are static public building codes, not trusted database IDs.

## Considered alternative — tenants use the existing request workflow

This is the smallest implementation if the owner wants these five services to follow the existing tenant support/incident lifecycle.

- Browsing `/dich-vu` remains public. Sending requires a TENANT account with an ACTIVE contract.
- The form selects one of the account's ACTIVE contracts, displays its building/room and uses account identity. The callback phone can be shown from the account or accepted as an explicitly named callback field in the request description; choose this detail with the owner.
- Submit to existing `POST /me/requests` with `type: INCIDENT`, `contractId`, a localized service title and description containing the selected service, callback phone and note.
- No fake contract, synthetic user or caller-supplied building scope is permitted.
- Keep payload `{}` unless the owner explicitly wants structured service categorization. Adding a validated service key to INCIDENT JSON needs a documented spec extension but no SQL schema change.
- Staff continue viewing the request under `/ql/yeu-cau`, scoped through the contract's building. Add a visible service/callback section and telephone link without showing contact details publicly.
- Reuse the existing in-app building-staff notification helper only after confirming that this path emits no email.
- No database schema or migration is required for the unstructured title/description version.

The owner must explicitly accept using the existing INCIDENT lifecycle for cleaning, drains, curtains, mattress cleaning and furniture repair. The current quote wording must not imply that these requests are automatically free merely because incident cost is owner-paid.

## Recommended design — independent service inquiry

Use this for the callback workflow, whether the owner chooses public submission or tenant-only submission. Existing `Request` rows cannot represent public inquiries safely without changing their contract/user invariants, and INCIDENT carries repair semantics unrelated to a callback. Tenant-only eligibility can be enforced at the endpoint without putting the inquiry into the incidents table.

### Proposed data model, subject to schema approval

Add `ServiceInquiry` mapped to `service_inquiries` and its Building relation. Proposed fields are `id`, required `buildingId`, `serviceKey`, `customerName`, `phone`, optional `roomLabel`, optional `note`, `status`, optional `handledById`, optional `contactedAt`, optional `completedAt`, `createdAt` and `updatedAt`. Reuse existing integer IDs and timestamptz conventions. Add indexes for building/status/creation date. Keep records instead of deleting them.

Proposed statuses are NEW, CONTACTED and DONE, meaning newly received, contacted and finished handling. They do not imply a fee was charged. The owner must approve these statuses and their use before implementation. Do not create RequestType entries or broaden existing request/contract foreign keys.

### Proposed API and staff surface

| Endpoint | Access | Behavior |
|---|---|---|
| `GET /public/service-inquiries/buildings` | Public | Return only active eligible building id/code/name; never manager identity or customer data |
| `POST /public/service-inquiries` | Public | Validate the five service keys, required active building, bounded name/note/room and G-04 phone; persist and return a minimal acknowledgement |
| `GET /service-inquiries?buildingId&status&page&limit` | BOSS/MANAGER | Paginated inbox with SCOPE-02 applied in the query |
| `PATCH /service-inquiries/:id` | BOSS/MANAGER | Scoped conditional status update recording actor/timestamps; allow only owner-approved transitions and use the project's conflict response for stale transitions |

- Add a “Dịch vụ tại nhà” group under the existing `/ql/yeu-cau` page. Keep the tenant incidents board intact.
- Show service, building, supplied room label, customer name, callback phone with `tel:` link, request note and creation date. Treat the room label as unverified free text rather than claiming it matches a contract.
- Required building selection determines routing. Resolve current responsibility from Building so reassignment follows SCOPE-02. Do not persist a frontend-selected manager ID.
- Use in-app notification delivery only if it can be added without email and without falsely classifying the inquiry as a tenant request. A saved staff inbox is the minimum requested delivery mechanism; a bell notification is an additional decision.
- Follow the existing app's public endpoint abuse controls. Confirm any new limit needed for an anonymous write endpoint instead of inventing a business quota.
- Public POST must never return the staff inbox, existing customer contact details or a publicly enumerable request detail route.

## Questions for the owner — ask once, before coding

1. Who may submit? Any visitor without login, or only an authenticated tenant. The proposed storage remains independent of incidents in both cases.
2. Approve the concrete `ServiceInquiry` table above with NEW/CONTACTED/DONE states and the required schema/migration work. AGENTS requires approval before changing schema or applying a migration. Writing migration files and applying them to the configured database are distinct actions; do not treat a general implementation choice as permission for an unmentioned production migration.

The root session has already sent these two questions as one batch. Wait for the answers. Staff placement is the “Dịch vụ tại nhà” group in `/ql/yeu-cau`; do not add another optional navigation decision. A separate bell notification is not necessary to fulfill the requested saved inbox and is outside this minimum implementation.

Building selection must be required for independent public inquiries because the owner explicitly requested delivery to the building's manager. In the tenant option it comes from the selected contract. The owner already chose system delivery with phone follow-up and no email; do not ask that again.

## Checkpoints

### CP-1 — decisions and backend

- Record owner decisions and stable new requirement IDs in the relevant spec/change folder.
- After explicit schema permission, implement SVC-01..04 DTOs/service/controllers and the approved migration. Apply migration only with explicit permission and a reachable database.
- Test persistence failure, invalid building/service/phone, approved sender eligibility, scoped manager reads/writes, unrelated manager denial and Boss visibility/fallback. Test approved conditional status transitions and that no email method is called.
- Run backend lint, focused unit tests and `tsc --noEmit -p tsconfig.build.json`. Do not run the backend build because it deletes the active server's `dist`.

### CP-2 — frontend integration and review

- Replace only the service dialog mailto submit with the approved API. Required fields, submit pending/disabled state, actionable API errors and a genuine success acknowledgement must reflect the server outcome.
- Add the staff scoped view, localized Vietnamese/English labels and callback telephone action using the official kit.
- Focused frontend tests cover selected service, required building/contract, success only after persistence, retry after failure and no email navigation.
- Run frontend lint/build and relevant component tests. Do not claim browser/API/database checks that the environment cannot perform.
- Run the required reviewer once on the final uncommitted changes because this adds authorization-sensitive behavior and may add schema. Fix blocking findings.
- Update the phase/change progress record, report real output and hand verification, list assumptions and provide a suggested commit message. The owner verifies and commits.

## Out of scope

Service scheduling, paid quotations, invoices, technician assignment, automatic phone calls, SMS, email, public inquiry lookup, reviews and changes to the existing home consultation form are outside the requested callback flow unless the owner explicitly adds them.
