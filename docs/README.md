# Bahan Cikgu: System Design

Bahan Cikgu (working name) is a web tool that helps Malaysian primary school teachers generate teaching materials that line up with the DSKP. A teacher picks a Standard Pembelajaran (SP), and the system produces a ready-to-print document with a pupil copy and a teacher copy, in PDF or editable Word.

The first release covers **Bahasa Melayu SK, Tahun 1 to 3**, based on **DSKP KSSR (Semakan 2017)**.

| Document | What it covers |
|---|---|
| [frontend.md](frontend.md) | Screens, user flows, design language, mascot, editor, client state |
| [backend.md](backend.md) | Services, modules, data model, curriculum data, generation pipeline, rendering, quality |
| [../design](../design) | Proposed UI design: screenshots, mascot assets and the design canvas source |

## What the product does

Teachers can generate four types of material (*jenis bahan*):

| Jenis | For | Description |
|---|---|---|
| Bahan mengajar | Teacher, in class | Reading passages, flash cards, grammar notes, listening activities, poems |
| Lembaran kerja | Pupils | A 1 to 2 page worksheet, with a pupil copy and a teacher copy with answers |
| Modul latihan | Pupils | Many worksheets across one or more themes, with a cover and an answer section |
| Soalan pentaksiran | Pupils, graded by teacher | Questions pitched at specific Tahap Penguasaan (TP1 to TP6), with a marking scheme |

Every document records which SPs it covers. Every printed page carries the DSKP reference line.

## Core flow

1. Teacher signs in with Google (a DELIMa account is suggested).
2. Teacher picks **Jenis**, then **Tahun**, **Tema** and **Kemahiran**, then **Standard Kandungan (SK)** and **Standard Pembelajaran (SP)**, then options for that jenis.
3. The request becomes a background job. The AI writes structured content blocks, code validates them, and a second AI pass checks the answers.
4. The teacher previews the result, switches between pupil and teacher copies, edits or regenerates single blocks, and downloads PDF or DOCX.
5. The document is saved to the teacher's library (*Pustaka*).

## Key decisions

- **Curriculum source:** DSKP KSSR (Semakan 2017). Tahun 1 moves to Kurikulum Persekolahan 2027 from January 2027. The data model carries a curriculum version so KP2027 can be added as data later, without schema changes.
- **Paid plans:** new teachers get 3 free sets. More come from Cikgu Plus (RM14.90 a month, 30 sets, or a prepaid pass) or a credit pack (RM20 for 25 sets that never expire), paid through CHIP. Editing, exporting and printing stay unlimited and the library is never deleted. The tool credits the DSKP as its reference: *Rujukan: Dokumen Standard Kurikulum dan Pentaksiran (DSKP) KSSR Semakan 2017, Bahagian Pembangunan Kurikulum, Kementerian Pendidikan Malaysia.* Because the tool is now commercial, the copyright position must be reviewed and written permission from BPK sought before launch. See [the paid plans design](superpowers/specs/2026-12-22-pelan-berbayar-design.md).
- **No textbook content.** Themes are the project's own generic list, not textbook units. The AI writes original content and never reproduces textbook passages.
- **Structured output.** The AI fills typed content blocks. It never writes free-form documents. Layout is done by code.
- **Images on hold.** The first release is text-only. Every block has an image slot reserved for later.
- **Mascot.** Cikgu Aiman appears on screens only, never on printed documents.
- **Stack:** Next.js static export, Fastify API and worker, MySQL, all on Railway ([railway.md](railway.md)), with Cloudflare R2 for exported files.

## Glossary

| Term | Meaning |
|---|---|
| DSKP | Dokumen Standard Kurikulum dan Pentaksiran, the official curriculum document per subject and year |
| SK | Standard Kandungan, a broad content standard (e.g. 2.1 Asas membaca dan memahami) |
| SP | Standard Pembelajaran, a specific learning target under an SK (e.g. 2.1.1) |
| TP | Tahap Penguasaan, mastery levels 1 to 6 described per SK |
| KAK | Kandungan Asas Kurikulum, the core subset of standards for a year |
| Kemahiran | The five skill areas: 1 Mendengar dan Bertutur, 2 Membaca, 3 Menulis, 4 Seni Bahasa, 5 Tatabahasa |
| Tema | A context theme such as Kekeluargaan or Perpaduan |
| Jenis bahan | The four document types above |
| Blok | A typed unit of content inside a document, such as a passage or a multiple choice question |
| Salinan murid / guru | Pupil copy (no answers) and teacher copy (answers, SP and TP tags, teacher scripts) |
| Pustaka | The teacher's library of generated documents |

## Phasing

| Phase | Scope |
|---|---|
| Fasa 1 (MVP) | BM SK Tahun 1 to 3, Lembaran kerja and Bahan mengajar (text only), preview, PDF and DOCX, Google sign-in, daily quota (replaced by the set ledger in the paid plans project) |
| Pelan berbayar | Set ledger, free tier, Cikgu Plus and credit packs through CHIP, renewals, receipts by email, referrals and promo codes. Parent plan (Ibu Bapa Plus) screens come later |
| Fasa 2 | Soalan pentaksiran with TP targeting, Modul latihan, single-block regeneration |
| Fasa 3 | Tahun 4 to 6, BM SJK, other subjects, KP2027 curriculum data, images |
