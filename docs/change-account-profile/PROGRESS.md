# PROGRESS · Account place and profile (D-54, ACC-12..ACC-16)

Plan: `plans/ACC-12..ACC-16/PLAN.md`. Owner answers 03/12/2026: gender Nam/Nữ/Khác optional; Boss **and** the account owner edit gender + date of birth; a building of another manager moves after a warning; nothing copied from contracts; "Tòa / Phòng" only from HOLD/ACTIVE contracts, else "—"; IDs ACC-12..ACC-16 + D-54.

| Checkpoint | State | Notes |
|---|---|---|
| CP-1 · column "Tòa / Phòng" + building filter (BE-ACC-12, FE-ACC-12) | built 03/12/2026, waiting for the owner's check | no schema change |
| CP-2 · managed buildings on the manager detail (FE-ACC-13) | todo | FE only, reuses `PATCH /buildings/:id` |
| CP-3 · `users.gender`, `users.date_of_birth` (BE-ACC-14) | todo | migration: ask before creating and before applying |
| CP-4 · Boss + owner edit gender / date of birth (BE-ACC-15, FE-ACC-15) | todo | extends AUTH-09 `PATCH /auth/me` |
| CP-5 · reviewer + full manual walk (QA-ACC-16) | todo | |

## CP-1 results (03/12/2026)

- Spec: ACC-12..ACC-16 in `10-auth.md` (API row, acceptance), D-54 in `00-overview.md`, `/ql/tai-khoan-nguoi-dung` row in `30-frontend.md`.
- BE: `accounts.service.ts` (`place`, `?buildingId=`), `dto/accounts.dto.ts`; tests `accounts.service.spec.ts`, `accounts.http.spec.ts`. Auth folder 546/546. Full run 3315/3320: the 5 red cases are outside this change (contract strings in the LOC-02 field catalog, ErrorCode count 38 vs 39, `ChatPurgeJob` in the AppModule list, contract rollback on audit failure); none touches an accounts file.
- FE: `features/accounts/api.ts`, `pages/staff/AccountsPage.tsx`, `shared/i18n/staff.ts`; test `tests/ad/accounts.test.mjs` 14/14; lint and build pass. The full `npm run test:components` run was stopped at the owner's request (04/12/2026), so it has no result.
