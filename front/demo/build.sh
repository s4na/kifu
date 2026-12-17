#!/bin/sh
set -eu
mkdir -p demo/generated
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" demo/generated/
GOOS=js GOARCH=wasm go -C ../backend build -buildvcs=false -trimpath -ldflags="-s -w" -o ../front/demo/generated/kifu.wasm ./cmd/pages
node demo/check.mjs
gzip -n -c demo/generated/kifu.wasm > demo/generated/kifu.bin
vite build demo --mode pages
