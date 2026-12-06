BEGIN;
ALTER TABLE "buildings"
  ADD COLUMN "floor_count" INTEGER,
  ADD COLUMN "planned_room_count" INTEGER,
  ADD COLUMN "internal_note" TEXT,
  ADD CONSTRAINT "buildings_floor_count_positive" CHECK ("floor_count" > 0),
  ADD CONSTRAINT "buildings_planned_rooms_nonnegative" CHECK ("planned_room_count" >= 0);
ALTER TABLE "rooms" ADD COLUMN "internal_note" TEXT;
COMMIT;
