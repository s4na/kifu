ALTER TABLE items ADD COLUMN priority TEXT NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN recurrence TEXT NOT NULL DEFAULT '';

-- Each completed issue can have at most one successor, even after reopening.
CREATE TABLE issue_occurrences (
  previous_id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  next_id INTEGER NOT NULL UNIQUE REFERENCES items(id) ON DELETE CASCADE,
  next_due TEXT NOT NULL,
  monthly_day INTEGER NOT NULL
);
