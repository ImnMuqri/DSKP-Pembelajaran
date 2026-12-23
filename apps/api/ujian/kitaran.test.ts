import type { FastifyInstance } from 'fastify'
import type { Pool } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HAD_PENGASAS, type Produk, type RingkasanPelan } from '@bahan/kongsi'
import { langgananSemasa } from '../src/bayar/akaun.ts'
import { tambahBulan } from '../src/bayar/harga.ts'
import { sapuan } from '../src/bayar/kitaran.ts'
import { pintuPalsu } from '../src/bayar/palsu.ts'
import { kait, tunaikan } from '../src/bayar/tunai.ts'
import { catatPulang } from '../src/bayar/pulang.ts'
import type { Konfig } from '../src/konfig.ts'
import { laksana, pilih, satu } from '../src/db/pangkalan.ts'
import { aplikasiUjian, kosongkanPengguna, sediaPangkalan } from './bantu.ts'

let pool: Pool
let app: FastifyInstance
let pintu: ReturnType<typeof pintuPalsu>
let konfig: Konfig
let masuk: (emel: string, nama?: string) => Promise<{ sesi: string }>

const HARI = 86400_000
const AUTO: Produk = { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' }
const pas = (bulan: 1 | 3 | 12): Produk => ({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan })

beforeAll(async () => {
  pool = await sediaPangkalan()
  ;({ app, pintu, masuk, konfig } = await aplikasiUjian(pool))
})
afterAll(async () => {
  await app?.close()
  await pool?.end()
})
beforeEach(async () => {
  vi.restoreAllMocks()
  await kosongkanPengguna(pool)
})

const sapu = (kini: Date) => sapuan({ pool, pintu, konfig }, kini)
const idPengguna = async (emel: string) => Number((await satu(pool, 'SELECT id FROM pengguna WHERE emel=?', [emel]))!.id)
const chipId = async (id: number) => String((await satu(pool, 'SELECT chip_id FROM pembayaran WHERE id=?', [id]))!.chip_id)
const panggilBalik = (id: string) =>
  app.inject({ method: 'POST', url: '/v1/chip/callback', headers: { 'content-type': 'application/json', 'x-signature': 'palsu' }, payload: JSON.stringify({ id, status: 'paid' }) })

async function beliBayar(sesi: string, produk: Produk): Promise<number> {
  const r = await app.inject({ method: 'POST', url: '/v1/pembayaran', cookies: { sesi }, payload: { produk } })
  expect(r.statusCode, r.body).toBe(200)
  const { id } = r.json<{ id: number }>()
  const c = await chipId(id)
  pintu.tanda(c, 'paid')
  expect((await panggilBalik(c)).statusCode).toBe(200)
  return id
}
/** Pengguna baharu dengan satu langganan dibeli melalui laluan sebenar. */
async function pelanggan(emel: string, produk: Produk, kiniBeli?: Date) {
  const { sesi } = await masuk(emel)
  const id = await idPengguna(emel)
  if (kiniBeli) {
    // Tarikh beli tetap (jam sebenar tidak digunakan): bayar terus melalui tunaikan.
    const r = await app.inject({ method: 'POST', url: '/v1/pembayaran', cookies: { sesi }, payload: { produk } })
    const c = await chipId(r.json<{ id: number }>().id)
    pintu.tanda(c, 'paid')
    await tunaikan({ pool, pintu }, c, kiniBeli)
  } else await beliBayar(sesi, produk)
  const l = (await langganan(id))[0]!
  return { sesi, id, langgananId: Number(l.id), tamat: new Date(l.tamat_pada), mula: new Date(l.mula_pada) }
}
const langganan = (penggunaId: number) => pilih(pool, 'SELECT * FROM langganan WHERE pengguna_id=? ORDER BY id', [penggunaId])
const elaun = (penggunaId: number) => pilih(pool, `SELECT * FROM kantung WHERE pengguna_id=? AND sumber='elaun' ORDER BY id`, [penggunaId])
const bayaranBaharu = (langgananId: number) => pilih(pool, `SELECT * FROM pembayaran WHERE langganan_id=? AND jenis='pembaharuan' ORDER BY id`, [langgananId])
const l1 = async (id: number) => (await langganan(id))[0]!

describe('sapuan: elaun bulanan', () => {
  it('pas 12 bulan memberi 12 elaun bulanan, satu setiap bulan', async () => {
    const p = await pelanggan('pas12@contoh.my', pas(12), new Date('2027-01-31T00:00:00Z'))
    expect(await elaun(p.id)).toHaveLength(1)
    for (let n = 1; n <= 11; n++) {
      await sapu(new Date(tambahBulan(p.mula, n).getTime() + 1000))
      expect(await elaun(p.id), `bulan ${n}`).toHaveLength(n + 1)
    }
    // Tempoh tamat: tiada elaun ke-13 (31 Jan 2028 ialah hujung, bukan 28 Jan), dan langganan tamat.
    await sapu(new Date(tambahBulan(p.mula, 12).getTime() + 1000))
    expect(await elaun(p.id)).toHaveLength(12)
    expect((await l1(p.id)).status).toBe('tamat')
    expect((await elaun(p.id)).map((k) => k.kunci_unik)).toEqual(Array.from({ length: 12 }, (_, n) => `elaun:${p.langgananId}:${n}`))
  })

  it('pas 3 bulan dari 30 Januari memberi 3 elaun; sapuan terlewat dan berulang tidak menambah', async () => {
    const p = await pelanggan('pas3@contoh.my', pas(3), new Date('2027-01-30T02:00:00Z'))
    const lewat = new Date('2027-05-15T00:00:00Z')
    await sapu(lewat)
    await sapu(lewat)
    expect(await elaun(p.id)).toHaveLength(3)
  })

  it('auto dari 31 Januari 23:00Z: satu elaun bagi setiap tempoh dibayar, tiada yang hilang', async () => {
    const p = await pelanggan('auto31@contoh.my', AUTO, new Date('2027-01-31T23:00:00Z'))
    for (let n = 1; n <= 4; n++) {
      const h = await sapu(new Date(tambahBulan(p.mula, n).getTime() + 1000))
      expect(h.caj, `tempoh ${n}`).toBe(1)
      expect(await elaun(p.id)).toHaveLength(n + 1)
    }
    const l = await l1(p.id)
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(p.mula, 5).getTime())
  })

  it('elaun bulan lalu dibawa sebulan kemudian luput', async () => {
    const p = await pelanggan('bawa@contoh.my', AUTO)
    await sapu(p.tamat) // pembaharuan pertama
    expect(await elaun(p.id)).toHaveLength(2)
    const [bulan1, bulan2] = await elaun(p.id)
    expect(new Date(bulan1!.luput_pada).getTime()).toBe(tambahBulan(p.mula, 2).getTime())
    expect(Number(bulan1!.baki)).toBe(30)
    // Pembaharuan kedua: bulan 1 sudah luput, bulan 2 dibawa.
    const kedua = (await l1(p.id)).tamat_pada
    await sapu(new Date(kedua))
    const [a, b, c] = await elaun(p.id)
    expect(Number(a!.baki)).toBe(0)
    expect(Number(b!.baki)).toBe(30)
    expect(Number(c!.baki)).toBe(30)
    expect(await satu(pool, `SELECT 1 ada FROM lejar WHERE kantung_id=? AND sebab='luput'`, [a!.id])).toBeTruthy()
    expect(bulan2).toBeTruthy()
  })
})

describe('sapuan: pembaharuan', () => {
  it('sapuan dua kali pada hari pembaharuan mengecaj sekali', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('dua@contoh.my', AUTO)
    const [h1, h2] = [await sapu(p.tamat), await sapu(p.tamat)]
    expect(h1.caj).toBe(1)
    expect(h2.caj).toBe(0)
    expect(caj).toHaveBeenCalledTimes(1)
    const baru = await bayaranBaharu(p.langgananId)
    expect(baru).toHaveLength(1)
    expect(baru[0]).toMatchObject({ status: 'dibayar', jumlah_sen: 1490, kunci_unik: `pembaharuan:${p.langgananId}:${p.tamat.toISOString()}` })
    expect(baru[0]!.chip_id).toBeTruthy()
    expect(baru[0]!.no_resit).toMatch(/^BC-/)
    const l = await l1(p.id)
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(p.mula, 2).getTime())
    expect(l.status).toBe('aktif')
    expect(await elaun(p.id)).toHaveLength(2)
  })

  it('sapuan serentak mengecaj sekali', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('serentak@contoh.my', AUTO)
    await Promise.all([sapu(p.tamat), sapu(p.tamat), sapu(p.tamat)])
    expect(caj).toHaveBeenCalledTimes(1)
    expect(await elaun(p.id)).toHaveLength(2)
  })

  it('panggilan balik selepas caj segerak tidak memberi dua kali', async () => {
    const p = await pelanggan('balik@contoh.my', AUTO)
    await sapu(p.tamat)
    const [baru] = await bayaranBaharu(p.langgananId)
    expect((await panggilBalik(String(baru!.chip_id))).statusCode).toBe(200)
    expect(await elaun(p.id)).toHaveLength(2)
    expect(new Date((await l1(p.id)).tamat_pada).getTime()).toBe(tambahBulan(p.mula, 2).getTime())
  })

  it('caj gagal: gagal_bayar, cuba semula selepas 3 hari, kemudian tamat', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('gagal@contoh.my', AUTO)
    pintu.gagalkanCajSeterusnya('invalid_recurring_token')
    const h = await sapu(p.tamat)
    expect(h).toMatchObject({ caj: 0, gagal: 1 })
    let l = await l1(p.id)
    expect(l.status).toBe('gagal_bayar')
    expect(new Date(l.cuba_semula_pada).getTime()).toBe(p.tamat.getTime() + 3 * HARI)
    // Baris bayaran gagal membawa id CHIP.
    const [gagal] = await bayaranBaharu(p.langgananId)
    expect(gagal).toMatchObject({ status: 'gagal' })
    expect(gagal!.chip_id).toBeTruthy()
    // Faedah kekal semasa tempoh bertangguh, elaun tidak diberi.
    expect(await langgananSemasa(pool, p.id, new Date(p.tamat.getTime() + 2 * HARI))).toBeTruthy()
    expect(await elaun(p.id)).toHaveLength(1)
    // Sebelum 3 hari: tiada percubaan.
    await sapu(new Date(p.tamat.getTime() + 2 * HARI))
    expect(caj).toHaveBeenCalledTimes(1)
    // Percubaan semula gagal: tamat.
    pintu.gagalkanCajSeterusnya('invalid_recurring_token')
    const kedua = await sapu(new Date(p.tamat.getTime() + 3 * HARI))
    expect(kedua.tamat).toBe(1)
    expect(caj).toHaveBeenCalledTimes(2)
    l = await l1(p.id)
    expect(l.status).toBe('tamat')
    expect(await elaun(p.id)).toHaveLength(1)
    expect(await langgananSemasa(pool, p.id, new Date(p.tamat.getTime() + 3 * HARI))).toBeNull()
    await sapu(new Date(p.tamat.getTime() + 10 * HARI))
    expect(caj).toHaveBeenCalledTimes(2)
    expect(await bayaranBaharu(p.langgananId)).toHaveLength(2)
  })

  it('percubaan semula berjaya selepas gagal memulihkan langganan dan memberi elaun', async () => {
    const p = await pelanggan('pulih@contoh.my', AUTO)
    pintu.gagalkanCajSeterusnya()
    await sapu(p.tamat)
    expect((await l1(p.id)).status).toBe('gagal_bayar')
    const h = await sapu(new Date(p.tamat.getTime() + 3 * HARI))
    expect(h.caj).toBe(1)
    const l = await l1(p.id)
    expect(l.status).toBe('aktif')
    expect(l.cuba_semula_pada).toBeNull()
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(p.mula, 2).getTime())
    expect(await elaun(p.id)).toHaveLength(2)
  })

  it('kad dibuka kemudian cuba semula berjalan: sapuan tidak mengecaj, dan bayaran kad yang sampai kemudian dihormati', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('kadbuka@contoh.my', AUTO)
    pintu.gagalkanCajSeterusnya()
    await sapu(p.tamat)
    expect((await l1(p.id)).status).toBe('gagal_bayar')
    const r = await app.inject({ method: 'POST', url: '/v1/langganan/kad', cookies: { sesi: p.sesi } })
    expect(r.statusCode, r.body).toBe(200)
    const retry = new Date(p.tamat.getTime() + 3 * HARI)
    const h = await sapu(retry)
    expect(h.caj).toBe(0)
    expect(caj).toHaveBeenCalledTimes(1)
    expect((await l1(p.id)).status).toBe('gagal_bayar')
    // Checkout yang sudah lama ditinggalkan tidak lagi menghalang percubaan semula: ia berjaya.
    const kad = (await bayaranBaharu(p.langgananId)).at(-1)!
    await laksana(pool, 'UPDATE pembayaran SET dicipta_pada = NOW(3) - INTERVAL 2 HOUR WHERE id=?', [kad.id])
    expect((await sapu(retry)).caj).toBe(1)
    expect(new Date((await l1(p.id)).tamat_pada).getTime()).toBe(tambahBulan(p.mula, 2).getTime())
    // Pengguna kemudian membayar checkout kad itu: dihormati dari tamat semasa, dengan nota, bukan hilang.
    pintu.tanda(String(kad.chip_id), 'paid')
    await tunaikan({ pool, pintu }, String(kad.chip_id), new Date(tambahBulan(p.mula, 3).getTime() + 1000))
    const l = await l1(p.id)
    expect(l.status).toBe('aktif')
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(p.mula, 3).getTime())
    expect((await satu(pool, 'SELECT nota FROM pembayaran WHERE id=?', [kad.id]))!.nota).toContain('sudah dibayar')
    expect(await elaun(p.id)).toHaveLength(3)
  })

  it('caj yang tiba selepas batal menghormati tempoh tetapi kekal batal, tiada caj lagi', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('lambat@contoh.my', AUTO)
    // Caj tergantung: baris dan belian ada di CHIP tetapi belum dibayar.
    const h = await laksana(
      pool,
      `INSERT INTO pembayaran (pengguna_id, langganan_id, produk, jenis, jumlah_sen, kunci_unik, mula_pada)
        VALUES (?,?,?, 'pembaharuan', 1490, ?, ?)`,
      [p.id, p.langgananId, JSON.stringify(AUTO), `pembaharuan:${p.langgananId}:${p.tamat.toISOString()}`, p.tamat],
    )
    const belian = await pintu.ciptaBelian({
      rujukan: `pembayaran:${h.insertId}`, amaunSen: 1490, emel: 'lambat@contoh.my', produk: 'x', simpanKad: false, urlBerjaya: 'x', urlGagal: 'x', urlPanggilan: 'x',
    })
    await laksana(pool, 'UPDATE pembayaran SET chip_id=? WHERE id=?', [belian.id, h.insertId])
    expect((await sapu(p.tamat)).caj).toBe(0)
    expect((await app.inject({ method: 'POST', url: '/v1/langganan/batal', cookies: { sesi: p.sesi } })).statusCode).toBe(200)
    expect((await sapu(p.tamat)).tamat).toBe(1)
    expect((await l1(p.id)).status).toBe('tamat')
    pintu.tanda(belian.id, 'paid')
    await tunaikan({ pool, pintu }, belian.id, new Date(p.tamat.getTime() + HARI))
    const semua = await langganan(p.id)
    const hidup = semua.at(-1)!
    expect(hidup.status).toBe('batal')
    expect(new Date(hidup.tamat_pada).getTime()).toBeGreaterThan(p.tamat.getTime())
    expect(await elaun(p.id)).toHaveLength(2)
    // Tiada caj selanjutnya, dan tempoh itu tamat apabila habis.
    await sapu(new Date(hidup.tamat_pada.getTime() - HARI))
    await sapu(hidup.tamat_pada)
    expect(caj).not.toHaveBeenCalled()
    expect((await langganan(p.id)).at(-1)!.status).toBe('tamat')
  })

  it('batal lalu langgan semula: pembaharuan seterusnya kekal aktif', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('semula@contoh.my', AUTO)
    expect((await app.inject({ method: 'POST', url: '/v1/langganan/batal', cookies: { sesi: p.sesi } })).statusCode).toBe(200)
    expect((await l1(p.id)).dibatalkan_pada).not.toBeNull()
    await beliBayar(p.sesi, AUTO)
    let l = await l1(p.id)
    expect(l).toMatchObject({ status: 'aktif', dibatalkan_pada: null })
    const tamat = new Date(l.tamat_pada)
    expect(tamat.getTime()).toBe(tambahBulan(p.mula, 2).getTime())
    expect((await sapu(tamat)).caj).toBe(1)
    l = await l1(p.id)
    expect(l.status).toBe('aktif')
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(p.mula, 3).getTime())
    expect(caj).toHaveBeenCalledTimes(1)
  })

  it('gagal_bayar, kad dibuka, pas dibeli, kad dibayar: satu rantaian semasa, disambung sebulan', async () => {
    const p = await pelanggan('rantai@contoh.my', AUTO)
    pintu.gagalkanCajSeterusnya()
    await sapu(p.tamat)
    expect((await l1(p.id)).status).toBe('gagal_bayar')
    const kad = await app.inject({ method: 'POST', url: '/v1/langganan/kad', cookies: { sesi: p.sesi } })
    expect(kad.statusCode, kad.body).toBe(200)
    const kadBaris = (await bayaranBaharu(p.langgananId)).at(-1)!
    // Beli pas selepas tempoh bertangguh tamat: baris gagal_bayar ditutup, rantaian baharu bermula.
    const kemudian = new Date(p.tamat.getTime() + HARI)
    const r = await app.inject({ method: 'POST', url: '/v1/pembayaran', cookies: { sesi: p.sesi }, payload: { produk: pas(1) } })
    expect(r.statusCode, r.body).toBe(200)
    const cp = await chipId(r.json<{ id: number }>().id)
    pintu.tanda(cp, 'paid')
    await tunaikan({ pool, pintu }, cp, kemudian)
    expect((await langganan(p.id)).map((x) => x.status)).toEqual(['tamat', 'aktif'])
    // Kad dibayar kemudian: tidak mencipta rantaian kedua.
    pintu.tanda(String(kadBaris.chip_id), 'paid')
    await tunaikan({ pool, pintu }, String(kadBaris.chip_id), new Date(kemudian.getTime() + HARI))
    const semua = await langganan(p.id)
    expect(semua.filter((x) => x.status !== 'tamat')).toHaveLength(1)
    expect(semua).toHaveLength(2)
    const hidup = semua[1]!
    expect(hidup).toMatchObject({ cara: 'prabayar', bulan_dibayar: 2 })
    expect(new Date(hidup.tamat_pada).getTime()).toBe(tambahBulan(new Date(hidup.jangkar_pada), 2).getTime())
    const baris = await satu(pool, 'SELECT nota, langganan_id FROM pembayaran WHERE id=?', [kadBaris.id])
    expect(baris!.nota).toContain('sudah dibayar')
    expect(Number(baris!.langganan_id)).toBe(Number(hidup.id))
  })

  it('satu langganan yang ralat tidak menghentikan yang lain', async () => {
    const a = await pelanggan('a@contoh.my', AUTO)
    const b = await pelanggan('b@contoh.my', AUTO)
    vi.spyOn(pintu, 'caj').mockRejectedValueOnce(new Error('rangkaian'))
    const h = await sapu(new Date(Math.max(a.tamat.getTime(), b.tamat.getTime())))
    expect(h.caj).toBe(1)
    expect(h.gagal).toBe(1)
  })
})

describe('batal dan kad', () => {
  it('batal: tiada caj lagi, akses hingga hujung tempoh, kemudian tamat', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('batal@contoh.my', AUTO)
    const r = await app.inject({ method: 'POST', url: '/v1/langganan/batal', cookies: { sesi: p.sesi } })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json<RingkasanPelan>()).toMatchObject({ status: 'batal', cara: 'auto' })
    // Berulang tidak mengapa.
    expect((await app.inject({ method: 'POST', url: '/v1/langganan/batal', cookies: { sesi: p.sesi } })).statusCode).toBe(200)
    await sapu(new Date(p.tamat.getTime() - HARI))
    expect((await l1(p.id)).status).toBe('batal')
    expect(await langgananSemasa(pool, p.id, new Date(p.tamat.getTime() - HARI))).toBeTruthy()
    const h = await sapu(p.tamat)
    expect(h).toMatchObject({ caj: 0, tamat: 1 })
    expect((await l1(p.id)).status).toBe('tamat')
    expect(caj).not.toHaveBeenCalled()
    expect(await elaun(p.id)).toHaveLength(1)
  })

  it('batal: pas prabayar tidak boleh dibatalkan', async () => {
    const p = await pelanggan('batalpas@contoh.my', pas(3))
    expect((await app.inject({ method: 'POST', url: '/v1/langganan/batal', cookies: { sesi: p.sesi } })).statusCode).toBe(409)
  })

  it('AUTO semasa gagal_bayar: 409 yang menunjuk kepada kad', async () => {
    const p = await pelanggan('auto409@contoh.my', AUTO)
    pintu.gagalkanCajSeterusnya()
    await sapu(p.tamat)
    const r = await app.inject({ method: 'POST', url: '/v1/pembayaran', cookies: { sesi: p.sesi }, payload: { produk: AUTO } })
    expect(r.statusCode).toBe(409)
    expect(r.json<{ mesej?: string; message?: string }>().mesej ?? r.body).toMatch(/kad/i)
  })

  it('kad semasa gagal_bayar: pembelian ialah pembaharuan tempoh itu dan kad baharu menjadi token', async () => {
    const p = await pelanggan('kad1@contoh.my', AUTO)
    const tokenLama = (await l1(p.id)).token_chip
    pintu.gagalkanCajSeterusnya('invalid_recurring_token')
    await sapu(p.tamat)
    const r = await app.inject({ method: 'POST', url: '/v1/langganan/kad', cookies: { sesi: p.sesi } })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json<{ urlBayar: string }>().urlBayar).toContain('/v1/bayar/palsu/')
    const baris = (await bayaranBaharu(p.langgananId)).at(-1)!
    expect(baris).toMatchObject({ status: 'menunggu', jumlah_sen: 1490 })
    expect(new Date(baris.mula_pada).getTime()).toBe(p.tamat.getTime())
    const c = String(baris.chip_id)
    pintu.tanda(c, 'paid')
    // Bayar selepas hujung tempoh (kini disuntik, kerana panggilan balik HTTP memakai jam sebenar).
    const kemudian = new Date(p.tamat.getTime() + HARI)
    await tunaikan({ pool, pintu }, c, kemudian)
    await tunaikan({ pool, pintu }, c, kemudian)
    const l = await l1(p.id)
    expect(l.status).toBe('aktif')
    expect(l.cuba_semula_pada).toBeNull()
    expect(l.token_chip).toBe(c)
    expect(l.token_chip).not.toBe(tokenLama)
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(p.mula, 2).getTime())
    expect(await elaun(p.id)).toHaveLength(2)
  })

  it('kad semasa aktif: membayar tempoh seterusnya awal, bermula pada hujung tempoh', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('kad2@contoh.my', AUTO)
    const r = await app.inject({ method: 'POST', url: '/v1/langganan/kad', cookies: { sesi: p.sesi } })
    expect(r.statusCode, r.body).toBe(200)
    // Klik dua kali: checkout yang sama.
    expect((await app.inject({ method: 'POST', url: '/v1/langganan/kad', cookies: { sesi: p.sesi } })).json()).toEqual(r.json())
    const baris = (await bayaranBaharu(p.langgananId))[0]!
    expect(new Date(baris.mula_pada).getTime()).toBe(p.tamat.getTime())
    pintu.tanda(String(baris.chip_id), 'paid')
    await panggilBalik(String(baris.chip_id))
    let l = await l1(p.id)
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(p.mula, 2).getTime())
    expect(l.token_chip).toBe(String(baris.chip_id))
    // Elaun tempoh baharu diberi apabila tempoh itu bermula, bukan sekarang.
    expect(await elaun(p.id)).toHaveLength(1)
    await sapu(p.tamat)
    expect(await elaun(p.id)).toHaveLength(2)
    // Tempoh sudah dibayar: tiada caj pada hujung tempoh lama.
    expect(caj).not.toHaveBeenCalled()
    l = await l1(p.id)
    expect(l.status).toBe('aktif')
  })

  it('kad: tiada langganan bulanan memberi 409', async () => {
    const p = await pelanggan('kad3@contoh.my', pas(1))
    expect((await app.inject({ method: 'POST', url: '/v1/langganan/kad', cookies: { sesi: p.sesi } })).statusCode).toBe(409)
  })
})

describe('peringatan dan pengasas', () => {
  it('peringatan 7 hari dihantar sekali', async () => {
    const peringatan = vi.spyOn(kait, 'peringatan')
    const a = await pelanggan('ing1@contoh.my', AUTO)
    const b = await pelanggan('ing2@contoh.my', pas(1))
    await sapu(new Date(a.tamat.getTime() - 8 * HARI))
    expect(peringatan).not.toHaveBeenCalled()
    const h = await sapu(new Date(a.tamat.getTime() - 6 * HARI))
    expect(h.peringatan).toBe(2)
    await sapu(new Date(a.tamat.getTime() - 5 * HARI))
    expect(peringatan).toHaveBeenCalledTimes(2)
    expect(peringatan.mock.calls.map((x) => x[1].jenis).sort()).toEqual(['auto', 'prabayar'])
    // Tempoh baharu (selepas pembaharuan) mendapat peringatan sendiri.
    await sapu(a.tamat)
    await sapu(new Date(tambahBulan(a.mula, 2).getTime() - 6 * HARI))
    expect(peringatan.mock.calls.filter((x) => x[1].langgananId === a.langgananId)).toHaveLength(2)
    expect(b.langgananId).toBeTruthy()
  })

  it('pengasas hilang selepas jurang', async () => {
    const p = await pelanggan('asas@contoh.my', pas(1))
    expect((await l1(p.id)).pengasas).toBe(1)
    const h = await sapu(new Date(p.tamat.getTime() + HARI))
    expect(h.tamat).toBe(1)
    const l = await l1(p.id)
    expect(l.status).toBe('tamat')
    expect(l.pengasas).toBe(0)
    // Nombor pengasas tidak digunakan semula dan tempat tidak bertambah.
    expect(Number((await satu(pool, 'SELECT COUNT(*) n FROM pengasas'))!.n)).toBe(1)
    const pelan = (await app.inject({ method: 'GET', url: '/v1/pelan', cookies: { sesi: p.sesi } })).json<{ pengasasBaki: number }>()
    expect(pelan.pengasasBaki).toBe(HAD_PENGASAS - 1)
    await beliBayar(p.sesi, pas(1))
    const baru = (await langganan(p.id)).at(-1)!
    expect(baru.pengasas).toBe(0)
    expect(baru.harga_kunci_sen).toBeNull()
    expect(Number((await satu(pool, 'SELECT COUNT(*) n FROM pengasas'))!.n)).toBe(1)
  })

  it('pengasas berterusan kekal jika pas disambung sebelum tamat', async () => {
    const p = await pelanggan('sambung@contoh.my', pas(1))
    await beliBayar(p.sesi, pas(1))
    await sapu(new Date(p.tamat.getTime() + HARI))
    expect((await l1(p.id)).status).toBe('aktif')
    expect((await l1(p.id)).pengasas).toBe(1)
  })
})

it('langganan tanpa tarikh jatuh tempo tidak disentuh', async () => {
  const p = await pelanggan('tenang@contoh.my', AUTO)
  const h = await sapu(new Date(p.mula.getTime() + 2 * HARI))
  expect(h).toEqual({ elaun: 0, caj: 0, gagal: 0, tamat: 0, luput: 0, peringatan: 0, pulih: 0 })
})

describe('pemulihan panggilan balik yang terlepas', () => {
  const MINIT = 60_000
  async function beliTanpaPanggilan(emel: string, produk: Produk = { jenis: 'pek' }) {
    const { sesi } = await masuk(emel)
    const r = await app.inject({ method: 'POST', url: '/v1/pembayaran', cookies: { sesi }, payload: { produk } })
    expect(r.statusCode, r.body).toBe(200)
    const id = r.json<{ id: number }>().id
    return { sesi, id, chip: await chipId(id), pengguna: await idPengguna(emel) }
  }
  const statusBayar = async (id: number) => String((await satu(pool, 'SELECT status FROM pembayaran WHERE id=?', [id]))!.status)
  const pek = (penggunaId: number) => pilih(pool, `SELECT * FROM kantung WHERE pengguna_id=? AND sumber='pek'`, [penggunaId])

  it('sapuan memenuhi bayaran yang dibayar di CHIP tetapi panggilan baliknya tidak tiba, dalam tempoh semakan sahaja', async () => {
    const b = await beliTanpaPanggilan('terlepas@contoh.my')
    pintu.tanda(b.chip, 'paid')
    const dapat = vi.spyOn(pintu, 'dapatBelian')
    // Terlalu baharu: panggilan balik mungkin masih dalam perjalanan.
    expect((await sapu(new Date(Date.now() + MINIT))).pulih).toBe(0)
    // Terlalu lama: di luar tempoh semakan.
    expect((await sapu(new Date(Date.now() + 49 * 60 * MINIT))).pulih).toBe(0)
    expect(dapat).not.toHaveBeenCalled()
    expect(await statusBayar(b.id)).toBe('menunggu')

    const h = await sapu(new Date(Date.now() + 10 * MINIT))
    expect(h.pulih).toBe(1)
    expect(dapat).toHaveBeenCalledWith(b.chip)
    expect(await statusBayar(b.id)).toBe('dibayar')
    expect(await pek(b.pengguna)).toHaveLength(1)
    // Berulang, atau panggilan balik yang tiba lewat: tiada apa-apa lagi.
    expect((await sapu(new Date(Date.now() + 20 * MINIT))).pulih).toBe(0)
    await panggilBalik(b.chip)
    expect(await pek(b.pengguna)).toHaveLength(1)
  })

  it('sapuan tidak memberi apa-apa jika CHIP belum dibayar, dan satu ralat CHIP tidak menghentikan yang lain', async () => {
    const belum = await beliTanpaPanggilan('belum@contoh.my')
    const rosak = await beliTanpaPanggilan('rosak@contoh.my')
    const baik = await beliTanpaPanggilan('baik@contoh.my')
    pintu.tanda(baik.chip, 'paid')
    const asal = pintu.dapatBelian.bind(pintu)
    vi.spyOn(pintu, 'dapatBelian').mockImplementation(async (id) => {
      if (id === rosak.chip) throw new Error('rangkaian')
      return asal(id)
    })
    const h = await sapu(new Date(Date.now() + 10 * MINIT))
    expect(h.pulih).toBe(1)
    expect([await statusBayar(belum.id), await statusBayar(rosak.id), await statusBayar(baik.id)]).toEqual(['menunggu', 'menunggu', 'dibayar'])
    expect(await pek(belum.pengguna)).toHaveLength(0)
  })

  it('admin boleh menyemak semula satu bayaran dengan CHIP', async () => {
    const b = await beliTanpaPanggilan('semak@contoh.my')
    const admin = await masuk('admin-semak@contoh.my')
    await laksana(pool, `UPDATE pengguna SET peranan='admin' WHERE emel='admin-semak@contoh.my'`)
    const semak = (id: number, sesi: string) => app.inject({ method: 'POST', url: `/v1/admin/pembayaran/${id}/semak`, cookies: { sesi } })
    expect((await semak(b.id, b.sesi)).statusCode).toBe(403)
    const r1 = await semak(b.id, admin.sesi)
    expect(r1.statusCode, r1.body).toBe(200)
    expect(r1.json()).toMatchObject({ id: b.id, status: 'menunggu' })
    pintu.tanda(b.chip, 'paid')
    const r2 = await semak(b.id, admin.sesi)
    expect(r2.json()).toMatchObject({ id: b.id, status: 'dibayar' })
    expect(await pek(b.pengguna)).toHaveLength(1)
    expect((await semak(999999, admin.sesi)).statusCode).toBe(404)
    const tanpa = await laksana(pool, `INSERT INTO pembayaran (pengguna_id, produk, jenis, jumlah_sen) VALUES (?, '{"jenis":"pek"}', 'pek', 2000)`, [b.pengguna])
    expect((await semak(tanpa.insertId, admin.sesi)).statusCode).toBe(409)
  })
})

describe('tempoh auto yang sudah berakhir tetapi belum disapu', () => {
  it('masih semasa: tiada rantaian kedua, dan pas yang dibeli dalam jurang itu menutup auto supaya kad tidak dicaj', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('jurang@contoh.my', AUTO)
    // Tempoh berakhir sejam lalu; sapuan belum berjalan (pekerja terhenti, atau caj tergantung).
    await laksana(pool, 'UPDATE langganan SET tamat_pada=? WHERE id=?', [new Date(Date.now() - 3600_000), p.langgananId])
    expect(await langgananSemasa(pool, p.id)).toBeTruthy()
    const me = (await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi: p.sesi } })).json<{ pelan: RingkasanPelan | null }>()
    expect(me.pelan).toMatchObject({ cara: 'auto', status: 'aktif' })
    const lagi = await app.inject({ method: 'POST', url: '/v1/pembayaran', cookies: { sesi: p.sesi }, payload: { produk: AUTO } })
    expect(lagi.statusCode).toBe(409)

    await beliBayar(p.sesi, pas(1))
    const hidup = () => langganan(p.id).then((s) => s.filter((l) => l.status !== 'tamat'))
    expect(await hidup()).toHaveLength(1)
    expect((await hidup())[0]).toMatchObject({ cara: 'prabayar', status: 'aktif' })
    await sapu(new Date())
    expect(caj).not.toHaveBeenCalled()
    expect(await hidup()).toHaveLength(1)
  })
})

describe('pemulangan dan auto-baharu', () => {
  it('pulang semasa gagal_bayar: percubaan semula dibatalkan, kad tidak dicaj lagi', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('pulanggagal@contoh.my', AUTO)
    pintu.gagalkanCajSeterusnya()
    await sapu(p.tamat)
    expect((await l1(p.id)).status).toBe('gagal_bayar')
    const asal = Number((await satu(pool, `SELECT id FROM pembayaran WHERE pengguna_id=? AND jenis='pelan'`, [p.id]))!.id)
    const kini = new Date(p.tamat.getTime() + HARI)
    await catatPulang(pool, asal, 'Pulang di CHIP', kini)
    const l = await l1(p.id)
    expect(l).toMatchObject({ status: 'batal', cuba_semula_pada: null })
    expect(await langgananSemasa(pool, p.id, kini)).toBeNull()
    await sapu(new Date(p.tamat.getTime() + 3 * HARI))
    expect(caj).toHaveBeenCalledTimes(1)
    expect((await l1(p.id)).status).toBe('tamat')
  })

  it('pulang bulan auto yang dibeli semasa pas: tempoh pas kekal, tiada caj apabila pas tamat', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('pasauto@contoh.my', pas(1), new Date(tambahBulan(new Date(), -1).getTime() + 5 * HARI))
    const tamatPas = p.tamat
    const idAuto = await beliBayar(p.sesi, AUTO)
    expect(await l1(p.id)).toMatchObject({ cara: 'auto', status: 'aktif', bulan_dibayar: 2 })
    await catatPulang(pool, idAuto, 'Pulang di CHIP')
    const l = await l1(p.id)
    expect(l).toMatchObject({ status: 'batal', bulan_dibayar: 1 })
    expect(new Date(l.tamat_pada).getTime()).toBe(tamatPas.getTime())
    // Pas yang dibayar berasingan kekal sehingga tamat.
    expect(await langgananSemasa(pool, p.id)).toBeTruthy()
    await sapu(tamatPas)
    await sapu(new Date(tamatPas.getTime() + 4 * HARI))
    expect(caj).not.toHaveBeenCalled()
    expect((await l1(p.id)).status).toBe('tamat')
  })

  it('pulang bayaran lama pada rantaian auto yang aktif membatalkan auto-baharu', async () => {
    const caj = vi.spyOn(pintu, 'caj')
    const p = await pelanggan('pulanglama@contoh.my', AUTO)
    await sapu(p.tamat)
    expect(caj).toHaveBeenCalledTimes(1)
    const asal = Number((await satu(pool, `SELECT id FROM pembayaran WHERE pengguna_id=? AND jenis='pelan'`, [p.id]))!.id)
    await catatPulang(pool, asal, 'Pulang bulan pertama', new Date(p.tamat.getTime() + HARI))
    const l = await l1(p.id)
    expect(l.status).toBe('batal')
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(p.mula, 2).getTime())
    await sapu(tambahBulan(p.mula, 2))
    expect(caj).toHaveBeenCalledTimes(1)
  })
})
