-- TEAM-19: explicit manager membership of the group; the Boss is implicit.
BEGIN;

-- CreateTable
CREATE TABLE "team_group_members" (
    "user_id" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_id" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "team_group_members_pkey" PRIMARY KEY ("user_id")
);

-- AddForeignKey
ALTER TABLE "team_group_members" ADD CONSTRAINT "team_group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_group_members" ADD CONSTRAINT "team_group_members_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- TEAM-19: every manager active now starts in the group; the Boss is implicit and never stored.
INSERT INTO "team_group_members" ("user_id", "is_active", "updated_by_id", "updated_at")
SELECT m.id, true, b.id, CURRENT_TIMESTAMP
FROM "users" m
CROSS JOIN (SELECT id FROM "users" WHERE role = 'BOSS' ORDER BY id LIMIT 1) b
WHERE m.role = 'MANAGER' AND m.is_active = true;

COMMIT;
