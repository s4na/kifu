FROM node:24-alpine AS ui
WORKDIR /front
COPY front/package*.json front/.npmrc ./
RUN npm ci
COPY front/ ./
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

FROM alpine:3.23
COPY --from=build /kifu /kifu
ENTRYPOINT ["/kifu"]
