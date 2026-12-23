# Deploying on Railway

One Railway project, four services (three from this GitHub repo, `main`), plus a Cloudflare R2 bucket for exported files:

| Service | What it is | Config file path (service Settings) | Public domain |
|---|---|---|---|
| `MySQL` | Railway's MySQL database | — | no |
| `api` | Fastify API (`src/pelayan.ts`) | `/apps/api/railway.json` | yes |
| `pekerja` | Worker: generation, PDF/DOCX export, email, payment sweep (`src/pekerja.ts`) | `/apps/api/railway.pekerja.json` | no |
| `web` | Static Next.js export served by Caddy | `/apps/web/railway.json` | yes |

Leave each service's **Root Directory** empty (the repo root): the Dockerfiles copy the shared `packages/` and `data/`. `api` and `pekerja` build the same image (`apps/api/Dockerfile`, Playwright base with Chromium); only the start command differs. `api` runs migrations as its pre-deploy step, so a failed migration stops that deploy.

## Before you start

1. **Domains.** Use your own domain, e.g. `app.example.my` for `web` and `api.example.my` for `api`. Railway's `*.up.railway.app` is a public suffix, so two Railway subdomains are *different sites*: the session cookie then needs `COOKIE_SAMESITE=none`, and Safari and other browsers that block third-party cookies will not keep users signed in. With your own domain, keep `COOKIE_SAMESITE=lax`.
2. **A storage bucket.** Required. `api` and `pekerja` run on separate machines with no shared disk, so local storage (`STORAGE_DIR`) does not work here (production refuses to start without the `R2_*` variables): the worker writes exports that the API must serve. Create a Cloudflare R2 bucket and an R2 API token with Object Read & Write on that bucket. Downloads go straight from R2 through signed links, and R2 charges no egress.
3. **Google OAuth.** In Google Cloud Console, add the redirect URI `https://<api domain>/v1/auth/google/callback` and the JavaScript origin `https://<web domain>`.
4. **CHIP and Resend.** As in the README (Bayaran dan e-mel): Brand ID, Secret Key, the public key from `GET /public_key/` (no webhook), and a verified Resend sending domain.

## Variables

Set these on **both `api` and `pekerja`** (Railway's *Shared Variables* save typing):

| Variable | Value |
|---|---|
| `DATABASE_URL` | `${{MySQL.MYSQL_URL}}` |
| `NODE_ENV` | `production` (already set in the image; harmless to repeat) |
| `WEB_URL` | `https://<web domain>` (no trailing slash; it is the CORS origin) |
| `API_URL` | `https://<api domain>` |
| `SESSION_SECRET` | a long random string (at least 16 characters) |
| `COOKIE_SAMESITE` | `lax` with your own domain; `none` only on `*.up.railway.app` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from Google Cloud |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | From Cloudflare: account ID (R2 overview page), the API token's access key ID and secret, the bucket name |
| `ANTHROPIC_API_KEY` | required by the worker in production |
| `CHIP_BRAND_ID`, `CHIP_SECRET_KEY`, `CHIP_PUBLIC_KEY` | from CHIP; the PEM on one line with `\n` for line breaks |
| `RESEND_API_KEY`, `EMAIL_FROM` | e.g. `Bahan Cikgu <no-reply@example.my>` |
| `BUSINESS_NAME`, `BUSINESS_SSM` | shown on receipts |

Optional: `DAILY_LIMIT` (15), `BLOCK_REGEN_LIMIT` (40), `WRITER_MODEL`, `VERIFIER_MODEL`, `GENERATE_CONCURRENCY`, `EXPORT_CONCURRENCY`, `EMAIL_CONCURRENCY`. Do not set `PORT` (Railway sets it) or `DEV_LOGIN`.

In production the API and worker refuse to start if any of `SESSION_SECRET`, the three CHIP keys, `RESEND_API_KEY`, `EMAIL_FROM`, `BUSINESS_NAME` or `BUSINESS_SSM` is missing, or if `CHIP_PUBLIC_KEY` is not a valid PEM key. The pre-deploy migration reads the same config, so the `api` deploy fails early instead.

On **`web`**, set only:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://<api domain>` |

It is baked into the static files at build time, so after changing it, redeploy `web`.

## First deploy, in order

1. Create the project and add **MySQL**. Create the R2 bucket and token in Cloudflare.
2. Add `api` from the repo, set its config file path and variables, then deploy. Its pre-deploy step runs all migrations. Add the custom domain under Settings → Networking (Railway shows the DNS record to create).
3. Load the curriculum once (and again whenever `data/kurikulum` changes), from the `api` service's shell (`railway ssh` with the Railway CLI, linked to the `api` service):
   ```
   node --import tsx src/skrip/import-kurikulum.ts            # preview
   node --import tsx src/skrip/import-kurikulum.ts --sahkan   # save
   ```
4. Add `pekerja` (same repo, config path `/apps/api/railway.pekerja.json`, same variables). It needs no domain. Its log should show `pekerja bermula`.
5. Add `web` with `NEXT_PUBLIC_API_URL`, deploy, and add its domain.
6. Sign in once on the site with Google, then make yourself admin from the `api` shell:
   ```
   node --import tsx src/skrip/jadi-admin.ts you@example.com
   ```

## Checks after deploying

- `https://<api domain>/v1/sihat` returns `{"ok":true}`.
- Signing in on the web keeps you signed in after a reload (if not, check `WEB_URL`, `COOKIE_SAMESITE` and the domains).
- Generate a worksheet and download its PDF (this exercises the worker, Chromium and the bucket). The downloaded file should keep its proper name, e.g. `Lembaran ... .pdf`, not a random key.
- Make a small real purchase and refund it in CHIP's dashboard; confirm the receipt email arrives and the plan shows in Pelan saya.

Each push to `main` redeploys only the services whose files changed (the `watchPatterns` in each config file).
