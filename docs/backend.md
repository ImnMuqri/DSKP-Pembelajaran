# Backend

This document describes the services, data, generation pipeline, rendering and quality process behind Bahan Cikgu. For screens and flows see [frontend.md](frontend.md).

## 1. Architecture

```
Next.js web (static export, Railway)
        │  REST, session cookie
Fastify API (Railway) ──────► MySQL (Railway)
        │  writes a job row        ▲
        ▼                          │
Worker (Railway, same codebase) ───┘
        ├──► LLM provider (structured output)
        └──► Renderer (headless Chromium for PDF, DOCX library)
                    │
                    ▼
            Cloudflare R2 (exported files, short-lived signed links)
```

**Why this shape**
- **Generation runs as a background job, not inside a web request.** A worksheet takes 20 to 60 seconds and a module can take minutes. The API answers at once and the worker does the slow part.
- **The queue is a MySQL table.** At this scale it avoids running Redis. Workers claim jobs with row locks that skip rows other workers hold, so more workers can be added safely.
- **The AI returns structured blocks, not documents.** Content and layout stay separate. That allows validation, single-block editing and regeneration, and output to both PDF and DOCX from one source.
- **One codebase, two processes.** The API and the worker share modules and differ only in what they run.

## 2. Modules

| Module | Responsibility |
|---|---|
| Kurikulum | Reference data: SK, SP, TP, tema and tema to SP links. Serves the full tree per subject and Tahun. Imports curriculum files |
| Penjana (generation) | Builds prompts per jenis, calls the LLM, validates output, runs checkers and the verifier, retries |
| Templat & Render | One layout per jenis. Turns blocks into HTML, PDF and DOCX. Adds the reference footer |
| Pustaka (library) | Saved documents: list, open, edit, duplicate, rename, delete, re-export |
| Pengguna (users) | Google sign-in, sessions, profile, roles |
| Kuota (quota) | Sets in the ledger, plus a daily safety cap per user |
| Admin | Curriculum import, feedback review, usage statistics |

## 3. Data model

Described in words. Every table has an id and timestamps.

**Curriculum**
- **Standard Kandungan:** curriculum version (for example KSSR2017), subject (BM_SK), Tahun, kemahiran number (1 to 5), code (2.1), title. Unique per version, subject, Tahun and code.
- **Standard Pembelajaran:** belongs to one SK. Code (2.1.1), full statement, and a flag for KAK (core) standards. Unique per SK and code.
- **Standard Prestasi:** belongs to one SK. TP level (1 to 6) and its descriptor.
- **Tema:** subject, Tahun, order number, name, and a short list of situation ideas used as prompt context (for Kekeluargaan: meals together, birthdays, going back to the kampung).
- **Tema to SP:** which SPs suit which tema. Built with teachers. Drives the "Disyorkan" tag.

**Users and documents**
- **User:** Google id, email, name, optional school name, Tahun taught, role (guru or admin).
- **Document (generation):** owner, jenis, the request parameters, the current output (possibly edited), the original AI output (kept for measuring teacher edits), status (queued, running, done, failed), error text, the model name and prompt version used.
- **Document to SP:** every SP a document covers, for traceability and the "SP diliputi" list.
- **Job:** document, job kind (generate, regenerate one block, verify), payload, status, attempt count, lock time.
- **Exported file:** document, format (PDF or DOCX), copy (murid or guru), a hash of the output it was made from, and the storage key in R2.
- **Daily usage:** user, date, count.
- **Feedback:** document, optional block id, optional rating, comment.

**Units removed:** an earlier plan mapped textbook units to SPs from teachers' yearly plans. Textbook content has its own copyright, so the project uses its own tema list and tema to SP mapping instead.

## 4. Curriculum data pipeline

Entering the DSKP is manual work, around one to two days per Tahun.

1. **Extract** the SK, SP and TP tables from the DSKP PDF with a script. This gets most of the way, but the tables are messy.
2. **Clean** in a spreadsheet: one sheet per Tahun (kemahiran, SK code, SK title, SP code, SP statement, KAK flag) and one for TP descriptors.
3. **Check** every row against the PDF by eye. A wrong code would print on every document a teacher makes.
4. **Export** to one JSON file per subject and Tahun, kept in the repository under a folder per curriculum version. This gives a history of every curriculum change.
5. **Import** through the admin screen or a script. The import updates existing rows by their natural key instead of duplicating them, so re-running it is safe.
6. **Map tema to SP** with a teacher, in a separate sheet.

Adding KP2027 later means a new curriculum version folder and an import, with no schema change.

## 5. API

All endpoints sit under a versioned prefix and require a session unless stated.

| Area | Endpoint | Purpose |
|---|---|---|
| Auth | GET auth/google, callback | Start Google sign-in, create the session cookie (no session needed) |
| Auth | GET auth/me | Current user and profile |
| Auth | POST auth/logout | End the session |
| Profile | PATCH me | Update name, school, Tahun taught |
| Curriculum | GET kurikulum/{subject}/{tahun} | The full tree for one Tahun. Cacheable because it rarely changes |
| Documents | POST generations | Validate the request, check quota, create the document and job, return the id |
| Documents | GET generations/{id} | Status, current stage and output |
| Documents | GET generations | The user's library, paginated, filterable by jenis, Tahun and tema |
| Documents | PATCH generations/{id} | Save teacher edits or a new title |
| Documents | POST generations/{id}/duplicate | Copy a document |
| Documents | DELETE generations/{id} | Delete a document and its files |
| Documents | POST generations/{id}/blocks/{blockId}/regenerate | Queue a single-block regeneration with an optional note |
| Export | POST generations/{id}/export | Body: format and copy. Returns a short-lived download link |
| Feedback | POST generations/{id}/feedback | Rating, optional block id, comment |
| Admin | POST admin/kurikulum/import | Upload, preview differences, confirm |
| Admin | GET admin/usage, GET admin/feedback | Statistics and reported problems |
| Admin | GET admin/kos | AI cost per set, per step and per document, from recorded token use |

**What creating a document does**
1. Check the session, the daily safety cap and the set balance (ledger).
2. Validate: every SP belongs to the chosen Tahun and kemahiran, the number of SPs fits the jenis, and the options are in range.
3. Create the document (queued), its SP links and a job, in one transaction.
4. Take the sets from the ledger. A failed generation gives them back.
5. Return the document id.

## 6. Content blocks

A document has metadata (jenis, Tahun, tema, SPs, reference) and a list of sections (*bahagian*), each with a title, instruction and a list of blocks.

Every question block carries an id, the SPs it serves, an optional TP level, optional marks and **its answer**. The answer always lives inside the block, and the renderer decides whether to show it. One generation therefore produces both the pupil and teacher copies.

**Content blocks**

| Block | Holds | Used for |
|---|---|---|
| Petikan | Title, text, genre (story, letter, news, notice) | Reading, comprehension |
| Dialog | Characters and lines | Speaking, reading |
| Puisi | Type (pantun 2 or 4 lines, syair, song), lines, meaning | Seni bahasa |
| Kad imbasan | Words with their syllables | Phonics, vocabulary |
| Nota | Title, explanation, examples | Grammar notes |
| Jadual | Headers and rows | Affix tables, classifier tables |
| Skrip guru | Text for the teacher to read aloud (teacher copy only) | Listening, since paper cannot play audio |

**Question blocks**

| Block | Shape | Answer |
|---|---|---|
| Objektif | Question with options A to D | One letter |
| Isi tempat kosong | Sentence with gaps, optional word bank | Words for each gap |
| Padanan | Left and right lists | Pairs |
| Betul atau salah | Statement | True or false |
| Susun | Shuffled syllables, words or sentences | The correct order |
| Pecah suku kata | A word | Its syllables |
| Jawapan pendek | Question | Model answer and key words |
| Bina ayat | Given word | Model sentence |
| Penulisan | Instruction and guide points | Marking criteria |
| Tugasan lisan | Activity and prompt | Teacher observation criteria |

Every block has an image slot that stays empty for now.

**Which blocks each kemahiran may use**

| Kemahiran | Allowed blocks |
|---|---|
| 1 Mendengar dan Bertutur | Skrip guru, dialog, tugasan lisan, objektif, jawapan pendek |
| 2 Membaca | Petikan, kad imbasan, pecah suku kata, susun, objektif, betul atau salah, jawapan pendek |
| 3 Menulis | Isi tempat kosong, bina ayat, susun, penulisan |
| 4 Seni Bahasa | Puisi, padanan, isi tempat kosong, jawapan pendek |
| 5 Tatabahasa | Nota, jadual, isi tempat kosong, objektif, padanan, betul atau salah |

Tahun rules on top: syllable and flash card blocks for Tahun 1 and 2 only, free writing from Tahun 3.

**Recipes per jenis**
- **Bahan mengajar:** the sub-type picks the recipe. For example, a reading passage is a passage, a vocabulary card set and three to five oral questions for the teacher.
- **Lembaran kerja:** header, then two or three sections, one question type each, from easy to hard.
- **Modul latihan:** cover and SP list, one section per tema (short note plus two or three exercises), answers collected at the back.
- **Soalan pentaksiran:** sections ordered by TP from low to high, every question tagged with TP and marks, marking scheme and a TP summary table at the end.

New exercise types are added as new blocks: a schema, a renderer, an editor view and a prompt snippet. Nothing else changes.

## 7. Generation pipeline

1. **Resolve:** load the full SP statements, the TP descriptors and the tema context.
2. **Build the prompt** from layered parts (see below).
3. **Call the LLM** with structured output, using a schema built for this jenis that only allows its permitted block types.
4. **Validate** the shape: every block matches its schema, question counts match the request, every question has an answer, every block maps to a selected SP.
5. **Run language checkers** on the blocks they apply to (see Quality).
6. **Verify answers:** a second AI call answers every question without seeing the answers. Any mismatch regenerates that block.
7. **Save** the output, the original copy, the SP links, the model and the prompt version. Mark the job done.

**Long documents** (modules, long assessments) use **plan then fill**: one call writes only an outline (sections, block types, counts, SPs per section), then each section is written in a separate call in parallel, and code merges and renumbers them. If one section fails, only that section is retried.

**Single-block regeneration** sends the document metadata, the block and the teacher's note (such as "lebih mudah") and replaces only that block.

## 8. Prompt system

Prompts are assembled by code from separate files, so one part can improve without touching the rest.

| Layer | Content |
|---|---|
| 1. Base rules | Standard BM with DBP spelling, no English mixing, original content only, Malaysian context with names from every community and both genders, nothing sensitive (religion, politics, race-based humour, violence), exactly one correct answer per question |
| 2. Tahun profile | Measurable limits: maximum words per sentence, allowed word patterns (Tahun 1 starts with simple syllables), passage length, vocabulary domain |
| 3. Curriculum context | The SK, SP statements and, for assessments, the TP descriptors |
| 4. Tema | Theme name and situation ideas |
| 5. Jenis recipe | The document structure as rules |
| 6. Block rules | Rules for each allowed block (for example pantun: four lines, a-b-a-b rhyme, 8 to 12 syllables per line, two lines of imagery then two of meaning) |
| 7. Examples | One or two teacher-approved sample outputs for the jenis and kemahiran. This is the strongest lever on quality |

**Settings:** low creativity for grammar and phonics, higher for passages and poems.

**Versioning:** every document stores the prompt version (a commit hash). Any prompt or model change must pass the regression test set before release.

## 9. Rendering and export

- **PDF:** the worker renders the same block components the web preview uses in headless Chromium and prints to A4. What teachers see is what prints.
- **DOCX:** a separate renderer per block, built from real Word structures (paragraphs, tables for grids and matching, automatic numbering) so teachers can edit the file and numbering fixes itself.
- **Caching:** files are keyed by a hash of the output. If nothing changed since the last export, the stored file is reused.
- **Delivery:** files go to R2 and the API returns a short-lived signed link.

**Print layout rules**
- A4 portrait, 2 cm margins.
- **Black and white only.** Schools photocopy in black and white, so nothing relies on colour and there are no large grey fills.
- Fonts with a single-storey "a" for early readers: Andika embedded in PDF, Century Gothic in DOCX.
- Body size by Tahun: 18 pt for Tahun 1, 16 pt for Tahun 2, 14 pt for Tahun 3.
- A question is never split across pages. A passage stays with its first question.
- Header: optional school name, title, Tahun and tema, Nama, Kelas, Tarikh (pupil documents).
- Footer: the SPs covered, page numbers and the DSKP reference line.
- Marks right-aligned in the usual Malaysian exam style.
- Answer space (lines, box sizes) set by the Tahun profile, not by the AI.

| | Pupil copy | Teacher copy |
|---|---|---|
| Questions | Yes | Yes |
| Answers | Blank spaces | Inline, bold italic |
| Teacher scripts | Hidden | Shown in a framed box |
| SP and TP tags | Hidden | Small tag beside each question |
| Answer section at the end | No | Yes |
| TP summary table (assessments) | No | Yes |

## 10. Jobs and the worker

- The worker loops: claim the oldest queued job with a row lock, mark it running, do the work, save, mark done.
- On error the job is retried up to three times, then marked failed with the reason. The user's quota use is returned.
- A job left running for more than five minutes is treated as crashed and requeued.
- Progress stages (outline, sections, checking) are written to the document so the frontend can show real progress.
- Concurrency per worker is limited to keep LLM costs and rate limits under control.

## 11. Authentication and accounts

- Google sign-in only. Only name, email and Google id are stored. No access to Gmail or Drive is requested.
- Sessions are HTTP-only, secure cookies. The frontend never handles tokens.
- Roles: guru (default) and admin. Admin routes check the role on every request.

## 12. Quota and cost control

- Sets are tracked in a ledger (tables `kantung` for buckets and `lejar` for movements), not a daily counter. Creating a document takes sets from the user's unexpired buckets, soonest expiry first, in the same transaction as the document. See [the paid plans design](superpowers/specs/2026-12-22-pelan-berbayar-design.md) for buckets, rollover, refunds and expiry.
- A module or long assessment can count as more than one set (`kosKuota`).
- Failed generations do not count: the sets go back to the same buckets, once.
- `penggunaan` stays as a daily safety cap (`DAILY_LIMIT`, default 15 points a day on any plan) and for the daily single-block regeneration limit of paid accounts (`BLOCK_REGEN_LIMIT`). Free accounts get 10 single-block regenerations in total.
- Usage is tracked per day so costs can be watched in the admin screen.

## 13. Quality

**Before launch**
1. **Rubric** agreed with a teacher, scored 1 to 5: aligned to the SP, correct BM, right level for the Tahun, correct answers, TP fit (assessments), appropriate context.
2. **Test set** of about 30 fixed requests across all jenis, Tahun 1 to 3 and all five kemahiran, weighted towards known AI weak spots: syllables and phonics, pantun, and grammar such as affixes, common and proper nouns and classifiers.
3. **Model comparison:** run the test set on two or three models, have the teacher score them blind, and choose on the scores.
4. **Launch bar:** for example 80 percent of outputs averaging 4 or more, and no wrong answers.

**Automatic checkers on every generation**
- Spelling against a Malay word list, with unknown words flagged.
- Level: sentence length and syllables per word within the Tahun limits.
- Syllable splitting checked against a rule-based Malay syllabifier.
- Pantun: line count, a-b-a-b rhyme, syllables per line.
- meN- affix forms checked against the fixed sound rules.
- Classifiers checked against a lookup table.
- Proper noun capitalisation.

**After launch**
- Thumbs up or down and error reports per document and block.
- Teacher edits compared with the original AI output. Block types that keep getting rewritten show where to improve.
- Every reported error becomes a new test case, and the full test set is rerun on every prompt or model change.

## 14. Security, privacy and content

- Personal data is limited to name, email, optional school name and Tahun taught.
- Users can only read and change their own documents. Every document query is scoped to the owner.
- Inputs are validated on the server. Teacher notes passed to the AI are treated as data and cannot change the system rules.
- Generated content is checked against the base rules. Reported content is reviewed in the admin screen.
- The DSKP reference appears on every page and in the app footer. No textbook passages are stored or reproduced.

## 15. Operations

- **Environments:** local, staging and production, each with its own database and R2 bucket.
- **Logging:** every job logs its duration, model, prompt version and failure reason. Token use and cost of every AI call are stored in `guna_ai`; model prices are in `apps/api/src/pekerja/guna-ai.ts`.
- **Monitoring:** alerts for job failure rate, queue length and LLM errors.
- **Backups:** daily database backups. Curriculum data is also in the repository.
- **Deploys:** API and worker deploy together on Railway. The worker drains running jobs before restarting.

## 16. Open decisions

- Which LLM provider and model, decided by the bake-off.
- Exact quota numbers.
- The image approach (on hold).
- When to add KP2027 data for Tahun 1.
