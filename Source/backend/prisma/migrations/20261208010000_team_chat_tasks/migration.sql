-- TEAM-01..18 (D-55): team group, bot threads, tasks. New tables only; existing data is untouched.
BEGIN;
-- CreateEnum
CREATE TYPE "TeamThreadKind" AS ENUM ('GROUP', 'BOT_DM');

-- CreateEnum
CREATE TYPE "TeamMessageKind" AS ENUM ('TEXT', 'BOT', 'TASK_PROPOSAL');

-- CreateEnum
CREATE TYPE "TeamProposalState" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "TaskRepeat" AS ENUM ('NONE', 'DAILY');

-- CreateTable
CREATE TABLE "team_threads" (
    "id" SERIAL NOT NULL,
    "kind" "TeamThreadKind" NOT NULL,
    "user_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "team_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_messages" (
    "id" SERIAL NOT NULL,
    "thread_id" INTEGER NOT NULL,
    "kind" "TeamMessageKind" NOT NULL,
    "sender_id" INTEGER,
    "body" VARCHAR(2000),
    "image_asset_id" VARCHAR(64),
    "image_deleted_at" TIMESTAMPTZ,
    "payload" JSONB,
    "proposal_state" "TeamProposalState",
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_read_marks" (
    "thread_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "last_read_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "team_read_marks_pkey" PRIMARY KEY ("thread_id","user_id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "assignee_id" INTEGER NOT NULL,
    "building_id" INTEGER,
    "created_by_id" INTEGER NOT NULL,
    "repeat" "TaskRepeat" NOT NULL,
    "due_date" DATE,
    "done_at" TIMESTAMPTZ,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "source_message_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_completions" (
    "task_id" INTEGER NOT NULL,
    "on_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_completions_pkey" PRIMARY KEY ("task_id","on_date")
);

-- CreateIndex
CREATE INDEX "team_threads_user_id_idx" ON "team_threads"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_messages_image_asset_id_key" ON "team_messages"("image_asset_id");

-- CreateIndex
CREATE INDEX "team_messages_thread_id_id_idx" ON "team_messages"("thread_id", "id");

-- CreateIndex
CREATE INDEX "team_messages_created_at_idx" ON "team_messages"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_source_message_id_key" ON "tasks"("source_message_id");

-- CreateIndex
CREATE INDEX "tasks_assignee_id_is_active_due_date_idx" ON "tasks"("assignee_id", "is_active", "due_date");

-- CreateIndex
CREATE INDEX "tasks_building_id_idx" ON "tasks"("building_id");

-- AddForeignKey
ALTER TABLE "team_threads" ADD CONSTRAINT "team_threads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_messages" ADD CONSTRAINT "team_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "team_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_messages" ADD CONSTRAINT "team_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_read_marks" ADD CONSTRAINT "team_read_marks_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "team_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_read_marks" ADD CONSTRAINT "team_read_marks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_source_message_id_fkey" FOREIGN KEY ("source_message_id") REFERENCES "team_messages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_completions" ADD CONSTRAINT "task_completions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Same CHECKs and partial indexes as constraints.sql (DB-07).

-- TEAM-02 (D-55): one GROUP for the chain; one BOT_DM per manager; a BOT_DM always names its user.
CREATE UNIQUE INDEX IF NOT EXISTS "team_threads_one_group" ON "team_threads" ("kind") WHERE "kind" = 'GROUP';
CREATE UNIQUE INDEX IF NOT EXISTS "team_threads_one_bot_dm" ON "team_threads" ("user_id") WHERE "kind" = 'BOT_DM';
ALTER TABLE team_threads ADD CONSTRAINT team_threads_shape CHECK (
  (kind = 'GROUP' AND user_id IS NULL) OR (kind = 'BOT_DM' AND user_id IS NOT NULL));
-- TEAM-02/18: a TEXT message has a sender and a body or image; BOT and TASK_PROPOSAL have no sender and no image;
-- only a TASK_PROPOSAL has a state, and it always has a payload.
ALTER TABLE team_messages
  ADD CONSTRAINT team_messages_body_not_blank CHECK (body IS NULL OR length(btrim(body)) > 0),
  ADD CONSTRAINT team_messages_image_deleted CHECK (image_deleted_at IS NULL OR image_asset_id IS NOT NULL),
  ADD CONSTRAINT team_messages_kind_shape CHECK (
    (kind = 'TEXT' AND sender_id IS NOT NULL AND proposal_state IS NULL
       AND (body IS NOT NULL OR image_asset_id IS NOT NULL))
    OR (kind = 'BOT' AND sender_id IS NULL AND image_asset_id IS NULL
       AND proposal_state IS NULL AND body IS NOT NULL)
    OR (kind = 'TASK_PROPOSAL' AND sender_id IS NULL AND image_asset_id IS NULL
       AND proposal_state IS NOT NULL AND payload IS NOT NULL)
  );
-- TEAM-12: a title is not blank; a DAILY task is ticked per day in task_completions, never by done_at.
ALTER TABLE tasks
  ADD CONSTRAINT tasks_title_not_blank CHECK (length(btrim(title)) > 0),
  ADD CONSTRAINT tasks_daily_not_done_once CHECK (repeat <> 'DAILY' OR done_at IS NULL);
-- TEAM-01: the single group of the chain exists from the start.
INSERT INTO "team_threads" ("kind", "updated_at") VALUES ('GROUP', CURRENT_TIMESTAMP);
COMMIT;
