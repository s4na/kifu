#!/bin/sh
set -eu
cd "$(dirname "$0")"
# Resolve the pinned tools in their own module, but run them in the app module.
golangci=$(go -C tools tool -n golangci-lint)
declscope=$(go -C tools tool -n declscope)
clean_go=$(go -C tools tool -n clean-go)

"$golangci" run ./...
PATH="$(dirname "$golangci"):$PATH" "$clean_go" check
KIFU_CLEAN_GO="$clean_go" KIFU_GOLANGCI_LINT="$golangci" go -C tools test -count=1 .
"$declscope" ./...
"$declscope" shrink ./...
