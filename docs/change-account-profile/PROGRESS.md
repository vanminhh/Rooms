# PROGRESS · Account place and profile (D-54, ACC-12..ACC-16)

Plan: `plans/ACC-12..ACC-16/PLAN.md`. Owner answers 03/12/2026: gender Nam/Nữ/Khác optional; Boss **and** the account owner edit gender + date of birth; a building of another manager moves after a warning; nothing copied from contracts; "Tòa / Phòng" only from HOLD/ACTIVE contracts, else "—"; IDs ACC-12..ACC-16 + D-54.

| Checkpoint | State | Notes |
|---|---|---|
| CP-1 · column "Tòa / Phòng" + building filter (BE-ACC-12, FE-ACC-12) | committed `a5386aa` | no schema change |
| CP-2 · managed buildings on the manager detail (FE-ACC-13) | committed `7d85c02` | FE only, reuses `PATCH /buildings/:id` |
| CP-3 · `users.gender`, `users.date_of_birth` (BE-ACC-14) | applied to the dev DB 04/12/2026, committed `7d85c02` | migration: ask before creating and before applying |
| CP-4 · Boss + owner edit gender / date of birth (BE-ACC-15, FE-ACC-15) | committed `a0c33d0` | extends AUTH-09 `PATCH /auth/me` |
| CP-5 · reviewer + full manual walk (QA-ACC-16) | done: reviewer DUYỆT, fixes in `a0c33d0`, owner's manual walk passed 04/12/2026 | |

## CP-1 results (03/12/2026)

- Spec: ACC-12..ACC-16 in `10-auth.md` (API row, acceptance), D-54 in `00-overview.md`, `/ql/tai-khoan-nguoi-dung` row in `30-frontend.md`.
- BE: `accounts.service.ts` (`place`, `?buildingId=`), `dto/accounts.dto.ts`; tests `accounts.service.spec.ts`, `accounts.http.spec.ts`. Auth folder 546/546. Full run 3315/3320: the 5 red cases are outside this change (contract strings in the LOC-02 field catalog, ErrorCode count 38 vs 39, `ChatPurgeJob` in the AppModule list, contract rollback on audit failure); none touches an accounts file.
- FE: `features/accounts/api.ts`, `pages/staff/AccountsPage.tsx`, `shared/i18n/staff.ts`; test `tests/ad/accounts.test.mjs` 14/14; lint and build pass. The full `npm run test:components` run was stopped at the owner's request (04/12/2026), so it has no result.

## CP-1 follow-up (04/12/2026)

- All five reported backend failures reproduced on parent commit `1cda712` before ACC-12. Updated four test files for the SVC-01 error catalog, CHAT-56 job registration, LOC-02 field-error scan and CON-01/AUD-01 rollback state. Backend lint reported four warnings and zero errors.
- The owner stopped testing before either full suite finished. The backend run also logged a worker memory failure. The updated assertions have no confirmed passing result. The frontend homepage footer case failed both during the run and in isolation at its description assertion (`tests/auth-login-flow.test.mjs`). No frontend files were changed in this follow-up.

## CP-2 results (04/12/2026)

- Spec: one sentence in BLD-03 (`11-buildings-rooms.md`); ACC-13 itself was written in CP-1.
- FE only: `features/accounts/AccountDetail.tsx` (`ManagedBuildings`: current buildings with "Bỏ giao", select "Thêm tòa phụ trách" of active buildings not already this manager's, a warning naming the other manager before a move), `accounts.css` (3 rules), `shared/i18n/staff.ts` (14 pairs). No backend file changed.
- Test `tests/ad/accounts.test.mjs` 20/20 (6 new ACC-13 cases). Mutation check: offering locked buildings and dropping the other-manager warning turned the 5 interactive ACC-13 cases red. Lint and build pass.
- Full `npm run test:components` was cut off when the session ended: 146 passed and 2 failed before the stop. Run alone, `tests/auth-login-flow.test.mjs` gave 102/103. The AUTH-05 redirect case passed there, so its earlier failure points to load timing. The Q3-A homepage footer case failed again, as recorded in the CP-1 follow-up before CP-2 began. The rest of the suite has no result.

## CP-3 results (04/12/2026)

- `schema.prisma`: enum `Gender` (MALE, FEMALE, OTHER), `User.gender`, `User.dateOfBirth` (`date_of_birth`, `@db.Date`), both optional. `constraints.sql`: CHECK `users_dob_range`. Migration `prisma/migrations/20261204000000_user_profile/migration.sql` (file only, **not applied**). Spec row in `02-database.md`.
- `npx prisma validate` ok. Offline `prisma migrate diff` from the HEAD schema to the new one gives the same enum and the two columns as the hand-written file; the file adds the CHECK. `npx prisma generate` ok. Backend `tsc --noEmit` clean, lint 0 errors (4 old warnings), `prisma/seed.spec.ts` + auth folder 586/586.
- Five new checker scenarios (future date, before 1900, unknown gender, valid values then cleared, new account empty). The owner approved reinstalling `@electric-sql/pglite@0.2` with `--no-save` (04/12/2026; `package.json` unchanged). `node prisma/check-constraints.mjs . prisma`: **161/161**, exit 0.
- Replay in PGlite: the HEAD schema + HEAD `constraints.sql` with one existing user, then `20261204000000_user_profile/migration.sql`. The old row kept its values and got `gender`/`date_of_birth` null; `users_dob_range`, the enum and the old `users_phone_vn` refused bad values; valid values were accepted.
- Dev DB (04/12/2026, owner approved in chat): `migrate status` listed only `20261204000000_user_profile` as pending; `npx prisma migrate deploy` applied it; `migrate status` then reported "Database schema is up to date!" (20 migrations). Read back: `gender` (enum) and `date_of_birth` (date), both nullable; constraint `users_dob_range` present; 450 users, 0 with gender, 0 with date of birth.

## CP-4 results (04/12/2026)

- Spec: API rows of `PATCH /accounts/:id` and `PATCH /auth/me` (`10-auth.md`), ACC-15 sentence, assumptions A-41 (deletion clears and masks both fields) and A-42 (self edit writes no audit) in `00-overview.md`.
- BE: new `auth/profile.ts` (gender list, date-of-birth rule 1900-01-01 .. today in Asia/Ho_Chi_Minh, shared DTO decorators); `UpdateAccountDto` and `UpdateMeDto` take `gender`, `dateOfBirth`; `accounts.service.ts` saves them with `user.update` old → new and returns them in the detail; `auth.service.ts` saves them for any role and returns them in `Me`; `account-erasure.ts` clears and masks them; `messages.ts` has "Giới tính không hợp lệ". Tests: new `profile.spec.ts` (24, incl. the Hanoi-midnight edge; mutating the rule to the UTC day turned it red), ACC-15 cases in `accounts.update.spec.ts`, `auth.account.spec.ts`, `accounts.remove.spec.ts`; exact key lists and `test/fixtures/fake-prisma.ts` updated. Full backend run 3354/3354 (171 files), `tsc --noEmit` clean, lint 0 errors (4 old warnings).
- FE: `PersonalInfoForm` in `features/auth/ProfileForm.tsx` on the guest, tenant and staff account pages; Boss detail rows, edit-form fields and history labels in `features/accounts/AccountDetail.tsx`; `api.ts`, `schemas.ts`, `vi.ts`/`en.ts` (8 keys), `staff.ts` (4 pairs). Tests: `tests/ad/accounts.test.mjs` 22/22; `tests/auth-login-flow.test.mjs` 105/106 (only Q3-A homepage footer, red before CP-2); form counts and the field count updated for the new form. FE lint and build pass.
- The owner confirmed A-41 and A-42 on 04/12/2026.

## CP-5 results (04/12/2026)

- Reviewer (Sonnet 5, read only) on `1cda712..HEAD` + working tree: **DUYỆT**, no blocking finding. Two advisory findings, both fixed on the owner's request:
  1. `auth.account.spec.ts`: the ACC-15 self-edit test now asserts no audit row (A-42).
  2. Date-of-birth inputs get `min="1900-01-01"` and `max` = today in Hà Nội (`todayHanoi()`), in `PersonalInfoForm` (ACC-15) and in the Boss edit form (ACC-15); the API check is unchanged (ACC-14).
- Checks: `auth.account.spec.ts` 85/85; FE lint, `tsc -b` and build pass; `tests/ad/accounts.test.mjs` 22/22; `tests/auth-login-flow.test.mjs` 105/106 (Q3-A homepage footer only, red before CP-2).
- Manual walk (23 steps: list and filter ACC-12, managed buildings ACC-13 incl. BLD-03 limit and audit, Boss and self edit ACC-15, no audit on self edit A-42, deletion masking A-41, vi/en and 360 px): the owner reported all passed on 04/12/2026.
