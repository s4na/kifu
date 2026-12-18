ALTER TABLE activity ADD COLUMN reason TEXT NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN archive_reason TEXT NOT NULL DEFAULT '';
CREATE TABLE work_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user TEXT NOT NULL,
 start TEXT NOT NULL,
 end TEXT NOT NULL CHECK(end > start),
 issue_id INTEGER REFERENCES items(id),
 note TEXT NOT NULL,
 minutes INTEGER NOT NULL CHECK(minutes > 0)
);
CREATE INDEX work_user_start ON work_logs(user,start);
CREATE INDEX work_issue ON work_logs(issue_id,user);
