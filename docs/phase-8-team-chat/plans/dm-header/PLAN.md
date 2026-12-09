# Private conversation header (TEAM-15/22/23)

1. Extend the existing staff DM peer summary with assigned active building display names from the database. Return a stable order from the same participant-scoped query for both opening and listing threads. No migration is necessary.
2. Below the tab strip, show the selected bot or staff peer name. Label the bot “Bot” and show one badge per assigned building for a manager. Let badges wrap on narrow screens and omit building badges for empty assignments.
3. Show the existing rename action only to the Boss inside the selected bot conversation. Update guidance that refers to the previous button location.
4. Check group, bot and staff thread switching, Boss versus manager permissions, multiple buildings and existing rename behavior. Run targeted frontend and backend tests and type checks.
