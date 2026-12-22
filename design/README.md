# Proposed design

The proposed UI for Bahan Cikgu, made as a Claude Design canvas. The screens follow the flow in [../docs/frontend.md](../docs/frontend.md).

- **[screens](screens)**: a screenshot of every screen, in flow order. Teacher screens at the top level, plus [ibu-bapa](screens/ibu-bapa) for the parent path and [harga](screens/harga) for pricing, payment and plan management.
- **[mascot](mascot)**: the Cikgu Aiman character sheet and the cut-out poses used in the app.
- **[source](source)**: the design canvas source files (one file per screen plus the canvas layout). Images in them point to files uploaded to the canvas.

The screenshots use a fallback font. The design itself uses Fredoka for headings and Nunito for body text, loaded from Google Fonts.

## Screens

### Landing page

Hero with a sample worksheet, the four document types, three steps, a live pupil and teacher copy switch, DSKP alignment, FAQ and a closing call to action.

<img src="screens/00-landing.png" alt="Landing page" width="420">

## Teacher (cikgu)

### Auth

| | |
|---|---|
| **Log masuk**: Google sign-in, value proposition, Cikgu Aiman waving | **Onboarding**: name, school, subject and Tahun taught |
| ![Log masuk](screens/01-log-masuk.png) | ![Onboarding](screens/02-onboarding.png) |

### Main screens

| | |
|---|---|
| **Utama**: greeting, quota, quick start per jenis, recent documents | **Pustaka**: library with filters and colour-coded document cards |
| ![Utama](screens/03-utama.png) | ![Pustaka](screens/10-pustaka.png) |
| **Pratonton & Sunting**: A4 preview, pupil and teacher toggle, block toolbar, answer check card | **Menjana**: real job stages while the document is generated |
| ![Pratonton](screens/09-pratonton-sunting.png) | ![Menjana](screens/08-menjana.png) |

### Jana (wizard)

| | |
|---|---|
| **1 · Jenis**: four selectable document types | **2 to 4 · Tahun, Tema, Kemahiran** on one screen |
| ![Jenis](screens/04-jana-1-jenis.png) | ![Tahun, tema, kemahiran](screens/05-jana-2-4-tahun-tema-kemahiran.png) |
| **5 · Pilih SP**: search, SK accordion, recommended SPs | **6 · Pilihan**: options for Lembaran kerja |
| ![Pilih SP](screens/06-jana-5-pilih-sp.png) | ![Pilihan](screens/07-jana-6-pilihan.png) |

## Parent (ibu bapa)

Parents generate practice for their own child, mostly on a phone in the evening. No curriculum jargon: topics are plain-word picture cards, and the answer key leaves out SP and TP tags. Cikgu Aiman calls the parent by name, never "cikgu".

### Phone (390px)

<table><tr><td valign="top" width="210"><b>1 · Log masuk (role choice)</b><br><img src="screens/ibu-bapa/01-log-masuk-fon.png" alt="1 · Log masuk (role choice)" width="200"></td><td valign="top" width="210"><b>2 · Onboarding</b><br><img src="screens/ibu-bapa/02-onboard-fon.png" alt="2 · Onboarding" width="200"></td><td valign="top" width="210"><b>3 · Utama</b><br><img src="screens/ibu-bapa/04-utama-fon.png" alt="3 · Utama" width="200"></td><td valign="top" width="210"><b>4 · Buat latihan</b><br><img src="screens/ibu-bapa/07-buat-fon.png" alt="4 · Buat latihan" width="200"></td></tr><tr><td valign="top" width="210"><b>5 · Menyediakan</b><br><img src="screens/ibu-bapa/08-menjana-fon.png" alt="5 · Menyediakan" width="200"></td><td valign="top" width="210"><b>6 · Siap, baki rendah</b><br><img src="screens/ibu-bapa/10-hasil-fon.png" alt="6 · Siap, baki rendah" width="200"></td><td valign="top" width="210"><b>7 · Kuota habis</b><br><img src="screens/ibu-bapa/11-naik-taraf-fon.png" alt="7 · Kuota habis" width="200"></td><td valign="top" width="210"><b>8a · Tiada latihan</b><br><img src="screens/ibu-bapa/05-kosong-fon.png" alt="8a · Tiada latihan" width="200"></td></tr><tr><td valign="top" width="210"><b>8b · Tiada anak</b><br><img src="screens/ibu-bapa/03-tiada-anak-fon.png" alt="8b · Tiada anak" width="200"></td><td valign="top" width="210"><b>Memuatkan</b><br><img src="screens/ibu-bapa/06-memuat-fon.png" alt="Memuatkan" width="200"></td><td valign="top" width="210"><b>Ralat</b><br><img src="screens/ibu-bapa/09-gagal-fon.png" alt="Ralat" width="200"></td></tr></table>

### Desktop

<table><tr><td valign="top" width="310"><b>1 · Log masuk</b><br><img src="screens/ibu-bapa/12-log-masuk-web.png" alt="1 · Log masuk" width="300"></td><td valign="top" width="310"><b>2 · Onboarding</b><br><img src="screens/ibu-bapa/13-onboard-web.png" alt="2 · Onboarding" width="300"></td></tr><tr><td valign="top" width="310"><b>3 · Utama</b><br><img src="screens/ibu-bapa/14-utama-web.png" alt="3 · Utama" width="300"></td><td valign="top" width="310"><b>8a · Tiada latihan</b><br><img src="screens/ibu-bapa/15-kosong-web.png" alt="8a · Tiada latihan" width="300"></td></tr><tr><td valign="top" width="310"><b>4 · Buat latihan</b><br><img src="screens/ibu-bapa/16-buat-web.png" alt="4 · Buat latihan" width="300"></td><td valign="top" width="310"><b>5 · Menyediakan</b><br><img src="screens/ibu-bapa/17-menjana-web.png" alt="5 · Menyediakan" width="300"></td></tr><tr><td valign="top" width="310"><b>6 · Siap</b><br><img src="screens/ibu-bapa/18-hasil-web.png" alt="6 · Siap" width="300"></td><td valign="top" width="310"><b>7 · Kuota habis</b><br><img src="screens/ibu-bapa/19-naik-taraf-web.png" alt="7 · Kuota habis" width="300"></td></tr></table>

## Pricing, payment and plan management

Generous and honest: no fake countdowns, no hidden cancel, no pre-ticked upsells. Payment hands off to CHIP's hosted page. Monthly auto-renew is card only; FPX, DuitNow QR and e-wallets are one-off prepaid passes and credit packs.

| Plan | Monthly | Prepaid | Includes |
|---|---|---|---|
| Percuma | RM0 | | 3 complete sets once at sign-up, 10 single-question regenerations |
| Cikgu Plus | RM14.90/bln | 3 bln RM39.90 · 12 bln RM139 | 30 sets a month, all 4 document types, unused balance rolls over 1 month |
| Ibu Bapa Plus | RM19.90/bln | 3 bln RM54.90 · 12 bln RM189 | 30 worksheets a month, up to 3 children, answer key every time |
| Pek kredit | | RM20 = 25 sets | Never expire, top up any plan |

Prices are drafts. In the generator they live in one table, so changing a number updates every screen.

### Phone (390px)

<table><tr><td valign="top" width="210"><b>1 · Harga</b><br><img src="screens/harga/01-harga-fon.png" alt="1 · Harga" width="200"></td><td valign="top" width="210"><b>2 · Cara bayar</b><br><img src="screens/harga/02-bayar-fon.png" alt="2 · Cara bayar" width="200"></td><td valign="top" width="210"><b>3a · Berjaya</b><br><img src="screens/harga/03-berjaya-fon.png" alt="3a · Berjaya" width="200"></td><td valign="top" width="210"><b>3b · Menunggu FPX</b><br><img src="screens/harga/04-menunggu-fon.png" alt="3b · Menunggu FPX" width="200"></td></tr><tr><td valign="top" width="210"><b>3c · Tidak berjaya</b><br><img src="screens/harga/05-gagal-fon.png" alt="3c · Tidak berjaya" width="200"></td><td valign="top" width="210"><b>5 · Habis kuota, ibu bapa</b><br><img src="screens/harga/06-habis-fon.png" alt="5 · Habis kuota, ibu bapa" width="200"></td><td valign="top" width="210"><b>5 · Habis kuota, cikgu Plus</b><br><img src="screens/harga/07-habis-plus-fon.png" alt="5 · Habis kuota, cikgu Plus" width="200"></td><td valign="top" width="210"><b>6 · Pelan saya</b><br><img src="screens/harga/08-pelan-fon.png" alt="6 · Pelan saya" width="200"></td></tr><tr><td valign="top" width="210"><b>6 · Sahkan batal</b><br><img src="screens/harga/09-batal-fon.png" alt="6 · Sahkan batal" width="200"></td><td valign="top" width="210"><b>8 · Ajak rakan</b><br><img src="screens/harga/10-ajak-fon.png" alt="8 · Ajak rakan" width="200"></td></tr></table>

### Desktop

<table><tr><td valign="top" width="310"><b>1 · Harga</b><br><img src="screens/harga/11-harga-web.png" alt="1 · Harga" width="300"></td><td valign="top" width="310"><b>2 · Cara bayar</b><br><img src="screens/harga/12-bayar-web.png" alt="2 · Cara bayar" width="300"></td></tr><tr><td valign="top" width="310"><b>3a · Berjaya</b><br><img src="screens/harga/13-berjaya-web.png" alt="3a · Berjaya" width="300"></td><td valign="top" width="310"><b>3b · Menunggu FPX</b><br><img src="screens/harga/14-menunggu-web.png" alt="3b · Menunggu FPX" width="300"></td></tr><tr><td valign="top" width="310"><b>3c · Tidak berjaya</b><br><img src="screens/harga/15-gagal-web.png" alt="3c · Tidak berjaya" width="300"></td><td valign="top" width="310"><b>5 · Habis kuota</b><br><img src="screens/harga/16-habis-web.png" alt="5 · Habis kuota" width="300"></td></tr><tr><td valign="top" width="310"><b>6 · Pelan saya</b><br><img src="screens/harga/17-pelan-web.png" alt="6 · Pelan saya" width="300"></td><td valign="top" width="310"><b>8 · Ajak rakan</b><br><img src="screens/harga/18-ajak-web.png" alt="8 · Ajak rakan" width="300"></td></tr></table>

### Components

**4 · Meter kuota** in every state (free, plenty, low, zero), full and compact:

<img src="screens/harga/19-meter.png" alt="Meter kuota" width="760">

**7 · Banner pelan**: prepaid pass ending in 7 days, card renewal failed, plan ended:

<img src="screens/harga/20-banner.png" alt="Banner pelan" width="760">

### 9 · Emails

<table><tr><td valign="top" width="180"><b>Resit</b><br><img src="screens/harga/21-emel-resit.png" alt="Resit" width="170"></td><td valign="top" width="180"><b>Peringatan pembaharuan</b><br><img src="screens/harga/22-emel-peringatan.png" alt="Peringatan pembaharuan" width="170"></td><td valign="top" width="180"><b>Pas hampir tamat</b><br><img src="screens/harga/23-emel-pas.png" alt="Pas hampir tamat" width="170"></td><td valign="top" width="180"><b>Kad gagal</b><br><img src="screens/harga/24-emel-kad-gagal.png" alt="Kad gagal" width="170"></td><td valign="top" width="180"><b>Selamat datang ke Plus</b><br><img src="screens/harga/25-emel-selamat.png" alt="Selamat datang ke Plus" width="170"></td></tr></table>

## Mascot

![Cikgu Aiman](screens/11-maskot-cikgu-aiman.png)

## Design rules

- Lavender background, royal blue hero bands with clouds and wavy dividers, sun yellow main buttons.
- One colour per jenis: yellow for Lembaran kerja, peach for Bahan mengajar, mint for Modul latihan, lilac for Soalan pentaksiran.
- Selected items get a tinted fill, a full border and a tick. Never a coloured left edge.
- Cikgu Aiman appears only where he helps: a tip, a wait, a confirmation, an empty state. Never on printed documents. He says "cikgu" to teachers and uses the parent's name with parents. Only the five existing poses are used.
- Cancel is as easy to find as upgrade. Prices and allowances sit in one obvious place on each card.
- Text colours pass 4.5:1 contrast and tap targets are at least 44px.

## Not designed yet

- Option screens for Bahan mengajar, Modul latihan and Soalan pentaksiran (teacher).
- Admin.
- Phone mockups of the teacher screens (they are built to reflow; the parent and pricing screens have phone mockups).
- The teacher Utama still shows the old daily quota text instead of the allowance meter, and the landing page still links to the teacher-only Log masuk instead of the role-choice one.

Placeholders in square brackets are to be filled in: SP statements and SK titles from the DSKP, the founding subscriber counter, the domain in referral links and email senders, receipt numbers and the company address.
