import { createSign, generateKeyPairSync } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { HAD_PENGASAS, type Produk, type RingkasanPelan } from '@bahan/kongsi'
import { vi } from 'vitest'
import { kait } from '../src/bayar/tunai.ts'
import { tambahBulan } from '../src/bayar/harga.ts'
import { chip } from '../src/bayar/chip.ts'
import { pintuPalsu } from '../src/bayar/palsu.ts'
import { laksana, pilih, satu } from '../src/db/pangkalan.ts'
import { aplikasiUjian, kosongkanPengguna, sediaPangkalan } from './bantu.ts'

let pool: Pool
let app: FastifyInstance
let pintu: ReturnType<typeof pintuPalsu>
let masuk: (emel: string, nama?: string) => Promise<{ sesi: string }>

const HARI = 86400_000
const PEK: Produk = { jenis: 'pek' }
const AUTO: Produk = { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' }
const pas = (bulan: 1 | 3 | 12): Produk => ({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan })

beforeAll(async () => {
  pool = await sediaPangkalan()
  ;({ app, pintu, masuk } = await aplikasiUjian(pool))
})
afterAll(async () => {
  await app?.close()
  await pool?.end()
})
beforeEach(async () => {
  await kosongkanPengguna(pool)
})

const idPengguna = async (emel: string) => Number((await satu(pool, 'SELECT id FROM pengguna WHERE emel=?', [emel]))!.id)

async function beli(sesi: string, produk: Produk, kodPromo?: string) {
  return app.inject({ method: 'POST', url: '/v1/pembayaran', cookies: { sesi }, payload: { produk, ...(kodPromo ? { kodPromo } : {}) } })
}
const chipId = async (id: number) => String((await satu(pool, 'SELECT chip_id FROM pembayaran WHERE id=?', [id]))!.chip_id)
const panggilBalik = (id: string) =>
  app.inject({ method: 'POST', url: '/v1/chip/callback', headers: { 'content-type': 'application/json', 'x-signature': 'palsu' }, payload: JSON.stringify({ id, status: 'paid' }) })

/** Beli dan bayar melalui panggilan balik. Pulangkan id pembayaran. */
async function beliBayar(sesi: string, produk: Produk, kodPromo?: string): Promise<number> {
  const r = await beli(sesi, produk, kodPromo)
  expect(r.statusCode, r.body).toBe(200)
  const { id } = r.json<{ id: number }>()
  const c = await chipId(id)
  pintu.tanda(c, 'paid')
  expect((await panggilBalik(c)).statusCode).toBe(200)
  return id
}
const status = async (sesi: string, id: number) => (await app.inject({ method: 'GET', url: `/v1/pembayaran/${id}`, cookies: { sesi } })).json<{ status: string; resit: string | null; amaunSen: number }>()
const langganan = (penggunaId: number) => pilih(pool, 'SELECT * FROM langganan WHERE pengguna_id=? ORDER BY id', [penggunaId])
const kantung = (penggunaId: number, sumber: string) => pilih(pool, 'SELECT * FROM kantung WHERE pengguna_id=? AND sumber=? ORDER BY id', [penggunaId, sumber])
const pelan = async (sesi: string) => (await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).json<{ pelan: RingkasanPelan | null }>().pelan

/** Sauh yang menjadikan tambahBulan(sauh, 1) tepat `tamat` (tempoh dikira daripada sauh, bukan dirantai). */
function jangkarBagi(tamat: Date): Date {
  let j = tambahBulan(tamat, -1)
  for (let d = 28; tambahBulan(j, 1).getTime() !== tamat.getTime() && d <= 31; d++) j = new Date(tamat.getTime() - d * HARI)
  return j
}

/** Langganan sedia ada terus dalam pangkalan, untuk menguji peraturan rantaian tanpa menunggu masa berlalu. */
async function sediaLangganan(penggunaId: number, a: { cara: 'auto' | 'prabayar'; tamatDalamHari: number; pengasas?: boolean; token?: string }) {
  const kini = Date.now()
  const tamat = new Date(kini + a.tamatDalamHari * HARI)
  // Sauh bagi satu bulan berbayar yang berakhir pada `tamat` (tempoh dikira daripada sauh, bukan dirantai).
  const jangkar = jangkarBagi(tamat)
  const h = await laksana(
    pool,
    `INSERT INTO langganan (pengguna_id, pelan, cara, status, mula_pada, tamat_pada, jangkar_pada, bulan_dibayar, elaun_n, elaun_seterusnya, token_chip, pengasas, versi_harga, harga_sen)
      VALUES (?, 'cikgu_plus', ?, 'aktif', ?, ?, ?, 1, 1, ?, ?, ?, '2026-12', 1490)`,
    [penggunaId, a.cara, new Date(kini - 20 * HARI), tamat, jangkar, tamat, a.token ?? null, a.pengasas ?? false],
  )
  return h.insertId
}

describe('beli dan tunaikan', () => {
  it('beli pek: panggilan balik memberi 25 set sekali walaupun diulang', async () => {
    const { sesi } = await masuk('pek@contoh.my')
    const p = await idPengguna('pek@contoh.my')
    const id = await beliBayar(sesi, PEK)
    const c = await chipId(id)
    expect((await panggilBalik(c)).statusCode).toBe(200)
    expect((await panggilBalik(c)).statusCode).toBe(200)
    const pek = await kantung(p, 'pek')
    expect(pek).toHaveLength(1)
    expect([Number(pek[0]!.diberi), pek[0]!.luput_pada]).toEqual([25, null])
    const b = await satu(pool, 'SELECT * FROM pembayaran WHERE id=?', [id])
    expect(b).toMatchObject({ status: 'dibayar', jumlah_sen: 2000, jenis: 'pek', kaedah: 'visa' })
    expect(b!.no_resit).toBe(`BC-${new Date(Date.now() + 8 * 3600_000).getUTCFullYear()}-${String(id).padStart(6, "0")}`)
    expect(await langganan(p)).toHaveLength(0)
  })

  it.each(['cleared', 'settled'] as const)('belian yang CHIP sudah gerakkan ke %s tetap ditunaikan', async (st) => {
    const { sesi } = await masuk(`pek-${st}@contoh.my`)
    const p = await idPengguna(`pek-${st}@contoh.my`)
    const r = await beli(sesi, PEK)
    expect(r.statusCode, r.body).toBe(200)
    const { id } = r.json<{ id: number }>()
    const c = await chipId(id)
    pintu.tanda(c, st)
    expect((await panggilBalik(c)).statusCode).toBe(200)
    expect(await satu(pool, 'SELECT status FROM pembayaran WHERE id=?', [id])).toMatchObject({ status: 'dibayar' })
    expect(await kantung(p, 'pek')).toHaveLength(1)
  })

  it('panggilan balik serentak memberi sekali sahaja', async () => {
    const { sesi } = await masuk('serentak@contoh.my')
    const p = await idPengguna('serentak@contoh.my')
    const id = (await beli(sesi, AUTO)).json<{ id: number }>().id
    const c = await chipId(id)
    pintu.tanda(c, 'paid')
    const r = await Promise.all([panggilBalik(c), panggilBalik(c), panggilBalik(c)])
    expect(r.map((x) => x.statusCode)).toEqual([200, 200, 200])
    expect(await langganan(p)).toHaveLength(1)
    expect(await kantung(p, 'elaun')).toHaveLength(1)
    expect(await pilih(pool, 'SELECT * FROM pengasas WHERE pengguna_id=?', [p])).toHaveLength(1)
  })

  it('status menunggu sebelum panggilan balik, dibayar selepasnya', async () => {
    const { sesi } = await masuk('status@contoh.my')
    const r = await beli(sesi, PEK)
    expect(r.statusCode).toBe(200)
    const { id, urlBayar } = r.json<{ id: number; urlBayar: string }>()
    expect(urlBayar).toContain('/v1/bayar/palsu/')
    expect(await status(sesi, id)).toMatchObject({ status: 'menunggu', resit: null, amaunSen: 2000 })
    // Pengguna kembali sebelum panggilan balik tiba: masih menunggu walaupun CHIP sudah dibayar.
    const c = await chipId(id)
    pintu.tanda(c, 'paid')
    expect((await status(sesi, id)).status).toBe('menunggu')
    await panggilBalik(c)
    const s = await status(sesi, id)
    expect(s.status).toBe('dibayar')
    expect(s.resit).toMatch(/^BC-\d{4}-\d{6}$/)
    // Pengguna lain tidak boleh melihatnya.
    const lain = await masuk('lain@contoh.my')
    expect((await app.inject({ method: 'GET', url: `/v1/pembayaran/${id}`, cookies: { sesi: lain.sesi } })).statusCode).toBe(404)
    // Sejarah.
    const sejarah = (await app.inject({ method: 'GET', url: '/v1/pembayaran', cookies: { sesi } })).json<{ id: number; status: string }[]>()
    expect(sejarah.map((x) => [x.id, x.status])).toEqual([[id, 'dibayar']])
  })

  it('panggilan balik dengan amaun berbeza atau belum dibayar tidak memberi apa-apa', async () => {
    const { sesi } = await masuk('beza@contoh.my')
    const p = await idPengguna('beza@contoh.my')
    // Belum dibayar di CHIP.
    const a = (await beli(sesi, PEK)).json<{ id: number }>().id
    expect((await panggilBalik(await chipId(a))).statusCode).toBe(200)
    expect((await status(sesi, a)).status).toBe('menunggu')
    // Dibayar, tetapi amaun CHIP berbeza daripada rekod kami.
    await laksana(pool, 'UPDATE pembayaran SET jumlah_sen=2500 WHERE id=?', [a])
    pintu.tanda(await chipId(a), 'paid')
    expect((await panggilBalik(await chipId(a))).statusCode).toBe(200)
    expect((await status(sesi, a)).status).toBe('menunggu')
    // Id yang tidak dikenali.
    expect((await panggilBalik('tiada-id-ini')).statusCode).toBe(200)
    expect(await kantung(p, 'pek')).toHaveLength(0)
    // Percubaan kad gagal di CHIP ('error') belum muktamad: kekal menunggu, tiada apa-apa diberi.
    const b = (await beli(sesi, pas(1))).json<{ id: number }>().id
    pintu.tanda(await chipId(b), 'error')
    await panggilBalik(await chipId(b))
    expect((await status(sesi, b)).status).toBe('menunggu')
    expect(await langganan(p)).toHaveLength(0)
  })

  it('klik dua kali memulangkan checkout yang sama dalam 30 minit', async () => {
    const { sesi } = await masuk('klik@contoh.my')
    const p = await idPengguna('klik@contoh.my')
    const [r1, r2] = await Promise.all([beli(sesi, pas(3)), beli(sesi, pas(3))])
    expect(r1.json()).toEqual(r2.json())
    // Produk lain: checkout baharu.
    const r3 = await beli(sesi, PEK)
    expect(r3.json<{ id: number }>().id).not.toBe(r1.json<{ id: number }>().id)
    // Selepas 30 minit: checkout baharu.
    await laksana(pool, 'UPDATE pembayaran SET dicipta_pada = dicipta_pada - INTERVAL 31 MINUTE WHERE pengguna_id=?', [p])
    const r4 = await beli(sesi, pas(3))
    expect(r4.json<{ id: number }>().id).not.toBe(r1.json<{ id: number }>().id)
    expect(await pilih(pool, 'SELECT id FROM pembayaran WHERE pengguna_id=?', [p])).toHaveLength(3)
  })
})

describe('rantaian langganan', () => {
  it('Cikgu Plus bulanan: langganan aktif, elaun 30, tamat sebulan kemudian', async () => {
    const { sesi } = await masuk('auto@contoh.my')
    const p = await idPengguna('auto@contoh.my')
    const sebelum = Date.now()
    const id = await beliBayar(sesi, AUTO)
    const [l] = await langganan(p)
    expect(l).toMatchObject({ pelan: 'cikgu_plus', cara: 'auto', status: 'aktif', harga_sen: 1490, kad_akhir4: '4242' })
    expect(l!.token_chip).toBe(await chipId(id))
    const tamat = new Date(l!.tamat_pada).getTime()
    expect(tamat - sebelum).toBeGreaterThan(27 * HARI)
    expect(tamat - sebelum).toBeLessThan(32 * HARI)
    expect(new Date(l!.elaun_seterusnya).getTime()).toBe(tamat)
    const elaun = await kantung(p, 'elaun')
    expect(elaun).toHaveLength(1)
    expect(Number(elaun[0]!.diberi)).toBe(30)
    expect(elaun[0]!.kunci_unik).toMatch(new RegExp(`^elaun:${l!.id}:0$`))
    // Luput pada hujung tempoh berikutnya (dua bulan).
    expect(new Date(elaun[0]!.luput_pada).getTime() - sebelum).toBeGreaterThan(58 * HARI)
    expect((await satu(pool, 'SELECT langganan_id FROM pembayaran WHERE id=?', [id]))!.langganan_id).toBe(l!.id)
    expect(await pelan(sesi)).toMatchObject({ pelan: 'cikgu_plus', cara: 'auto', status: 'aktif', hargaSen: 1490, kadAkhir4: '4242', pengasas: true })
    // Sudah melanggan auto: tidak boleh beli auto lagi.
    expect((await beli(sesi, AUTO)).statusCode).toBe(409)
  })

  it('prabayar 3 bulan semasa pas aktif memanjangkan tarikh tamat', async () => {
    const { sesi } = await masuk('pas@contoh.my')
    const p = await idPengguna('pas@contoh.my')
    await beliBayar(sesi, pas(1))
    const [l1] = await langganan(p)
    await beliBayar(sesi, pas(3))
    const semua = await langganan(p)
    expect(semua).toHaveLength(1)
    const l2 = semua[0]!
    const bulan = (a: Date, b: Date) => (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth()
    expect(bulan(new Date(l1!.tamat_pada), new Date(l2.tamat_pada))).toBe(3)
    expect(l2).toMatchObject({ cara: 'prabayar', status: 'aktif', harga_sen: 3990 })
    // Elaun bulan ini tidak diberi dua kali.
    expect(await kantung(p, 'elaun')).toHaveLength(1)
    expect((await pelan(sesi))!.hargaSen).toBe(3990)
  })

  it('auto semasa pas prabayar ditolak kecuali 7 hari terakhir; bermula pada tamat pas', async () => {
    const { sesi } = await masuk('tukar@contoh.my')
    const p = await idPengguna('tukar@contoh.my')
    const lid = await sediaLangganan(p, { cara: 'prabayar', tamatDalamHari: 10 })
    const r = await beli(sesi, AUTO)
    expect(r.statusCode).toBe(409)
    expect(r.json().ralat).toContain('7 hari')
    const tamatBaru = new Date(Date.now() + 5 * HARI)
    await laksana(pool, 'UPDATE langganan SET tamat_pada=?, elaun_seterusnya=?, jangkar_pada=? WHERE id=?', [tamatBaru, tamatBaru, jangkarBagi(tamatBaru), lid])
    const tamatPas = new Date((await satu(pool, 'SELECT tamat_pada FROM langganan WHERE id=?', [lid]))!.tamat_pada)
    const id = await beliBayar(sesi, AUTO)
    const b = await satu(pool, 'SELECT * FROM pembayaran WHERE id=?', [id])
    expect(new Date(b!.mula_pada).getTime()).toBe(tamatPas.getTime())
    expect(b!.nota).toContain('Bermula')
    const semua = await langganan(p)
    expect(semua).toHaveLength(1)
    expect(semua[0]).toMatchObject({ cara: 'auto', status: 'aktif', token_chip: await chipId(id) })
    expect(new Date(semua[0]!.tamat_pada).getTime() - tamatPas.getTime()).toBeGreaterThan(27 * HARI)
    // Elaun bulan auto pertama diberi oleh sapuan apabila pas tamat, bukan sekarang.
    expect(new Date(semua[0]!.elaun_seterusnya).getTime()).toBe(tamatPas.getTime())
    expect(await kantung(p, 'elaun')).toHaveLength(0)
  })

  it('prabayar semasa auto aktif membatalkan auto', async () => {
    const { sesi } = await masuk('henti@contoh.my')
    const p = await idPengguna('henti@contoh.my')
    await beliBayar(sesi, AUTO)
    const [l1] = await langganan(p)
    expect(l1!.token_chip).not.toBeNull()
    const r = await beli(sesi, pas(1))
    expect(r.statusCode).toBe(200)
    const id = r.json<{ id: number }>().id
    expect((await satu(pool, 'SELECT nota FROM pembayaran WHERE id=?', [id]))!.nota).toContain('Auto-baharu')
    const c = await chipId(id)
    pintu.tanda(c, 'paid')
    await panggilBalik(c)
    const semua = await langganan(p)
    expect(semua).toHaveLength(1)
    expect(semua[0]).toMatchObject({ cara: 'prabayar', status: 'aktif', token_chip: null, harga_sen: 1490 })
    expect(new Date(semua[0]!.tamat_pada).getTime()).toBeGreaterThan(new Date(l1!.tamat_pada).getTime() + 27 * HARI)
  })

  it('promo RM1 hanya untuk auto, sekali seorang, tidak dengan harga pengasas', async () => {
    await laksana(pool, `INSERT INTO kod_promo (kod, pelan, harga_bulan_pertama_sen, tamat_pada, had_guna) VALUES ('HARIGURU', 'cikgu_plus', 100, NOW(3) + INTERVAL 30 DAY, 100)`)
    const { sesi } = await masuk('promo@contoh.my')
    const p = await idPengguna('promo@contoh.my')
    expect((await beli(sesi, pas(1), 'HARIGURU')).statusCode).toBe(409)
    expect((await beli(sesi, PEK, 'HARIGURU')).statusCode).toBe(409)
    expect((await beli(sesi, AUTO, 'TIADA')).statusCode).toBe(409)
    const id = await beliBayar(sesi, AUTO, 'hariguru')
    expect((await satu(pool, 'SELECT jumlah_sen FROM pembayaran WHERE id=?', [id]))!.jumlah_sen).toBe(100)
    // Harga pembaharuan kekal harga katalog.
    expect((await langganan(p))[0]).toMatchObject({ harga_sen: 1490 })
    expect((await satu(pool, `SELECT kiraan_guna FROM kod_promo WHERE kod='HARIGURU'`))!.kiraan_guna).toBe(1)
    expect(await pilih(pool, 'SELECT * FROM kod_promo_guna WHERE pengguna_id=? AND pembayaran_id=?', [p, id])).toHaveLength(1)
    // Sekali seorang, walaupun selepas langganan tamat.
    await laksana(pool, `UPDATE langganan SET status='tamat', tamat_pada = NOW(3) - INTERVAL 1 DAY WHERE pengguna_id=?`, [p])
    const r = await beli(sesi, AUTO, 'HARIGURU')
    expect(r.statusCode).toBe(409)
    expect(r.json().ralat).toContain('sudah')
    // Ahli pengasas dengan rantaian berterusan tidak boleh menggabungkan promo.
    const pengasas = await masuk('pengasas@contoh.my')
    const pp = await idPengguna('pengasas@contoh.my')
    await laksana(pool, 'INSERT INTO pengasas (pengguna_id, nombor) VALUES (?, 500)', [pp])
    await sediaLangganan(pp, { cara: 'prabayar', tamatDalamHari: 3, pengasas: true })
    const rp = await beli(pengasas.sesi, AUTO, 'HARIGURU')
    expect(rp.statusCode).toBe(409)
    expect(rp.json().ralat).toContain('pengasas')
    expect((await beli(pengasas.sesi, AUTO)).statusCode).toBe(200)
  })

  it('pengasas ke-1000 dapat, ke-1001 tidak', async () => {
    const nilai = Array.from({ length: HAD_PENGASAS - 1 }, (_, i) => `('g-asas-${i}', 'asas${i}@contoh.my', 'Asas', JSON_ARRAY())`).join(',')
    await laksana(pool, `INSERT INTO pengguna (google_id, emel, nama, tahun) VALUES ${nilai}`)
    await laksana(pool, `INSERT INTO pengasas (pengguna_id, nombor) SELECT id, ROW_NUMBER() OVER (ORDER BY id) FROM pengguna WHERE google_id LIKE 'g-asas-%'`)
    const umum = async () => (await app.inject({ method: 'GET', url: '/v1/pelan' })).json<{ pengasasBaki: number }>()
    expect((await umum()).pengasasBaki).toBe(1)

    const a = await masuk('seribu@contoh.my')
    const b = await masuk('seribu1@contoh.my')
    await beliBayar(a.sesi, AUTO)
    await beliBayar(b.sesi, AUTO)
    const pa = await idPengguna('seribu@contoh.my')
    const pb = await idPengguna('seribu1@contoh.my')
    expect((await satu(pool, 'SELECT nombor FROM pengasas WHERE pengguna_id=?', [pa]))!.nombor).toBe(1000)
    expect(await satu(pool, 'SELECT nombor FROM pengasas WHERE pengguna_id=?', [pb])).toBeUndefined()
    expect((await langganan(pa))[0]).toMatchObject({ pengasas: 1, harga_kunci_sen: 1490, versi_harga: '2026-12' })
    expect((await langganan(pb))[0]).toMatchObject({ pengasas: 0, harga_kunci_sen: null })
    expect((await umum()).pengasasBaki).toBe(0)
    // Pek tidak dikira sebagai pelan.
    expect(await satu(pool, 'SELECT COUNT(*) n FROM pengasas')).toMatchObject({ n: 1000 })
  })

  it('kod promo: had guna, sekali seorang semasa menunggu, dan lebihan perlumbaan dicatat tetapi dipenuhi', async () => {
    await laksana(pool, `INSERT INTO kod_promo (kod, pelan, harga_bulan_pertama_sen, had_guna) VALUES ('TERHAD', 'cikgu_plus', 100, 1)`)
    const a = await masuk('had-a@contoh.my')
    const b = await masuk('had-b@contoh.my')
    const pb = await idPengguna('had-b@contoh.my')
    // B menunggu: mengira terhadap had, jadi A ditolak.
    const idB = (await beli(b.sesi, AUTO, 'TERHAD')).json<{ id: number }>().id
    const tolak = await beli(a.sesi, AUTO, 'TERHAD')
    expect(tolak.statusCode).toBe(409)
    expect(tolak.json().ralat).toContain('habis')
    // Akaun yang sama: checkout kedua dengan kod yang sama ditolak semasa yang pertama menunggu.
    await laksana(pool, 'UPDATE pembayaran SET respons_chip=NULL WHERE id=?', [idB])
    const dua = await beli(b.sesi, AUTO, 'TERHAD')
    expect(dua.statusCode).toBe(409)
    expect(dua.json().ralat).toContain('belum selesai')
    // Kod pada had (kiraan sudah penuh) ditolak.
    await laksana(pool, `UPDATE pembayaran SET status='gagal' WHERE id=?`, [idB])
    await laksana(pool, `UPDATE kod_promo SET kiraan_guna=1 WHERE kod='TERHAD'`)
    expect((await beli(a.sesi, AUTO, 'TERHAD')).statusCode).toBe(409)
    // Perlumbaan: dua checkout wujud sebelum had diturunkan; kedua-duanya dibayar dan dipenuhi, yang kedua dicatat.
    await laksana(pool, `UPDATE kod_promo SET kiraan_guna=0, had_guna=2 WHERE kod='TERHAD'`)
    const x = (await beli(a.sesi, AUTO, 'TERHAD')).json<{ id: number }>().id
    const y = (await beli(b.sesi, AUTO, 'TERHAD')).json<{ id: number }>().id
    await laksana(pool, `UPDATE kod_promo SET had_guna=1 WHERE kod='TERHAD'`)
    for (const id of [x, y]) {
      pintu.tanda(await chipId(id), 'paid')
      await panggilBalik(await chipId(id))
    }
    expect((await status(a.sesi, x)).status).toBe('dibayar')
    expect((await status(b.sesi, y)).status).toBe('dibayar')
    const nx = (await satu(pool, 'SELECT nota, jumlah_sen FROM pembayaran WHERE id=?', [x]))!
    const ny = (await satu(pool, 'SELECT nota, jumlah_sen FROM pembayaran WHERE id=?', [y]))!
    expect([nx.jumlah_sen, ny.jumlah_sen]).toEqual([100, 100])
    expect(nx.nota ?? '').not.toContain('Melebihi')
    expect(ny.nota).toContain('Melebihi had guna')
    expect((await satu(pool, `SELECT kiraan_guna FROM kod_promo WHERE kod='TERHAD'`))!.kiraan_guna).toBe(2)
    expect(await pilih(pool, 'SELECT 1 FROM kod_promo_guna WHERE pengguna_id=?', [pb])).toHaveLength(1)
  })

  it('kait selepas bayar dipanggil sekali sahaja walaupun panggilan balik serentak dan berulang', async () => {
    const { sesi } = await masuk('kait@contoh.my')
    const id = (await beli(sesi, PEK)).json<{ id: number }>().id
    const c = await chipId(id)
    pintu.tanda(c, 'paid')
    const intip = vi.spyOn(kait, 'selepasBayar')
    try {
      await Promise.all([panggilBalik(c), panggilBalik(c), panggilBalik(c)])
      await panggilBalik(c)
      expect(intip).toHaveBeenCalledTimes(1)
      expect(intip.mock.calls[0]![1]).toBe(id)
    } finally {
      intip.mockRestore()
    }
  })

  it('Ibu Bapa Plus ditolak semasa tidak tersedia', async () => {
    const { sesi } = await masuk('ibubapa@contoh.my')
    const r = await beli(sesi, { jenis: 'pelan', pelan: 'ibu_bapa_plus', cara: 'auto' })
    expect(r.statusCode).toBe(409)
    expect(await pilih(pool, 'SELECT id FROM pembayaran')).toHaveLength(0)
    const katalog = (await app.inject({ method: 'GET', url: '/v1/pelan' })).json<{ pelan: Record<string, { tersedia: boolean; autoSen: number }> }>()
    expect(katalog.pelan.ibu_bapa_plus!.tersedia).toBe(false)
    expect(katalog.pelan.cikgu_plus!.autoSen).toBe(1490)
  })
})

describe('sebut harga sebelum bayar', () => {
  type Sebut = { amaunSen: number; mulaPada: string; nota: string | null; seterusnyaSen: number | null; seterusnyaPada: string | null }
  const sebut = (sesi: string | undefined, produk: Produk, kodPromo?: string) =>
    app.inject({ method: 'POST', url: '/v1/pembayaran/sebut-harga', ...(sesi ? { cookies: { sesi } } : {}), payload: { produk, ...(kodPromo ? { kodPromo } : {}) } })

  it('harga, promo, tarikh mula dan caj seterusnya sama dengan yang akan dicaj, tanpa mencipta bayaran', async () => {
    await laksana(pool, `INSERT INTO kod_promo (kod, pelan, harga_bulan_pertama_sen, tamat_pada, had_guna) VALUES ('GURU1', 'cikgu_plus', 100, NOW(3) + INTERVAL 30 DAY, 100)`)
    const { sesi } = await masuk('sebut@contoh.my')
    const p = await idPengguna('sebut@contoh.my')
    expect((await sebut(undefined, AUTO)).statusCode).toBe(401)

    const sebelum = Date.now()
    const a = await sebut(sesi, AUTO)
    expect(a.statusCode, a.body).toBe(200)
    const qa = a.json<Sebut>()
    expect(qa).toMatchObject({ amaunSen: 1490, seterusnyaSen: 1490, nota: null })
    expect(new Date(qa.mulaPada).getTime()).toBeGreaterThanOrEqual(sebelum - 1000)
    expect(new Date(qa.seterusnyaPada!).getTime()).toBe(tambahBulan(new Date(qa.mulaPada), 1).getTime())

    const promo = (await sebut(sesi, AUTO, 'guru1')).json<Sebut>()
    expect(promo).toMatchObject({ amaunSen: 100, seterusnyaSen: 1490 })
    const salah = await sebut(sesi, AUTO, 'TIADA')
    expect(salah.statusCode).toBe(409)
    expect(salah.json().ralat).toContain('promo')
    expect((await sebut(sesi, pas(3))).json<Sebut>()).toMatchObject({ amaunSen: 3990, seterusnyaSen: null, seterusnyaPada: null })
    expect((await sebut(sesi, PEK)).json<Sebut>()).toMatchObject({ amaunSen: 2000, seterusnyaSen: null })
    expect(await pilih(pool, 'SELECT id FROM pembayaran WHERE pengguna_id=?', [p])).toHaveLength(0)

    // Auto aktif: pas prabayar menghentikan auto-baharu dan bermula pada hujung tempoh; notis itu dipaparkan sebelum bayar.
    await beliBayar(sesi, AUTO)
    const [l] = await langganan(p)
    const qp = (await sebut(sesi, pas(1))).json<Sebut>()
    expect(qp.nota).toContain('Auto-baharu akan dihentikan')
    expect(new Date(qp.mulaPada).getTime()).toBe(new Date(l!.tamat_pada).getTime())
    expect((await sebut(sesi, AUTO)).statusCode).toBe(409)
  })

  it('checkout promo yang belum selesai: sebut harga sama dengan checkout itu (kembali dari CHIP), bukan 409', async () => {
    await laksana(pool, `INSERT INTO kod_promo (kod, pelan, harga_bulan_pertama_sen, tamat_pada, had_guna) VALUES ('GURU2', 'cikgu_plus', 100, NOW(3) + INTERVAL 30 DAY, 100)`)
    const { sesi } = await masuk('sebutsama@contoh.my')
    const r = await beli(sesi, AUTO, 'GURU2')
    expect(r.statusCode, r.body).toBe(200)
    const q = await sebut(sesi, AUTO, 'GURU2')
    expect(q.statusCode, q.body).toBe(200)
    expect(q.json<Sebut>()).toMatchObject({ amaunSen: 100, seterusnyaSen: 1490 })
    // Butang yang sama memulangkan checkout itu.
    expect((await beli(sesi, AUTO, 'GURU2')).json()).toEqual(r.json())
  })

  it('auto semasa pas: bulan pertama bermula pada tamat pas, caj seterusnya sebulan selepas itu', async () => {
    const { sesi } = await masuk('sebutpas@contoh.my')
    const p = await idPengguna('sebutpas@contoh.my')
    const lid = await sediaLangganan(p, { cara: 'prabayar', tamatDalamHari: 5 })
    const l = (await satu(pool, 'SELECT tamat_pada, jangkar_pada FROM langganan WHERE id=?', [lid]))!
    const q = (await sebut(sesi, AUTO)).json<Sebut>()
    expect(new Date(q.mulaPada).getTime()).toBe(new Date(l.tamat_pada).getTime())
    // Sama dengan tarikh tamat yang akan ditetapkan semasa pemenuhan (dikira daripada sauh rantaian).
    expect(new Date(q.seterusnyaPada!).getTime()).toBe(tambahBulan(new Date(l.jangkar_pada), 2).getTime())
    expect(q.nota).toContain('Bermula')
  })
})

describe('resit dan panggilan balik', () => {
  it('resit hanya untuk pemilik atau admin', async () => {
    const { sesi } = await masuk('resit@contoh.my', 'Cikgu Resit')
    const id = await beliBayar(sesi, PEK)
    const { resit } = await status(sesi, id)
    const r = await app.inject({ method: 'GET', url: `/v1/resit/${resit}`, cookies: { sesi } })
    expect(r.statusCode).toBe(200)
    expect(r.headers['content-type']).toContain('text/html')
    expect(r.body).toContain(resit!)
    expect(r.body).toContain('Bahan Cikgu (pembangunan)')
    expect(r.body).toContain('000000-X')
    expect(r.body).toContain('RM20.00')
    const lain = await masuk('bukan@contoh.my')
    expect((await app.inject({ method: 'GET', url: `/v1/resit/${resit}`, cookies: { sesi: lain.sesi } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: `/v1/resit/${resit}` })).statusCode).toBe(401)
    const admin = await masuk('admin@contoh.my')
    await laksana(pool, `UPDATE pengguna SET peranan='admin' WHERE emel='admin@contoh.my'`)
    expect((await app.inject({ method: 'GET', url: `/v1/resit/${resit}`, cookies: { sesi: admin.sesi } })).statusCode).toBe(200)
  })

  it('panggilan balik tanpa tandatangan sah 401', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const kunciAwam = publicKey.export({ type: 'spki', format: 'pem' }) as string
    const benar = await aplikasiUjian(pool, {}, { pintu: chip({ brandId: 'b', rahsia: 's', kunciAwam }) })
    try {
      const badan = JSON.stringify({ id: 'tidak-dikenali', status: 'paid' })
      const tanda = createSign('RSA-SHA256').update(badan).sign(privateKey, 'base64')
      const hantar = (t?: string, b = badan) =>
        benar.app.inject({ method: 'POST', url: '/v1/chip/callback', headers: { 'content-type': 'application/json', ...(t ? { 'x-signature': t } : {}) }, payload: b })
      expect((await hantar()).statusCode).toBe(401)
      expect((await hantar(tanda, badan.replace('paid', 'pa1d'))).statusCode).toBe(401)
      expect((await hantar(Buffer.from('x').toString('base64'))).statusCode).toBe(401)
      // Badan mentah yang tepat disahkan; id yang tidak dikenali tidak memberi apa-apa tetapi tetap 200.
      expect((await hantar(tanda)).statusCode).toBe(200)
      // Laluan palsu tidak wujud apabila pintu sebenar digunakan.
      expect((await benar.app.inject({ method: 'GET', url: '/v1/bayar/palsu/x' })).statusCode).toBe(404)
    } finally {
      await benar.app.close()
    }
  })

  it('halaman bayar palsu menanda dan menunaikan, kemudian kembali ke web', async () => {
    const { sesi } = await masuk('palsu@contoh.my')
    const { id, urlBayar } = (await beli(sesi, PEK)).json<{ id: number; urlBayar: string }>()
    const laluan = new URL(urlBayar).pathname
    const halaman = await app.inject({ method: 'GET', url: laluan })
    expect(halaman.statusCode).toBe(200)
    expect(halaman.body).toContain('Bayar')
    const r = await app.inject({ method: 'GET', url: `${laluan}?hasil=paid` })
    expect(r.statusCode).toBe(302)
    expect(r.headers.location).toBe(`http://localhost:3000/bayar/selesai/?id=${id}`)
    expect((await status(sesi, id)).status).toBe('dibayar')
  })
})
