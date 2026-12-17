CREATE OR REPLACE FUNCTION check_building_manager() RETURNS trigger AS $$
DECLARE
  r "Role";
BEGIN
  IF NEW.manager_id IS NULL THEN RETURN NEW; END IF;
  -- Serialize assignment with changes to the manager account.
  SELECT role INTO r FROM users WHERE id = NEW.manager_id AND is_active FOR UPDATE;
  IF r IS DISTINCT FROM 'MANAGER' THEN
    RAISE EXCEPTION 'BUILDING_MANAGER_ROLE: manager_id phải là tài khoản MANAGER đang hoạt động';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
