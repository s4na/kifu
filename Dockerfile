FROM node:24-alpine AS ui
WORKDIR /ui
COPY package*.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src src
RUN npm run build

FROM golang:1.26-alpine AS build
RUN apk add --no-cache build-base
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY VERSION *.go ./
COPY --from=ui /ui/dist dist
RUN --mount=type=cache,target=/root/.cache/go-build go test ./... && go build -o /kifu .

FROM alpine:3.23
COPY --from=build /kifu /kifu
ENTRYPOINT ["/kifu"]
