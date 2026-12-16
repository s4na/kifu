ALTER TABLE items ADD COLUMN release_date TEXT NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN related_urls TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(related_urls) AND json_type(related_urls) = 'array');
