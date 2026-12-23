# Static export (next.config.ts: output 'export') served by Caddy. Build context: the repo root.
FROM node:22-bookworm-slim AS bina
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/blok/package.json packages/blok/
COPY packages/kongsi/package.json packages/kongsi/
RUN npm ci --include=dev -w @bahan/web --include-workspace-root

COPY . .
# NEXT_PUBLIC_* values are baked into the static files at build time.
# Railway passes service variables to the build as build args.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN test -n "$NEXT_PUBLIC_API_URL" || (echo "NEXT_PUBLIC_API_URL must be set (the API's public URL)" && exit 1)
RUN npm run build -w apps/web

FROM caddy:2-alpine
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=bina /app/apps/web/out /srv
