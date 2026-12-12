BEGIN;
CREATE TABLE "building_settings" (
  "building_id" INTEGER NOT NULL,
  "key" VARCHAR(50) NOT NULL,
  "value" JSONB NOT NULL,
  "updated_by_id" INTEGER,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "building_settings_pkey" PRIMARY KEY ("building_id", "key"),
  CONSTRAINT "building_settings_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "building_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
COMMIT;
