.PHONY: run build backend-run frontend-run test backend-test frontend-test

run: build
	cd server && go run .

web/node_modules/.package-lock.json: web/package.json web/package-lock.json
	cd web && npm ci

build: web/node_modules/.package-lock.json
	cd web && npm run build

backend-run:
	cd server && go run .

frontend-run: web/node_modules/.package-lock.json
	cd web && npm run dev

test: backend-test frontend-test

backend-test:
	cd server && go test -race ./... && go vet ./...

frontend-test: build
	cd web && npm test
