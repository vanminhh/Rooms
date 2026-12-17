# Manager assignments

## CP-1 · D-18 / BLD-03 / ACC-13 · 16/12/2026

- Owner decision: unlimited buildings per manager, zero or one manager per building. Assignment remains Boss-only. Existing staff scope, audit, lock and role checks remain in force.
- Replaced the PostgreSQL trigger function without rewriting existing assignments. Removed the API count and obsolete error. The account assignment picker now reads every page.
- Embedded DB checker 252/252. Replayed the prior migrations in PGlite, verified the old rejection, applied 20261216000000_unlimited_manager_buildings and verified unchanged assignments, third assignment, transfer, role rejection and unassignment.
- Backend lint 0 errors, 4 warnings. Frontend lint passed. Initial full runs had 7 backend files failing (including a shared fixture corrected after launch) and 1 frontend test failure in cp7-rooms. Targeted reruns passed 262/262 backend and 96/96 frontend.
- Review initially blocked by a missing location in the building E2E fixture. Added valid coordinates and the current ward, and isolated the seed test. No live E2E run or live DB changes.
- Deployment order: apply the migration before deploying the updated backend. Owner verification and commit pending.
