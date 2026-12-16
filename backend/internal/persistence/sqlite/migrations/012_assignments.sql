ALTER TABLE items ADD COLUMN assignments TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(assignments) AND json_type(assignments) = 'array');
