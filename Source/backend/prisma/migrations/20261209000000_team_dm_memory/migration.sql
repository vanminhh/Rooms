-- TEAM-20: existing threads start with empty memory. Each BOT_DM already has a unique owner.
ALTER TABLE "team_threads"
  ADD COLUMN "bot_memory" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "next_memory_id" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "memory_after_id" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "team_threads_private_memory" CHECK (
    jsonb_typeof(bot_memory) = 'object' AND next_memory_id >= 1 AND memory_after_id >= 0 AND
    (kind = 'BOT_DM' OR (bot_memory = '{}'::jsonb AND next_memory_id = 1 AND memory_after_id = 0))
  );
