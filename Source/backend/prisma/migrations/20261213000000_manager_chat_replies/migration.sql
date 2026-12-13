-- CHAT-52/56: keep only a same-conversation reference; old messages have no reply target.
BEGIN;

ALTER TABLE "chat_messages" ADD COLUMN "reply_to_message_id" INTEGER;
CREATE UNIQUE INDEX "chat_messages_conversation_id_id_key" ON "chat_messages" ("conversation_id", "id");
DROP INDEX "chat_messages_conversation_id_id_idx";
CREATE INDEX "chat_messages_conversation_id_reply_to_message_id_idx"
  ON "chat_messages" ("conversation_id", "reply_to_message_id");

ALTER TABLE "chat_messages"
  ADD CONSTRAINT "chat_messages_reply_source_fkey"
    FOREIGN KEY ("conversation_id", "reply_to_message_id")
    REFERENCES "chat_messages" ("conversation_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION,
  ADD CONSTRAINT "chat_messages_reply_not_self" CHECK ("reply_to_message_id" <> "id");

COMMIT;
