BEGIN;

CREATE TYPE "RoomTypeLabel" AS ENUM ('STUDIO', 'HOUSING', 'APARTMENT', 'LOFT');
ALTER TABLE rooms ADD COLUMN room_types "RoomTypeLabel"[] NOT NULL DEFAULT '{}';

-- Keep the historical bedroom count. Only the presentation buildings split studios
-- between the two residential categories. A loft always requires an existing LOFT classification.
UPDATE rooms AS r
SET room_types = (CASE
  WHEN r.room_type = 'STUDIO' THEN ARRAY['STUDIO',
    CASE WHEN b.code IN ('CG01','DD01','HM01','HD01','TX01') AND r.code ~ '[02468]$'
         THEN 'APARTMENT' ELSE 'HOUSING' END]
  WHEN r.room_type = 'LOFT' THEN ARRAY['HOUSING','LOFT']
  ELSE ARRAY['APARTMENT']
END)::"RoomTypeLabel"[]
FROM buildings AS b
WHERE b.id = r.building_id AND r.room_type IS NOT NULL;

COMMIT;
