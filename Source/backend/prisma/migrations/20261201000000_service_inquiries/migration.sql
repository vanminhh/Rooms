-- SVC-01..04. Existing contracts, requests and billing data remain intact.
BEGIN;
CREATE TYPE "ServiceInquiryStatus" AS ENUM ('NEW', 'CONTACTED', 'DONE');
CREATE TABLE "service_inquiries" (
  "id" SERIAL PRIMARY KEY,
  "building_id" INTEGER NOT NULL,
  "contract_id" INTEGER NOT NULL,
  "service_key" VARCHAR(20) NOT NULL,
  "customer_name" VARCHAR(100) NOT NULL,
  "phone" VARCHAR(10) NOT NULL,
  "room_label" VARCHAR(10) NOT NULL,
  "note" VARCHAR(2000) NOT NULL,
  "status" "ServiceInquiryStatus" NOT NULL DEFAULT 'NEW',
  "handled_by_id" INTEGER,
  "contacted_at" TIMESTAMPTZ,
  "completed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "service_inquiries_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "service_inquiries_contract_id_building_id_fkey" FOREIGN KEY ("contract_id", "building_id") REFERENCES "contracts"("id", "building_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "service_inquiries_handled_by_id_fkey" FOREIGN KEY ("handled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "service_inquiries_building_id_status_created_at_idx" ON "service_inquiries"("building_id", "status", "created_at");
ALTER TABLE "service_inquiries"
  ADD CONSTRAINT "service_inquiries_phone" CHECK (phone ~ '^0[0-9]{9}$'),
  ADD CONSTRAINT "service_inquiries_service" CHECK (service_key IN ('cleaning', 'drains', 'curtains', 'mattress', 'furniture')),
  ADD CONSTRAINT "service_inquiries_content" CHECK (length(btrim(customer_name)) > 0 AND length(btrim(room_label)) > 0 AND length(btrim(note)) > 0),
  ADD CONSTRAINT "service_inquiries_progress" CHECK (
    (status = 'NEW' AND contacted_at IS NULL AND completed_at IS NULL)
    OR (status = 'CONTACTED' AND contacted_at IS NOT NULL AND completed_at IS NULL)
    OR (status = 'DONE' AND contacted_at IS NOT NULL AND completed_at IS NOT NULL AND completed_at >= contacted_at)
  );
COMMIT;
