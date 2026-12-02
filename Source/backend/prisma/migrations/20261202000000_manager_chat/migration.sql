-- CHAT-50..62 (D-53): tenant <-> building staff chat. New tables only; existing data is untouched.
BEGIN;
CREATE TYPE "ChatMessageKind" AS ENUM ('TEXT', 'SYSTEM');
ALTER TYPE "NotificationKind" ADD VALUE 'CHAT_MESSAGE';

CREATE TABLE "chat_conversations" (
  "id" SERIAL PRIMARY KEY,
  "building_id" INTEGER NOT NULL,
  "tenant_id" INTEGER NOT NULL,
  "last_exchange_at" TIMESTAMPTZ NOT NULL,
  "tenant_last_read_at" TIMESTAMPTZ,
  "staff_last_read_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "chat_conversations_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "chat_conversations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "chat_conversations_tenant_id_building_id_key" ON "chat_conversations"("tenant_id", "building_id");
CREATE INDEX "chat_conversations_building_id_last_exchange_at_idx" ON "chat_conversations"("building_id", "last_exchange_at");
CREATE INDEX "chat_conversations_last_exchange_at_idx" ON "chat_conversations"("last_exchange_at");

CREATE TABLE "chat_messages" (
  "id" SERIAL PRIMARY KEY,
  "conversation_id" INTEGER NOT NULL,
  "kind" "ChatMessageKind" NOT NULL,
  "sender_id" INTEGER,
  "body" VARCHAR(2000),
  "image_asset_id" VARCHAR(64),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chat_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "chat_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "chat_messages_image_asset_id_key" ON "chat_messages"("image_asset_id");
CREATE INDEX "chat_messages_conversation_id_id_idx" ON "chat_messages"("conversation_id", "id");

-- Same CHECKs as constraints.sql (DB-07).
ALTER TABLE "chat_messages"
  ADD CONSTRAINT "chat_messages_body_not_blank" CHECK (body IS NULL OR length(btrim(body)) > 0),
  ADD CONSTRAINT "chat_messages_kind_shape" CHECK (
    (kind = 'TEXT' AND sender_id IS NOT NULL AND (body IS NOT NULL OR image_asset_id IS NOT NULL))
    OR (kind = 'SYSTEM' AND sender_id IS NULL AND image_asset_id IS NULL AND body IS NOT NULL)
  );
COMMIT;
