BEGIN;
ALTER TABLE "buildings"
  ADD COLUMN "latitude" DECIMAL(9,6),
  ADD COLUMN "longitude" DECIMAL(9,6),
  ADD COLUMN "photo_url" TEXT,
  ADD COLUMN "photo_public_id" TEXT,
  ADD COLUMN "photo_asset_id" TEXT,
  ADD CONSTRAINT "buildings_coords_pair" CHECK (("latitude" IS NULL) = ("longitude" IS NULL)),
  ADD CONSTRAINT "buildings_coords_range" CHECK ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180);
CREATE UNIQUE INDEX "buildings_photo_asset_id_key" ON "buildings"("photo_asset_id");
COMMIT;
