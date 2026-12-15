CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  parent_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  due TEXT NOT NULL,
  mode TEXT NOT NULL,
  query TEXT NOT NULL,
  archived_at TEXT
);

CREATE TABLE IF NOT EXISTS issue_tags (
  issue_id INTEGER NOT NULL REFERENCES items(id),
  tag TEXT NOT NULL,
  PRIMARY KEY (issue_id, tag)
);

ALTER TABLE items ADD COLUMN created_at TEXT;
ALTER TABLE items ADD COLUMN completed_at TEXT;
PRAGMA user_version = 1;
