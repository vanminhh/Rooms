# Feature: Boss account management (D-52, ACC-01..ACC-10)

## Before you start

- `CLAUDE.md`, `Source/backend/CLAUDE.md`, `Source/frontend/CLAUDE.md`, `docs/LESSONS.md`
- `docs/spec/00-overview.md` (D-52, A-33, G-04, D-51), `docs/spec/10-auth.md` (ACC-01..ACC-09, AUTH-02, AUTH-05, AUTH-08, AUTH-22, AUTH-T3), `docs/spec/20-reports-audit-settings.md` (AUD-01), `docs/spec/30-frontend.md` (`/ql/tai-khoan-nguoi-dung`, `/ql/tai-khoan`)
- Plan: [PLAN.md](PLAN.md) — §5.1 and §5.3 hold the owner's answers and win over older lines of the plan

## Tasks

- [x] **BE-AD-01** ⏸ CP-1 · Spec: ACC-01..ACC-09 in `10-auth.md` (rules, 5 API rows, 6 acceptance lines), D-52 and A-33 in `00-overview.md`, AUD-01 in `20-reports-audit-settings.md`, page rows in `30-frontend.md`.
  Done when: `git diff --stat` touches only `docs/`.
- [x] **BE-AD-02** `GET /accounts` + `GET /accounts/:id` (ACC-01..ACC-03), Boss only.
  Done when: every ACC-01..03 row of PLAN §6 passes; detail keys tested exactly; no migration.
- [x] **BE-AD-03** ⏸ CP-2 · lint, test, build, check-constraints (count unchanged).
- [x] **BE-AD-04** `PATCH /accounts/:id` (ACC-04 edit, ACC-05 lock/unlock), audit `user.update` / `user.lock` / `user.unlock`.
  Done when: ACC-04/05 rows pass, including a taken phone/email, a GUEST that became a TENANT under the lock, and the code mailed to a changed email.
- [x] **BE-AD-05** ⏸ CP-3 · lint, test, build.
- [x] **BE-AD-06** `POST /accounts/:id/delete` (ACC-06), `POST /accounts/:id/reset-password` (ACC-07), audit `user.delete_by_boss` / `user.reset_password_by_staff`; one shared helper masks the personal values of the account's earlier audit rows on delete, used by ACC-06 and by AUTH-22 `deleteMe` (A-33).
- [x] **BE-AD-06b** `DELETE /accounts/:id/history/:logId` and `DELETE /accounts/:id/history` (ACC-10): hard delete of that account's `entity = 'user'` rows only, nothing else logged (owner 30/11/2026).
- [x] **BE-AD-07** ⏸ CP-4 · lint, test, build; ask before the e2e on the dev DB (rollback), then `test/accounts-admin.e2e-spec.ts`.
- [x] **FE-AD-01** API client, route `/ql/tai-khoan-nguoi-dung` (Boss only), menu item "Tài khoản" in "Quản trị", own-account item renamed "Tài khoản của tôi", table + detail with "Lịch sử thay đổi" from `GET /audit-logs?entity=user&entityId=…`.
- [x] **FE-AD-02** Edit form, lock/unlock, reset password (temporary password shown once), delete (type the phone again), "Xóa" per history entry and "Xóa toàn bộ lịch sử" with confirmation dialogs (ACC-10), vi + en keys.
- [x] **FE-AD-03** ⏸ CP-5/6 · FE lint, build, test:components.
- [x] **QA-AD-01** Reviewer (authorization, data deletion, passwords).
- [x] **QA-AD-02** ⏸ CP-7 · Manual walk.

## Questions for the owner

Answered 30/11/2026 in two rounds (PLAN.md §5.1, §5.3): Boss only; table STT/SĐT/Email/Đã xác minh/Họ tên + detail; search phone/email/name, deleted hidden by default; no audit when only looking; menu "Quản trị" → "Tài khoản", the old item becomes "Tài khoản của tôi"; edit name/phone/email (copies in contracts and viewings unchanged; a changed email gets a code); lock/unlock + delete (AUTH-22 effect); temporary-password reset, refused for Google-only accounts; the Boss cannot create accounts; the Boss account is view only. A-33 decided at the owner's request ("có lịch sử, làm cách tối ưu nhất"): `user.update` keeps old → new values, the detail shows the history from AUD-04, and deleting an account masks its personal values in earlier audit rows.

## Issues log

- 30/11/2026 · CP-1 · spec written; planner noted the staff app has English (LOC-01, `shared/i18n/staff.ts`), so new staff text needs vi + en keys.
- 30/11/2026 · CP-1 · owner asked for history ("có lịch sử, làm cách tối ưu nhất"): chosen old → new values in `user.update`, history read through the existing AUD-04 API (index `audit_logs(entity, entity_id)` already exists, no new endpoint), masking on delete (A-33).
- 30/11/2026 · CP-1 · owner: history can be viewed again or deleted, with a confirmation popup. Asked how: owner chose **hard delete** (over hiding, which needed a migration, and masking) and both one entry and the whole history. Written as ACC-10, an owner-approved exception to G-05 for the account's history rows only; each deletion leaves an `audit_log.delete` summary outside the account history (A-34, my safeguard).
- 30/11/2026 · CP-1 · owner: drop the summary row ("Bỏ dòng tóm tắt"). A-34 removed; deleting history writes nothing.
- 30/11/2026 · CP-2 · BE-AD-02/03: `accounts.dto.ts`, `accounts.service.ts`, `accounts.controller.ts` in AuthModule; `npm run test` 162 files / 3141 tests (21 new: `accounts.service.spec.ts` 11, `accounts.http.spec.ts` 10), lint 0 errors (4 old warnings), build passes, `check-constraints` 132/132 (unchanged), no migration. Mutation check: showing deleted accounts by default turned 3 tests red; allowing a reset for a Google-only account turned 2 red. Staff routes are not translated by the API (`isTranslatedPath` covers public/auth/me), so the new DTO messages need no English entry. The real-DB behaviour of `mode: insensitive` and the escaped LIKE is checked in the CP-4 e2e.
- 30/11/2026 · CP-3 · BE-AD-04/05: `PATCH /accounts/:id` (`UpdateAccountDto`, `AccountsService.update`); `npm run test` 163 files / 3165 tests (24 new: `accounts.update.spec.ts` 14, `accounts.http.spec.ts` +10), lint 0 errors (4 old warnings), build passes, `check-constraints` 132/132, no migration. Mutation check: not revoking sessions on lock turned 1 test red; mailing the code to every role turned 2 red. New [ASSUMPTION] **A-35**: the code after an email change goes only to a GUEST (only a guest has `/xac-minh-email`); a tenant or manager email is marked unverified with no mail. Taken phone/email answer `PHONE_TAKEN` / `EMAIL_TAKEN` with the field message (as sign-up), not the manager page's `VALIDATION_FAILED`. `null` for name, phone or isActive is refused, not ignored.
- 30/11/2026 · CP-3 · owner confirmed A-35 ("Đồng ý A-35").
- 30/11/2026 · CP-4 · BE-AD-06/06b: `POST /accounts/:id/delete`, `POST /accounts/:id/reset-password`, `DELETE /accounts/:id/history/:logId`, `DELETE /accounts/:id/history`. New `account-erasure.ts` (`eraseAccount`): the AUTH-22 effect plus A-33 masking, now used by both the Boss delete and the guest's own `deleteMe`. `npm run test` 164 files / 3181 tests (16 new in `accounts.remove.spec.ts`; the 14 self-delete tests still pass), lint 0 errors (4 old warnings), build passes, `check-constraints` 132/132, no migration. Mutation check: skipping the masking, dropping the "manager with a building" check, and deleting any audit row by id each turned 1 test red. `test/accounts-admin.e2e-spec.ts` (2 cases) written, waiting for the go-ahead to run on the dev DB.
- 30/11/2026 · CP-4 · BE-AD-07 e2e on the dev DB (owner OK in chat), one file at a time: `accounts-admin` 2/2, `auth-account-delete` 2/2, `auth` 10/10, `guest-signup` 7/7. Read-only check afterwards: 0 users with a `00` phone, 0 rows from this run, 0 `user.update` / `user.lock` / `user.unlock` / `user.delete_by_boss` / `user.delete_self` audit rows, so the rollback left nothing. (A broad `[E2E` name count finds 436 older fixture rows from earlier phases; not from this run.)
- 30/11/2026 · CP-5/6 · FE-AD-01..03: `features/accounts/` (api, schemas, AccountDetail, accounts.css), `pages/staff/AccountsPage.tsx`, route `/ql/tai-khoan-nguoi-dung` in the Boss-only group, menu item "Tài khoản" in "Quản trị" (Boss), own item renamed "Tài khoản của tôi" (header link and avatar label), 74 new vi→en pairs in `shared/i18n/staff.ts` (32 more already existed). `npm run test:components` 1143/1143 (10 new in `tests/ad/accounts.test.mjs`, folder added to the script; 11 older menu/route cases updated for D-52: Boss 18 → 19 links, AccountsPage stub, "Tài khoản của tôi"), lint clean, build passes. Mutation check: skipping the typed-phone check before delete, and showing a button the API did not allow, each turned 1 test red. "Xem chi tiết" keeps its existing English "View details". Browser: the seed Boss signed in and `/ql/tai-khoan-nguoi-dung` opened and called `GET /accounts`, then the dev Supabase DB stopped answering ("Can't reach database server"), so the page could not be walked; QA-AD-02 covers it.
- 30/11/2026 · CP-7 · QA-AD-01: reviewer on ad7c342..6427d0d (04d468d and docs/phase-ui excluded): **DUYỆT**, no blocking finding. Should-fix 1 done: `auth.delete.spec.ts` now checks A-33 masking on the guest's own deletion too (15/15). Should-fix 2 (fold the FOR UPDATE and the read into one query) left as is: same two-step pattern as the rest of the module, not a defect.
- 30/11/2026 · CP-7 · QA-AD-02: owner walked the 11 steps and reported all correct. D-52 (ACC-01..ACC-10) is closed: BE-AD-01..07, FE-AD-01..03, QA-AD-01..02 done.
