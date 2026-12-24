package sqlite

//nolint:gochecknoglobals // Expose private migration internals only to integration tests.
var Migrations = migrations

//nolint:gochecknoglobals // Expose private migration internals only to integration tests.
var Migrate = migrate
