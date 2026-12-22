FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS ui
WORKDIR /front
COPY front/package*.json front/.npmrc ./
RUN ONNXRUNTIME_NODE_INSTALL=skip npm ci --workspaces=false
COPY front/ ./
COPY backend/internal/icons/catalog.json /backend/internal/icons/catalog.json
RUN npm run build

FROM golang:1.27-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS build
RUN apk add --no-cache build-base
WORKDIR /app
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
COPY VERSION .
COPY --from=ui /backend/dist dist
RUN --mount=type=cache,target=/root/.cache/go-build go test ./... && go build -ldflags="-X main.version=$(cat VERSION)" -o /kifu .

FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
COPY --from=build /kifu /kifu
COPY LICENSE /usr/share/licenses/kifu/LICENSE
ENTRYPOINT ["/kifu"]
