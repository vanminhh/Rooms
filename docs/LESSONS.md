# Lessons – mistakes already made in this project

- Give links styled as buttons their own class. The kit's selector for unclassed links made both promotion labels the same color as their background on hover [PUB-ADS-01, 14/12/2026].

- Keep footer gutter values viewport-relative when reused inside grid cells. A percentage resolved against the contact cell and pushed the footer beyond the window beside the fixed offers [PUB-ADS-01, 14/12/2026].
- Use a block spinner for standalone dashboard loading states. The inline promotion loader failed the D3 page check [PUB-ADS-01, 14/12/2026].

- Cast PostgreSQL advisory-lock `void` results before Prisma reads them, and test the actual query against PostgreSQL; a mocked database missed the production create-with-photo failure. [BLD-12 / BANK-09, 12/12/2026]
- A Geoapify console action can copy an entire API URL instead of its key; extract only the provider's `apiKey` at build time rather than passing the full URL as a credential. [BLD-12, 12/12/2026]
- Reset the located-address state when reopening an invalidated pin; otherwise the map can allow confirming the Hà Nội fallback without searching again. [BLD-12, 12/12/2026]
- Check existing idempotency replays before applying stricter validation, so a successful old building request can still be retried. [API-05 / BLD-01, 12/12/2026]
- Keep derived form state in render or event handlers; synchronous state updates in effects fail the React Hooks lint rule. [BLD-12 / D-68, 12/12/2026]

Read this before the first task of any part. Each line is a mistake that really happened (source in brackets) and the rule that prevents it. Keep it short: one line per lesson, no stories.

**Adding a lesson.** At a checkpoint, if something failed and cost a retry (a wrong assumption, a broken old test, a command that needed a special setup), add one line under the right heading: `- <rule>. <what happened, one clause> [<task ID>, dd/mm/yyyy]`. Do not add things the spec or `CLAUDE.md` already says, and do not add one-off typos. If a lesson stops being true, delete it.

## Tests and expected values

- When a form default depends on the role, check which role every old test mounts with: the empty-date test used Boss, whose date is now prefilled [PRC-04, 23/12/2026].
- Renaming or re-shaping a Prisma relation also breaks HTTP fakes that build contract rows by hand without naming it (sign, reset-password, occupants): run the whole suite, not only the specs that grep finds [D-72, 23/12/2026].

- Never rewrite a file with a shell redirect while the Vite dev server runs: it cached the empty file and the page went blank until the file was touched. Use the editor tools. [FE-CHAT-UX-01, 20/12/2026]
- Moving a DOM subtree (the chat portal) resets every scroll position inside it; save the reading anchor before the move and restore it after the layout settles. [FE-CHAT-UX-01, 20/12/2026]
- A hover-only control inside a flex-wrapped bubble makes one-line messages taller; position it beside the bubble instead. [FE-CHAT-UX-01, 20/12/2026]

- Isolate successful seed mutations from shared beforeAll fixtures. Assigning a third building changed HM01 for later assertions. Replay the full prior migration chain before using current fixtures, since the initial schema predates GUEST [BLD-03, 16/12/2026].

- Compare each building wizard step with its own reference inside the real `data-property` staff shell; shared dialog selectors can override width, padding and fields, and the final step has a distinct header [BLD-11, 13/12/2026].
- Read the DOM node after awaiting the frontend polling helper. The helper waits for a match and returns no value [BLD-11, 13/12/2026].

- Type-check constructor fixtures when injecting a class with private fields. Method-only bot doubles passed Vitest but needed an explicit erased cast to pass TypeScript [BE-TEAM-05, 08/12/2026].

- Check both room-detail fact lists when testing several room attributes. The summary displays the first two and the remaining values appear under the description [ROOM-10, 08/12/2026].

- Test create and update with both old and new fields during a data transition. A combined room-label payload initially discarded the explicit bedroom count [ROOM-10, 08/12/2026].

- Insert PostgreSQL dollar-quoted blocks literally when editing the DB checker. JavaScript replacement strings interpreted SQL dollar delimiters and broke the checker [ROOM-10, 08/12/2026].

- Render a WebGL scene in the same callback that resizes it. Resizing clears the canvas, and drawing on the next frame made the 3D model blink [UI-21, 24/12/2026].
- Match homepage 3D fixtures to the by-code public inventory endpoint. Numeric building URLs left the model picker empty in the room-preview regression [UI-21, 07/12/2026].

- Use a relative path or a `file:` URL for Node `--import` on Windows. A bare drive-letter path was treated as an unsupported `d:` URL during the homepage baseline check [FE-P2-14, 07/12/2026].

- Check computed text and background colors on both pointer hover and focus for links styled as buttons. The shared link hover color matched the viewing button's background on the home page [UI-21, KIT-05, 07/12/2026].

- Check a cold room URL and a cached vacancy when changing the public room query key. The assistant missed the building phone and an old vacancy could briefly show booking controls after the last room was rented [UI-25, 07/12/2026].

- Check the computed heading-to-description gap on staff screens. The kit's important top margin overrode the tenant workspace spacing in the rendered cards [UI-13, 06/12/2026].

- Assert report data and labels when the chart renderer changes. The dashboard's old SVG count check timed out after switching to CSS charts [UI-13, 06/12/2026].

- Check the target building before reading room photo fields so unrelated public directory projections remain usable. [UI-11 / ROOM-07, 06/12/2026]

- Check the room detail price against D-6.4 separately from catalog card prices. Reusing the card's monthly suffix in the new detail header broke the detail regression [UI-23, 29/11/2026].

- Use a numeric comparator when sorting HTTP status codes in test assertions. Bare `.sort()` triggered the type-aware lint warning [GL-02, 26/11/2026].
- Search every exact-menu assertion when extending navigation, including mounted auth-login-flow tests; updating only the guard/layout fixtures left two stale expected arrays and failed the owner's full suite [FE-P3-01, 20/11/2026].
- Use typed vi.spyOn(...).mockResolvedValue/mockRejectedValue on Prisma delegates in fixtures; replacing a generic PrismaPromise method with an async vi.fn caused scoped noEmit failures even though the tests passed [BE-P3-27, 20/11/2026].
- Test both hostname and literal-IP connections before trusting a Node loopback guard: createConnection passes a normalized argument array into Socket.connect, so normalizing it twice missed the direct-IP check [BE-P3-27, 20/11/2026].
- A returned test session ID is not proof of a completed run: asynchronous auto-review blocked the BE-P3-24 full-suite result and no JSON was produced; report the verified scoped results separately from that blocked attempt [BE-P3-24, 20/11/2026].
- Run scoped noEmit for new HTTP specs as well as Vitest and lint; Supertest.send rejected an unknown-typed test body even though the native HTTP suite passed, fixed with an erased test-only type assertion [BE-P3-20, 20/11/2026].
- Adding a seeded setting also changes EXPECTED_COUNTS in seed.spec.ts; the draft contract template made the repeatable-seed check fail at two settings instead of the spec's three [BE-P3-18, 19/11/2026].
- Do not assert a specific dash glyph for optional print data when the spec does not choose one; the missing-signer-details fixture failed on hyphen versus em dash [BE-P3-18, 19/11/2026].
- Mark a transaction-barrier promise as intentionally ignored when the awaited service call already waits for that transaction; seven race setup calls failed no-floating-promises lint [BE-P3-17, 19/11/2026].
- Recurse through arrays when projecting nested Prisma SELECTs in an HTTP fake; treating an invoice relation as an object broke the contract detail serializer after signing [BE-P3-15, 19/11/2026].
- When removing an INSERT column, check each VALUES tuple that reuses the column list through `.replace(...)`. The renewal scenario retained two `billing_day` values and failed before checking the renewal constraint [BE-P3-03, 16/11/2026].
- Keep translated validation literals in the files scanned by the field-catalog test; adding warning copy in reservations made the exact catalog check fail until it moved to VIEWING_FIELDS [BE-EX-24, 16/11/2026].
- Compare fake-DOM element identity with a boolean assertion and a short message; strict equality on different cyclic DOM objects stalled formatting the expected failure [FE-EX-27, 16/11/2026].
- The custom kit loader in `auth-login-flow.test.mjs` must include every new component used by a layout; omitting `LanguageSwitch` made unrelated auth flows fail with an invalid React element [FE-EX-09, 13/11/2026].
- Never invent an expected value. Take it from the spec or the provider's documentation and name the source in the test. A planner once wrote a Cloudinary signature hash that was partly made up [BE-P2-07, 01/11/2026].
- Adding an error code breaks the count test in `Source/backend/src/app.setup.spec.ts`; update it in the same change [BE-P2-02, 01/11/2026].
- Adding a key to `DB_ERROR_MAP` breaks the exact-key test in `db-errors.spec.ts`, and a new field in `Me` breaks `ME_KEYS` in `auth.me.spec.ts` and `auth.account.spec.ts` (keep that list in alphabetical order); update them in the same change [BE-EX-34, 12/11/2026].
- Frontend route tests (`auth-guards.test.mjs`, `p2/cp1-routes.test.mjs`) read `routes[0..2]`, stub every page import by path, and count the `GuestOnly` children: a new route block goes at the end of the array and each new page needs a stub there [FE-EX-03, 13/11/2026].
- Changing a field to a fixed list (amenities → codes) turns every old test that sends free text into a 400, including e2e specs on the dev DB (`buildings.e2e-spec.ts`) and the out-of-scope check, because validation runs before the scope check; grep the field in `test/` before the first run [BE-EX-14, 13/11/2026].
- A component that starts calling a new endpoint on mount (`GET /public/filters` in `RoomForm`, `AmenityField`, the public pages) breaks every old frontend test whose fake `fetch` returns `[]` for unknown URLs or counts requests: answer the new URL in the shared fake (`public-dom.mjs`, and the local fakes of `cp5`, `cp7`, `cp8`) and keep it out of `calls`; a page that waits for labels needs `until(...)` in the test, not a read right after the main data [FE-EX-18..20, 13/11/2026].
- The full `npm run test:components` run can fail 4-5 timing-sensitive tests (approvals, pricing) under load while each passes alone; rerun the failing files alone and the whole suite once before treating it as a regression [13/11/2026].
- If the frontend suite hits `Array buffer allocation failed` under load, rerun the same file list with `node --test --test-concurrency=2`; the isolated entry-screen test and the limited-concurrency suite passed [FE-CHAT-03, 27/11/2026].
- Changing the URL the route guard builds (`/dang-nhap?loi-vao=…&next=…`) turns red every test that asserts a login redirect: grep `dang-nhap?next=` in `tests/` (auth-guards, auth-login-flow, ex4-entry-screen, p3/fe01-skeleton) before the first run [FE-LP-01, 20/11/2026].
- The in-memory Prisma fake of `seed.spec.ts` accepted a compound key (`roomId_kind_readOn`) that the schema had dropped, so the seed stayed green in unit tests and broke every e2e that calls `seed()`; a test now checks each fake compound key against `schema.prisma`. When a unique key moves to a partial index, change the seed from `upsert` to `findFirst` + `create` [QA-P3-02, 22/11/2026].
- On the remote dev DB (0,3–0,8 s per query) two requests that queue on one advisory lock can pass the 30 s interactive-transaction timeout, because the lock wait counts toward it; the second one fails with 500 `Transaction already closed`. Run the case alone before calling it a logic bug (VIEW-16/21 passed alone) [QA-P3-02, 22/11/2026].
- A mutation check can pass silently when the in-memory fake returns the same answer on both paths (a GUEST fell into the manager query and still got `[]`); assert the call itself (`findMany` not called) so the mutant turns red [BE-EX-08, 13/11/2026].
- Adding a module to `AppModule` breaks the module-list test `prisma.service.spec.ts` (BE-LOGIN-19); update it in the same change [BE-P2-10, 02/11/2026].
- Moving code into `prisma.$transaction` breaks HTTP specs whose Prisma mock has no `$transaction`; extend the mock (`test/fixtures/fake-prisma.ts` or the spec's own) [BE-P2-17, 03/11/2026].
- A Nest exception's `getResponse()` is an object (`{ code, message, fields }`), not a string; assert on its fields [BE-P2-11, 02/11/2026].
- `npm run test` and the linters also scan the old draft folders `artifact_BE/` and `artifact_FE/` (not `approved/`). Before "fixing" a red test, check its path: it may be an old draft's test [BE-LOGIN-24, 29/10/2026; BE-P2-16, 03/11/2026].
- `npm run test:components` once failed with exit 1 on the first run and passed on the second; re-run once before hunting, and report both runs [P2-QA-02, 06/11/2026].

## Backend rules that reviewers had to catch

- Lock the task actor's user row before the membership recheck and task row. Account removal for a manager without buildings does not take the responsibility-mapping lock [BE-TEAM-08 part B, 08/12/2026].

- Reuse the responsibility-mapping lock before user row locks for building-scoped task creation. An unlocked building read allowed reassignment to race the task insert [BE-TEAM-08, 08/12/2026].

- Keep socket delivery ordered across awaited access checks and serialize room changes per connection. Parallel sends reordered read marks and delayed joins could undo a leave [BE-CHAT-58, 02/12/2026].
- Set no-store in Engine.IO itself for chat. Socket.IO polling bypasses Express response middleware [CHAT-52/54, 02/12/2026].
- Recheck active status under the shared assignment lock for both current-manager and former-participant chat access; the JWT guard can run before account deactivation commits [BE-CHAT-54..57, 02/12/2026].
- Make read-mark fixtures enforce the actual update predicate. Deriving the cutoff solely from update data hid loss of the stale-tab guard [BE-CHAT-54..57, 02/12/2026].
- Use the records returned by the locking query for routing writes. A separate unlocked read could select a new HOLD that was inserted after the lock query [BE-CHAT-51..53, 02/12/2026].
- Cleanup protection must follow VEHICLE services through vehicles as well as contract_services, including inactive history; a protected contract otherwise kept its room/users but lost its parking catalog service [BE-P3-27, 20/11/2026].
- Reject NUL in text search DTOs before Prisma. PostgreSQL rejects U+0000 in text parameters even though the value passes string validation [BE-P3-10, 17/11/2026].
- Match the Prisma SELECT in fixtures when a shared serializer reads dates from the returned row. The POST smoke fixture needed its selected dates before exercising the new serializer [BE-P3-10, 17/11/2026].
- Route a pending tenant's unusable password marker through the same Argon2 work as an unknown phone. The marker alone made failed logins for newly created accounts faster [BE-P3-08, 17/11/2026].
- Recheck the guest under the phone and email locks before consuming an OTP and creating a session. Contract creation could replace the account after the old snapshot passed the code check [BE-P3-08, 17/11/2026].
- For contract creation, apply both the request's building scope and the current assignment under the viewing mapping lock. Checking only current assignment let a request acquire newly granted scope mid-flight [BE-P3-07, 17/11/2026].
- Bind the private upload purpose in the Cloudinary signature and verify it using provider metadata. Shared folder and JPG support let a CCCD photo pass as a contract scan before the purpose prefix was checked [BE-P3-04, 16/11/2026].
- A limit that is counted and then written must be safe under parallel requests (lock or conditional update), with a test that really runs requests in parallel. Parallel wrong logins bypassed AUTH-04 [BE-LOGIN-12, 29/10/2026].
- An endpoint that must not reveal whether an account exists needs the same body **and** the same work for both cases; the forgot-password timing revealed accounts [BE-LOGIN-18, 29/10/2026].
- Map a unique-constraint error (Prisma `P2002`, check `meta.target`) to the friendly code; do not let it become a 500 [BE-P2-11, 03/11/2026].
- Validate number inputs against the column's range; a `floor` larger than a Postgres `Int` returned 500 instead of 400 [BE-P2-17, 03/11/2026].
- A `?buildingId=` filter must end up in the Prisma `where` together with the scope fragment; a manager's filter was once read but not applied [BE-P2-17, 03/11/2026].
- "Check, then write" on the same rows goes into one transaction; creating a room did not lock its building [BE-P2-17, 03/11/2026].
- A DTO built with keys set to `undefined` fails "only these fields are allowed" checks; drop undefined keys before the check [BLD-02, 03/11/2026].
- When a new rule makes a field "verified" or "required", re-read every older rule that lets the same field change. A guest could change or clear the email the sign-up code had verified, through the older "everyone may change email" rule [AUTH-09 vs AUTH-12, review 13/11/2026].
- A screen that is fixed to one language must also fix the language its API calls ask for; the staff app showed Vietnamese but sent the browser's `Accept-Language` on `/auth/*` [LOC-01, review 13/11/2026].

## Commands and environment

- Check the staff endpoints that read new columns after a Rooms deployment. Render built the API while the production database still lacked four property columns, and both the building list and room editor returned HTTP 500 [UI-13, BLD-02, ROOM-01, 06/12/2026].

- Finish the baseline test run before editing the same worktree. Vitest picked up new chat privacy assertions alongside pre-edit modules, and both assertions needed a fresh run [BE-CHAT-51..53, 02/12/2026].
- Python is not installed on this machine (`python` opens the Microsoft Store stub and changes nothing); script file edits with `node` or use the Edit tool [ROOM-11, 27/11/2026].

- When generating Prisma from an isolated temp schema to avoid loading the real .env, use the installed generator's absolute path and client output; the default provider could not resolve @prisma/client from the temp directory [BE-P3-20, 20/11/2026].
- PowerShell reads POWERSHELL_TELEMETRY_OPTOUT during startup; setting it inside exec did not stop telemetry-related auto-review rejection, so do not present that setting as a verified host-egress control [BE-P3-17, 19/11/2026].
- When a backend test stops in `beforeAll` while builds run concurrently, rerun that file alone with a process-local `--hookTimeout` before diagnosing assertion failures. The isolated HTTP test reached the expected loopback restriction, and the same file passed with in-memory HTTP [BE-P3-11, 18/11/2026].
- When the full backend run hits Vitest's per-test limit, retry the affected files with `--maxWorkers=1` and a process-local `--testTimeout` before diagnosing the assertion. The password and Prisma suites passed in isolation after six cases hit the five-second limit [BE-P3-11, 18/11/2026].
- Keep list and apply on the same cleanup policy. Retire owned HOLD fixtures in the E2E hook with the viewing mapping and room locks before checking linked rows and deactivating fixtures [BE-P3-12, 18/11/2026].
- Set `NODE_ENV=test` before importing `AppModule` in an e2e spec that can load the dev `.env`. The price-sync job started against the files fixture with `NODE_ENV=development` [BE-P3-06, 16/11/2026].
- Load and validate the backend `.env` before importing `AppModule`, which registers scheduled jobs based on `NODE_ENV`; a static import made the new startup-order test fail on the full suite [BE-P3-02, 16/11/2026].
- Inspect every selected Vitest file for HTTP hooks before an offline-only run; `common/i18n/i18n.spec.ts` mixed unit assertions with two Supertest cases and attempted loopback requests despite the owner's no-HTTP instruction (both EACCES) [FE-EX-27, 16/11/2026].
- In Windows PowerShell, pipe multiline Node scripts through a literal here-string to stdin; native argument handling stripped JavaScript quotes from a `node -e` command and blocked manual QA startup [FE-EX-27, 16/11/2026].
- For resend.dev smoke checks, use the exact account email returned by the provider; a Gmail address with an uppercase initial received 403 while its lowercase form received 200 [BE-EX-30, 15/11/2026].
- Distinguish a direct provider smoke check from app integration: the managed terminal could not resolve Resend, and importing compiled NestJS in node_repl failed on module interop; HTTPS in that runtime proved credentials only [BE-EX-30, 15/11/2026].
- On this machine the dev DB settings are in `Source/backend/.env` and `Source/.env` does not exist, so `npm run test:e2e` stops with "../.env: not found"; run `node --env-file=.env ./node_modules/vitest/vitest.mjs run --config ./vitest.config.e2e.ts` from `Source/backend` [BE-EX-06, 12/11/2026].
- Once `MAIL_*` is filled in `Source/backend/.env`, `npm run test` on this machine built the Resend mailer, so any spec that boots `AppModule` without overriding `MailerService` could send real mail. Both vitest configs now set `MAIL_PROVIDER: ''`; keep it, and override `MailerService` in new specs that send mail [EX-8 review, 16/11/2026].
- `npm run test:e2e` reads `Source/.env` (the dev database). Without `DATABASE_URL` it fails before connecting and leaves a `FAILED_CLEANUP` log with empty ids [BE-P2-09, 03/11/2026].
- The dev database is slow (about 0.8 s per query): the e2e suite takes minutes and needs the long `testTimeout` already set; do not lower it [BE-P2-29..35, 05/11/2026].
- `scripts/e2e/cleanup.mjs` in list mode is free to run; `--apply` only after the owner agrees [P2-QA-03, 06/11/2026].
- `npm install` removes packages added with `--no-save`; reinstall `@electric-sql/pglite@0.2` before the DB check [P1-QA-04, 30/10/2026].
- The DB check prints the real scenario count (54 after Phase 2). Report the number the checker prints; the `50/50` in older docs is stale [12/11/2026].
- Re-running the dev seed resets the passwords of the seeded accounts; say so before running it during a manual test [P1-QA, 30/10/2026].
- `import.meta.main` does not compile with the installed `@types/node`; use another entry-point check [BE-LOGIN-06, 29/10/2026].
- Temporary output goes to the session's scratch folder, never to a file in the repo written by a shell redirect [BE-P2-09, 02/11/2026].
- `python` is not installed (Windows store stub); script file edits with `node`, and in JS `replace` pass a function, because a SQL `$'` in a string replacement is expanded as a pattern [BE-EX-01, 12/11/2026].
- Dropping a column also drops every index that uses it, so a later `DROP INDEX` on those indexes fails; test a hand-written migration by applying it on the previous schema in PGlite [BE-EX-33, 12/11/2026].
- Do not run `prisma format` on the whole schema: it re-aligns unrelated models; check a migration offline with `migrate diff --from-schema-datamodel <old> --to-schema-datamodel <new>`, never with the dev DB as shadow [BE-EX-01, 12/11/2026].
- The shell keeps the last `cd`; use absolute paths or `cd` back, or the next command runs in the wrong app [12/11/2026].

## Manual checks in the browser

- Return booleans for DOM-presence checks in Chrome debugging scripts. Serializing a React-owned element exceeded the object-reference depth during the area-directory navigation check [UI-11, 30/11/2026].

- Open each sibling dropdown after fixing a shared control. The building selector was checked while the period, metrics and role selectors still used the cramped layout [UI-08, 28/11/2026].
- Give schedule times a no-wrap column wide enough for all five characters. At 360 px the room thumbnail and status badge split 09:00 onto two lines [UI-13, 28/11/2026].

- Check the cropped header logo against both sand and deep teal. Applying a flat color filter to its opaque raster background hid the arch on the desktop rail [UI-13, 28/11/2026].

- A login still in flight is cancelled when the page is changed and looks like a failed login; wait for the redirect before reloading [P1-QA, 30/10/2026].

## Working with the plan

- Check a modal's ancestor stacking contexts and explicit return-focus target; a sticky booking card left the header above its dialog, and disabling the opener before the effect lost focus restoration [FE-EX-27, 16/11/2026].
- When a shared module gains an import, update every hand-written test loader that compiles it (`auth-api`, `cp4-data-api`, auth guards/schemas); these tests failed only after the full suite ran [FE-EX-10, 13/11/2026].
- A public page can render Vietnamese through a shared kit component even when its own source scan is clean; include the rendered component in the scan and test its English labels [FE-EX-10, 13/11/2026].
- A React TSX file exporting both a component and shared functions fails the Fast Refresh lint rule; put functions in a TS module and re-export through a barrel [FE-EX-08, 13/11/2026].
- When the plan and the code disagree on a detail (a route that comes in a later checkpoint, a helper repeated in three places), stop at that task and say so; do not build around it [FE-LOGIN-09, 29/10/2026].
- A business rule the spec does not state is a question for the owner, even when it looks obvious; two parts stopped mid-way for this. Collect such questions while planning, before any code [BE-P2-12, 02/11/2026; BE-P2-17, 03/11/2026].

- When moving UI copy into dictionaries, adapt source-layout checks to resolve dictionary calls while retaining the old literal expectations; otherwise static checks fail despite unchanged rendered Vietnamese [FE-EX-11, 14/11/2026].

- In the managed Windows sandbox, Vitest module-cache rename in its default temporary folder can fail with EPERM; a process-local TEMP/TMP under ignored node_modules/.cache allows transformation, but HTTP loopback can still fail with EACCES. Report those separately from assertion failures [BE-EX-10/11, 14/11/2026].
- Use the cached virtual HTTP runner if available when the Windows sandbox blocks TCP loopback. The native announcement tests stopped at EACCES before Nest handled the requests [BE-P5-01, 24/11/2026].
- Preserve punctuation when moving mail templates: the verification subject used an en dash, not a hyphen; compare the original literal as well as the wording [BE-EX-11, 14/11/2026].

- Media error events are non-bubbling: dispatch to the video node in the fake DOM; modal focus also requires querySelector in the separate auth-flow DOM harness [FE-EX-16, 14/11/2026].
- After moving an overlay outside an inert wrapper, check that only one instance remains; a CRLF-sensitive string replacement left a duplicate and failed the entry tests [FE-EX-16, 14/11/2026].

- Managed shell calls may receive different OS temporary directories; keep cross-command offline schema snapshots in ignored node_modules/.cache or pass an explicit stable path [BE-EX-17, 14/11/2026].

- Availability based only on public hours plus owned viewings misses a full-hour place entered manually with the same phone; compute signed-in availability server-side without granting ownership of manual rows [BE-EX-17, 15/11/2026].

- Prisma generate can write updated types before failing to replace a Windows engine DLL (EPERM); inspect the build after failure and do not report generation complete merely because types changed [BE-EX-18, 15/11/2026].

- Vitest JSON alone can omit the cause of a failed beforeAll hook and list every e2e case as pending; retain the default reporter alongside JSON so connectivity failures do not require a second run to diagnose [BE-EX-24, 15/11/2026].

- A native select has type="select-one"; set it on the numeric-select test fixture before testing react-hook-form valueAsNumber, or the selected room remains a string. Do not change the shared fake DOM globally without checking older form tests [FE-EX-26, 15/11/2026].
- listPath always adds page/limit; build availability URLs with URLSearchParams so a non-paginated DTO does not reject those extra query fields [FE-EX-22, 15/11/2026].

- When adding one mail retry, failure fixtures must fail both attempts and explicitly restore success before testing recovery; an always-failing signup mailer incorrectly expected the next signup to succeed [BE-EX-28, 15/11/2026].
- Preserve a Node command's exit status before restoring environment variables in a PowerShell finally block; the successful restoration can otherwise mask a failed Vitest run. Assess the actual test report as well as the wrapper status [BE-P3-22, 20/11/2026].
- Vitest testTimeout and Prisma transaction timeout/maxWait do not extend the initial database connect_timeout (5 seconds by default in Prisma 6); after repeated initialization failures, test that connection limit separately instead of rerunning the unchanged workflow [BE-P3-22, 20/11/2026].
- A compiled DTO declares optional fields with undefined values; build audit field lists from defined entries, preserving explicit null, instead of Object.keys(dto) [BE-P3-23, 20/11/2026].
- Finish delegated source/test edits before starting the full suite; an in-flight locale fixture correction made one full run read an older test version [BE-P3-23, 20/11/2026].
- Extend translation coverage scans when adding a tenant endpoint; require every scanned message to have a translation while allowing catalog entries shared with other translated paths [BE-P3-23, 20/11/2026].
- Validate required template placeholders as well as unknown ones; a nonempty custom email without its code, reset link or appointment details passed the initial template checks [BE-EX-29, 15/11/2026].
- 20/11/2026 · FE-P3-03..14: private QueryClient phải gắn account+role+building scope và clear query/mutation trước đổi identity, remount local secrets; picker/hidden meter field/archived service/print selector/validation locale cần đối chiếu API và DOM thực, không giữ assertion placeholder sau khi trang đã triển khai.
- Keep unobserved private-query fixtures alive and assert data still exists immediately before an account/scope switch; gcTime0 otherwise makes cache-clear assertions vacuous; destroy manually built mutation timers in finally [FE-P3-03/06,20/11/2026].
- Await committed dialog close/route unmount before the next interaction, and match file inputs by DOM property or attribute; router promises alone do not prove a React page has unmounted [FE-P3-06,20/11/2026].
- Generate constraint-checker SQL from the current model before applying current custom constraints; a stale snapshot caused missing called_by_id42703. PGlite checks run offline and must not be marked blocked by dev DB connectivity [QA-P3-02/DB-07,20/11/2026].
- The rollback Prisma facade refuses `$transaction` options, so any route that reads in RepeatableRead (GET /dashboard) cannot run in a rollback e2e; test such a service with a unit fake, and add new tables (e.g. `contract`) to every dashboard fake (5 specs) when a group is added [BE-P4-12, 22/11/2026].
- An HTTP spec that boots AppModule with a fake Prisma must give a MANAGER token a `building.findMany` (the auth guard loads the scope), else the request 500s; and a fake `findMany` must apply `select`, or a "no extra fields" assertion fails on the fake, not the code [BE-P4-14b, 22/11/2026].
- Never spread a `Paginated` result (`{ ...result, data }`): the interceptor unwraps lists by `instanceof`, so meta silently disappears; build `new Paginated(data, result.meta)` (oxlint no-misused-spread caught it) [BE-P4-19, 22/11/2026].
- `Date.UTC` rolls impossible parts over (month 13, day 40) into a valid date; validate the date part with `parseDateOnly` and bound hours/minutes in the regex before building an instant [BE-P4-24, 22/11/2026].
- In edit scripts, `replace(a, b)` reads dollar-sign sequences in `b` as patterns (dollar-backtick inserts the text before the match), which mangled a whole file. Always use a function replacer: `replace(a, () => b)` [FE-P4/BE, 23/11/2026].
- Frontend test files use CRLF: exact-text edits must normalise line endings first or they silently miss [FE-P4-01, 23/11/2026].
- The kit `RoomsHeader` closes the mobile menu on any click in `action`; a control that opens a popup there must stop propagation. `RoomsButton` has no ref: focus it through a wrapper [FE-P4-08a, 23/11/2026].
- Verify `Cache-Control: no-store` for new private staff handlers as well as tenant handlers. The announcement routes needed headers after the PUB-05 review [BE-P5-04, 24/11/2026].

- 23/11/2026 (QA-P4-03/04): Bộ nhớ kết quả Vitest tích lũy theo file qua nhiều lượt. Khi chạy hồi quy nền, lưu tên từng file, mã thoát và tổng số file hoàn tất vào log theo lượt để có thể nghiệm thu sau khi đóng terminal.

- P5-5 (RPT-02): a cancelled, issued monthly bill without a replacement still covers the billed period and supplies meter baselines. Check missed-period creation, settlement and renewal when adding a cancellation path.

- An e2e case wrapped in one rolled-back transaction has a hard 240 s limit; adding later parts' checks to the same case pushed it past the limit on the remote dev DB ("Transaction not found", 500). Give each part its own case and fixture instead of growing one [BE-P5-18/20/24, 24/11/2026].

- FE-P5-04: direct and request-linked renewal share a route. After changing the query string in a component test, wait for the requested ID to render before checking the prefilled term.
- FE-P5-07/08: in the simulated DOM, provide chart container measurements and load the chart module before timing UI updates. Audit entity IDs include 0 for settings changes; actor IDs start at 1.
- FE-P5-14: contract services and available parking services are separate collections. Load active vehicle services from the tenant-owned contract's building for a vehicle-change request. A moderated review returns a redacted comment, so a rating edit must preserve the stored comment at the API boundary.
- QA-P5-04: verify two distinct PostgreSQL backend PIDs inside the transactions before releasing concurrent workers. When a worker fails before approval, retire the fixture's pending request as well as its contracts and accounts before recording CLEANED.
- GL-04 (DEP-10): when registering a root controller, update the exact AppModule controller metadata assertion in prisma.service.spec.ts alongside the HTTP tests.
- GL-05 (DEP-10): cover conditional GET on a readiness endpoint with an exact status contract. Express JSON delivery can turn a healthy response into 304 even with Cache-Control: no-store.
- GL-05 (FE-P2-15, UI-03): exercise filter edits while the catalog is pending. In pagination tests wait for the requested row to render before checking its content.

- GL-06/08 (BANK-08): check the provider's detailed retry settings. SePay retries non-2xx server errors only with the webhook retry-on-error option enabled.
- Before adding a decision/assumption ID (D-/A-), grep `docs/spec` for the highest number: chatbot limits were first written as A-28, which already existed (renumbered to A-29 on 27/11/2026).
- Nest skips its own global JSON parser when any mounted middleware function is named `jsonParser`; wrap a route-only `express.json()` in a differently named function (CHAT-11, 27/11/2026).
- FE-P2-15/UI-23: pass test concurrency directly to node --test for a bounded full-suite rerun. NODE_OPTIONS rejects --test-concurrency.
- The chat attach folder icon (commit 34a3796) was also swapped in as the brand logo in every layout; a change to a chat-only icon must not touch `logoSrc` or `.rooms-brand-mark` (restored 27/11/2026).
- Do not run `npx prisma format` to add a field: it realigns every model (262 lines of diff for 2 new columns); edit `schema.prisma` by hand and check with `prisma validate` [BE-GG-03, 27/11/2026].
- After replacing an inline script section in the staff HTML preview, parse the complete script before browser checks. The normal Vite build covers its configured entries and can miss a damaged function boundary in this standalone page (UI-13, 28/11/2026).
- `audit_logs.id` is a BigInt on the real DB, so `JSON.stringify(auditRow)` throws in e2e (the fake uses numbers and hides it); stringify only `before`/`after`/`ip` [BE-GG-16, 28/11/2026].
- React Compiler lint (`react-hooks/purity`) refuses `Date.now()` in a submit handler given to `handleSubmit`, and warns on `watch()` in JSX; take the time in the next step's lazy `useState(() => Date.now())` and read form values with `getValues` in an onClick [FE-GG-12, 28/11/2026].
- `PlaceholderPage` must stay a hook-free wrapper that returns `<PublicHomePage />` (a Q4-A test calls it as a plain function); put anything for "/" inside `PublicHomePage` [FE-GG-13, 28/11/2026].
- Mount a workspace search dialog's inputs and results only while open. The hidden search field appeared alongside the seven profile/password fields in the account DOM check [UI-13, UI-08, 28/11/2026].
- Test the staff room grid with two buildings that both have room 101 on floor 1. Grouping directly by floor merged different buildings and single-building fixtures missed it [UI-13, ROOM-01, 28/11/2026].
- When polling for a dialog to disappear, assert a boolean presence check. Comparing a mounted fake DOM node to undefined made the polling assertion format a large cyclic React tree before the next render [UI-13, 28/11/2026].
- Scope shared button padding away from the floating chat: horizontal padding squeezed its fixed-width SVG and folder icons [KIT-16, CHAT-09/11, 29/11/2026].

- When a widget moves above the route layouts, mount that route boundary in its integration tests and dispatch dialog events through the portal host.
- In Git Bash, a bare `cat > file` with no heredoc waits on stdin and hangs the command until the timeout [tooling, 30/11/2026].
- Capture the lightbox trigger element when opening so focus restoration uses the same element when the dialog closes (UI-23).
- On Windows, run the frontend build separately from the full suite and limit Node test concurrency when worker creation exhausts memory (KIT-05).
- Wait for the routed contact link to mount before capturing its footer in the async public layout test (AUTH-10).
- Footer tests should check the number of responsive columns and visible localized labels instead of fixed column ratios or retired descriptions (UI-11).
- Set the starting locale explicitly when testing a language toggle: clearing browser storage still leaves the in-memory locale from the preceding test (LOC-03).
- Patch individual translation entries on Windows. Passing an entire locale dictionary as a command argument can exceed the process command-line limit (LOC-01).
- Use an explicit `{ capture: true }` options object when adding and removing capture listeners. Node’s EventTarget kept the listener after removal with the boolean shorthand in the UI-08 input-mode test.
- For computed focus indicators, check both outline style and width. Chrome can return a nonzero computed width for a button whose outline style is `none` (UI-08).
- Check the staff search dialog alongside the sidebar when changing header colors. The dialog inherits its text and backdrop tokens from the workspace header even when it opens in the browser's top layer (UI-13, KIT-09).
- Re-query controls while waiting for sign-in in React DOM tests. The auth provider remounts its children when the session scope changes, so a button captured before sign-in can remain detached (AUTH-15, LOC-01).
- Measure a new item on the compact header row at 360 px both with mobile overlay scrollbars and with a classic 15 px scrollbar. The account button fitted the emulated phone only after a 1 px fix and still wrapped in a narrow desktop window (KIT-17, 01/12/2026).
- Check the tenant menu in English just above its compact breakpoint. Its longer labels can overlap the logo at desktop spacing (KIT-16, LOC-01).
- Match the full room detail path in browser fixtures. A prefix match also intercepts the room's secondary requests and can leave them pending during a layout check (UI-21).
- Give the general sign-in link in a portal error its own 44 px hit area. An inline link can wrap across two lines and leave its bounding-box center outside the clickable text (FE-LP-04).
- `nest-cli.json` has `deleteOutDir: true`: running `npm run build` or a second `nest start --watch` in `Source/backend` wipes `dist` under the owner's own `start:dev`, which then dies with `Cannot find module dist/main` and the FE proxy gets ECONNREFUSED. Check port 3000 first and reuse the owner's backend; to type-check use `npx tsc --noEmit -p tsconfig.build.json` (no `dist` change) instead of `npm run build` [ACC-11 browser check, 30/11/2026; repeated at CON-23 CP-2].
- Check that the public footer's rightmost links remain clickable beside the floating chat and back-to-top buttons at desktop widths (UI-11, KIT-05).
- When changing public page margins, measure the logo, first content block and right edge on authenticated guest and tenant routes too. They use separate layout roots (UI-07, UI-13, KIT-16).
- `listPath` always adds `page=1&limit=20`; for a GET that is not a paged list (its DTO has no page/limit, and `forbidNonWhitelisted` is on) build the URL with `URLSearchParams` like `getContractDates`, and assert the exact query in the FE test. Mocked FE and BE tests each passed while the real call would answer 400 [CON-23 review, 01/12/2026].
- When a write rejects a room because its availability or approved price changed, refresh both the staff room picker and the selected room details (CON-02).
- When patching Unicode JSX on Windows, anchor edits to stable identifiers and read the exact source before matching localized text or arrow glyphs (UI-21 room popup, 01/12/2026).
- In repeatable inventory scripts, resume missing gallery positions after partial uploads and apply pending/future proposal superseding to rate plans as well as room prices (UI-21, PRC-04/08, 01/12/2026).
- Scope shared visual updates to explicit layout markers and verify entry source files against HEAD when the owner excludes entry from a site-wide redesign (UI-21, 01/12/2026).
- Reuse the existing typed illustration translation key when adding public photo cards, and verify the key before starting the build (UI-21 services, 01/12/2026).
- Do not emit `\n` or `\u00a0` through a heredoc into a JS template literal (it becomes a real newline/char); use the Edit tool. The FE test DOM has no `classList`/`className`, read `node.attributes.class` (CON-22, 01/12/2026).
- When loopback sockets are denied, exercise Nest/Express through an in-process HTTP transport; mark IncomingMessage.complete before ending its stream so body-bearing requests are not treated as aborted (SVC-01/05).
- `python` is not on PATH here; script with node. In `String.replace(a, b)` a string `b` turns `$$` into `$` (breaks SQL `DO $$`); pass a function or use split/join (CHAT-50, 02/12/2026).
- Match the database character count on manager messages. HTML `maxlength` counts UTF-16 units and can truncate valid emoji before submission (CHAT-52, 02/12/2026).
- Select `input.type` in the chat photo DOM fixture. The fake input stores the type as a property and may omit the attribute (CHAT-55, 02/12/2026).
- Load staff chat permissions, building options and retention dates independently of the filtered inbox page. Opening a thread can remove its row from the unread filter (CHAT-53/56/57/61, 02/12/2026).
- Use the fake DOM `check` helper for a controlled checkbox. Assigning `checked` before dispatch changes React's tracked value and bypasses the `onChange` under test (CHAT-61, 02/12/2026).
- When a socket starts in the staff layout, include browser timers in the login-flow fake window as well as the shared test DOM (CHAT-54, 02/12/2026).
- Record whether a chat upload signature has ever been returned before relying on Cloudinary inventory for retention. An unconditional tag listing kept text-only chats forever on a deployment without image credentials [BE-CHAT-59, 03/12/2026].
- On Node 24 pass test concurrency to the test runner directly. NODE_OPTIONS rejected --test-concurrency before loading a single test [QA-CHAT-50, 03/12/2026].
- When matching the expanded assistant avatar to the chatbox, reuse the launcher artwork. The site favicon is a separate asset [CHAT-09].
- Validate Render builds with the default regenerated Prisma client and the actual Nest build. An isolated type check missed nullability errors [CHAT-50, 03/12/2026].
- In a react-hook-form submit callback, use location.assign for an email handoff; assigning window.location.href inside that callback was rejected by React Compiler's immutability lint rule (UI-25).
- Query an ElevatedCard by its semantic content or class in DOM tests instead of assuming it renders an article tag (UI-25).

- When unifying typography with /timphong, audit fixed page/component sizes and the final production CSS order. Portal-only root rules left public copy at 12-14 px [KIT-16, UI-21, 03/12/2026].
- `toHaveBeenCalledWith(objectContaining(...))` fails on the mailer mock because `sendWithRetry` passes a second options argument. Assert on `mock.calls[0][0]` instead (CHAT-57, 03/12/2026).
- Use the in-process Nest transport for the contract HTTP suites when the sandbox blocks localhost sockets (CON-13..16, 03/12/2026).
- Tie self-service vehicle types to their priced catalog entries in the API and serialize invoice calculation with registration writes (CON-15, D-07, BIL-07, 03/12/2026).
- Before exposing add-member controls, check whether a HOLD contract already has its signer. Renewals receive the roster at the switch (CON-13/19, 03/12/2026).
- Give contract detail tests a parameterized router pattern and run TypeScript after changing form fields. The DOM runner can mount a route without its id or transpile an invalid field name (CON-15, 03/12/2026).
- For a Windows baseline run, extract the commit under a writable path without `#` and copy installed dependencies. The sandbox denied a junction, and Vite could not resolve test files under the default sandbox temp path [ACC-12, 04/12/2026].
- The fake DOM does not mirror the `name` attribute onto a select element, so react-hook-form ignores its change event. Set `select.name` from the attribute in the test helper before dispatching (ACC-15, 04/12/2026).
- Add an import only after a line that ends an import statement. A regex placed the new import inside a multi-line import in `auth.dto.ts` and broke compilation (ACC-15, 04/12/2026).
- Check all emitted CSS assets and keep each matching rule when checking responsive styles. The navigation stylesheet is split from the main bundle, and desktop and default rules can share a selector (UI-21, KIT-16, 04/12/2026).
- Language checks should open the public display preferences and provide a query client for the tenant notification bell. Older header fixtures expected a public single-click toggle and rendered the tenant layout without its provider (KIT-16, LOC-03, 04/12/2026).
- Clear the query client after a standalone render and measure temporary browser fixtures in the same command. The query cache can hold the process open and the sandbox may discard its temp directory between commands (KIT-16, 04/12/2026).
- When checking model-room navigation, assert the booking link inside the opened preview dialog. The model panel exposes a button (UI-21/23, 04/12/2026).
- In rate editor tests, wait for the fetched plan and its registered inputs after opening the native dialog. In browser checks, measure the open dialog because the staff shell also mounts closed dialogs (UI-13, 06/12/2026).
- Verify the staff shell's rendered language and a translated control after mount. The Vietnamese chat widget can set the document language while the staff page is in English (LOC-01, UI-13, 06/12/2026).
- In staff inbox tests, match the conversation ID when checking its contract. Filtering by building can still return several conversations in last-exchange order (CHAT-61, 06/12/2026).
- Order database fingerprints by each table's actual primary key. For `contract_services`, use `(contract_id, service_id)` (OPS-CUTOVER, 07/12/2026).
- A viewing's `called_at` and `called_by_id` record a follow-up to cancellation after a deposit. Leave both empty for ordinary appointment confirmations (OPS-PRESENTATION, VIEW-06, 07/12/2026).
- Compare the same Vietnamese text in both rendered pages with web fonts unavailable. Shared primary font names can hide different fallbacks, and the chat composer has its own control styles (KIT-16, CHAT-61, 07/12/2026).
- Reset the local filter form when clearing a search. A user can edit a keyword or sort order while the URL is already empty, so navigating to the same URL alone leaves those drafts on screen (UI-22, 07/12/2026).
- Check the photos on the district shortcuts as well as the room cards. The Hoàng Mai exterior was bundled, but its missing district mapping left the shortcut blank (UI-22, KIT-12, 07/12/2026).
- Check shared card styles from their actual route roots. The building page nested the catalog class inside a section, so its room cards lost the catalog grid, photo controls and button styles (UI-25, 07/12/2026).
- Scope presentation exports by both the contract IDs and tenant IDs in the import manifest. Eleven of the 43 tenants who moved in have a null email and are omitted by a suffix-only filter (OPS-PRESENTATION, CON-22, 07/12/2026).
- For a private contract scan uploaded through Cloudinary Media Library, open the target contract folder first. Check both its public ID path and authenticated delivery on the asset summary before attaching its immutable ID (CON-16, FILE-02, 07/12/2026).
- For image optimization, use the bundled workspace `sharp` when it is not a frontend dependency; do not assume the app can import it (UI-21, 07/12/2026).
- When reducing the type scale, measure the rendered section padding, photo height and card height on desktop and mobile together. A fixed minimum can leave a short heading surrounded by empty space (KIT-16, UI-21, 07/12/2026).
- When comparing room-list test results, run the pagination suite once without concurrent builds. Its 30 ms render wait can expire under load (UI-03, 08/12/2026).
- Home page DOM tests must resolve Vite URL imports and eager image globs used by the building viewer.
- Check observer support before querying the browser header in scroll effects so the catalog also renders in the lightweight DOM (UI-22).
- Apply SCOPE-02's active-building condition when locking manager assignments for a scoped account change (ACC-17).
- Capture the original account with the form draft so a background refetch cannot change the expected email of an open verification edit (ACC-17).
- Check both the initial Details button and any nested Edit button when matching the room drawer interaction (UI-13, ACC-02).
- Wait for the remounted catalog header after applying a geographic filter before typing the next keyword in a router test (UI-21, 08/12/2026).
- Against the remote dev DB a socket push lands ~2 s after the REST call returns; wait ≥ 10 s for socket events in a live walk, or it reports false failures (TEAM-04, 08/12/2026).
- Validate model replies against the destination column before storing them; a token budget does not enforce the team message's 2000-character/NUL boundary (TEAM-08, 08/12/2026).
- Prisma write doubles must return Promises, including rejected writes, when the caller chains `.catch()`; a synchronous vi.fn breaks the production contract (TEAM-08, 08/12/2026).
- When an ignored-message fixture is itself a BOT row, compare bot reply counts before and after processing instead of expecting an absolute zero (TEAM-08, 08/12/2026).
- Undo notices need both reporter and assignee ids: the Boss can complete someone else's task, so the assignee's name does not identify who reported it (TEAM-10, 08/12/2026).
- Confirmation notices use the applied title or the locked task's current title; a proposal snapshot can be stale when an unrelated field is confirmed later (TEAM-10/13, 08/12/2026).
- For offline Prisma diffs, use a verified project-cache schema snapshot and stop on PowerShell write errors; app-container temp paths may be unavailable to the CLI (TEAM-19, 08/12/2026).
- Recheck GROUP membership inside bot tools as well as the assistant: a tool can post its own card or completion notice before the model returns (TEAM-19, 08/12/2026).
- Authorize before committing a task change; a later GROUP removal must not turn a committed completion into an out-of-scope result or suppress its done notice (TEAM-09/19, 08/12/2026).
- Build fixed date/time output from Hanoi-offset UTC fields; vi-VN locale separators vary across Node/ICU versions and do not guarantee dd/MM (A-53, 08/12/2026).
- Run backend tests from Source/backend or via npm --prefix Source/backend run test; plain Vitest at the repo root misses globals/provider env overrides and can fail before collecting tests (TEAM-16, 09/12/2026).
- Recheck history after a socket push overlaps its first fetch. Keep drafts on a temporary network error and discard access-denied data before the next retry (TEAM-04/19, 09/12/2026).
- In router tests, find the form inside the routed page and check its absence as a boolean. The header has its own search form, and printing a full React DOM node on assertion failure can exhaust the worker (CP-6, 09/12/2026).
- Verify deployed SPA routes by opening them in a browser. A rewrite can return HTTP 200 for a path that the deployed router displays as “Không tìm thấy trang” (FE-TEAM-07/08, 09/12/2026).

- Use a button selector for filter chips in frontend DOM tests. The byName helper only matches input, select and textarea [CHAT-61, 09/12/2026].
- When matching a staff page to the inbox, compare computed heading line height in the built app. Shared typography selectors can override a feature rule even when both use the same font size [FE-TEAM-09, KIT-16, 09/12/2026].
- Define shared color values in the kit palette. KIT-01 checks layout stylesheets for literal colors [FE-TEAM-09, 09/12/2026].
- For a screenshot color correction, match the circled bubble and date marker directly. The staff inbox uses distinct colors for its own outgoing messages and for the messages circled here [FE-TEAM-09].
- For a mobile mention picker, focus the composer, tap a suggestion and scroll the list in touch emulation. Check which account is sent and where the keyboard focus ends up [TEAM-21, 09/12/2026].
- Load reflect-metadata before importing decorated request DTOs in standalone Vitest files (INQ-01).
- Update the viewing HTTP dashboard fixture as well as notification fixtures when adding a dashboard table (INQ-02, VIEW-06).
- Count all explicitly labelled inquiry references, including bare numbers, before resolving a handoff command to one customer (INQ-04).
- Apply the context limit after finding the sender's bot commands so ordinary group messages cannot hide recent exchanges (TEAM-08/20).
- After a 404 link navigates to the lazy-loaded home page, wait for the hero before asserting its text; the URL settles before the page renders (UI-20).
- Scope public dialog colors to the receipt design: public pages override the default kit ink and paper colors. Check short viewports as well as phone width (INQ-01).
- Check that the roster heading disappears when a direct chat opens. The staff shell keeps its search dialog mounted (TEAM-23).
- Keep a private thread's participants and kind immutable. A row can still satisfy a shape CHECK after being reassigned, exposing its existing history to another account (TEAM-23).
- After switching chat tabs, wait for the composer in the target thread before interacting with its file picker. The previous tab's picker can still be mounted during the transition (TEAM-18/23).

- CON-03: Submit the rent displayed at confirmation even when it equals the loaded listing price, so a concurrent listing update cannot replace the agreed amount.

- TEAM-15: Rio private chat shares staff read tools but has its own system prompt; verify both the tool registration and the private instructions.
- TEAM-18: handle clipboard events with no file list, including ordinary text pasted over a selected mention.
- For asynchronous form-mode changes, poll the mode state before calling test helpers that assert the new input already exists (AUTH-07, 10/12/2026).
- Run the Nest authentication suites separately from production builds when comparing results; startup hooks may time out under concurrent load (AUTH-07, 10/12/2026).
- KIT-15: when lifting the building selector provider above the staff rail, update the standalone layout fixtures as well as the mounted layout tests.
- CON-24: contract detail now reads rent-change audits; HTTP fixtures that exercise detail must provide the audit query even when their focus is signing or occupant privacy.
- BLD-11: check the existing staff translation dictionary before adding keys, and keep non-component helpers outside component modules enforced by the Fast Refresh lint rule.
- PUB-08: update every public-directory API fixture, including login-flow fixtures, and wait for asynchronous building addresses before asserting the footer.
- BLD-12: a Leaflet map can initialize while all map tiles fail; surface the failure and prevent confirming an unseen position.
- BLD-12: track the loaded tile under the marker and ignore stale tile/search responses after retry or closing the picker.
- BLD-12: when replacing a Leaflet map after a tile failure, disable zoom animation so its delayed completion cannot run after the map is removed.
- BLD-12: wait for React effect cleanup before asserting that a closed map has been disposed.
- Frontend TypeScript uses `erasableSyntaxOnly`; declare class fields explicitly instead of constructor parameter properties.
- PUB-08: public inventory HTTP fixtures must include contract status and contract counts, even when a test focuses on the building, so status derivation exercises a realistic room projection.
FE-CHAT-03: run frontend file-edit scripts from their intended working directory to avoid an unnecessary retry.
- When a quota key is hashed, tests must derive its exact key with the production key function and check both blocked and allowed booking totals.
- When adding global jobs, public response fields or audit actions, update exact-contract tests and make shared settings mocks return null for unrecognized keys.
- UI-13: check whether building panels are reused by the creation wizard before applying detail-page layouts; opt in to page-specific styling.
- UI-21: router state can change before React renders the new route; wait for the rendered location before interacting with its header.
- For wizard browser checks, supply the staff header thread/task collections and poll for a boolean DOM match before reading computed colors (BLD-11).
- CHAT-09: wait for the visible composer after guest authentication settles before measuring chat controls. The chat host can remount during startup.
- TEAM-19: HTTP tests of group replies must expect a concealed 404 after removal. Seed bot notices as text and photo-only sources as staff messages to satisfy the team message shape constraint.
- TEAM-23: when testing reply after a tab switch, wait for a message unique to the destination before selecting the reply action shared by both tabs.
- CHAT-09: when shrinking the expanded assistant back to /phong in a browser check, mock /public/filters with its amenities and roomTypes collections so the catalog can render.
- CHAT-52: if Windows locks the existing Prisma query engine during client generation, point PRISMA_QUERY_ENGINE_LIBRARY at a differently named copy of the matching packaged engine for that command.
- UI-21: check decorative hover images on a touch viewport against the shared .rooms-theme img display rule; the hidden selector needs sufficient specificity.
- UI-21: When PublicLayout imports a helper, register it in the explicit layout test loader; carousel tests should count the active cards separately from the inert outgoing page.
- FE-CHAT-UX-02: ask which Stitch screens are the target before redesigning; a layout the brief describes (vertical list) can differ from the owner's own design (chips), and a run-grouped chat hides repeated names, so tests that count bylines must count runs.
- CHAT-18: the SDK tool runner uses a message thread by default, so only the first request carries system and tools; assert those on call 1 only. Its option type also omits middleware although it forwards it [BE-CHAT-66, 22/12/2026].
- Use Node for scripted edits on this machine; `python` is only the Microsoft Store stub, so the edit silently did nothing and the tests passed on old code [VIEW-02a, 24/12/2026].
