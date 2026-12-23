# DSKP Pembelajaran

A web tool that helps Malaysian primary school teachers generate teaching materials aligned with the DSKP: worksheets, teaching materials, practice modules and assessment questions, each with a pupil copy and a teacher copy. Every new teacher gets 3 free sets; more come from the Cikgu Plus plan (monthly or prepaid) or a credit pack.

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

## Bayaran dan e-mel

Semua pemboleh ubah dalam jadual di bawah (kecuali `EMAIL_CONCURRENCY` dan `DAILY_LIMIT`) wajib dalam produksi.

Pelan berbayar (Cikgu Plus bulanan atau prabayar) dan pek kredit dibayar melalui [CHIP](https://www.chip-in.asia). E-mel transaksi (resit, peringatan) dihantar melalui [Resend](https://resend.com). Pemboleh ubah persekitaran dalam `apps/api/.env` (lihat `.env.example`):

| Pemboleh ubah | Fungsi |
|---|---|
| `CHIP_BRAND_ID`, `CHIP_SECRET_KEY` | Akaun CHIP untuk mencipta bayaran dan mengecaj kad tersimpan |
| `CHIP_PUBLIC_KEY` | Kunci awam CHIP (PEM) untuk mengesahkan tandatangan panggilan balik: hasil `GET /public_key/` (bukan kunci webhook) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Akaun Resend dan alamat penghantar (domain mesti disahkan di Resend) |
| `BUSINESS_NAME`, `BUSINESS_SSM` | Butiran perniagaan pada resit |
| `EMAIL_CONCURRENCY` | Bilangan e-mel serentak oleh pekerja (lalai 2) |
| `DAILY_LIMIT` | Had keselamatan harian (lalai 15 mata sehari, semua pelan) |

Persediaan CHIP: cipta akaun di CHIP, salin Brand ID dan Secret Key, kemudian ambil kunci awam dengan `GET https://gate.chip-in.asia/api/v1/public_key/` (pengepala `Authorization: Bearer <Secret Key>`) dan simpan PEM itu sebagai `CHIP_PUBLIC_KEY` (pemisah baris sebagai `\n` dalam `.env`). Jangan daftarkan webhook di CHIP: setiap belian menghantar URL panggilan baliknya sendiri (`<API_URL>/v1/chip/callback`, sebagai `success_callback`), dan webhook CHIP ditandatangani dengan kunci lain, jadi penghantarannya akan ditolak. Dalam produksi API enggan bermula jika `CHIP_PUBLIC_KEY` bukan kunci PEM yang sah; di luar produksi ralat itu dilog. Jika panggilan balik tidak tiba, pekerja menyemak semula bayaran yang masih menunggu dengan CHIP (5 minit hingga 48 jam selepas dicipta), dan admin boleh menekan "Semak CHIP" pada bayaran itu. Persediaan Resend: cipta akaun, sahkan domain penghantar, dan cipta kunci API.

Tanpa kunci CHIP, di luar produksi, pintu bayar palsu digunakan: butang "Bayar" pada halaman pembayaran palsu menandakan bayaran berjaya, jadi seluruh aliran berjalan secara tempatan. Di luar produksi, tanpa `RESEND_API_KEY`, e-mel hanya ditulis ke log. Dalam produksi, API enggan bermula tanpa `CHIP_BRAND_ID`, `CHIP_SECRET_KEY`, `CHIP_PUBLIC_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `BUSINESS_NAME` dan `BUSINESS_SSM`.

## Pelancaran

Web, API, pekerja dan MySQL dilancarkan di Railway. Langkah, pemboleh ubah dan susunan pelancaran pertama: [docs/railway.md](docs/railway.md).

## Ujian

- `npm run typecheck` dan `npm test`
- Dengan ketiga-tiga proses berjalan: `npm run e2e -w apps/web` `npm run e2e:admin -w apps/web` dan `npm run e2e:bayar -w apps/web` (aliran berbayar melalui pintu bayar palsu)
