ALTER TABLE comments ADD COLUMN author_id TEXT NOT NULL DEFAULT '';
ALTER TABLE reviews ADD COLUMN requester_id TEXT NOT NULL DEFAULT '';
ALTER TABLE reviews ADD COLUMN reviewer_id TEXT NOT NULL DEFAULT '';
ALTER TABLE reviews ADD COLUMN answerer_id TEXT NOT NULL DEFAULT '';
ALTER TABLE activity ADD COLUMN actor_id TEXT NOT NULL DEFAULT '';
CREATE INDEX reviews_by_reviewer ON reviews(reviewer_id, id) WHERE reviewer_id <> '';

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipient_id TEXT NOT NULL CHECK (recipient_id <> ''),
  actor_id TEXT NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  related_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX notifications_by_recipient ON notifications(recipient_id, id);
CREATE INDEX notifications_unread ON notifications(recipient_id) WHERE read_at IS NULL;
