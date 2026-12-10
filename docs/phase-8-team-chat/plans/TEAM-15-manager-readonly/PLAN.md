# TEAM-15 manager reminder inbox

The manager can read morning reminders and prior messages, mark them read and receive socket updates. Private conversation with Rio is available to Boss only. Managers can ask Rio in the group or ask the staff chatbot directly.

## Implementation checkpoint

- Update TEAM-15/18/20 and the affected guidance in TEAM-08. Resolve the requested read-only behavior before persistence, photo verification and upload signing. Recheck the current member role inside the final write transaction after confirming ownership. Preserve private-history reads, another member's 404, Boss conversation and staff-to-staff chat.
- For a manager viewing BOT_DM, replace the TeamThread composer and all send/upload affordances with a concise read-only explanation. Use the current group when available and the existing staff chatbot. Update group bot guidance to send managers to the staff chatbot for scoped data. Boss continues to use private Rio.
- Revise team-dm.http.spec.ts and team-pages.test.mjs to cover manager history, read marks, prohibited sends and uploads with no side effects, Boss writes and group availability. Check TEAM-20 command tests, assistant prompt tests and in-flight private replies. Run touched-app lint and tests.
- The owner explicitly prohibits private manager chat, so typed memory commands in that thread are also unavailable. Owner decision (10/12/2026): move explicit manager saves into the GROUP when addressed to the bot. Commit the group receipt with the note. Existing memory entries persist.
- No schema changes or dependencies. Verify manually with a manager account and Boss account and report checkpoint.
