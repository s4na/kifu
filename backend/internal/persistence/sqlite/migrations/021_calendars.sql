CREATE TABLE calendars (
  id INTEGER PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1,
  name TEXT UNIQUE NOT NULL,
  settings TEXT NOT NULL
);
-- Only reuse the unadjusted date if both the due date and rule still match.
ALTER TABLE issue_occurrences ADD COLUMN nominal TEXT NOT NULL DEFAULT '';
ALTER TABLE issue_occurrences ADD COLUMN rule TEXT NOT NULL DEFAULT 'monthly';
