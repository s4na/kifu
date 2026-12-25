#!/bin/sh
set -eu
cd "$(dirname "$0")"
# Resolve the pinned tools in their own module, but run them in the app module.
golangci=$(go -C tools tool -n golangci-lint)
declscope=$(go -C tools tool -n declscope)
"$golangci" run ./...
go run ./cmd/archlint "$golangci"
"$declscope" ./...
"$declscope" shrink ./...
