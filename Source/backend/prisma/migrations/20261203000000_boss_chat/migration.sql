-- CHAT-50: building conversations keep their existing recipient and history.
BEGIN;
ALTER TABLE "chat_conversations" ALTER COLUMN "building_id" DROP NOT NULL;
ALTER TABLE "chat_conversations" ADD COLUMN "archived_at" TIMESTAMPTZ;
DROP INDEX "chat_conversations_tenant_id_building_id_key";
CREATE UNIQUE INDEX "chat_conversations_tenant_id_building_id_key"
  ON "chat_conversations" ("tenant_id", "building_id") WHERE "archived_at" IS NULL;
CREATE UNIQUE INDEX "chat_conversations_one_boss_thread"
  ON "chat_conversations" ("tenant_id") WHERE "building_id" IS NULL;
COMMIT;
