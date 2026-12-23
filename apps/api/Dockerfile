# One image for both the API and the worker (pekerja). Build context: the repo root.
# The worker renders PDFs with Chromium, so the base is the Playwright image whose
# version must match the `playwright` package in package-lock.json (1.66.1).
FROM mcr.microsoft.com/playwright:v1.66.1-noble

WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/blok/package.json packages/blok/
COPY packages/kongsi/package.json packages/kongsi/
RUN npm ci --include=dev -w @bahan/api --include-workspace-root && npm cache clean --force

COPY . .

ENV NODE_ENV=production
WORKDIR /app/apps/api
# The API by default; the worker service overrides the start command (see railway.pekerja.json).
CMD ["node", "--import", "tsx", "src/pelayan.ts"]
