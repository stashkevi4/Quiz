FROM docker.io/library/node:22-bookworm-slim AS frontend
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM docker.io/library/golang:1.26-alpine AS backend
WORKDIR /server
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/*.go ./
RUN CGO_ENABLED=0 go build -mod=readonly -trimpath -ldflags="-s -w" -o /quizgame .

FROM scratch
# The server opens quiz.sqlite in its working directory and serves ../web/dist.
# Mount only /data so a fresh volume never hides the executable or site.
WORKDIR /data
COPY --from=frontend /web/dist /web/dist
COPY ["StashQuiz Music/", "/StashQuiz Music/"]
COPY --from=backend /quizgame /quizgame
EXPOSE 8080
CMD ["/quizgame"]
