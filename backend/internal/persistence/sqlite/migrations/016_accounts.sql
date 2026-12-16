CREATE TABLE users (
    id TEXT PRIMARY KEY NOT NULL,
    handle TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE credentials (
    id INTEGER PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    issuer TEXT NOT NULL,
    subject TEXT NOT NULL,
    password_hash BLOB,
    salt BLOB,
    iterations INTEGER,
    UNIQUE(provider, issuer, subject),
    CHECK(length(provider) > 0 AND length(subject) > 0),
    CHECK(
        (provider = 'password' AND issuer = '' AND password_hash IS NOT NULL
         AND length(password_hash) = 32 AND salt IS NOT NULL AND length(salt) = 16
         AND iterations IS NOT NULL AND iterations BETWEEN 600000 AND 2000000)
        OR
        (provider <> 'password' AND length(issuer) > 0
         AND password_hash IS NULL AND salt IS NULL AND iterations IS NULL)
    )
);
CREATE INDEX credentials_user ON credentials(user_id);
