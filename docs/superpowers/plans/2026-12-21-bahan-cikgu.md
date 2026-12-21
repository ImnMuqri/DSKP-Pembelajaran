# Bahan Cikgu Implementation Plan

**Goal:** Build the whole product in `docs/`: web app, API, worker, curriculum data, generation pipeline, PDF/DOCX export and admin.

**Spec:** [docs/frontend.md](../../frontend.md), [docs/backend.md](../../backend.md), [design/](../../../design)

**Layout**

| Path | Responsibility |
|---|---|
| `data/kurikulum/<versi>/<subjek>/tahun-N.json` | Curriculum source of truth, imported into MySQL |
| `packages/kongsi` | Block and request schemas, rules (allowed blocks, quota cost, Tahun profile), pagination |
| `packages/blok` | React block components and print CSS, used by both the preview and the PDF renderer |
| `apps/api` | Fastify API and worker (same codebase, two entry points) |
| `apps/web` | Next.js static export for Cloudflare Pages |

**Decisions the spec leaves open**

- The web app is a static export, so document ids travel in the query string (`/dokumen?id=`).
- A block is one question. Selection, editing and regeneration work per block, as in the API.
- Pagination is one pure function fed with measured heights. The browser and headless Chromium both use it, so page breaks match.
- PDF and DOCX files are produced by the worker in a separate lane, so an export never waits behind a generation.
- The writer is an interface (`Penulis`) with two implementations: Claude, and `contoh` (offline sample content for development and tests, labelled in the UI).
- Current Claude models reject `temperature`, so "low creativity for grammar" is expressed through effort and prompt text.
- Prompt version is a hash of the prompt files.
- The DSKP has no TP table for Seni Bahasa and Tatabahasa. It says they are assessed through the other skills, so those requests use the Membaca (4) and Menulis (5) descriptors.

**Review focus**

1. Two requests at once at the edge of the quota: only one may pass.
2. A job that crashes on its last attempt: marked failed and the quota returned exactly once.
3. Autosave racing a block regeneration, or two tabs: no silent overwrite.
4. Another teacher's document id: always 404.
5. Teacher notes containing instructions: treated as data.

**Tasks**

- [x] 1. Curriculum data from the DSKP, checked against the PDFs
- [x] 2. `kongsi`: schemas, rules, validation, pagination, titles
- [x] 3. `blok`: components for 17 block types in pupil, teacher and edit views
- [x] 4. API: database, auth, profile, curriculum, documents, quota, feedback, admin
- [x] 5. Worker: job queue, prompts, writers, checkers, answer verification
- [x] 6. Rendering: PDF, DOCX, storage
- [x] 7. Web: all screens, offline queue, phone layout
- [x] 8. End-to-end run in a browser against the real stack, compared with the design
