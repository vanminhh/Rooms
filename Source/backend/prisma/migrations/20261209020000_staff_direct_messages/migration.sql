-- TEAM-23. Commit the enum label before PostgreSQL parses constraints using it.
BEGIN;
ALTER TYPE "TeamThreadKind" ADD VALUE IF NOT EXISTS 'STAFF_DM';
COMMIT;

BEGIN;

ALTER TABLE team_threads
  ADD COLUMN participant_low_id integer,
  ADD COLUMN participant_high_id integer,
  ADD CONSTRAINT team_threads_participant_low_id_fkey FOREIGN KEY (participant_low_id)
    REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT team_threads_participant_high_id_fkey FOREIGN KEY (participant_high_id)
    REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  DROP CONSTRAINT team_threads_shape;
ALTER TABLE team_threads ADD CONSTRAINT team_threads_shape CHECK (
  (kind = 'GROUP' AND user_id IS NULL AND participant_low_id IS NULL AND participant_high_id IS NULL)
  OR (kind = 'BOT_DM' AND user_id IS NOT NULL AND participant_low_id IS NULL AND participant_high_id IS NULL)
  OR (kind = 'STAFF_DM' AND user_id IS NULL AND participant_low_id IS NOT NULL
      AND participant_high_id IS NOT NULL AND participant_low_id < participant_high_id)
);
CREATE UNIQUE INDEX team_threads_staff_pair_key ON team_threads (participant_low_id, participant_high_id);
CREATE INDEX team_threads_participant_high_id_idx ON team_threads (participant_high_id);

-- Preserve the history lookup index while making its pair a foreign-key target.
CREATE UNIQUE INDEX team_messages_thread_id_id_key ON team_messages (thread_id, id);
DROP INDEX team_messages_thread_id_id_idx;
ALTER TABLE team_read_marks
  ADD COLUMN last_read_message_id integer,
  ADD CONSTRAINT team_read_marks_thread_message_fkey FOREIGN KEY (thread_id, last_read_message_id)
    REFERENCES team_messages(thread_id, id) ON DELETE NO ACTION ON UPDATE NO ACTION;

CREATE TABLE team_message_photos (
  message_id integer NOT NULL,
  position smallint NOT NULL,
  asset_id varchar(64) NOT NULL,
  deleted_at timestamptz,
  PRIMARY KEY (message_id, position),
  CONSTRAINT team_message_photos_message_id_fkey FOREIGN KEY (message_id)
    REFERENCES team_messages(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX team_message_photos_asset_id_key ON team_message_photos (asset_id);

-- A private thread keeps its participants for the whole life of its history.
CREATE FUNCTION team_keep_direct_pair() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'team_threads_direct_pair_immutable'
    USING ERRCODE = '23514', CONSTRAINT = 'team_threads_direct_pair_immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER team_threads_keep_direct_pair BEFORE UPDATE OF kind, participant_low_id, participant_high_id ON team_threads
  FOR EACH ROW WHEN ((OLD.kind = 'STAFF_DM' OR NEW.kind = 'STAFF_DM') AND
    (OLD.kind, OLD.participant_low_id, OLD.participant_high_id) IS DISTINCT FROM
    (NEW.kind, NEW.participant_low_id, NEW.participant_high_id))
  EXECUTE FUNCTION team_keep_direct_pair();

-- Staff DMs contain only messages from one of the same two people. A published message stays in its thread.
CREATE FUNCTION team_check_direct_message() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.thread_id <> OLD.thread_id THEN
    RAISE EXCEPTION 'team_messages_thread_immutable'
      USING ERRCODE = '23514', CONSTRAINT = 'team_messages_thread_immutable';
  END IF;
  IF EXISTS (SELECT 1 FROM team_threads WHERE id = NEW.thread_id AND kind = 'STAFF_DM'
      AND (NEW.kind <> 'TEXT' OR NEW.sender_id IS NULL OR NEW.sender_id NOT IN (participant_low_id, participant_high_id))) THEN
    RAISE EXCEPTION 'team_messages_direct_sender'
      USING ERRCODE = '23514', CONSTRAINT = 'team_messages_direct_sender';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER team_messages_direct_sender BEFORE INSERT OR UPDATE OF thread_id, sender_id, kind ON team_messages
  FOR EACH ROW EXECUTE FUNCTION team_check_direct_message();

-- TEAM-18/23: one ordered set per message and one owner for each Cloudinary asset.
ALTER TABLE team_message_photos ADD CONSTRAINT team_message_photos_position CHECK (position BETWEEN 1 AND 5);

CREATE FUNCTION team_check_message_photo() RETURNS trigger AS $$
DECLARE
  primary_asset varchar(64);
  primary_deleted timestamptz;
  thread_kind "TeamThreadKind";
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- The parent may cascade a delete. The purge job retains the row and marks deleted_at.
    IF EXISTS (SELECT 1 FROM team_messages WHERE id = OLD.message_id) THEN
      RAISE EXCEPTION 'team_message_photos_immutable' USING ERRCODE = '23514', CONSTRAINT = 'team_message_photos_immutable';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND (NEW.message_id, NEW.position, NEW.asset_id)
      IS DISTINCT FROM (OLD.message_id, OLD.position, OLD.asset_id) THEN
    RAISE EXCEPTION 'team_message_photos_immutable' USING ERRCODE = '23514', CONSTRAINT = 'team_message_photos_immutable';
  END IF;

  SELECT m.image_asset_id, m.image_deleted_at, t.kind INTO primary_asset, primary_deleted, thread_kind
    FROM team_messages m JOIN team_threads t ON t.id = m.thread_id
    WHERE m.id = NEW.message_id FOR SHARE OF m;
  IF FOUND THEN
    IF NEW.position = 1 AND (NEW.asset_id, NEW.deleted_at) IS DISTINCT FROM (primary_asset, primary_deleted) THEN
      RAISE EXCEPTION 'team_message_photos_primary' USING ERRCODE = '23514', CONSTRAINT = 'team_message_photos_primary';
    ELSIF NEW.position > 1 AND (thread_kind <> 'STAFF_DM' OR primary_asset IS NULL) THEN
      RAISE EXCEPTION 'team_message_photos_direct' USING ERRCODE = '23514', CONSTRAINT = 'team_message_photos_direct';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER team_message_photos_check BEFORE INSERT OR UPDATE OR DELETE ON team_message_photos
  FOR EACH ROW EXECUTE FUNCTION team_check_message_photo();

-- Older writers and the purge job use team_messages for slot 1. Both writes commit together.
CREATE FUNCTION team_sync_first_photo() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.image_asset_id IS NOT NULL AND NEW.image_asset_id IS DISTINCT FROM OLD.image_asset_id THEN
    RAISE EXCEPTION 'team_messages_photo_immutable' USING ERRCODE = '23514', CONSTRAINT = 'team_messages_photo_immutable';
  END IF;
  IF NEW.image_asset_id IS NOT NULL THEN
    INSERT INTO team_message_photos (message_id, position, asset_id, deleted_at)
      VALUES (NEW.id, 1, NEW.image_asset_id, NEW.image_deleted_at)
      ON CONFLICT (message_id, position) DO UPDATE SET deleted_at = EXCLUDED.deleted_at;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER team_messages_first_photo AFTER INSERT OR UPDATE OF image_asset_id, image_deleted_at ON team_messages
  FOR EACH ROW EXECUTE FUNCTION team_sync_first_photo();

-- Keep the slot even for an expired photo so its asset cannot be attached to a new message.
INSERT INTO team_message_photos (message_id, position, asset_id, deleted_at)
  SELECT id, 1, image_asset_id, image_deleted_at FROM team_messages WHERE image_asset_id IS NOT NULL;

COMMIT;
