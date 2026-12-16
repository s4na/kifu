CREATE TABLE item_undo (
 item_id INTEGER PRIMARY KEY REFERENCES items(id),
 activity_id INTEGER NOT NULL UNIQUE REFERENCES activity(id),
 version INTEGER NOT NULL,
 previous TEXT NOT NULL
);
