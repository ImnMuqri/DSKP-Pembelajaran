import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Produk } from '@bahan/kongsi'
import { beriBonusRujukan } from '../src/bayar/rujukan.ts'
import { tambahBulan } from '../src/bayar/harga.ts'
import { pintuPalsu } from '../src/bayar/palsu.ts'
import { laksana, pilih, satu } from '../src/db/pangkalan.ts'
import { prosesSatu, type KonteksPekerja } from '../src/pekerja/gelung.ts'
import { penulisContoh } from '../src/pekerja/penulis-contoh.ts'
import { muatKamus } from '../src/pekerja/penyemak.ts'
import { PERMINTAAN, aplikasiUjian, kosongkanPengguna, sediaPangkalan } from './bantu.ts'

let pool: Pool
let app: FastifyInstance
let pintu: ReturnType<typeof pintuPalsu>
let masuk: (emel: string, nama?: string) => Promise<{ sesi: string }>

const HARI = 86400_000
const kamus = muatKamus(join(import.meta.dirname, '../../../data/bahasa/perkataan.txt'))
const senyap = { info() {}, warn() {}, error() {} }
const konteks = (): KonteksPekerja => ({ pool, pintu: undefined as never, konfig: undefined as never, storan: undefined as never, penulis: penulisContoh(), kamus, versiPrompt: 'ujian', log: senyap })

beforeAll(async () => {
  pool = await sediaPangkalan()
  ;({ app, pintu, masuk } = await aplikasiUjian(pool))
})
afterAll(async () => {
  await app?.close()
  await pool?.end()
})
beforeEach(async () => kosongkanPengguna(pool))

const idPengguna = async (emel: string) => Number((await satu(pool, 'SELECT id FROM pengguna WHERE emel=?', [emel]))!.id)
const kodRujukan = async (emel: string) => String((await satu(pool, 'SELECT kod_rujukan k FROM pengguna WHERE emel=?', [emel]))!.k)
const jadiAdmin = (emel: string) => laksana(pool, `UPDATE pengguna SET peranan='admin' WHERE emel=?`, [emel])
const bakiSet = async (id: number) => Number((await satu(pool, `SELECT COALESCE(SUM(baki),0) b FROM kantung WHERE pengguna_id=? AND unit='set'`, [id]))!.b)
const bonus = (id: number) => pilih(pool, `SELECT * FROM kantung WHERE pengguna_id=? AND sumber='rujukan' ORDER BY id`, [id])

/** Pengguna baharu yang dirujuk oleh `kod`, melalui laluan log masuk. */
async function daftar(emel: string, kod?: string) {
  const r = await app.inject({ method: 'GET', url: `/v1/auth/dev?emel=${encodeURIComponent(emel)}&nama=X${kod ? `&ruj=${kod}` : ''}` })
  expect(r.statusCode).toBe(302)
  return { sesi: r.cookies.find((c) => c.name === 'sesi')!.value, id: await idPengguna(emel) }
}
/** Dokumen siap terus dalam pangkalan. */
let noDok = 0
async function dokumenSiap(penggunaId: number, status = 'done') {
  const id = `ruj${String(++noDok).padStart(13, '0')}`
  await laksana(pool, `INSERT INTO dokumen (id, pengguna_id, jenis, tajuk, tahun, tema, permintaan, status) VALUES (?,?, 'lembaran_kerja', 'T', 1, JSON_ARRAY(), JSON_OBJECT(), ?)`, [id, penggunaId, status])
}

describe('rujukan', () => {
  it('rakan dirujuk: kedua-dua dapat +1 selepas dokumen pertama siap, sekali sahaja', async () => {
    const { sesi: sesiA, id: a } = await daftar('perujuk@x.my')
    const kod = await kodRujukan('perujuk@x.my')
    const { sesi: sesiB, id: b } = await daftar('rakan@x.my', kod)
    expect(Number((await satu(pool, 'SELECT dirujuk_oleh d FROM pengguna WHERE id=?', [b]))!.d)).toBe(a)
    expect(await bakiSet(a)).toBe(3)
    expect(await bakiSet(b)).toBe(3)

    // Melalui pekerja sebenar: dokumen siap -> bonus.
    const r = await app.inject({ method: 'POST', url: '/v1/generations', cookies: { sesi: sesiB }, payload: PERMINTAAN })
    expect(r.statusCode, r.body).toBe(201)
    expect(await prosesSatu(konteks(), 'jana')).toBe(true)
    expect(await bakiSet(a)).toBe(4)
    // Pengguna dirujuk: 3 percuma - 1 digunakan + 1 bonus.
    expect(await bakiSet(b)).toBe(3)
    const ka = await bonus(a)
    const kb = await bonus(b)
    expect([ka.map((k) => k.kunci_unik), kb.map((k) => k.kunci_unik)]).toEqual([[`rujukan:${b}:b`], [`rujukan:${b}:a`]])
    expect([ka[0]!.luput_pada, kb[0]!.luput_pada]).toEqual([null, null])

    // Dokumen kedua dan panggilan berulang tidak memberi lagi.
    await dokumenSiap(b)
    expect(await beriBonusRujukan(pool, b)).toBe(false)
    expect(await bonus(a)).toHaveLength(1)
    expect(await bonus(b)).toHaveLength(1)

    const s = (await app.inject({ method: 'GET', url: '/v1/rujukan', cookies: { sesi: sesiA } })).json()
    expect(s).toEqual({ kod, pautan: `http://localhost:3000/?ruj=${kod}`, sertai: 1, bonus: 1 })
  })

  it('tiada bonus sebelum dokumen siap, atau tanpa perujuk', async () => {
    const { id: a } = await daftar('p1@x.my')
    const { id: b } = await daftar('r1@x.my', await kodRujukan('p1@x.my'))
    await dokumenSiap(b, 'failed')
    expect(await beriBonusRujukan(pool, b)).toBe(false)
    const { id: c } = await daftar('sendiri@x.my')
    await dokumenSiap(c)
    expect(await beriBonusRujukan(pool, c)).toBe(false)
    expect(await bonus(a)).toHaveLength(0)
    expect(await bonus(c)).toHaveLength(0)
  })

  it('penghad 20 sebulan untuk perujuk', async () => {
    const { id: a } = await daftar('had@x.my')
    const kod = await kodRujukan('had@x.my')
    const rakan: number[] = []
    for (let i = 0; i < 22; i++) rakan.push((await daftar(`rakan${i}@x.my`, kod)).id)
    for (const r of rakan) await dokumenSiap(r)
    // Serentak: tidak boleh melebihi 20.
    const hasil = await Promise.all(rakan.map((r) => beriBonusRujukan(pool, r)))
    expect(hasil.every(Boolean)).toBe(true)
    expect(await bonus(a)).toHaveLength(20)
    // Pihak dirujuk tetap dapat walaupun perujuk dihadkan.
    for (const r of rakan) expect(await bonus(r)).toHaveLength(1)
    const tanpaB = await pilih(pool, `SELECT pengguna_id FROM kantung WHERE kunci_unik LIKE 'rujukan:%:a' `)
    expect(tanpaB).toHaveLength(22)

    // Bulan Malaysia berikutnya: had baharu.
    const depan = new Date(Date.now() + 32 * HARI)
    const { id: z } = await daftar('rakan-akhir@x.my', kod)
    await dokumenSiap(z)
    expect(await beriBonusRujukan(pool, z, depan)).toBe(true)
    expect(await bonus(a)).toHaveLength(21)
  })

  it('tidak boleh merujuk diri sendiri; ruj diabaikan untuk akaun sedia ada', async () => {
    const { id: a } = await daftar('diri@x.my')
    const kod = await kodRujukan('diri@x.my')
    // Log masuk semula dengan kod sendiri.
    await daftar('diri@x.my', kod)
    expect((await satu(pool, 'SELECT dirujuk_oleh d FROM pengguna WHERE id=?', [a]))!.d).toBeNull()
    // Akaun sedia ada tidak boleh dirujuk kemudian.
    const { id: b } = await daftar('lain@x.my')
    await daftar('lain@x.my', kod)
    expect((await satu(pool, 'SELECT dirujuk_oleh d FROM pengguna WHERE id=?', [b]))!.d).toBeNull()
    // Kod tidak wujud atau tidak sah diabaikan.
    const { id: c } = await daftar('baru@x.my', 'TIADAKOD')
    expect((await satu(pool, 'SELECT dirujuk_oleh d FROM pengguna WHERE id=?', [c]))!.d).toBeNull()
    await dokumenSiap(a)
    expect(await beriBonusRujukan(pool, a)).toBe(false)
  })

  it('kod rujukan dibawa melalui keadaan OAuth', async () => {
    const { app: a2 } = await aplikasiUjian(pool, { google: { id: 'g', rahsia: 's' } })
    const r = await a2.inject({ method: 'GET', url: '/v1/auth/google?ruj=abcd2345&kembali=/x' })
    expect(r.statusCode).toBe(302)
    const oauth = r.cookies.find((c) => c.name === 'oauth')!
    const nilai = a2.unsignCookie(oauth.value)
    expect(nilai.valid && nilai.value?.split('|').slice(1)).toEqual(['ABCD2345', '/x'])
    await a2.close()
  })
})

describe('admin: pembayaran dan kantung', () => {
  const PELAN_AUTO: Produk = { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' }

  /** Bayaran yang sudah dibayar terus dalam pangkalan, dengan kantungnya, mengikut cara tunaikan. */
  async function bayar(penggunaId: number, produk: Produk, a: { mulaHari?: number; langgananId?: number } = {}) {
    const mula = new Date(Date.now() + (a.mulaHari ?? 0) * HARI)
    let langgananId = a.langgananId ?? null
    const bulan = produk.jenis === 'pelan' && produk.cara === 'prabayar' ? produk.bulan : 1
    let jangkar = mula
    if (produk.jenis === 'pelan' && !langgananId) {
      const h = await laksana(
        pool,
        `INSERT INTO langganan (pengguna_id, pelan, cara, status, mula_pada, tamat_pada, jangkar_pada, bulan_dibayar, elaun_n, elaun_seterusnya, pengasas, versi_harga, harga_kunci_sen, harga_sen)
          VALUES (?, 'cikgu_plus', ?, 'aktif', ?, ?, ?, ?, ?, ?, TRUE, '2026-12', 1490, 1490)`,
        [penggunaId, produk.cara, mula, tambahBulan(mula, bulan), mula, bulan, bulan, tambahBulan(mula, bulan)],
      )
      langgananId = h.insertId
      await laksana(pool, 'INSERT INTO pengasas (pengguna_id, nombor) VALUES (?, 1) ON DUPLICATE KEY UPDATE nombor=nombor', [penggunaId])
    }
    const h = await laksana(
      pool,
      `INSERT INTO pembayaran (pengguna_id, langganan_id, produk, jenis, jumlah_sen, status, mula_pada, tamat_pada, dibayar_pada, no_resit)
        VALUES (?,?,?,?,?, 'dibayar', ?, ?, NOW(3), ?)`,
      [penggunaId, langgananId, JSON.stringify(produk), produk.jenis === 'pek' ? 'pek' : 'pelan', 1490, mula, tambahBulan(mula, bulan), `R-${++noDok}`],
    )
    const id = h.insertId
    const beri = async (kunci: string, sumber: string, jumlah: number, luput: Date | null) => {
      const k = await laksana(pool, `INSERT INTO kantung (pengguna_id, unit, diberi, baki, sumber, luput_pada, kunci_unik) VALUES (?, 'set', ?,?,?,?,?)`, [penggunaId, jumlah, jumlah, sumber, luput, kunci])
      await laksana(pool, `INSERT INTO lejar (pengguna_id, kantung_id, jumlah, sebab) VALUES (?,?,?, 'beri')`, [penggunaId, k.insertId, jumlah])
    }
    if (produk.jenis === 'pek') await beri(`pek:${id}`, 'pek', 25, null)
    else if (a.mulaHari === undefined || a.mulaHari <= 0) await beri(`elaun:${langgananId}:0`, 'elaun', 30, tambahBulan(jangkar, 2))
    return { id, langgananId }
  }

  it('admin pulang bayaran: baki kantung bayaran itu sifar, tempoh tamat, pengasas dibuang', async () => {
    const { sesi: u } = await masuk('pelanggan@x.my')
    const p = await idPengguna('pelanggan@x.my')
    const admin = await masuk('admin@x.my')
    await jadiAdmin('admin@x.my')
    const { id, langgananId } = await bayar(p, PELAN_AUTO)
    const pek = await bayar(p, { jenis: 'pek' })
    // 5 set elaun sudah digunakan.
    await laksana(pool, `UPDATE kantung SET baki=25 WHERE kunci_unik=?`, [`elaun:${langgananId}:0`])

    const r = await app.inject({ method: 'POST', url: `/v1/admin/pembayaran/${id}/pulang`, cookies: admin, payload: { nota: 'Pulang di CHIP' } })
    expect(r.statusCode, r.body).toBe(200)
    expect(r.json()).toMatchObject({ id, status: 'dipulangkan', kantungDisifar: 1 })
    expect(Number((await satu(pool, `SELECT baki FROM kantung WHERE kunci_unik=?`, [`elaun:${langgananId}:0`]))!.baki)).toBe(0)
    const lej = await pilih(pool, `SELECT l.* FROM lejar l JOIN kantung k ON k.id=l.kantung_id WHERE k.kunci_unik=? AND l.sebab='pelarasan'`, [`elaun:${langgananId}:0`])
    expect(lej).toHaveLength(1)
    expect([Number(lej[0]!.jumlah), lej[0]!.nota]).toEqual([-25, 'Pulang di CHIP'])
    // Bayaran lain tidak disentuh.
    expect(Number((await satu(pool, `SELECT baki FROM kantung WHERE kunci_unik=?`, [`pek:${pek.id}`]))!.baki)).toBe(25)
    expect(await satu(pool, 'SELECT status, dipulangkan_pada d, nota FROM pembayaran WHERE id=?', [id])).toMatchObject({ status: 'dipulangkan' })
    expect(await satu(pool, 'SELECT status, pengasas, harga_kunci_sen FROM langganan WHERE id=?', [langgananId])).toMatchObject({ status: 'tamat', pengasas: 0, harga_kunci_sen: null })
    // Nombor pengasas tidak digunakan semula.
    expect(await pilih(pool, 'SELECT * FROM pengasas WHERE pengguna_id=?', [p])).toHaveLength(1)
    expect((await app.inject({ method: 'GET', url: '/v1/pelan', cookies: { sesi: u } })).json().pengasasBaki).toBe(999)

    // Idempotent: panggilan kedua tidak mengubah apa-apa dan memberi keputusan yang sama.
    const r2 = await app.inject({ method: 'POST', url: `/v1/admin/pembayaran/${id}/pulang`, cookies: admin, payload: { nota: 'lain' } })
    expect(r2.statusCode).toBe(200)
    expect(r2.json()).toEqual(r.json())
    expect(await pilih(pool, `SELECT 1 FROM lejar WHERE sebab='pelarasan'`)).toHaveLength(1)
  })

  it('pulang lanjutan akan datang: tempoh semasa terus berjalan, tamat_pada digulung semula', async () => {
    await masuk('lanjut@x.my')
    const p = await idPengguna('lanjut@x.my')
    const admin = await masuk('admin2@x.my')
    await jadiAdmin('admin2@x.my')
    const asal = await bayar(p, { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 1 }, { mulaHari: -5 })
    const j = new Date((await satu(pool, 'SELECT jangkar_pada j FROM langganan WHERE id=?', [asal.langgananId]))!.j)
    // Lanjutan 3 bulan selepas tempoh pertama.
    await laksana(pool, `UPDATE langganan SET bulan_dibayar=4, tamat_pada=? WHERE id=?`, [tambahBulan(j, 4), asal.langgananId])
    const h = await laksana(
      pool,
      `INSERT INTO pembayaran (pengguna_id, langganan_id, produk, jenis, jumlah_sen, status, mula_pada, tamat_pada, dibayar_pada) VALUES (?,?,?, 'pelan', 3990, 'dibayar', ?,?, NOW(3))`,
      [p, asal.langgananId, JSON.stringify({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 3 }), tambahBulan(j, 1), tambahBulan(j, 4)],
    )
    const r = await app.inject({ method: 'POST', url: `/v1/admin/pembayaran/${h.insertId}/pulang`, cookies: admin, payload: { nota: 'x' } })
    expect(r.statusCode, r.body).toBe(200)
    const l = (await satu(pool, 'SELECT * FROM langganan WHERE id=?', [asal.langgananId]))!
    expect(l.status).toBe('aktif')
    expect(Number(l.bulan_dibayar)).toBe(1)
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(j, 1).getTime())
    expect(l.pengasas).toBe(0)
    // Elaun semasa tidak disifarkan.
    expect(Number((await satu(pool, `SELECT baki FROM kantung WHERE kunci_unik=?`, [`elaun:${asal.langgananId}:0`]))!.baki)).toBe(30)
  })

  /** Bayaran prabayar `bulan` bulan pada rantaian sedia ada, bermula pada indeks bulan `dari` (dari sauh). */
  async function lanjutan(penggunaId: number, langgananId: number, j: Date, dari: number, bulan: 1 | 3 | 12) {
    const h = await laksana(
      pool,
      `INSERT INTO pembayaran (pengguna_id, langganan_id, produk, jenis, jumlah_sen, status, mula_pada, tamat_pada, dibayar_pada) VALUES (?,?,?, 'pelan', 3990, 'dibayar', ?,?, NOW(3))`,
      [penggunaId, langgananId, JSON.stringify({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan }), tambahBulan(j, dari), tambahBulan(j, dari + bulan)],
    )
    return h.insertId
  }

  it('pulang tempoh semasa yang diikuti tempoh lain yang dibayar: 409, tiada apa-apa diubah', async () => {
    await masuk('ikut@x.my')
    const p = await idPengguna('ikut@x.my')
    const admin = await masuk('admin7@x.my')
    await jadiAdmin('admin7@x.my')
    const asal = await bayar(p, { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 1 }, { mulaHari: -5 })
    const j = new Date((await satu(pool, 'SELECT jangkar_pada j FROM langganan WHERE id=?', [asal.langgananId]))!.j)
    await laksana(pool, `UPDATE langganan SET bulan_dibayar=4, tamat_pada=? WHERE id=?`, [tambahBulan(j, 4), asal.langgananId])
    const kemudian = await lanjutan(p, asal.langgananId!, j, 1, 3)
    const r = await app.inject({ method: 'POST', url: `/v1/admin/pembayaran/${asal.id}/pulang`, cookies: admin, payload: { nota: 'x' } })
    expect(r.statusCode, r.body).toBe(409)
    expect(r.json().ralat).toContain(`#${kemudian}`)
    expect((await satu(pool, 'SELECT status FROM pembayaran WHERE id=?', [asal.id]))!.status).toBe('dibayar')
    const l = (await satu(pool, 'SELECT * FROM langganan WHERE id=?', [asal.langgananId]))!
    expect([l.status, Number(l.bulan_dibayar), l.pengasas]).toEqual(['aktif', 4, 1])
    expect(Number((await satu(pool, `SELECT baki FROM kantung WHERE kunci_unik=?`, [`elaun:${asal.langgananId}:0`]))!.baki)).toBe(30)
  })

  it('pulang lanjutan di tengah: tempoh kemudian dianjak ke hadapan, dan pemulangan keduanya menggulung bulan yang betul', async () => {
    await masuk('tengah@x.my')
    const p = await idPengguna('tengah@x.my')
    const admin = await masuk('admin8@x.my')
    await jadiAdmin('admin8@x.my')
    const asal = await bayar(p, { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 1 }, { mulaHari: -5 })
    const lid = asal.langgananId!
    const j = new Date((await satu(pool, 'SELECT jangkar_pada j FROM langganan WHERE id=?', [lid]))!.j)
    // Bulan 0 (asal), bulan 1–3 (tengah), bulan 4–15 (akhir, 12 bulan).
    await laksana(pool, `UPDATE langganan SET bulan_dibayar=16, tamat_pada=? WHERE id=?`, [tambahBulan(j, 16), lid])
    const tengah = await lanjutan(p, lid, j, 1, 3)
    const akhir = await lanjutan(p, lid, j, 4, 12)
    const pulang = (id: number) => app.inject({ method: 'POST', url: `/v1/admin/pembayaran/${id}/pulang`, cookies: admin, payload: { nota: 'x' } })

    expect((await pulang(tengah)).statusCode).toBe(200)
    let l = (await satu(pool, 'SELECT * FROM langganan WHERE id=?', [lid]))!
    expect([l.status, Number(l.bulan_dibayar)]).toEqual(['aktif', 13])
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(j, 13).getTime())
    const b = (await satu(pool, 'SELECT mula_pada, tamat_pada FROM pembayaran WHERE id=?', [akhir]))!
    expect([new Date(b.mula_pada).getTime(), new Date(b.tamat_pada).getTime()]).toEqual([tambahBulan(j, 1).getTime(), tambahBulan(j, 13).getTime()])

    expect((await pulang(akhir)).statusCode).toBe(200)
    l = (await satu(pool, 'SELECT * FROM langganan WHERE id=?', [lid]))!
    expect([l.status, Number(l.bulan_dibayar)]).toEqual(['aktif', 1])
    expect(new Date(l.tamat_pada).getTime()).toBe(tambahBulan(j, 1).getTime())
    // Bulan semasa yang dibayar oleh bayaran asal tidak disentuh.
    expect(Number((await satu(pool, `SELECT baki FROM kantung WHERE kunci_unik=?`, [`elaun:${lid}:0`]))!.baki)).toBe(30)
  })

  it('pulang: bayaran belum dibayar atau tiada ditolak', async () => {
    await masuk('t@x.my')
    const p = await idPengguna('t@x.my')
    const admin = await masuk('admin3@x.my')
    await jadiAdmin('admin3@x.my')
    const h = await laksana(pool, `INSERT INTO pembayaran (pengguna_id, produk, jenis, jumlah_sen) VALUES (?, '{"jenis":"pek"}', 'pek', 2000)`, [p])
    expect((await app.inject({ method: 'POST', url: `/v1/admin/pembayaran/${h.insertId}/pulang`, cookies: admin, payload: { nota: 'x' } })).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: `/v1/admin/pembayaran/999999/pulang`, cookies: admin, payload: { nota: 'x' } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: `/v1/admin/pembayaran/${h.insertId}/pulang`, cookies: admin, payload: {} })).statusCode).toBe(400)
  })

  it('admin beri kantung dengan nota, tidak luput', async () => {
    await masuk('pen@x.my')
    const p = await idPengguna('pen@x.my')
    const admin = await masuk('admin4@x.my')
    await jadiAdmin('admin4@x.my')
    const r = await app.inject({ method: 'POST', url: '/v1/admin/kantung', cookies: admin, payload: { penggunaId: p, jumlah: 5, nota: 'Ganti rugi' } })
    expect(r.statusCode, r.body).toBe(200)
    const k = (await satu(pool, `SELECT * FROM kantung WHERE pengguna_id=? AND sumber='admin'`, [p]))!
    expect([Number(k.diberi), Number(k.baki), k.luput_pada, k.nota]).toEqual([5, 5, null, 'Ganti rugi'])
    expect(await pilih(pool, `SELECT * FROM lejar WHERE kantung_id=? AND sebab='beri'`, [k.id])).toHaveLength(1)
    for (const badan of [{ penggunaId: p, jumlah: 0, nota: 'x' }, { penggunaId: p, jumlah: 1.5, nota: 'x' }, { penggunaId: p, jumlah: 1, nota: '' }, { penggunaId: p, jumlah: 1 }]) {
      expect((await app.inject({ method: 'POST', url: '/v1/admin/kantung', cookies: admin, payload: badan })).statusCode).toBe(400)
    }
    expect((await app.inject({ method: 'POST', url: '/v1/admin/kantung', cookies: admin, payload: { penggunaId: 999999, jumlah: 1, nota: 'x' } })).statusCode).toBe(404)
  })

  it('admin cipta kod promo: sah, unik, harga sen positif', async () => {
    const admin = await masuk('admin5@x.my')
    await jadiAdmin('admin5@x.my')
    const tamat = new Date(Date.now() + 30 * HARI).toISOString()
    const baik = { kod: 'hari-guru', pelan: 'cikgu_plus', hargaSen: 100, tamatPada: tamat, hadGuna: 50 }
    const r = await app.inject({ method: 'POST', url: '/v1/admin/kod-promo', cookies: admin, payload: baik })
    expect(r.statusCode, r.body).toBe(200)
    expect(await satu(pool, 'SELECT * FROM kod_promo WHERE kod=?', ['HARI-GURU'])).toMatchObject({ pelan: 'cikgu_plus', harga_bulan_pertama_sen: 100, had_guna: 50, kiraan_guna: 0 })
    const dua = await app.inject({ method: 'POST', url: '/v1/admin/kod-promo', cookies: admin, payload: { ...baik, kod: 'HARI-GURU ' } })
    expect(dua.statusCode).toBe(409)
    expect(dua.json().message ?? dua.json().ralat ?? dua.body).toMatch(/kod/i)
    for (const salah of [{ pelan: 'tiada' }, { hargaSen: 0 }, { hargaSen: 9.5 }, { hargaSen: -1 }, { hadGuna: 0 }, { kod: '' }, { tamatPada: 'bukan-tarikh' }]) {
      expect((await app.inject({ method: 'POST', url: '/v1/admin/kod-promo', cookies: admin, payload: { ...baik, kod: 'LAIN', ...salah } })).statusCode, JSON.stringify(salah)).toBe(400)
    }
  })

  it('kod promo mesti ada tarikh tamat di masa hadapan, had guna, harga tidak melebihi harga katalog, dan pelan yang tersedia', async () => {
    const admin = await masuk('admin9@x.my')
    await jadiAdmin('admin9@x.my')
    const baik = { kod: 'SEMAK', pelan: 'cikgu_plus', hargaSen: 1490, tamatPada: new Date(Date.now() + 30 * HARI).toISOString(), hadGuna: 10 }
    const { tamatPada: _t, ...tanpaTamat } = baik
    const { hadGuna: _h, ...tanpaHad } = baik
    const hantar = (b: object) => app.inject({ method: 'POST', url: '/v1/admin/kod-promo', cookies: admin, payload: b })
    for (const [nama, b] of [
      ['tanpa tarikh tamat', tanpaTamat],
      ['tarikh tamat null', { ...baik, tamatPada: null }],
      ['tanpa had guna', tanpaHad],
      ['had guna null', { ...baik, hadGuna: null }],
      ['tarikh tamat sudah lepas', { ...baik, tamatPada: new Date(Date.now() - HARI).toISOString() }],
      ['harga melebihi harga katalog', { ...baik, hargaSen: 14900 }],
      ['pelan belum tersedia', { ...baik, pelan: 'ibu_bapa_plus', hargaSen: 100 }],
    ] as const) {
      const r = await hantar(b)
      expect(r.statusCode, nama).toBe(400)
    }
    expect(await pilih(pool, 'SELECT 1 FROM kod_promo')).toHaveLength(0)
    // Sama dengan harga katalog dibenarkan (had atas).
    expect((await hantar(baik)).statusCode).toBe(200)
  })

  it('senarai bayaran: terbaru dahulu, berhalaman, dengan e-mel', async () => {
    await masuk('s@x.my')
    const p = await idPengguna('s@x.my')
    const admin = await masuk('admin6@x.my')
    await jadiAdmin('admin6@x.my')
    for (let i = 0; i < 52; i++) await laksana(pool, `INSERT INTO pembayaran (pengguna_id, produk, jenis, jumlah_sen) VALUES (?, '{"jenis":"pek"}', 'pek', 2000)`, [p])
    const h1 = (await app.inject({ method: 'GET', url: '/v1/admin/pembayaran', cookies: admin })).json<{ item: { id: number; emel: string }[]; halaman: number }>()
    expect(h1.item).toHaveLength(50)
    expect(h1.item[0]!.emel).toBe('s@x.my')
    expect(h1.item[0]!.id).toBeGreaterThan(h1.item[49]!.id)
    const h2 = (await app.inject({ method: 'GET', url: '/v1/admin/pembayaran?halaman=2', cookies: admin })).json<{ item: { id: number }[]; halaman: number }>()
    expect(h2.item).toHaveLength(2)
    expect(h2.halaman).toBe(2)
    expect(h2.item[0]!.id).toBeLessThan(h1.item[49]!.id)
  })

  it('bukan admin 403', async () => {
    const guru = await masuk('guru@x.my')
    const p = await idPengguna('guru@x.my')
    const laluan: [string, string, object?][] = [
      ['GET', '/v1/admin/pembayaran'],
      ['POST', '/v1/admin/kantung', { penggunaId: p, jumlah: 1, nota: 'x' }],
      ['POST', '/v1/admin/pembayaran/1/pulang', { nota: 'x' }],
      ['POST', '/v1/admin/kod-promo', { kod: 'A', pelan: 'cikgu_plus', hargaSen: 100 }],
    ]
    for (const [kaedah, url, payload] of laluan) {
      const r = await app.inject({ method: kaedah as 'GET', url, cookies: guru, payload })
      expect(r.statusCode, url).toBe(403)
      expect((await app.inject({ method: kaedah as 'GET', url, payload })).statusCode, `${url} tanpa sesi`).toBe(401)
    }
    expect(await pilih(pool, `SELECT 1 FROM kantung WHERE sumber='admin'`)).toHaveLength(0)
  })
})
