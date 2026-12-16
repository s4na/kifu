ALTER TABLE items ADD COLUMN planned_start TEXT NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN planned_end TEXT NOT NULL DEFAULT '';

CREATE TABLE sprint_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  start_day INTEGER NOT NULL DEFAULT 3 CHECK (start_day BETWEEN 0 AND 6),
  weeks INTEGER NOT NULL DEFAULT 1 CHECK (weeks IN (1, 2))
);
INSERT INTO sprint_settings (id) VALUES (1);
