CREATE TABLE reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  issue_id INTEGER NOT NULL REFERENCES items(id),
  previous_id INTEGER UNIQUE REFERENCES reviews(id),
  question TEXT NOT NULL,
  body TEXT NOT NULL,
  format TEXT NOT NULL,
  kind TEXT NOT NULL,
  options TEXT NOT NULL,
  created_at TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  answered_at TEXT
);
CREATE INDEX reviews_by_issue ON reviews(issue_id, id);
CREATE INDEX reviews_pending ON reviews(issue_id) WHERE answered_at IS NULL;
