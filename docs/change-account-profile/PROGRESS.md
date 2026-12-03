# PROGRESS · Account place and profile (D-54, ACC-12..ACC-16)

Plan: `plans/ACC-12..ACC-16/PLAN.md`. Owner answers 03/12/2026: gender Nam/Nữ/Khác optional; Boss **and** the account owner edit gender + date of birth; a building of another manager moves after a warning; nothing copied from contracts; "Tòa / Phòng" only from HOLD/ACTIVE contracts, else "—"; IDs ACC-12..ACC-16 + D-54.

| Checkpoint | State | Notes |
|---|---|---|
| CP-1 · column "Tòa / Phòng" + building filter (BE-ACC-12, FE-ACC-12) | committed `a5386aa` | no schema change |
| CP-2 · managed buildings on the manager detail (FE-ACC-13) | built 04/12/2026, waiting for the owner's check | FE only, reuses `PATCH /buildings/:id` |
| CP-3 · `users.gender`, `users.date_of_birth` (BE-ACC-14) | applied to the dev DB 04/12/2026, waiting for the owner's check | migration: ask before creating and before applying |
| CP-4 · Boss + owner edit gender / date of birth (BE-ACC-15, FE-ACC-15) | todo | extends AUTH-09 `PATCH /auth/me` |
| CP-5 · reviewer + full manual walk (QA-ACC-16) | todo | |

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
