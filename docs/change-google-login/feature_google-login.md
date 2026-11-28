# Change · Google sign-in (BE-GG-01..08, FE-GG-01..06, QA-GG-01..02)

Status legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` error/blocked (write the reason on the line below the task).
Rules: mark `[~]` when you start a task, `[x]` only after its "Done when" is verified. Do tasks in order. Work on the main files as in root `CLAUDE.md` "Change workflow": stop at every ⏸ checkpoint, report, and continue only after the owner says they verified and committed. Ask before every migration (create, then apply), deleted file and new dependency. Read [LESSONS.md](../LESSONS.md) before the first task. At every ⏸ stop add to `LESSONS.md` any mistake that cost a retry.

Owner request 27/11/2026: "Đăng nhập bằng Google". Rules: D-50 and A-30 ([00-overview.md](../spec/00-overview.md)), AUTH-17..AUTH-20 ([10-auth.md](../spec/10-auth.md)), four `GOOGLE_*` codes ([01-architecture.md](../spec/01-architecture.md)), the `users` row of "Planned changes" ([02-database.md](../spec/02-database.md)), AUD-01 ([20-reports-audit-settings.md](../spec/20-reports-audit-settings.md)), the `/dang-nhap`, `/hoan-tat-google` and `…/tai-khoan` rows ([30-frontend.md](../spec/30-frontend.md)), KIT-14 ([31-ui-kit.md](../spec/31-ui-kit.md)). Plan: [PLAN.md](PLAN.md).

| | |
|---|---|
| Changes | Phase 1 login (AUTH-01, AUTH-06), Phase Extra sign-up (AUTH-11..13), login by entry (AUTH-16) |
| Needs first | a clean `git status`; CP-1 (this spec) committed |
| Schema | 1 migration on `users`: `google_sub` + `google_email` + 3 constraints (owner approves creation, then application) |
| Dependency | `google-auth-library` **11.3.4** in the backend (approved 27/11/2026; install only at BE-GG-02) |
| Env (owner fills) | BE `GOOGLE_CLIENT_ID`; FE `VITE_GOOGLE_CLIENT_ID` (same value, public); Render and Vercel too |
| How | main session builds; reviewer once before QA-GG-02 (authorization change) |
| Part done when | QA-GG-02 verified |

## Before you start (read, in this order)

1. `CLAUDE.md` (root), `Source/backend/CLAUDE.md`, `Source/frontend/CLAUDE.md`, `docs/LESSONS.md`
2. `docs/spec/10-auth.md` – AUTH-01, AUTH-02, AUTH-04, AUTH-05, AUTH-06, AUTH-07, AUTH-09, AUTH-11..14, AUTH-16, **AUTH-17..20**, SCOPE-05
3. `docs/spec/00-overview.md` – D-43, **D-50**, **A-30**; `docs/spec/01-architecture.md` – error codes, LOC-02, deployment
4. `docs/spec/02-database.md` – `users`, "Planned changes", the DB check
5. `docs/spec/30-frontend.md` – UI-11, UI-12, rows `/dang-nhap`, `/dang-ky`, `/hoan-tat-google`, `/toi/tai-khoan`, `/thue/tai-khoan`; `docs/spec/31-ui-kit.md` – KIT-14
6. [PLAN.md](PLAN.md) (with the answers under §6: `google_email` column, `Me.googleEmail`)

## Scope

In: `POST /auth/google`, `/auth/google/complete`, `/auth/me/google/link`, `/auth/me/google/unlink`; the `users` migration; four error codes (vi + en); the password placeholder for Google-only accounts; the Google button on `/dang-nhap` and `/dang-ky`; `/hoan-tat-google`; the "Liên kết Google" card on `/toi/tai-khoan` and `/thue/tai-khoan`.
Out: Google for MANAGER / BOSS; matching or merging accounts by email (AUTH-14); a Google button in the staff app; One Tap; the OAuth code flow and a client secret; changing the account email from Google; any other provider.

## Tasks

- [x] **BE-GG-01** ⏸ CP-1 · Spec edits of PLAN.md §4 (no code): D-50, A-30, AUTH-17..20 with API rows and acceptance lines, four error codes, the `users` planned-change row, AUD-01, the 30-frontend rows, KIT-14.
  Done when: every item is in `docs/spec/`; `git diff --stat` lists only `docs/`; links resolve.
- [x] **BE-GG-02** Install `google-auth-library@11.3.4` (exact version, approved 27/11/2026).
  Done when: `package.json` has `"google-auth-library": "11.3.4"`, the lock file is updated, `npm run build` passes.
- [x] **BE-GG-03** ⏸ Ask the owner before creating the migration. `schema.prisma` (`googleSub`, `googleEmail`), migration `<ts>_google_login`, `constraints.sql` (`users_google_sub_key`, `users_google_pair`, `users_google_sub_not_staff`), 4 checker scenarios (PLAN.md §2.6 + the pair check).
  Done when: offline `migrate diff` gives the written SQL, it applies to the old schema in PGlite, `node prisma/check-constraints.mjs . prisma` prints the new total with every scenario green (report the real count). Not applied to the dev DB.
- [x] **BE-GG-04** Four `GOOGLE_*` codes (vi text from PLAN.md §2.4, en in `messages.ts`); `GOOGLE_ONLY_PASSWORD_HASH` + `isUnusablePasswordHash`; `login()` uses the helper.
  Done when: `app.setup.spec.ts` counts the real new number and checks status + text; the English-catalog test has no missing code; `AUTH-18: a Google-only account logging in with any password gets INVALID_CREDENTIALS` passes.
- [x] **BE-GG-05** `GoogleService.verify` (AUTH-19) + DTOs.
  Done when: tests `AUTH-19: …` for wrong `aud`, wrong `iss`, expired, bad signature, `email_verified = false`, missing `sub`/`email`, empty `GOOGLE_CLIENT_ID` (503) and network failure (503) pass with a fake `OAuth2Client`.
- [x] **BE-GG-06** `loginWithGoogle` + `completeGoogleSignup` + routes; `Me.googleLinked`, `Me.googleEmail`; limiter A-30.
  Done when: every AUTH-17, AUTH-18 and A-30 row of PLAN.md §5 passes; `ME_KEYS` tests updated.
- [x] **BE-GG-07** ⏸ CP-2 · `linkGoogle` / `unlinkGoogle` + audit `user.link_google` / `user.unlink_google`.
  Done when: every AUTH-20 row of PLAN.md §5 passes, including: email unchanged when the Google email differs, `googleEmail` stored, unlink refused without a password and allowed after `reset-password`, both columns cleared. Then stop and report BE-GG-02..07 (`npm run lint`, `test`, `build`, check-constraints with the real count); migration created, not applied.
- [x] **BE-GG-08** ⏸ CP-3 · Ask the owner before applying the migration to the dev DB; after approval apply it, run `test/auth-google.e2e-spec.ts` (fake Google, one fixture per case) and `npm run test:e2e` one file at a time.
  Done when: real counts of each command reported; `migrate status` up to date.
- [x] **FE-GG-01** `googleSignIn.ts` (load `https://accounts.google.com/gsi/client` once), `GoogleSignInButton.tsx` (`renderButton`, KIT-14), `api.ts` calls, `pendingGoogle.ts`, `Me.googleLinked` / `googleEmail`.
  Done when: tests "no `VITE_GOOGLE_CLIENT_ID` → no button" and "credential callback → `POST /auth/google`" pass.
- [x] **FE-GG-02** Button on `LoginPage` and `RegisterPage`, hidden at `?loi-vao=quan-ly`; `LOGGED_IN` → AUTH-06 home, `NEEDS_PROFILE` → `/hoan-tat-google`.
  Done when: tests for `/dang-nhap`, `?loi-vao=thue` (button) and `?loi-vao=quan-ly` (no button) pass; `ui-30-login` and `auth-login-flow` updated where needed.
- [x] **FE-GG-03** `GoogleProfilePage` at `/hoan-tat-google` (last child of `GuestOnly`), `safeNext` refuses it.
  Done when: tests for submit, missing phone, `PHONE_TAKEN` under the phone field with a login link, no pending sign-up / expired, `safeNext('/hoan-tat-google') === null` pass; route-count tests updated.
- [x] **FE-GG-04** `GoogleLinkCard` on `/toi/tai-khoan` and `/thue/tai-khoan`: link, linked state with the Google email read only, unlink, `CONFLICT_STATE` → link to "Quên mật khẩu".
  Done when: tests for the three states pass.
- [x] **FE-GG-05** vi + en keys (PLAN.md §3), no hard-coded text (UI-12).
  Done when: the i18n parity test passes with the new keys.
- [x] **FE-GG-06** ⏸ CP-4 · `npm run lint`, `npm run build`, `npm run test:components`. Stop and report FE-GG-01..05.
- [x] **QA-GG-01** Reviewer on the uncommitted changes (authorization); full report in the checkpoint; blocking findings fixed or listed with the reason.
- [x] **QA-GG-02** ⏸ CP-5 · Manual walk with the real `GOOGLE_CLIENT_ID` and a real Google account, Vietnamese and English, 360 px and desktop: the eight steps of PLAN.md QA-GG-02, plus: the linked card shows the Google email and the account email stays.
  Done when: every step has its real result.

## Part 2 · no password, login code, delete account (D-51, AUTH-21, AUTH-22)

Plan: [plans/GG-2/PLAN.md](plans/GG-2/PLAN.md). Owner decisions 28/11/2026; no migration, no new dependency, no new error code.

- [x] **BE-GG-11** ⏸ CP-1 · Spec: D-51, A-31, A-32, AUTH-21, AUTH-22, VIEW-18a, G-04, edits to AUTH-07/11/18/20, AUTH-T3, AUD-01, API rows, 6 acceptance lines, 30-frontend rows.
  Done when: in `docs/spec/`; `git diff --stat` lists only `docs/`.
- [x] **BE-GG-12** `DELETED_ACCOUNT_PASSWORD_HASH`, `Me.hasPassword`, `forgotPassword` skips Google-only accounts, `unlinkGoogle` without the password condition.
  Done when: the AUTH-07, AUTH-20, D-51 rows of PLAN §5 pass; `ME_KEYS` updated.
- [x] **BE-GG-13** `POST /auth/login-code` + `/verify` (AUTH-21).
  Done when: every AUTH-21 row of PLAN §5 passes, including the race where a guest becomes a tenant under the lock.
- [x] **BE-GG-14** `POST /auth/me/delete` (AUTH-22, VIEW-18a); past viewings unchanged (OQ-3 = b).
  Done when: every AUTH-22 row passes; audit holds no personal data; sign-up again with the old phone and Gmail works.
- [x] **BE-GG-15** Refuse phones starting `00` where accounts are created (G-04).
  Done when: the G-04 row passes; older register, managers and contracts tests still pass.
- [x] **BE-GG-16** ⏸ CP-2/3 · lint, test, build, check-constraints (count unchanged); ask before the e2e on the dev DB (rollback), then `test/auth-account-delete.e2e-spec.ts` and the old auth e2e, one file at a time.
- [x] **FE-GG-11** Hide "Đổi mật khẩu" when `hasPassword` is false; `GoogleLinkCard` without the password branch.
- [x] **FE-GG-12** `/dang-nhap-ma` (last child of `GuestOnly`), link on `/dang-nhap` (not at the staff entry), `safeNext`, phone filled from `location.state`.
- [x] **FE-GG-13** "Xóa tài khoản" card (GUEST) with a ConfirmDialog asking the phone again; logout and a notice on `/`.
- [x] **FE-GG-14** Two buttons on `/hoan-tat-google` for `PHONE_TAKEN`; drop `rooms.pendingGoogle`.
- [x] **FE-GG-15** vi + en keys.
- [x] **FE-GG-16** ⏸ CP-4/5 · FE lint, build, test:components.
- [x] **QA-GG-11** Reviewer (authorization + data deletion).
- [x] **QA-GG-12** ⏸ CP-6 · Manual walk, the 11 steps of PLAN §7.

## Questions for the owner

Answered 27/11/2026, before the plan: GUEST and TENANT use Google, staff never; link only when the person is logged in and presses "Liên kết Google", no automatic merge; no 6-digit code for Google; no password step, set later through "Quên mật khẩu"; the first-login screen asks phone + full name; a taken phone follows AUTH-11.
Answered 27/11/2026, PLAN.md §6, all as proposed: OQ-GG-1 Google's own button (KIT-14); OQ-GG-2 unlink only with a usable password; OQ-GG-3 link keeps the account email, the Google email is shown read only (adds `google_email`); OQ-GG-4 a GUEST can link too; OQ-GG-5 `google-auth-library` 11.3.4. Asked again 28/11/2026 during QA-GG-02 (should a Gmail that already has an account be refused at the Google button, before "Cập nhật thông tin"?): owner first chose B, then changed to **A** the same day: `POST /auth/google` answers `EMAIL_TAKEN` at once when the Gmail belongs to a verified, staff-created or locked account that is not linked (AUTH-17 and D-50 updated; a never-verified self-registered account still goes on and is replaced). Nothing left open. A-30 (limits, 15-minute sign-up token) is an assumption to confirm at CP-2.

## Issues log

- 27/11/2026 · BE-GG-02 · `npm install` of the approved package removed `@electric-sql/pglite` (installed with `--no-save`, LESSONS line 80); reinstalled with `npm install --no-save @electric-sql/pglite@0.2` before the DB check. Not in package.json.
- 27/11/2026 · BE-GG-03 · `npx prisma format` realigned the whole schema; reverted that file and added the two columns by hand (LESSONS).
- 27/11/2026 · CP-2 · checked: offline replay of all 16 migrations in PGlite (the new one applies on top of the real history); `check-constraints` 132/132; `npm run test` 152 files / 3039 tests passed; lint 0 errors (4 old warnings, none in the new files); build passes. Google itself is not called by any test (GoogleService test uses a local RSA key; HTTP tests replace GoogleService).
- 27/11/2026 · CP-3 · owner approved; `migrate deploy` applied `20261127000000_google_login` to the dev DB, `migrate status`: up to date. e2e one file at a time: `auth-google` 2/2 (new), `auth` 10/10, `guest-signup` 7/7; lint 0 errors, build passes. The other e2e files were not rerun (they do not touch login).
- 27/11/2026 · FE-GG-01 · the Node test loader cannot run `import.meta`, so the client ID is a Vite `define` (`__GOOGLE_CLIENT_ID__` from `VITE_GOOGLE_CLIENT_ID` via `loadEnv`) read through `typeof`; the helper file is `googleClient.ts` (a `googleSignIn.ts` clashed by letter case with `GoogleSignIn.tsx` on Windows).
- 27/11/2026 · CP-4 · `npm run lint` 0, `npm run build` 0, `npm run test:components` 1088/1088 (13 new in `tests/gg/`; route-list tests updated for `/hoan-tat-google`). One earlier full run had PRC-08 red; that file passed 36/36 alone and in the next full run (timing under load). Not seen in a browser: the pane is signed in as the Boss, so the guest-only pages redirect; to be checked by hand at CP-5 with a real Client ID.
- 27/11/2026 · QA-GG-01 · reviewer on `d4ca6dd..e82d265`: **DUYỆT**, no blocking finding. Fixed "nên sửa" 1: a call refused at the staff entry now counts toward A-30 (`takeGoogleAttempt` before the `portal = STAFF` check; test `A-30: calls refused at the staff entry count too`, 32/32). "Nên sửa" 2 (is the migration on dev?): yes, `migrate status` up to date at CP-3; Render/production still to apply at deploy.
- 28/11/2026 · option A · BE 3043/3043 (auth.google.spec 35, +4), lint 0 errors, build passes; FE 1090/1090 (+1 in tests/gg), lint, build pass. e2e not rerun (its fixtures use unique emails, untouched by this rule).
- 28/11/2026 · QA-GG-02 · owner reported every step right; the dev DB showed one Google-linked guest (step 1, it replaced a never-verified self-registered row) but no trace of steps 5 and 8. Closed on the owner's report; steps 5 and 8 change with D-51 and are walked again in QA-GG-12.
- 28/11/2026 · CP-2 · BE-GG-12/13: `npm run test` 153 files / 3062 tests passed, lint 0 errors (4 old warnings), build passes; no migration, no new error code. `DELETED_ACCOUNT_PASSWORD_HASH` moves to BE-GG-14 where it is first used. Mutation check: allowing password accounts to get a code, and removing the Google skip in forgot-password, each turned one test red.
- 28/11/2026 · CP-3 · BE-GG-14/15: `npm run test` 154 files / 3078 tests passed (14 new in `auth.delete.spec.ts`, plus G-04 rows in the google, managers and contract-DTO specs), lint 0 errors (4 old warnings), build passes, `check-constraints` 132/132 (unchanged); no migration. Mutation check: keeping CONFIRMED viewings open, keeping the old phone, and skipping the phone check each turned 1-2 tests red. The constants (`ACCOUNT_PHONE_RE`, `anonymisedPhone`, the stored "Tài khoản đã xóa" name and viewing note) live in `src/common/deleted-account.ts`, not the planned `common/phone/reserved-phone.ts`: the LOC-02 catalog test scans `auth.service.ts` and these are stored data, not messages. A second delete call with the same token gets 401 (the guard sees the locked row), not the `VALIDATION_FAILED` the plan wrote for the parallel race; still one audit row. `test/auth-account-delete.e2e-spec.ts` written, waiting for the go-ahead to run on the dev DB.
- 28/11/2026 · CP-3 · BE-GG-16 e2e on the dev DB (owner OK in chat), one file at a time: `auth-account-delete` 2/2 (first run red on the test itself: `JSON.stringify` of an audit row with a BigInt id; now checks before/after/ip), `auth` 10/10, `guest-signup` 7/7, `auth-google` 2/2. Read-only check afterwards: 0 users with a `00` phone or the e2e emails, 0 `user.delete_self` rows, so the rollback left nothing.
- 28/11/2026 · CP-4 · FE-GG-11/12: `npm run test:components` 1100/1100 (10 new in `tests/gg/login-code.test.mjs`; the unlink case of `google-login.test.mjs` rewritten for D-51; GuestOnly count 4 -> 5 and the LoginCodePage stub in `auth-guards`, `cp1-routes`, `ex-signup`; `ex3-i18n` scans the new page), lint clean, build passes. Mutation check: showing the code link at the staff entry, and showing the password card without a password, each turned one test red. Browser (dev servers, real BE on :3000): the link carries the typed phone to `/dang-nhap-ma`, step 1 got 200 and the neutral reply with the 60 s countdown; 360 px has no sideways scroll. `safeNext` already refused `/dang-nhap-ma` (its prefix rule covers `/dang-nhap…`), so `guards.ts` is unchanged. The phone is handed over from `/dang-nhap` on click (not `watch`, which the React Compiler lint refuses). Key `account.google.needPassword` removed; new key `auth.loginCode.changePhone` ("Đổi số điện thoại") beyond the plan table.
- 28/11/2026 · CP-5 · FE-GG-13..16: `npm run test:components` 1107/1107 (6 new in `tests/gg/account-delete.test.mjs`; the PHONE_TAKEN case of `google-login.test.mjs` rewritten for the two D-51 buttons, plus an EMAIL_TAKEN case; `ex3-i18n` scans `DeleteAccountCard`), lint clean, build passes. Mutation check: skipping the page phone check, and not dropping `rooms.pendingGoogle` on the buttons, turned 2 and 1 tests red. The "Tài khoản đã được xóa." notice lives in `PublicHomePage`, not `PlaceholderPage`: an older test (Q4-A/A-2) calls `PlaceholderPage()` as a plain function and expects `PublicHomePage` back. Both D-51 buttons go to `/dang-nhap?next=%2Ftoi%2Ftai-khoan` with the phone in `location.state` (no `intent`: nothing reads it). New key `account.delete.deleting` beyond the plan table. Browser (dev servers, seed guest on localhost): `/toi/tai-khoan` shows the card; a wrong phone shows "Số điện thoại không đúng" with no request; "Hủy" closes; 360 px fits. Nothing was deleted; the PHONE_TAKEN buttons were not walked in the browser (they need a real Google sign-up token, QA-GG-12 step 10/11).
- 28/11/2026 · CP-6 · QA-GG-11: reviewer on 482fd35..0703a81 (staff-dashboard-preview.html excluded): **DUYỆT**, no blocking or should-fix finding. It grepped every `user.create` (auth.service x2, managers.service, contract-tenant) and found each behind `ACCOUNT_PHONE_RE`; confirmed a deleted row is never `isReplaceable` and no migration is in the range. One line of its notes is inaccurate: `/auth/login-code/verify` and `/auth/register` do not reply before their work (only `/auth/login-code` and `/auth/resend-code` do); this does not change the finding. QA-GG-12 manual walk waits for the owner.
- 28/11/2026 · QA-GG-12 step 1 · owner: also hide "Liên kết Google" for an account made through Google. Asked: only such accounts (`hasPassword` false) and only while linked (an unlinked one still sees the button to link again); page only, the unlink API is unchanged. `GoogleLinkCard` returns nothing for `googleLinked && hasPassword === false`; AUTH-20 and the `/thue/tai-khoan` row of 30-frontend updated. Step 1 of the walk now reads: no "Đổi mật khẩu", no "Liên kết Google", a "Xóa tài khoản" card.
- 28/11/2026 · CP-6 · QA-GG-12: owner walked the 11 steps (step 1 as amended above, step 7 with a password account) and reported all correct. Part 2 (D-51) is closed: BE-GG-11..16, FE-GG-11..16, QA-GG-11..12 done.
- 28/11/2026 · Go-live prep (owner asked to put Google login live on the demo): origin/master is 13 commits behind master and holds none of the Google work. Owner answered: the Render demo uses the dev Supabase DB (google_login migration already applied 27/11), the Resend domain is Verified, the OAuth consent screen is In production. Repo: `render.yaml` lists `GOOGLE_CLIENT_ID` (sync: false); the placeholder in `Source/frontend/.env.example` is cleared; `deploy/README.md` §7 gives the order (Google origin → Render `GOOGLE_CLIENT_ID` → Vercel `VITE_GOOGLE_CLIENT_ID` → push) and the live checks. Push and the dashboard steps are the owner's.
- 28/11/2026 · Live check after the owner pushed `28e2780`: Vercel serves the new build (`/dang-nhap-ma` and its link on `/dang-nhap` are there), `/api/v1/health` 200 through Vercel. Google is not on yet: the Vercel bundle has no client ID (no button), and `POST /api/v1/auth/google` with a dummy token answers 503 `GOOGLE_UNAVAILABLE` (Render has no `GOOGLE_CLIENT_ID`, or it was saved without a redeploy). Waiting for the owner to set both variables and redeploy.
- 28/11/2026 · Second live check: Render now answers a dummy token with 401 `GOOGLE_TOKEN_INVALID` (client ID set). Vercel still serves `main-Crdb6CQh.js` without the client ID (the `VITE_` variable had been entered as Secret, which Vercel refuses; owner told to use Config and redeploy). The site has a custom domain: `rooms.id.vn` redirects to `www.rooms.id.vn`; `rooms-sigma-ten.vercel.app` does not redirect. The OAuth client lists only `https://www.rooms.id.vn`; deploy guide §7 now asks for every domain users open (www + vercel.app, plus localhost when the dev uses the same client).
- 28/11/2026 · Third live check: Vercel serves `main-CyIKEGLN.js` with the client ID; on `www.rooms.id.vn` and `rooms-sigma-ten.vercel.app` the "hoặc" block and Google's button iframe render, no `GSI_LOGGER` origin error in the console; `POST /api/v1/auth/google` with a dummy token answers 401 `GOOGLE_TOKEN_INVALID`. A real Google sign-in (popup, account choice) is the owner's to walk with deploy guide §7.
