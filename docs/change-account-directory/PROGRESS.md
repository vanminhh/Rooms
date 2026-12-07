# Account directory

## 08/12/2026 · ACC-17 · CP-1

Owner confirmed manual verification by Boss for tenants and managers, and by managers for tenants with an active contract in their assigned building. A replacement address defaults to unverified and the Boss may verify it during the same edit. See the [implementation plan](plans/ACC-email-verification/PLAN.md).

The account service, controller and DTO now support these changes. Manager reads and writes are scoped to active buildings and return only the email and its verification status. No database migration is required. The account edit drawer and manager-facing control belong to CP-2.

**Review — DUYỆT.** The reviewer inspected the controller, DTO, service, two test files and the specification against ACC-01/04/17 and SCOPE-02. The original manager scope check omitted the active-building flag. The fix checks it under the same transaction locks as manager assignment and the active contract. The reviewer requested the two manager routes and both Boss request fields in the API table. The table and ACC-04 now include these changes. Review covered source and specification, without a live database walk.

Checks: backend build passed, lint reported four existing warnings and zero errors. Final account-update suite passed 25/25. Five direct Nest request-validation checks passed. The full backend run during implementation reported 2,052 passing and 1,330 failing, including blocked localhost HTTP connections and a missing Windows Prisma query engine. The separate account HTTP run also hit localhost EACCES. Live DB verification remains outstanding.
