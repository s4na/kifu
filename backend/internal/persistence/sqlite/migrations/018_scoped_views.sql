CREATE TABLE scoped_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id TEXT NOT NULL,
    team_id TEXT NOT NULL,
    title TEXT NOT NULL,
    mode TEXT NOT NULL,
    query TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    CHECK ((owner_id = '') <> (team_id = ''))
);
CREATE INDEX scoped_views_owner ON scoped_views(owner_id);
CREATE INDEX scoped_views_team ON scoped_views(team_id);
