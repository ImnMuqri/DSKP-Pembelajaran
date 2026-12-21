# Proposed design

The proposed UI for Bahan Cikgu, made as a Claude Design canvas. The screens follow the flow in [../docs/frontend.md](../docs/frontend.md).

- **[screens](screens)**: a screenshot of every screen, in flow order.
- **[mascot](mascot)**: the Cikgu Aiman character sheet and the cut-out poses used in the app.
- **[source](source)**: the design canvas source files (one file per screen plus the canvas layout). Images in them point to files uploaded to the canvas.

The screenshots use a fallback font. The design itself uses Fredoka for headings and Nunito for body text, loaded from Google Fonts.

## Screens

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

### Mascot

![Cikgu Aiman](screens/11-maskot-cikgu-aiman.png)

## Design rules

- Lavender background, royal blue hero bands with clouds and wavy dividers, sun yellow main buttons.
- One colour per jenis: yellow for Lembaran kerja, peach for Bahan mengajar, mint for Modul latihan, lilac for Soalan pentaksiran.
- Selected items get a tinted fill, a full border and a tick. Never a coloured left edge.
- Cikgu Aiman appears only where he helps: a tip, a wait, a confirmation, an empty state. Never on printed documents.

## Not designed yet

- Option screens for Bahan mengajar, Modul latihan and Soalan pentaksiran.
- Profil and Admin.
- Phone layouts (the screens are built to reflow, but no phone mockups were made).

The placeholder text in square brackets (SP statements, SK titles) is to be replaced with real DSKP data.
