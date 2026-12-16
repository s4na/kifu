CREATE TABLE activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  source TEXT NOT NULL,
  action TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  related_id INTEGER NOT NULL,
  fields TEXT NOT NULL,
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL
);
CREATE INDEX activity_by_item ON activity(item_id, id);
CREATE INDEX activity_by_source ON activity(source, id);
