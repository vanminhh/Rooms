BEGIN;

-- CreateEnum
CREATE TYPE "PublicInquirySource" AS ENUM ('CONTACT', 'QUICK_VIEWING');

-- CreateEnum
CREATE TYPE "PublicInquiryStatus" AS ENUM ('PENDING', 'HANDLED');

-- CreateTable
CREATE TABLE "public_inquiries" (
    "id" SERIAL NOT NULL,
    "submission_key" UUID NOT NULL,
    "source" "PublicInquirySource" NOT NULL,
    "customer_name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(10) NOT NULL,
    "email" VARCHAR(255),
    "topic" VARCHAR(20),
    "message" VARCHAR(2000),
    "building_id" INTEGER,
    "recipient_id" INTEGER NOT NULL,
    "task_id" INTEGER,
    "status" "PublicInquiryStatus" NOT NULL DEFAULT 'PENDING',
    "handled_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "public_inquiries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "public_inquiries_submission_key_key" ON "public_inquiries"("submission_key");

-- CreateIndex
CREATE UNIQUE INDEX "public_inquiries_task_id_key" ON "public_inquiries"("task_id");

-- CreateIndex
CREATE INDEX "public_inquiries_recipient_id_status_created_at_idx" ON "public_inquiries"("recipient_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "public_inquiries_status_created_at_idx" ON "public_inquiries"("status", "created_at");

-- AddForeignKey
ALTER TABLE "public_inquiries" ADD CONSTRAINT "public_inquiries_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_inquiries" ADD CONSTRAINT "public_inquiries_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_inquiries" ADD CONSTRAINT "public_inquiries_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public_inquiries"
  ADD CONSTRAINT "public_inquiries_name" CHECK (length(btrim(customer_name)) > 0),
  ADD CONSTRAINT "public_inquiries_phone" CHECK (phone ~ '^0[0-9]{9}$'),
  ADD CONSTRAINT "public_inquiries_progress" CHECK ((status = 'HANDLED') = (handled_at IS NOT NULL));
COMMIT;
