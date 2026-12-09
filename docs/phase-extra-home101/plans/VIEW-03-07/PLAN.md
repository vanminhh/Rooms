# VIEW-03 / VIEW-07 — Staff viewing order and dashboard scope

## Approved behavior

- Show all pending viewings across the Boss's buildings on the dashboard. Honor a selected building. Managers see pending viewings in their assigned buildings.
- Prioritize pending appointments by creation time and ID ascending, then handled appointments by creation time and ID descending. Apply ordering before the dashboard limit and staff list pagination.
- Keep the pending count independent of the five-row preview. Preserve date and status filters so staff can find older appointments.
- Preserve authorization, confirmation and other dashboard cards.

## Checkpoint

1. Align the viewing and notification specs with the owner's decision.
2. Update the two backend read paths and preserve their order in the staff UI, including when appointments for the same visit date are interleaved.
3. Verify mixed building assignments, stable ties, preview limit, pagination and filters. Run app checks and record results.

No outstanding business questions.
