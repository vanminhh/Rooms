BEGIN;

-- D-50, AUTH-17..AUTH-20: Google sign-in for GUEST and TENANT only; existing rows keep both columns null.
ALTER TABLE users
  ADD COLUMN google_sub VARCHAR(255),
  ADD COLUMN google_email VARCHAR(255),
  ADD CONSTRAINT users_google_pair CHECK ((google_sub IS NULL) = (google_email IS NULL)),
  ADD CONSTRAINT users_google_sub_not_staff CHECK (google_sub IS NULL OR role IN ('GUEST', 'TENANT'));

CREATE UNIQUE INDEX users_google_sub_key ON users(google_sub);

COMMIT;
