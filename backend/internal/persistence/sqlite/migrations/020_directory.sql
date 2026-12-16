CREATE TABLE nicknames (
  user_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL
);
CREATE TABLE temporary_groups (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  members TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
