ALTER TABLE "viewings" ADD COLUMN "assignee_id" INTEGER;
ALTER TABLE "viewings" ADD CONSTRAINT "viewings_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "viewings_assignee_id_status_idx" ON "viewings"("assignee_id", "status");
