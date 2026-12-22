FROM node:26-alpine AS ui
WORKDIR /front
COPY front/package*.json front/.npmrc ./
RUN ONNXRUNTIME_NODE_INSTALL=skip npm ci --workspaces=false
COPY front/ ./
COPY backend/internal/icons/catalog.json /backend/internal/icons/catalog.json
RUN npm run build

FROM golang:1.27-alpine AS build
RUN apk add --no-cache build-base
WORKDIR /app
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
COPY VERSION .
COPY --from=ui /backend/dist dist
RUN --mount=type=cache,target=/root/.cache/go-build go test ./... && go build -ldflags="-X main.version=$(cat VERSION)" -o /kifu .

FROM alpine:3.25
COPY --from=build /kifu /kifu
COPY LICENSE /usr/share/licenses/kifu/LICENSE
ENTRYPOINT ["/kifu"]
