CREATE TABLE comments (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES items(id),
  thread_id INTEGER REFERENCES comments(id),
  body TEXT NOT NULL CHECK(length(trim(body)) > 0),
  created_at TEXT NOT NULL
);
CREATE INDEX comments_by_item ON comments(item_id, id);
