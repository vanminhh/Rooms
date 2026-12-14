# 20 · Reports, audit log, settings

Modules: `reports`, `audit`, `settings`. Tables: `payments`, `settlements`, `requests`, `contracts`, `audit_logs`, `settings`.

## Reports

- **RPT-01** Revenue of a month (by `payments.paid_at` in Asia/Ho_Chi_Minh) = sum of payments for MONTHLY and FINAL invoices + for settlements created that month: the part of the deposit used (`deposit − max(net, 0)`). DEPOSIT invoices are not revenue (deposits held are a liability).
- **RPT-02** Outstanding = sum of UNPAID MONTHLY/FINAL invoice totals; overdue shown separately.
- **RPT-03** Costs of a month = sum of `requests.cost` for incidents RESOLVED that month. Profit = revenue − costs.
- **RPT-04** Occupancy = rooms "Đang thuê" / active rooms, per building and total.
- **RPT-05** Deposits held = sum of paid deposits on HOLD/ACTIVE contracts.
- **RPT-06** Managers see their buildings; Boss sees all and a per-building comparison.
- **RPT-04/06 / D-71** Archived buildings remain included in the existing occupancy and revenue reports, per the owner's choice.

The Boss monthly summary lists overdue unpaid invoices for the selected billing month in red alongside the revenue total. Outstanding amounts are tracked separately from payments under RPT-01. The summary can be viewed while invoices remain outstanding.

Boss actions on an overdue monthly invoice (owner decision, 22/11/2026):

| Action | Effect |
|---|---|
| Sửa | Reissue under BIL-12. Use the corrected amount for the replacement and retain the original and adjustment history. |
| Xóa | Cancel with a reason. Retain the cancelled invoice in history and remove its amount from outstanding debt. |
| Cất | Hide the invoice from the Boss's main list. Include its amount in outstanding and overdue totals. The tenant and responsible manager continue to see the red overdue warning while the invoice is unpaid. |

Boss uses `POST /invoices/:id/archive` or `POST /invoices/:id/cancel` with `{ reason }` for an overdue unpaid monthly invoice. Repeating an archive preserves the original audit entry. Exact-amount lookups for bank reconciliation include archived debt.

Acceptance example: with 80 million VND collected and one overdue invoice of 5 million VND, archiving the invoice leaves the summary at 80 million collected and 5 million overdue. Cancelling it with a reason leaves 80 million collected and zero overdue.

API: `GET /reports/revenue?buildingId&from&to` (monthly series) · `GET /reports/occupancy?buildingId`.

## Audit log

- **AUD-01** Write `audit_logs` (actor, action, entity, entity_id, before, after, ip) for: price propose/approve/reject; contract create/sign/move-in/cancel/renew/settle; payment record/assign/refund; invoice issue/reissue/cancel, create of a missed period (BIL-21); building manager change; manager create/deactivate; password reset by staff; CCCD photo view; signed contract scan view (`contract.view_scan`, CON-16); settings change; a guest account becoming a tenant (`user.role_change`, CON-07); hiding a repair review (`request.review_hide`, REQ-09); linking and unlinking Google (`user.link_google`, `user.unlink_google`, AUTH-20); deleting one's own account (`user.delete_self`, AUTH-22, with no name, phone or email in before/after); the Boss's account changes on `/ql/tai-khoan-nguoi-dung` (`user.update` with old → new values, `user.lock`, `user.unlock`, `user.delete_by_boss` without personal data, `user.reset_password_by_staff`; ACC-09). Looking at accounts is not logged. Deleting an account masks the personal values of its earlier audit rows (ACC-09, A-33). The Boss may permanently delete an account's history rows (`entity = 'user'`); the deletion itself is not logged (ACC-10).
- **AUD-02** Action names: `<entity>.<verb>`, e.g. `invoice.reissue`, `price.approve`, `occupant.view_id`.
- **AUD-01 / D-71** Building deletion writes `building.delete` with counts but no customer details. Archiving and restoring write `building.archive` and `building.restore` in the same transaction; existing audit rows are retained.
- **D-07 / BE-P3-26** Selected-service changes write `contract.update_services`, entity `contract`, with full before/after `serviceIds` sets in the same transaction as membership replacement; unchanged selections do not create a change audit. Current membership links may be replaced, while master services, rates, invoices and past audit rows are retained.
- **AUD-03** Webhook and cron actions use `actor_id = null`.
- **AUD-04** Boss reads it at "Nhật ký thao tác": `GET /audit-logs?entity&entityId&actorId&from&to` **Boss**.

## Settings

**PUB-ADS-01 / AUD-01 (14/12/2026).** The Boss controls both student offer banners together from the staff overview at `/ql`. The global `student_promo` setting uses the existing Boss-only settings API, validation, write lock and audit. Its value must be exactly `{ enabled: boolean }`. It defaults to enabled when absent. No building overrides. Public `GET /public/student-promo` returns only `{ enabled: boolean }` inside the standard data envelope, with no caching. The offer is advertising only and never changes a contract or invoice.

Key/value in `settings`, edited by Boss (`GET/PATCH /settings` **Boss**). No secrets here — secrets are env vars.

| Key | Value |
|---|---|
| `bank_account` | `{ bankBin, bankName, accountNo, accountName }` for VietQR |
| `webhook` | `{ provider: "SEPAY" | "CASSO", enabled }` |
| `contract_template` | Plain template text (always treated as draft), or `{ content: string, isDraft: boolean }`; the Boss marks the official form with `isDraft: false` (Q-15 closed); placeholders `{{tenant.fullName}}`, `{{room.code}}`, `{{contract.rent}}`… |
| `email_templates` | `{ invoiceIssued, invoiceDue, invoiceOverdue, contractExpiring, passwordReset }` + `emailCode` (`vi`, `en`), `viewingNew` (to staff, `vi`), `readingsLate` (to Boss, `vi`, NOTI-10), `viewingConfirmed` (to the guest, `vi`, `en`) (AUTH-13, NOTI-08, LOC-06) |
| `default_contact` | Boss contact shown when a building has no manager |

The Boss editor replaces one setting per PATCH using `{ key, value }`. The bank account and public contact use the fields above. A contract edit accepts draft text or `{ content, isDraft }` with a boolean `isDraft`. Email overrides use `{ subject, text }` per kind and locale; omitted translations use shipped defaults. Invalid legacy translation branches are omitted on read. Supported runtime kinds are `emailCode`, `passwordReset`, `viewingNew`, `viewingConfirmed`, `invoiceIssued`, `invoiceDueTomorrow`, `invoiceOverdue`, `contractExpiringTenant`, `contractExpiringStaff`, `lateReadings`, `invoiceReminder` and `paymentReceived`. The webhook status is read-only. Settings audit entries use entity `setting`, entity ID 0 and the setting key in the snapshot (settings have string primary keys).

**BLD-09 / AUD-01:** The Boss manages `bank_account`, `contract_template` and `default_contact` overrides with `GET/PATCH /buildings/:id/settings` and `DELETE /buildings/:id/settings/:key`. The GET identifies each value's `BUILDING` or `GLOBAL` source. PATCH uses `{ key, value }` and global-setting validation; DELETE removes the override, so the global value applies again. Other keys are rejected. Changes, including DELETE, audit entity `setting`, entity ID = building id, and the key/building id in the snapshot. `webhook` and `email_templates` remain global (D-56, A-54).

`GET /me/consumption?periods=6&contractId=...` returns up to six issued monthly periods in chronological order. The default is the tenant's latest ACTIVE contract. An explicit ID can select an earlier contract belonging to the caller. Each item contains `periodNo`, `periodStart`, `periodEnd`, `electricKwh` and `waterM3`. Missing measurements are null. A measured zero remains zero, and per-person water fees are never interpreted as cubic metres.

CON-22 placeholders are limited to `contract.code`, `contract.startDate`, `contract.endDate`, `contract.termMonths`, `contract.rent`, `contract.deposit`, `contract.terms`, `building.name`, `building.code`, `building.address`, `building.ward`, `building.district`, `room.code`, `tenant.fullName`, `tenant.phone`, `tenant.dateOfBirth`, `tenant.idNumberLast4`, and since 01/12/2026 `room.areaM2` (`25,5`), `contract.signedDate` (`signed_at` as a Hà Nội date `dd/mm/yyyy`, dotted line when unsigned), `contract.rentInWords` / `contract.depositInWords` (e.g. "Hai triệu năm trăm nghìn đồng"; a zero tens digit reads "linh"), `landlord.fullName` (the active Boss with the lowest id; dotted line if none). Lines may start with a print marker, rendered by the FE as text only: `= ` centered bold, `~ ` centered, `* ` bold, `| a|b` a two-column row; free values such as `contract.terms` are not escaped, so a line of terms starting with a marker only changes layout. Tenant values come from the signer occupant snapshot, never a later profile name; CCCD is only its stored last four digits. Unknown/malformed placeholders or invalid settings fail with a controlled error. Rendering performs one plain-text substitution pass; inserted values are not interpreted as placeholders or HTML. Print-page consumers render content as text, not raw HTML.

When the setting is absent, the API uses its built-in official contract form (`isDraft: false`, Q-15 closed). The dev seed adds that form as `{ content, isDraft: false }` without overwriting an existing template; no seed run is required for printing. Draft output has `isDraft: true` and starts with `BẢN NHÁP – chưa dùng để ký`. A plain text setting remains draft; only `{ content, isDraft: false }` marks an approved template.

Env vars (never committed, see root `.gitignore`): `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CCCD_KEY`, `BANK_WEBHOOK_SECRET`, `CLOUDINARY_URL`, `MAIL_*` (also the mail provider's key, Q-14; filled by the owner).
