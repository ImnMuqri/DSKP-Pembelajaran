# Frontend

This document describes the web app teachers use: its screens, flows, design language and how it talks to the backend. The proposed visual design is in [../design](../design).

## 1. Principles

- **Bahasa Melayu throughout.** All interface text is in BM. DSKP terms (SK, SP, TP) are used as they are, because teachers already use them daily.
- **Phone first, desktop friendly.** Many teachers prepare material on their phones. Every screen must work at phone width: menus stack, toolbars wrap, wide content scrolls inside its own box.
- **Few clicks for repeat use.** Remember the teacher's last choices, prefill Tahun from the profile, and offer "Jana lagi dengan tetapan sama" (generate again with the same settings).
- **Show meaning, not just codes.** An SP code always appears with its full statement.
- **The mascot helps, it does not decorate.** Cikgu Aiman appears only where he gives a tip, explains a wait or confirms a result.

## 2. Stack

| Concern | Choice |
|---|---|
| Framework | Next.js (App Router) with React, written in TypeScript |
| Hosting | Railway (static export served by Caddy; see [railway.md](railway.md)) |
| Server state | A query cache (such as TanStack Query) for curriculum data, documents and job status |
| Local state | Component state for the wizard, mirrored into the URL so a half-finished request survives a refresh |
| Auth | Session cookie set by the API after Google sign-in. The frontend never handles Google tokens directly |
| Document preview | The same React block components used by the backend's PDF renderer, so the preview matches the print exactly |

## 3. Design language

**Look:** playful and warm, suited to a primary school context, but uncluttered.

| Element | Decision |
|---|---|
| Background | Pale lavender (#F4F1FC) |
| Primary | Royal blue (#3B32C8) for hero bands, links and selected states |
| Ink | Deep indigo (#1E1B4B) for text |
| Accents | Sun yellow (#FFC94A) for the main call to action, peach (#F7A47C), mint (#9ED9C3), lilac (#E2DCF7) to tell document types apart |
| Muted text | #5B5880, which passes 4.5:1 contrast on white |
| Headings | Fredoka |
| Body | Nunito |
| Shapes | Large rounded corners, pill buttons, wavy section dividers, soft cloud and star motifs in the hero bands |
| Primary button | Yellow pill with a darker yellow shadow underneath, so it reads as pressable |

**Colour per jenis**, used on cards, thumbnails and tags everywhere:

| Jenis | Colour |
|---|---|
| Lembaran kerja | Yellow |
| Bahan mengajar | Peach |
| Modul latihan | Mint |
| Soalan pentaksiran | Lilac |

**Selection rule:** a selected card, chip or row shows a filled tint background, a full border in the primary colour and a tick. A coloured bar on the left edge is never used.

**Printed documents use a different style** (see the layout rules in [backend.md](backend.md#9-rendering-and-export)): black and white, Andika or Century Gothic, no mascot.

## 4. Mascot: Cikgu Aiman

The mascot is a friendly male teacher in a light blue shirt with a name badge. Poses come from the approved character sheet ([../design/mascot](../design/mascot)). No new poses are drawn ad hoc. If a screen needs a pose that does not exist, it is added to the character sheet first.

| Pose | Where it appears | Sample line |
|---|---|---|
| Melambai (waving) | Utama hero, Log masuk | "Hai cikgu! Jom siapkan bahan hari ini." |
| Berfikir (thinking) | Menjana screen | "Sekejap ya cikgu, saya sedang susun soalan." |
| Ibu jari (thumbs up) | Result ready, answers checked | "Siap! Saya dah semak setiap jawapan dalam skema." |
| Membentang (presenting) | Onboarding, empty Pustaka, "Jana bahan baharu" card | "Pustaka cikgu masih kosong. Jom jana bahan pertama!" |
| Avatar | Tips, notifications, errors | "Tip: SP bertanda Disyorkan paling sesuai dengan tema." |

**Voice:** friendly and short. He calls the user "cikgu" and himself "saya". One or two sentences. Casual BM ("jom", "sekejap ya") with correct spelling, no abbreviations or mixed-language slang. Every line gives information or a next step.

## 5. Screen map

```
Log masuk → Onboarding (first time only) → Utama
Utama → Jana (wizard) → Menjana → Pratonton & Sunting
Utama → Pustaka → Pratonton & Sunting
Utama → Profil
Admin (separate area, admin role only)
```

Navigation is a white pill bar on desktop (Utama, Jana, Pustaka, plus the profile button) and a bottom bar on phones.

## 6. Screens

### Log masuk
- Hero with the value proposition ("Bahan mengajar ikut DSKP, siap dalam seminit") and three short selling points.
- Cikgu Aiman waving.
- One button: **Log masuk dengan Google**, using Google's official button asset in production. A hint suggests the DELIMa account (@moe-dl.edu.my).
- A privacy note: only name and email are used, Gmail and Drive are never read.
- Links to terms and privacy policy, and the DSKP reference line in the footer.

### Onboarding (first sign-in only, one screen)
- Nama (prefilled from Google), Nama sekolah (optional, printed on worksheet headers).
- Subjek: BM SK selected. Other subjects shown as "Akan datang".
- Tahun yang diajar: multi-select chips 1 to 6. Note that Tahun 1 to 3 are available now.
- **Mula guna** saves and goes to Utama. **Langkau dulu** skips. Everything is editable later in Profil.

### Utama (home)
- Greeting with the teacher's name and Cikgu Aiman waving.
- Main button **Jana bahan baharu** with the remaining daily quota under it.
- **Jana cepat:** four cards, one per jenis. Tapping one opens the wizard with the jenis already chosen.
- **Terkini:** the three most recent documents, plus "Jana lagi dengan tetapan sama", which opens the wizard at the options step with the last settings.

### Jana (wizard)

| Step | Screen | Controls |
|---|---|---|
| 1 | Jenis | Four large selectable cards, each with a description and an example |
| 2 to 4 | Tahun, Tema, Kemahiran (one screen) | Tahun chips (4 to 6 disabled as "Akan datang"), Tema cards, five Kemahiran chips |
| 5 | Pilih SP | Search by text or code, SK accordion, SP rows with full statements, "Disyorkan" tag for SPs mapped to the chosen tema, "Tunjuk semua SP" toggle, selection limit per jenis |
| 6 | Pilihan | Options for the chosen jenis (see below), then **Jana** |

Behaviour:
- A progress strip at the top shows finished steps as chips with ticks. Tapping a finished chip goes back to that step with choices kept.
- A summary card (Ringkasan) on the right, or below on phones, always shows the current selection.
- Choosing a different Tahun or Kemahiran clears SP choices that no longer belong to it, with a short notice.
- The SP list only shows SPs valid for the chosen Tahun and Kemahiran, and highlights those mapped to the chosen tema.

**Step 6 options per jenis**

| Jenis | Options |
|---|---|
| Lembaran kerja | Number of questions (stepper, 4 to 20), difficulty (Mudah, Sederhana, Mencabar), exercise types (default "Biar Cikgu Aiman pilih", otherwise only types allowed for the kemahiran and tahun), include skema, include Nama and Kelas header |
| Bahan mengajar | Sub-type: petikan bacaan, kad imbasan, nota tatabahasa, aktiviti mendengar, puisi |
| Modul latihan | One or more tema (multi-select at step 3), exercises per tema, cover page on or off |
| Soalan pentaksiran | Target TP levels (multi-select TP1 to TP6), format (objektif, subjektif, campuran), number of questions |

The **Jana** button shows how much quota the request uses ("Guna 1 daripada 8 janaan berbaki hari ini").

### Menjana (generating)
- Cikgu Aiman thinking, with a speech bubble.
- A progress bar and the job's real stages: *Menyediakan rangka*, *Menjana bahagian*, *Menyemak jawapan*. The stages come from the job status, not a fake timer.
- A note that it usually takes 30 to 60 seconds and the teacher can leave. The document will appear in Pustaka.
- On failure: a friendly message, **Cuba lagi**, and a note that the quota was not used.

### Pratonton & Sunting (preview and editor)
The screen where teachers spend the most time.
- Top bar: back, document title, "Disimpan" status, **Murid / Guru** toggle, **Muat turun** menu, more menu.
- Centre: an A4 page preview built from the document's blocks.
- **Murid / Guru toggle:** the teacher copy shows answers inline in bold italic, small SP and TP tags beside each question, and teacher-only blocks such as read-aloud scripts.
- **Tapping a block** selects it (dashed outline all round) and shows a toolbar: Sunting (edit text inline), Jana semula (regenerate), move up, move down, delete. Regenerate offers quick notes: "Lebih mudah", "Lebih mencabar", "Tukar perkataan", or free text.
- Side panel: Butiran (tahun, tema, kemahiran, SPs covered), a "Jawapan dah disemak" card with Cikgu Aiman's thumbs up, a rating (thumbs up or down) and **Laporkan kesilapan**.
- **Muat turun:** PDF Murid, PDF Guru, DOCX Murid, DOCX Guru.
- More menu: Gandakan (duplicate), Namakan semula, Laporkan kesilapan, Padam.
- Edits save automatically after a short pause.
- On phones the preview is full width, the side panel collapses below it, and the block toolbar opens as a bottom sheet.

### Pustaka (library)
- Search by title and filter chips by jenis, plus Tahun and Tema dropdowns.
- A grid of cards: a colour thumbnail per jenis, the jenis label, the title and "tema · time ago".
- The first card is always **Jana bahan baharu**, with Cikgu Aiman presenting.
- Titles are generated automatically (for example "Lembaran Kerja · Suku Kata · T1") and can be renamed.
- Empty state: Cikgu Aiman presenting, "Pustaka cikgu masih kosong. Jom jana bahan pertama!"

### Profil
Name, school, Tahun taught, today's quota usage, sign out.

### Admin (desktop only)
- **Kurikulum:** upload a curriculum JSON file, preview the differences against what is stored, then confirm the import.
- **Maklum balas:** reported errors and thumbs down ratings, each linking to the exact document and block.
- **Penggunaan:** generations per day and per jenis, failure rate, average generation time.

## 7. States every screen must handle

| State | Treatment |
|---|---|
| Loading | Skeleton shapes, not spinners |
| Empty | Mascot plus one clear next step |
| Error | Plain explanation in the mascot's voice plus a retry |
| Quota reached | The Jana button is disabled with "Had harian dicapai. Cuba lagi esok." |
| Offline | A banner. Edits queue and save when the connection returns |

## 8. Data and communication

- **Curriculum data** for a subject and Tahun is fetched once as a full tree (tema, kemahiran, SK, SP, TP and the tema to SP links) and cached. A whole Tahun is around 100 SPs, so the wizard filters locally and every step is instant.
- **Creating a document** sends the wizard selections. The API answers immediately with a document id.
- **Job progress** is checked every two seconds while the Menjana screen is open, stopping when the job is done or failed. Server-sent events can replace polling later without changing the screens.
- **Edits** are sent as the full updated block list after a short pause, and the server keeps the original AI output separately.
- **Export** asks the API for a file and receives a short-lived download link.
- **Session:** an HTTP-only cookie. An expired session sends the teacher back to Log masuk and returns them to where they were afterwards.

## 9. Block rendering

Documents are lists of sections, and sections are lists of typed blocks (see [backend.md](backend.md#6-content-blocks)). The frontend has one component per block type, each able to draw:

- the pupil view (empty answer spaces),
- the teacher view (answers, tags, teacher-only blocks),
- the edit view (inline text editing).

Answer space sizes (lines, box sizes, font size per Tahun) come from shared layout settings, the same ones the PDF renderer uses.

## 10. Accessibility

- Real buttons, links, inputs and labels, so everything works with a keyboard and screen readers.
- Icon-only buttons have spoken labels.
- Text contrast of at least 4.5:1, touch targets of at least 44 px.
- Selected states never rely on colour alone (tick plus border).
- Respect the reduced motion setting.

## 11. Measuring use

Track: wizard drop-off per step, time to first download, regenerate rate per block type, edit rate per block type, export format split, and ratings. Block types that teachers often regenerate or rewrite show where the AI needs work.

## 12. Open items

- Final product name (Bahan Cikgu is a placeholder).
- Final theme list, to be agreed with teachers.
- Option screens for Bahan mengajar, Modul latihan and Soalan pentaksiran (only Lembaran kerja is designed so far).
- Images, once the image approach is chosen.
