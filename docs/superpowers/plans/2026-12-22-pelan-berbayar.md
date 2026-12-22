# Paid Plans Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users can buy Cikgu Plus (monthly card auto-renew or 1/3/12-month prepaid passes) or credit packs through CHIP, and every set given or used is tracked in a ledger.

**Architecture:** A ledger of expiring buckets (`kantung`) plus movement lines (`lejar`) replaces the daily counter as the gate on generation; the daily counter stays only as a safety cap. A `PintuBayar` interface wraps CHIP (with a fake for dev and tests); purchases are fulfilled idempotently from CHIP's callback after re-fetching the purchase. A periodic sweep in the existing worker grants monthly allowances, charges renewals, expires buckets and queues emails, which go out through a new `emel` lane of the job queue.

**Tech Stack:** TypeScript, Fastify, MySQL 8 (mysql2), Vitest, Next.js static export, CHIP Collect API, Resend HTTP API.

**Spec:** [docs/superpowers/specs/2026-12-22-pelan-berbayar-design.md](../specs/2026-12-22-pelan-berbayar-design.md). Screens: [design/screens/harga](../../../design/screens/harga), source in [design/source](../../../design/source).

## Global Constraints

- All user-facing text is Bahasa Melayu, short, as in the designs. Money shows as `RM14.90`.
- Money is stored and passed as integer sen. Prices come only from the catalogue in `packages/kongsi/src/pelan.ts`.
- Catalogue (draft prices): Cikgu Plus auto RM14.90/month; prepaid 1 month RM14.90, 3 months RM39.90, 12 months RM139. Ibu Bapa Plus auto RM19.90; prepaid RM19.90 / RM54.90 / RM189; `tersedia: false`. Pek kredit RM20 = 25 sets, never expires. Monthly allowance 30 sets.
- Free: 3 `set` + 10 `blok`, never expire, granted once per user.
- Daily safety cap `DAILY_LIMIT` default **15**. Paid block regeneration `BLOCK_REGEN_LIMIT` 40/day.
- Monthly allowance bucket expires at the end of the *following* period. Use order: soonest `luput_pada` first, `NULL` (never) last, then oldest id.
- Referral: +1 set to each side, never expires, when the referred user's first document completes; referrer max 20 a calendar month (Malaysian time).
- Founding: first 1,000 distinct users with a paid plan; keep launch price list (version `2026-12`) while continuous; lost on a gap or refund.
- Promo codes: first month of monthly auto-renew only; one plan per code; end date, use limit, one use per account; never combined with founding price.
- Renewal retry: one retry 3 days after a failure, then `tamat`. Reminders 7 days before an auto renewal or prepaid expiry.
- Callbacks: never trust the body; re-fetch the purchase from CHIP and check id, amount and status before granting.
- Dates: store `DATETIME(3)` in UTC; "month" and "today" are Malaysian (UTC+8), as `hariIni()` in [kuota.ts](../../../apps/api/src/kuota.ts).
- Migrations: append `002-pelan` to `MIGRASI` in [skema.ts](../../../apps/api/src/db/skema.ts); never edit `001-asas`.
- Without CHIP keys and outside production, the fake gateway is used; production refuses to start without `CHIP_BRAND_ID`, `CHIP_SECRET_KEY`, `CHIP_PUBLIC_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `BUSINESS_NAME`, `BUSINESS_SSM`.
- Ibu Bapa Plus and the landing/parent screens are out of scope; the catalogue entry exists but `POST /v1/pembayaran` rejects it while `tersedia` is false.

## Review Focus

1. **User returns from CHIP before the callback arrives** (or closes the tab): the return page shows "menunggu" and polls; the later callback still fulfils exactly once. Test in Task 5.
2. **Callback whose re-fetched purchase disagrees with our record** (other amount, not paid, unknown id): nothing is granted and the payment stays `menunggu`. Test in Task 5.
3. **Double-click on "Teruskan ke pembayaran"**: a second `POST /v1/pembayaran` for the same product within 30 minutes returns the existing pending checkout instead of creating a second purchase. Test in Task 5.
4. **A bucket expiring at this instant**: a bucket whose `luput_pada <= now` is never used, even before the expiry sweep runs. Test in Task 2.
5. **Daily cap reached while sets remain**: the error is the daily-cap message (429, `kod: 'had_harian'`), not "out of sets" (402, `kod: 'set_habis'`), so the UI doesn't push an upgrade the user doesn't need. Test in Task 3.

---

### Task 1: Plan catalogue and shared types

**Files:**
- Create: `packages/kongsi/src/pelan.ts`
- Modify: `packages/kongsi/src/index.ts` (export it), `packages/kongsi/src/kontrak.ts` (`Pengguna`)
- Test: `packages/kongsi/ujian/pelan.test.ts`

**Interfaces:**
- Produces:
  - `type IdPelan = 'cikgu_plus' | 'ibu_bapa_plus'`; `type Cara = 'auto' | 'prabayar'`; `type Bulan = 1 | 3 | 12`
  - `type Produk = { jenis: 'pelan'; pelan: IdPelan; cara: 'auto' } | { jenis: 'pelan'; pelan: IdPelan; cara: 'prabayar'; bulan: Bulan } | { jenis: 'pek' }`
  - `SkemaProduk` (zod) for request bodies
  - `const VERSI_HARGA_PELANCARAN = '2026-12'`; `const ELAUN_BULANAN = 30`; `const PEK = { set: 25, hargaSen: 2000 }`; `const PERCUMA = { set: 3, blok: 10 }`; `const HAD_PENGASAS = 1000`
  - `PELAN: Record<IdPelan, { nama: string; tersedia: boolean; harga: Record<string /* versi */, { autoSen: number; prabayarSen: Record<Bulan, number> }> }>`
  - `hargaSen(p: Produk, versi?: string): number`: price for a product at a price-list version (default the current one)
  - `labelProduk(p: Produk): string`: e.g. `"Cikgu Plus · 3 bulan"`, `"Pek kredit · 25 set"`
  - `interface BakiSet { jumlah: number; bulanan: { baki: number; diberi: number } | null; dibawa: number; kekal: number; luputPada: string | null; elaunSeterusnya: string | null; blok: { percumaBaki: number; berbayar: boolean } }`
  - `interface RingkasanPelan { pelan: IdPelan; cara: Cara; status: 'aktif' | 'batal' | 'gagal_bayar' | 'tamat'; tamatPada: string; pengasas: boolean; hargaSen: number; kadAkhir4: string | null }`
  - `Pengguna` replaces `kuota` with `baki: BakiSet`, `pelan: RingkasanPelan | null`, `kodRujukan: string`, `hadHarian: { had: number; guna: number }`

- [ ] **Step 1: Write failing tests** in `pelan.test.ts`:
  - `hargaSen({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' })` → `1490`; prabayar 3 → `3990`; 12 → `13900`; `{ jenis: 'pek' }` → `2000`; ibu_bapa_plus auto → `1990`, 12 → `18900`.
  - `PELAN.ibu_bapa_plus.tersedia === false`.
  - `SkemaProduk.parse({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 2 })` throws.
  - `labelProduk({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 12 })` → `'Cikgu Plus · 12 bulan'`.
- [ ] **Step 2: Run** `npx vitest run ujian/pelan.test.ts` in `packages/kongsi`; expect FAIL (module missing).
- [ ] **Step 3: Implement** `pelan.ts` and the `Pengguna` change. Fix the web compile by switching the four `kuota` reads ([page.tsx:18-27](../../../apps/web/src/app/page.tsx#L18), [jana/page.tsx:105](../../../apps/web/src/app/jana/page.tsx#L105), [profil/page.tsx:14-28](../../../apps/web/src/app/profil/page.tsx#L14), [pustaka/page.tsx:124](../../../apps/web/src/app/pustaka/page.tsx#L124)) to `baki.jumlah`; final screens come in Task 9.
- [ ] **Step 4: Run** `npm run typecheck` (root) and the kongsi tests; expect PASS. The API will not compile until Task 3 changes `profil()`; run kongsi + web typecheck only.
- [ ] **Step 5: Commit** `feat(kongsi): plan catalogue and balance types`.

### Task 2: Schema and set ledger

**Files:**
- Modify: `apps/api/src/db/skema.ts` (append migration `002-pelan`)
- Create: `apps/api/src/lejar.ts`
- Modify: `apps/api/ujian/bantu.ts` (`kosongkanPengguna` clears the new tables)
- Test: `apps/api/ujian/lejar.test.ts`

**Interfaces:**
- Migration `002-pelan` creates `langganan`, `pembayaran`, `kantung`, `lejar`, `kod_promo`, `kod_promo_guna`, `pengasas`, as in the spec's data model, plus:
  - `kantung.kunci_unik VARCHAR(80) NULL UNIQUE` (idempotent grants, e.g. `percuma:<user>`, `elaun:<langganan>:<YYYY-MM>`, `pek:<pembayaran>`, `rujukan:<referred>:<a|b>`, `pulang:<lejar id>`)
  - `lejar.kunci_unik VARCHAR(80) NULL UNIQUE` (idempotent refunds: `pulang:dok:<id>`, `pulang:kerja:<id>`), `lejar.kerja_id BIGINT NULL`, `lejar.dokumen_id CHAR(16) NULL`
  - `pengasas (pengguna_id INT PRIMARY KEY, nombor INT NOT NULL UNIQUE)`
  - `pengguna` adds `kod_rujukan CHAR(8) NULL UNIQUE`, `dirujuk_oleh INT NULL`
  - `kerja.dokumen_id` becomes NULL-able; `kerja.jenis` adds `'emel'`; `kerja.lorong` adds `'emel'`
  - Backfill: every existing user gets the free buckets and a referral code.
- Produces (in `lejar.ts`):
  - `type Unit = 'set' | 'blok'`; `type SumberKantung = 'percuma' | 'elaun' | 'pek' | 'rujukan' | 'pulang' | 'admin'`
  - `beriKantung(c: Sambungan, a: { penggunaId: number; unit: Unit; jumlah: number; sumber: SumberKantung; luputPada: Date | null; kunciUnik?: string; rujukan?: string; nota?: string }): Promise<number | null>`: returns the bucket id, or `null` if `kunciUnik` already exists
  - `ambil(c: PoolConnection, a: { penggunaId: number; unit: Unit; jumlah: number; dokumenId?: string; kerjaId?: number; kini?: Date }): Promise<boolean>`: must run inside a transaction
  - `pulang(pool: Pool, a: { kunciUnik: string; dokumenId?: string; kerjaId?: number; kini?: Date }): Promise<boolean>`: returns what the matching `guna` lines took, once
  - `luputkan(pool: Pool, kini?: Date): Promise<number>`
  - `bakiSet(db: Sambungan, penggunaId: number, kini?: Date): Promise<BakiSet>`: `elaunSeterusnya` and `blok.berbayar` are filled in by Task 3
  - `sediaPercuma(c: Sambungan, penggunaId: number): Promise<void>`: free buckets, key `percuma:<id>`

- [ ] **Step 1: Write failing tests** in `lejar.test.ts` (use `sediaPangkalan`, create users directly):
  - `'ambil mengambil yang paling awal luput dahulu, kekal paling akhir'`: buckets elaun(luput +30d, 5), pek(null, 10), pulang(luput +7d, 2); `ambil 4` → pulang 0, elaun 3, pek 10.
  - `'dua ambil serentak di hujung baki: hanya satu lepas'`: balance 1, two parallel `transaksi(ambil 1)` → exactly one `true`.
  - `'kantung yang luput pada saat ini tidak digunakan'`: `luputPada = kini` → `ambil` returns `false` (Review Focus 4).
  - `'pulang mengembalikan ke kantung asal sekali sahaja'`: take 3 across two buckets, `pulang` twice → second `false`; balances restored exactly.
  - `'pulang selepas kantung luput masuk kantung pulang 7 hari'`: original bucket expired → new `pulang` bucket, `luputPada = kini + 7d`.
  - `'bawa baki: elaun bulan lalu digunakan dahulu'`: two elaun buckets (expiring end of this period and of next) → the earlier one drains first.
  - `'luputkan menulis baris luput dan baki sifar'`.
  - `'beriKantung dengan kunci sama hanya sekali'`.
- [ ] **Step 2: Run** `npx vitest run ujian/lejar.test.ts` in `apps/api`; expect FAIL.
- [ ] **Step 3: Implement** the migration and `lejar.ts`. `ambil` selects the user's usable buckets of that unit `WHERE baki > 0 AND (luput_pada IS NULL OR luput_pada > ?) ORDER BY luput_pada IS NULL, luput_pada, id FOR UPDATE`, takes greedily, writes one `guna` line per bucket.
- [ ] **Step 4: Run** the lejar tests; expect PASS.
- [ ] **Step 5: Commit** `feat(api): plan tables and set ledger`.

### Task 3: Generation uses the ledger

**Files:**
- Modify: `apps/api/src/laluan/dokumen.ts:29-55,133-160`, `apps/api/src/laluan/auth.ts` (`profil`, `ciptaSesi`), `apps/api/src/pekerja/gelung.ts` (`kesanGagal`), `apps/api/src/kuota.ts`, `apps/api/src/http.ts`, `apps/api/src/konfig.ts`, `apps/api/.env.example`
- Create: `apps/api/src/bayar/akaun.ts`
- Test: `apps/api/ujian/api.test.ts` (update the quota tests), `apps/api/ujian/pekerja.test.ts`

**Interfaces:**
- Consumes: `ambil`, `pulang`, `bakiSet`, `sediaPercuma` (Task 2).
- Produces:
  - `akaun.ts`: `statusAkaun(db: Sambungan, penggunaId: number, kini?: Date): Promise<{ berbayar: boolean; langganan: Baris | null }>`. Paid means a subscription in `aktif`, `gagal_bayar`, or `batal` with `tamat_pada > kini`; or a non-zero `pek` balance.
  - `http.ts`: `setHabis(elaunSeterusnya: string | null) => RalatHttp(402, 'Set anda sudah habis.', { kod: 'set_habis', elaunSeterusnya })`; `kuotaHabis` becomes `RalatHttp(429, 'Had harian dicapai. Cuba lagi esok.', { kod: 'had_harian' })`
  - `profil()` returns the new `Pengguna` shape (Task 1)
  - `DAILY_LIMIT` default 15 in `konfig.ts`
- Rules:
  - Creating a document runs, in one transaction, the daily-cap `ambilKuota` and then `ambil({ unit: 'set', jumlah: kos, dokumenId })`.
  - A failed document calls `pulang({ kunciUnik: 'pulang:dok:<id>', dokumenId })`. Keep the `kuota_dipulangkan` flag flip and the daily-counter give-back.
  - Block regeneration on a paid account uses the daily `kiraan_blok`, as today. Otherwise it takes 1 `blok` from the ledger with `kerjaId`, and a failure refunds with `pulang:kerja:<id>`. The job's `muatan` records `{ dariLejar: true }` so `kesanGagal` knows which to refund.
  - `ciptaSesi` calls `sediaPercuma` and assigns `kod_rujukan` (8 chars, unambiguous alphabet) on first insert.

- [ ] **Step 1: Write failing tests** (api.test.ts):
  - `'pengguna baharu mendapat 3 set dan 10 blok percuma'`: `GET /v1/auth/me` → `baki.jumlah === 3`, `baki.blok.percumaBaki === 10`.
  - `'set keempat ditolak 402 set_habis'`.
  - `'had harian dicapai walaupun set masih ada: 429 had_harian'`: `konfigUjian({ hadHarian: 1 })`, user with a pek bucket of 10 → the second create is 429 with `kod: 'had_harian'` (Review Focus 5).
  - `'janaan gagal memulangkan set ke kantung asal'` (pekerja.test.ts: force the job to fail → balance back to 3).
  - `'akaun percuma jana semula blok guna kantung blok; gagal dipulangkan'`.
  - Existing concurrent-edge test updated: two creates with balance 1 → one 201, one 402.
- [ ] **Step 2: Run** `npx vitest run` in `apps/api` (MySQL running); expect the new tests FAIL.
- [ ] **Step 3: Implement** per Rules.
- [ ] **Step 4: Run** `npx tsc -p . && npx vitest run` in `apps/api`; expect all PASS.
- [ ] **Step 5: Commit** `feat(api): generation draws from the set ledger`.

### Task 4: CHIP gateway client and fake

**Files:**
- Create: `apps/api/src/bayar/pintu.ts` (interface), `apps/api/src/bayar/chip.ts`, `apps/api/src/bayar/palsu.ts`
- Modify: `apps/api/src/konfig.ts`, `apps/api/.env.example`, `apps/api/ujian/konfig.test.ts`
- Test: `apps/api/ujian/chip.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface BelianChip { id: string; status: string /* CHIP's, e.g. 'paid' */; amaunSen: number; rujukan: string; kaedah: string | null; tokenBerulang: boolean; kadAkhir4: string | null; kadTamat: string | null }
  export interface PintuBayar {
    ciptaBelian(a: { rujukan: string; amaunSen: number; emel: string; produk: string; simpanKad: boolean; urlBerjaya: string; urlGagal: string; urlPanggilan: string }): Promise<{ id: string; urlBayar: string }>
    dapatBelian(id: string): Promise<BelianChip>
    caj(tokenId: string, a: { rujukan: string; amaunSen: number; produk: string }): Promise<BelianChip>
    sahkanPanggilan(badanMentah: Buffer, tandatangan: string | undefined): boolean
  }
  export function chip(k: { brandId: string; rahsia: string; kunciAwam: string }, f?: typeof fetch): PintuBayar
  export function pintuPalsu(urlApi: string): PintuBayar & { tanda(id: string, hasil: 'paid' | 'error'): void }
  ```
- `Konfig` gains `chip: { brandId; rahsia; kunciAwam } | null`, `resend: { kunci; dari } | null`, `perniagaan: { nama; ssm }` (placeholders allowed outside production), and `serentak.emel` (default 2). `bacaKonfig` throws in production if any is missing.
- Before writing `chip.ts`, read CHIP's API docs (docs.chip-in.asia) and confirm: the purchase create body (`brand_id`, `client.email`, `purchase.products`, `reference`, `success_redirect`, `failure_redirect`, `success_callback`, `force_recurring`), the status values, where the card token and last 4 live, the charge endpoint `POST /purchases/{id}/charge/`, and the callback signature (`X-Signature`, RSA-SHA256 over the raw body with the company public key). Also record whether a card can be saved without a charge (spec: card replacement). Write what you confirm as a comment at the top of `chip.ts`.

- [ ] **Step 1: Write failing tests** with a stub `fetch`:
  - `'ciptaBelian menghantar amaun dalam sen dan force_recurring hanya jika simpanKad'`.
  - `'dapatBelian memetakan status, amaun dan kad'`.
  - `'sahkanPanggilan menerima tandatangan sah dan menolak badan yang diubah'` (generate an RSA key pair in the test).
  - `'konfig produksi tanpa kunci CHIP gagal bermula'`.
- [ ] **Step 2: Run** `npx vitest run ujian/chip.test.ts ujian/konfig.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** `chip.ts` (fetch with a 15 s timeout; non-2xx throws with CHIP's message) and `palsu.ts` (in-memory purchases; `urlBayar` points to `GET /v1/bayar/palsu/:id`, added in Task 5).
- [ ] **Step 4: Run** the tests; expect PASS.
- [ ] **Step 5: Commit** `feat(api): CHIP gateway client and dev fake`.

### Task 5: Buying and fulfilment

**Files:**
- Create: `apps/api/src/bayar/harga.ts`, `apps/api/src/bayar/tunai.ts`, `apps/api/src/laluan/bayar.ts`
- Modify: `apps/api/src/aplikasi.ts` (register routes; raw-body parser for the callback route; `Konteks` gains `pintu: PintuBayar`), `apps/api/src/http.ts`, `apps/api/src/pelayan.ts`, `apps/api/ujian/bantu.ts` (`aplikasiUjian` uses `pintuPalsu`)
- Test: `apps/api/ujian/bayar.test.ts`

**Interfaces:**
- Consumes: catalogue (Task 1), `beriKantung` (Task 2), `PintuBayar` (Task 4).
- Produces:
  - `harga.ts`: `hargakan(db: Sambungan, penggunaId: number, p: Produk, kodPromo?: string, kini?: Date): Promise<{ amaunSen: number; versiHarga: string; pengasas: boolean; mulaPada: Date; promoId: number | null; nota: string | null }>`. It applies the spec's "one subscription chain" rules:
    - auto while a prepaid pass is active is allowed only in its last 7 days and starts at its end
    - prepaid while auto is active cancels auto and starts at the paid period's end
    - founding price if the user is founding and continuous
    - promo only on `cara: 'auto'`, never with founding
    - otherwise throws `RalatHttp(409, …)` with a BM reason
  - `tunai.ts`: `tunaikan(ktx: Konteks, chipId: string, kini?: Date): Promise<'dibayar' | 'abai'>`. It re-fetches the purchase and checks `status === 'paid'`, the amount and the `rujukan` against our row. Then, in one transaction with the payment row locked:
    - mark `dibayar`
    - create or extend `langganan`
    - give the first `elaun` bucket (key `elaun:<langganan>:<YYYY-MM>`), or a `pek` bucket (key `pek:<pembayaran>`)
    - assign founding (`pengasas.nombor` = count + 1 under a lock, while ≤ 1000)
    - record promo use
    - set the receipt number `BC-<YYYY>-<id padded to 6>`
    - queue the receipt email (Task 7; until then a no-op hook `selepasBayar`)
  - Routes:
    - `GET /v1/pelan`: catalogue, founding places left, the user's current price version
    - `POST /v1/pembayaran { produk, kodPromo? }` → `{ id, urlBayar }`
    - `GET /v1/pembayaran/:id` → `{ status, produk, amaunSen, resit }`
    - `GET /v1/pembayaran`: history
    - `GET /v1/resit/:no`: HTML receipt with business name and SSM, owner or admin
    - `POST /v1/chip/callback`: verify the signature, call `tunaikan`, always 200 after verification
    - dev only (no CHIP keys and not production): `GET /v1/bayar/palsu/:id`, a minimal page with Bayar and Gagal buttons that marks the fake purchase and calls `tunaikan`, then redirects to the success or failure URL
  - Return URLs: `${urlWeb}/bayar/selesai/?id=<pembayaran id>`.

- [ ] **Step 1: Write failing tests** (bayar.test.ts, fake gateway):
  - `'beli pek: panggilan balik memberi 25 set sekali walaupun diulang'`.
  - `'status menunggu sebelum panggilan balik, dibayar selepasnya'` (Review Focus 1).
  - `'panggilan balik dengan amaun berbeza atau belum dibayar tidak memberi apa-apa'` (Review Focus 2).
  - `'klik dua kali memulangkan checkout yang sama dalam 30 minit'` (Review Focus 3).
  - `'Cikgu Plus bulanan: langganan aktif, elaun 30, tamat sebulan kemudian'`.
  - `'prabayar 3 bulan semasa pas aktif memanjangkan tarikh tamat'`.
  - `'auto semasa pas prabayar ditolak kecuali 7 hari terakhir; bermula pada tamat pas'`.
  - `'prabayar semasa auto aktif membatalkan auto'`.
  - `'promo RM1 hanya untuk auto, sekali seorang, tidak dengan harga pengasas'`.
  - `'pengasas ke-1000 dapat, ke-1001 tidak'` (seed `pengasas` with 999 rows).
  - `'Ibu Bapa Plus ditolak semasa tidak tersedia'`.
  - `'resit hanya untuk pemilik atau admin'`.
  - `'panggilan balik tanpa tandatangan sah 401'`.
- [ ] **Step 2: Run** `npx vitest run ujian/bayar.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** `harga.ts`, `tunai.ts`, `laluan/bayar.ts`.
- [ ] **Step 4: Run** `npx tsc -p . && npx vitest run`; expect PASS.
- [ ] **Step 5: Commit** `feat(api): buying plans and packs through CHIP`.

### Task 6: Subscription lifecycle sweep, cancel and card

**Files:**
- Create: `apps/api/src/bayar/kitaran.ts`
- Modify: `apps/api/src/laluan/bayar.ts`, `apps/api/src/pekerja.ts` (run the sweep every 15 minutes, `pintu` in the worker context), `apps/api/src/pekerja/gelung.ts` (`KonteksPekerja.pintu`)
- Test: `apps/api/ujian/kitaran.test.ts`

**Interfaces:**
- Consumes: `beriKantung`, `luputkan` (Task 2); `PintuBayar.caj` (Task 4); `tunaikan` (Task 5).
- Produces:
  - `sapuan(ktx: { pool: Pool; pintu: PintuBayar; konfig: Konfig }, kini?: Date): Promise<{ elaun: number; caj: number; gagal: number; tamat: number; luput: number; peringatan: number }>`. Every step is idempotent, so overlapping or repeated runs are safe:
    1. Grant due allowances for `aktif`/`batal` subscriptions whose `elaun_seterusnya <= kini` (key per month).
    2. Charge `auto` + `aktif` subscriptions whose period ends `<= kini` with `caj(token)`. Charge key `pembaharuan:<langganan>:<period end>` in a `pembayaran` row, created before calling CHIP. Success extends the period and grants the allowance. `invalid_recurring_token` or a failure sets `gagal_bayar` with `cuba_semula_pada = kini + 3d`.
    3. Retry `gagal_bayar` subscriptions due for retry once; a second failure sets `tamat`.
    4. `batal` subscriptions and prepaid passes past `tamat_pada` become `tamat`; founding is cleared on a gap.
    5. `luputkan`.
    6. Queue reminder emails at 7 days (keyed so each is sent once).
  - Routes:
    - `POST /v1/langganan/batal`: status `batal`, no refund, returns `RingkasanPelan`
    - `POST /v1/langganan/kad` → `{ urlBayar }`: if `gagal_bayar`, the purchase is that period's renewal; else pays the next period early, starting at the current period end; uses a zero-amount save instead if Task 4 confirmed CHIP supports it

- [ ] **Step 1: Write failing tests** with an injected `kini`:
  - `'pas 12 bulan memberi 12 elaun bulanan, satu setiap bulan'` (advance `kini` month by month).
  - `'sapuan dua kali pada hari pembaharuan mengecaj sekali'`.
  - `'caj gagal: gagal_bayar, cuba semula selepas 3 hari, kemudian tamat'`; benefits keep during grace; the allowance is given only on a successful charge.
  - `'batal: tiada caj lagi, akses hingga hujung tempoh, kemudian tamat'`.
  - `'elaun bulan lalu dibawa sebulan kemudian luput'`.
  - `'peringatan 7 hari dihantar sekali'`.
  - `'pengasas hilang selepas jurang'`.
- [ ] **Step 2: Run** `npx vitest run ujian/kitaran.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** `kitaran.ts` and the two routes; start the sweep in `pekerja.ts` (`setInterval`, first run at start, skipped while one is running).
- [ ] **Step 4: Run** `npx tsc -p . && npx vitest run`; expect PASS.
- [ ] **Step 5: Commit** `feat(api): renewals, allowances and expiry sweep`.

### Task 7: Email lane

**Files:**
- Create: `apps/api/src/emel/baris.ts`, `apps/api/src/emel/templat.ts`, `apps/api/src/emel/resend.ts`
- Modify: `apps/api/src/pekerja/baris.ts` (`Lorong` adds `'emel'`, `Kerja.jenis` adds `'emel'`, `dokumen_id: string | null`), `apps/api/src/pekerja/gelung.ts` (handler), `apps/api/src/pekerja.ts`, `apps/api/src/bayar/tunai.ts` and `kitaran.ts` (queue emails)
- Test: `apps/api/ujian/emel.test.ts`

**Interfaces:**
- Produces:
  - `type Templat = 'resit' | 'selamat_plus' | 'peringatan_pembaharuan' | 'pas_tamat' | 'kad_gagal'`
  - `barisEmel(c: Sambungan, a: { penggunaId: number; templat: Templat; data: Record<string, string | number>; kunciUnik: string }): Promise<void>`: inserts a `kerja` row in lane `emel` with `kunci_unik`, ignoring duplicates
  - `binaEmel(t: Templat, data): { subjek: string; html: string; teks: string }`: BM copy following [design/screens/harga/21–25](../../../design/screens/harga)
  - `penghantarResend(k: { kunci: string; dari: string }, f?: typeof fetch)` and `penghantarLog(log: Log)`, both `{ hantar(ke: string, e: { subjek; html; teks }): Promise<void> }`. Resend: `POST https://api.resend.com/emails` with a bearer key; confirm the body fields from Resend's docs before writing.

- [ ] **Step 1: Write failing tests**:
  - `'bayar pek beratur satu emel resit, sekali walaupun panggilan balik diulang'`.
  - `'tanpa kunci Resend emel ditulis ke log'`.
  - `'setiap templat ada subjek dan teks BM tanpa {placeholder} yang tertinggal'`.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement**; wire the worker to the `emel` lane (`serentak.emel`).
- [ ] **Step 4: Run** `npx tsc -p . && npx vitest run`; expect PASS.
- [ ] **Step 5: Commit** `feat(api): transactional email lane`.

### Task 8: Referrals, promo codes and admin

**Files:**
- Create: `apps/api/src/bayar/rujukan.ts`
- Modify: `apps/api/src/laluan/auth.ts` (accept `ruj` on `/v1/auth/google` and `/v1/auth/dev`; carry it through OAuth state; apply only on the first insert, never to oneself), `apps/api/src/pekerja/jana.ts` (after a successful `janaDokumen`, call `beriBonusRujukan`), `apps/api/src/laluan/bayar.ts`, `apps/api/src/laluan/admin.ts`
- Test: `apps/api/ujian/rujukan.test.ts`, additions to `apps/api/ujian/api.test.ts`

**Interfaces:**
- Produces:
  - `beriBonusRujukan(pool: Pool, penggunaId: number, kini?: Date): Promise<boolean>`: on the referred user's first `done` document, +1 to each side, keys `rujukan:<referred>:a|b`; skips the referrer's side once they have 20 in the Malaysian calendar month
  - `GET /v1/rujukan` → `{ kod, pautan: \`${urlWeb}/?ruj=<kod>\`, sertai: number, bonus: number }`
  - Admin:
    - `GET /v1/admin/pembayaran?halaman=`
    - `POST /v1/admin/kantung { penggunaId, jumlah, nota }`: grant with source `admin`, never expires
    - `POST /v1/admin/pembayaran/:id/pulang { nota }`: the spec's refund rule; zero that payment's buckets with `pelarasan` lines, end its period, remove founding; idempotent
    - `POST /v1/admin/kod-promo { kod, pelan, hargaSen, tamatPada, hadGuna }`

- [ ] **Step 1: Write failing tests**:
  - `'rakan dirujuk: kedua-dua dapat +1 selepas dokumen pertama siap, sekali sahaja'`.
  - `'penghad 20 sebulan untuk perujuk'`.
  - `'tidak boleh merujuk diri sendiri; ruj diabaikan untuk akaun sedia ada'`.
  - `'admin pulang bayaran: baki kantung bayaran itu sifar, tempoh tamat, pengasas dibuang'`.
  - `'bukan admin 403'` for each admin route.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx tsc -p . && npx vitest run`; expect PASS.
- [ ] **Step 5: Commit** `feat(api): referrals, promo codes and payment admin`.

### Task 9: Web screens

**Files:**
- Create:
  - pages: `apps/web/src/app/harga/page.tsx`, `apps/web/src/app/bayar/page.tsx`, `apps/web/src/app/bayar/selesai/page.tsx`, `apps/web/src/app/ajak/page.tsx`
  - components: `apps/web/src/komponen/MeterSet.tsx`, `apps/web/src/komponen/SetHabis.tsx`, `apps/web/src/komponen/BannerPelan.tsx`
  - helpers: `apps/web/src/lib/bayar.ts`
- Modify: `apps/web/src/app/page.tsx`, `apps/web/src/app/jana/page.tsx`, `apps/web/src/app/profil/page.tsx`, `apps/web/src/app/pustaka/page.tsx`, `apps/web/src/app/admin/page.tsx` (payments tab: list, manual grant, record refund, create promo), `apps/web/src/app/log-masuk/page.tsx` (pass `ruj` through), `apps/web/src/app/globals.css`
- Test: `apps/web/src/**/*.test.ts(x)` for `lib/bayar.ts`; e2e in Task 10

**Interfaces:**
- Consumes: the Task 1 types and the Task 5, 6 and 8 endpoints.
- Screens match these mockups, phone first:

| Screen | Mockup |
|---|---|
| `/harga` | `01-harga-fon`, `11-harga-web` |
| `/bayar?produk=` | `02-bayar-fon`, `12-bayar-web` |
| `/bayar/selesai?id=` (polls every 2 s while `menunggu`, up to 2 min, then shows the pending copy) | `03` / `04` / `05`, `13` / `14` / `15` |
| `SetHabis` dialog, opened on 402 `set_habis` from Jana | `06-habis-fon`, `07-habis-plus-fon`, `16-habis-web` |
| Pelan saya section in `/profil`, with cancel confirm | `08-pelan-fon`, `09-batal-fon`, `17-pelan-web` |
| `/ajak` | `10-ajak-fon`, `18-ajak-web` |
| `MeterSet`, full and compact | `19-meter` |
| `BannerPelan` | `20-banner` |

- `lib/bayar.ts`:
  - `rm(sen: number): string` → `"RM14.90"`
  - `produkDariQuery(q: URLSearchParams): Produk | null`
  - `teksMeter(b: BakiSet, pelan: RingkasanPelan | null): { tajuk: string; cip: string[] }`. Headline is monthly + rolled over; pack and referral sets go in a chip; free accounts show `"x daripada 3"`.
- The 429 `had_harian` keeps today's "Had harian dicapai. Cuba lagi esok." message and never opens `SetHabis`.
- Founding counter and other placeholders come from `GET /v1/pelan`.

- [ ] **Step 1: Write failing tests** for `lib/bayar.ts`: `rm(1490) === 'RM14.90'`, `rm(2000) === 'RM20.00'`; `teksMeter` for free, monthly-with-rollover-and-pack (`tajuk` `'24 set lagi bulan ini'`, chips `['Bulanan 18/30', 'Dibawa 6', 'Pek kredit 25']`) and zero.
- [ ] **Step 2: Run** `npx vitest run` in `apps/web`; expect FAIL.
- [ ] **Step 3: Implement** `lib/bayar.ts`, then the components and pages against the mockups.
- [ ] **Step 4: Run** `npx tsc --noEmit && npx vitest run && npx next build` in `apps/web`; expect PASS and every new route prerendered.
- [ ] **Step 5: Commit** `feat(web): pricing, payment and plan screens`.

### Task 10: End-to-end run and docs

**Files:**
- Create: `apps/web/e2e/bayar.mjs`; add the `"e2e:bayar"` script to `apps/web/package.json`
- Modify: [README.md](../../../README.md) (no longer "free"; new env vars; Resend and CHIP setup), [docs/README.md](../../README.md) (phasing and framing), [docs/backend.md](../../backend.md) (quota section points to the ledger), `apps/api/.env.example`

- [ ] **Step 1: Write** `e2e/bayar.mjs` in the style of `e2e/aliran.mjs`. A new dev user:
  1. Sees "3 daripada 3", generates 3 worksheets, and gets the `SetHabis` dialog on the 4th.
  2. Buys a pack through the fake checkout, lands on Berjaya, sees the meter at 25, and generates again.
  3. Opens Harga and buys Cikgu Plus monthly through the fake checkout, then sees Pelan saya with the next charge date.
  4. Cancels auto-renew and sees "Akses kekal hingga …".
- [ ] **Step 2: Run** with API, worker and web running: `npm run e2e:bayar -w apps/web`, plus the existing `npm run e2e -w apps/web` and `npm run e2e:admin -w apps/web`; expect all steps to pass. Fix defects in the task that owns them.
- [ ] **Step 3: Update** the docs listed above.
- [ ] **Step 4: Run** `npm run typecheck && npm test` at the root; expect PASS.
- [ ] **Step 5: Commit** `test(e2e): paid plan flows; docs: paid plans`.
