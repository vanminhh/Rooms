# Trọ Thông Minh

Management system for a chain of mini apartment buildings for rent in Hà Nội: one Boss, managers (any number of buildings each), tenants, guests. Postpaid monthly rent via VietQR, confirmed by a bank webhook.

## Change workflow (highest priority)

Since 11/11/2026 there are no draft folders. Edit the main files directly; git is the safety net. The owner verifies and commits.

1. Before a task, run `git status`. If there are uncommitted changes that do not belong to this task, tell the owner and wait, so "back to the last commit" stays a clean rollback.
2. Before coding, read the spec and collect every open question (`[OPEN]`, spec silent, business choice). Ask them all in one batch, with concrete options. After that, do not stop for things the spec answers.
3. Edit the main files and run the lint and tests of the app you touched.
4. Stop at each checkpoint and report: files changed, check results (real output), how to verify by hand, `[ASSUMPTION]`s used, and a suggested commit message with task and spec IDs. Checkpoints are the end of each task (or of the task group the owner named) and every step in rule 7.
5. The owner verifies, commits and says so; then continue. **Never run `git commit` yourself.** Push only when the owner approves that push in chat.
6. If the owner finds an error: fix it, or, only when the owner says so, go back to the last commit. Going back discards work, so never do it on your own.
7. Ask first, every time, because git cannot undo these: a schema change or a migration applied to a database; deleting files; installing a new dependency. `.env*` is filled by the owner only.

The old staging areas `Artifacts/`, `Source/frontend/artifact_FE/` and `Source/backend/artifact_BE/` were moved out of the repo on 26/11/2026 to `D:/Rooms-archive/` (same layout), so agents and tools no longer read stale drafts as live code. A path to them in older docs resolves there, or in git: `git show f064156:<path>`. Do not recreate them or add drafts.

Lessons: read `docs/LESSONS.md` (mistakes already made here, one line each) before the first task. At a checkpoint, add one line for any mistake that cost a retry. Phase progress is kept per checkpoint in the phase folder's `PROGRESS.md` (e.g. `docs/phase-extra-home101/PROGRESS.md`); update it before each checkpoint report.

## Source of truth

- `docs/spec/` is the specification. Start at `docs/spec/README.md`, always read `00-overview.md`, then only the module files your task needs.
- `Source/backend/prisma/schema.prisma` + `constraints.sql` are the verified schema.
- If code and spec disagree, follow the spec and say so. If the spec is silent or marked `[OPEN]`, ask the owner; do not invent business rules. Things marked `[ASSUMPTION]` may be implemented but must be listed in your summary.
- The claude.ai artifact pages linked in older notes are presentations only; ignore them when they differ from `docs/spec/`.

## Repo map

```
assets/            raw source assets (logos, fonts, mockup PDFs, design images) – not served
docs/spec/         specification (English, Vietnamese domain terms and UI text)
Source/backend/    NestJS 12 + Prisma 6 API – see Source/backend/CLAUDE.md
  prisma/                                    schema.prisma, constraints.sql, check-constraints.mjs, migrations, seed
  src/modules/<module>/feature_<name>.md     backend task list of a feature
Source/frontend/   React 19 + Vite SPA – see Source/frontend/CLAUDE.md
  src/features/<module>/feature_<name>.md    frontend task list of a feature
  src/components/                            official UI kit (An Lâm style) – rules in docs/spec/31-ui-kit.md
```

## How to work on a module

Each feature has a task file `feature_<name>.md` in its backend module folder and its frontend feature folder (e.g. `auth/feature_login.md`). Existing: **auth / login**. The owner creates the other feature files.

1. Open the feature file you were asked to work on. Read every file in its "Before you start" list first (this file, the app `CLAUDE.md`, the listed spec files).
2. Work task by task in order. Status marks: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` error/blocked.
3. Set `[~]` when you start a task. Build it on the main files as in "Change workflow", and set `[x]` only after its "Done when" is verified (command output or manual check).
4. If a task fails or the spec does not answer something: set `[!]`, write the reason on the next line and in the file's "Issues log", add the question under "Questions for the owner", and ask the owner. Do not guess.
5. Keep task IDs stable (e.g. `BE-LOGIN-11`); use them with spec IDs in commit messages.

## Agents (by task size)

- **Default** (one task or a few tasks in one module): the main session writes the code and its tests. No subagents.
- **New module, or a change across backend and frontend**: run **planner** (Opus 5, effort medium) first. It writes only `PLAN.md`, at the path you give it (`docs/phase-<n>-<name>/plans/<task-ids>/PLAN.md`): architecture, open questions, checkpoints. Ask the owner its open questions in one batch, then build the checkpoints yourself.
- **Before the stop of a large or risky task** (new module, money, authorization, schema): run **reviewer** (Sonnet 5, effort medium) once on the uncommitted changes and put its full report in the checkpoint report. `DUYỆT` / `CHẶN` is its recommendation; the owner decides. Fix its blocking findings before you stop, or list the ones you did not fix and why.

Tests: expected values come from the spec, never from the code under test; no `.skip` / `.only`; do not mock the unit under test.

The agents live in `.claude/agents/`. `.claude/hooks/agent-guard.mjs` (run from `.claude/settings.json`) keeps the planner to `PLAN.md` and the reviewer read-only. Models are pinned by full ID and effort is set in each agent's frontmatter; change both there and here together.

One git repo at the root. The frontend UI is built only from the kit in `Source/frontend/src/components/` (official design, preview at `/components.html`); do not add another component folder or design system.

## Status

Phase 5 closed by the owner on 26/11/2026. The accepted exception covers 141 legacy dev test rows. See `docs/phase-5-operations/p5-9-qa-checklist.md`.

Phase 1 · Foundation, Phase 2 · Rooms and **Phase Extra · Home101 are complete**. The owner accepted EX-6/7/8/9 and the phone-whitespace, booking-success and overlap-warning fixes on 16/11/2026. Acceptance record: `docs/phase-extra-home101/ex-9-qa-checklist.md`; history: `docs/phase-extra-home101/PROGRESS.md`. Latest recorded frontend: 864/864, lint/build pass; backend after option B: 169/169 offline, lint/build pass. The host baseline before B is 1806/1806 and e2e 54/54; do not relabel it as a new post-B run. Latest recorded DB checker: 82/82 (15/11/2026). **Phase 3 · Contracts is complete** (owner accepted the manual walk on 22/11/2026): decisions D-35..D-42 and parts in `docs/phase-3-contracts/README.md`, record in `docs/phase-3-contracts/p3-8-qa-checklist.md`, history in `docs/phase-3-contracts/PROGRESS.md`. Counts on commit `a30a53d` (22/11/2026): backend 2671/2671, lint/build pass, e2e one file at a time 67/68 (the one red case timed out while the dev DB was unreachable; its file passed 6/6 alone), DB checker 107/107; frontend 997/997, lint/build pass. Also done since Phase Extra: login by entry (D-43, AUTH-16; `docs/change-login-portal/`). **Phase 6 · Chatbot** (D-49, CHAT-01..07, `docs/spec/21-chatbot.md`) is built and committed (`d367cab`, 26/11/2026): backend 2967/2967, frontend 1064/1064, lint/build pass. Manual walk with a real key passed on 27/11/2026 (BE-CHAT-09, FE-CHAT-06). A-29 limits confirmed by the owner 27/11/2026; history in `docs/phase-6-chatbot/PROGRESS.md`.

## Rules that apply everywhere

- Money is integer đồng. No floats. Dates: `date` for business dates, timezone `Asia/Ho_Chi_Minh`.
- UI text is Vietnamese; public, auth, guest and tenant pages also have English, the staff app does not (LOC-01). Code, identifiers, commits and comments are English.
- Authorization and money math live only in the BE. The DB constraints are a safety net, not a replacement for BE validation.
- Never hard-delete rows with history; use `is_active`. Owner-approved exceptions only: change-history deletion (ACC-10) and manager-chat purge after the 90-day retention period or a tenant's building transfer (CHAT-56).
- Never commit secrets. `.env*` is ignored (except `.env.example`). Secrets: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CCCD_KEY`, `BANK_WEBHOOK_SECRET`, `CLOUDINARY_URL`, `MAIL_*`.
- Reference requirement IDs (e.g. `BIL-09`) in test names and commit messages.

## Commands

```bash
# backend (Source/backend)
npm run start:dev      # API with watch
npm run test           # vitest unit tests
npm run test:e2e
npm run lint           # oxlint

# frontend (Source/frontend)
npm run dev
npm run build          # tsc -b && vite build
npm run lint
npm run test:components   # UI kit tests, must stay green

# database rule check (Source/backend) – see docs/spec/02-database.md
node prisma/check-constraints.mjs . prisma   # latest recorded: 82/82 on 15/11/2026; use the actual count of each run
```

## Definition of done

- The behavior matches the spec IDs you implemented; each business rule has a test named with its ID.
- Lint and tests pass for the app you touched; DB check still passes every scenario if the schema changed.
- New `[ASSUMPTION]`s or spec gaps are reported in your final message, not silently decided.

## Working with the owner

The owner (Vietnamese speaker) wants to be asked, not surprised: when a business decision is unclear, ask with concrete options instead of choosing. Reply to the owner in Vietnamese.
