BEGIN;

-- D-54, ACC-14: optional gender and date of birth on every account; existing rows keep both null.
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');

ALTER TABLE users
  ADD COLUMN gender "Gender",
  ADD COLUMN date_of_birth DATE,
  ADD CONSTRAINT users_dob_range CHECK (date_of_birth IS NULL OR (date_of_birth >= DATE '1900-01-01' AND date_of_birth <= CURRENT_DATE + 1));

COMMIT;
