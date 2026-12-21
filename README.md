# DSKP Pembelajaran

A free web tool that helps Malaysian primary school teachers generate teaching materials aligned with the DSKP: worksheets, teaching materials, practice modules and assessment questions, each with a pupil copy and a teacher copy.

The first release covers Bahasa Melayu SK, Tahun 1 to 3, based on DSKP KSSR (Semakan 2017).

- **[docs](docs)**: system design ([overview](docs/README.md), [frontend](docs/frontend.md), [backend](docs/backend.md))
- **[design](design)**: proposed UI design and the Cikgu Aiman mascot

*Rujukan: Dokumen Standard Kurikulum dan Pentaksiran (DSKP) KSSR Semakan 2017, Bahagian Pembangunan Kurikulum, Kementerian Pendidikan Malaysia.*

## Jalankan secara tempatan

Perlu Node 22+ dan MySQL 8.

```sh
npm install
docker run -d --name bahancikgu-mysql -e MYSQL_ROOT_PASSWORD=root -e MYSQL_DATABASE=bahancikgu -p 127.0.0.1:3307:3306 mysql:8
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
npm run migrasi
npm run kurikulum:import -- --sahkan
npm run pelayar:pasang -w apps/api   # Chromium untuk PDF
```

Kemudian, dalam tiga terminal: `npm run dev:api`, `npm run dev:pekerja`, `npm run dev:web`, dan buka http://localhost:3000.

Tanpa `ANTHROPIC_API_KEY`, pekerja menggunakan kandungan contoh. Untuk menjadikan pengguna admin: `npm run jadi-admin -w apps/api -- <emel>`.

## Ujian

- `npm run typecheck` dan `npm test`
- Dengan ketiga-tiga proses berjalan: `npm run e2e -w apps/web` dan `npm run e2e:admin -w apps/web`
