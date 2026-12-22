import type { Pool } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { laksana, pilih, satu, transaksi } from '../src/db/pangkalan.ts'
import { ambil, bakiSet, beriKantung, luputkan, pulang, sediaPercuma } from '../src/lejar.ts'
import { kosongkanPengguna, sediaPangkalan } from './bantu.ts'

let pool: Pool
const HARI = 86400_000
const KINI = new Date('2027-01-15T04:00:00.000Z')
const tambahHari = (n: number) => new Date(KINI.getTime() + n * HARI)

beforeAll(async () => {
  pool = await sediaPangkalan()
})
afterAll(async () => {
  await pool?.end()
})
beforeEach(async () => {
  await kosongkanPengguna(pool)
})

let bil = 0
async function penggunaBaharu(): Promise<number> {
  bil++
  const h = await laksana(pool, `INSERT INTO pengguna (google_id, emel, nama, tahun) VALUES (?,?,?, JSON_ARRAY())`, [`g-lejar-${bil}`, `lejar${bil}@contoh.my`, 'Cikgu Lejar'])
  return h.insertId
}

const baki = async (kantungId: number) => Number((await satu(pool, 'SELECT baki FROM kantung WHERE id=?', [kantungId]))!.baki)
const ambilT = (penggunaId: number, jumlah: number, tambahan: { dokumenId?: string; kerjaId?: number; kini?: Date } = {}) =>
  transaksi(pool, (c) => ambil(c, { penggunaId, unit: 'set', jumlah, kini: KINI, ...tambahan }))

describe('lejar set', () => {
  it('ambil mengambil yang paling awal luput dahulu, kekal paling akhir', async () => {
    const p = await penggunaBaharu()
    const elaun = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 5, sumber: 'elaun', luputPada: tambahHari(30) }))!
    const pek = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 10, sumber: 'pek', luputPada: null }))!
    const pul = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 2, sumber: 'pulang', luputPada: tambahHari(7) }))!
    expect(await ambilT(p, 4, { dokumenId: 'dok0000000000001' })).toBe(true)
    expect(await baki(pul)).toBe(0)
    expect(await baki(elaun)).toBe(3)
    expect(await baki(pek)).toBe(10)
    const guna = await pilih(pool, `SELECT kantung_id, jumlah, dokumen_id FROM lejar WHERE pengguna_id=? AND sebab='guna' ORDER BY id`, [p])
    expect(guna.map((g) => [Number(g.kantung_id), Number(g.jumlah), g.dokumen_id])).toEqual([[pul, -2, 'dok0000000000001'], [elaun, -2, 'dok0000000000001']])
    // Baki tidak cukup: tiada apa-apa diambil.
    expect(await ambilT(p, 14)).toBe(false)
    expect(await baki(elaun)).toBe(3)
    expect(await baki(pek)).toBe(10)
  })

  it('dua ambil serentak di hujung baki: hanya satu lepas', async () => {
    const p = await penggunaBaharu()
    await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 1, sumber: 'percuma', luputPada: null })
    const hasil = await Promise.all([ambilT(p, 1), ambilT(p, 1)])
    expect(hasil.filter(Boolean)).toHaveLength(1)
    const b = await satu(pool, 'SELECT SUM(baki) AS b FROM kantung WHERE pengguna_id=?', [p])
    expect(Number(b!.b)).toBe(0)
  })

  it('kantung yang luput pada saat ini tidak digunakan', async () => {
    const p = await penggunaBaharu()
    const k = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 5, sumber: 'elaun', luputPada: KINI }))!
    expect(await ambilT(p, 1)).toBe(false)
    expect(await baki(k)).toBe(5)
  })

  it('pulang mengembalikan ke kantung asal sekali sahaja', async () => {
    const p = await penggunaBaharu()
    const a = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 2, sumber: 'elaun', luputPada: tambahHari(10) }))!
    const b = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 5, sumber: 'pek', luputPada: null }))!
    expect(await ambilT(p, 3, { dokumenId: 'dok0000000000002' })).toBe(true)
    expect([await baki(a), await baki(b)]).toEqual([0, 4])
    const k = { kunciUnik: 'pulang:dok:dok0000000000002', dokumenId: 'dok0000000000002', kini: KINI }
    expect(await pulang(pool, k)).toBe(true)
    expect(await pulang(pool, k)).toBe(false)
    expect([await baki(a), await baki(b)]).toEqual([2, 5])
    const n = await satu(pool, `SELECT COUNT(*) AS n FROM kantung WHERE pengguna_id=?`, [p])
    expect(Number(n!.n)).toBe(2)
    // Pulang untuk kerja yang tiada baris guna: tiada apa-apa.
    expect(await pulang(pool, { kunciUnik: 'pulang:kerja:999', kerjaId: 999, kini: KINI })).toBe(false)
  })

  it('pulang serentak hanya sekali', async () => {
    const p = await penggunaBaharu()
    const a = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 3, sumber: 'pek', luputPada: null }))!
    expect(await ambilT(p, 2, { kerjaId: 42 })).toBe(true)
    const k = { kunciUnik: 'pulang:kerja:42', kerjaId: 42, kini: KINI }
    const hasil = await Promise.all([pulang(pool, k), pulang(pool, k)])
    expect(hasil.filter(Boolean)).toHaveLength(1)
    expect(await baki(a)).toBe(3)
  })

  it('pulang serentak bagi dokumen berlainan: semua berjaya', async () => {
    const pengguna = [await penggunaBaharu(), await penggunaBaharu()]
    for (const p of pengguna) {
      await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 4, sumber: 'elaun', luputPada: tambahHari(5) })
      await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 20, sumber: 'pek', luputPada: null })
    }
    const dok = (i: number) => `dokserentak${String(i).padStart(5, '0')}`
    for (let i = 0; i < 16; i++) expect(await ambilT(pengguna[i % 2]!, 1 + (i % 2), { dokumenId: dok(i) })).toBe(true)
    for (let pusingan = 0; pusingan < 3; pusingan++) {
      const hasil = await Promise.all(
        Array.from({ length: 16 }, (_, i) => pulang(pool, { kunciUnik: `pulang:dok:${dok(i)}`, dokumenId: dok(i), kini: KINI })),
      )
      expect(hasil).toEqual(Array(16).fill(pusingan === 0))
    }
    for (const p of pengguna) expect((await bakiSet(pool, p, KINI)).jumlah).toBe(24)
  })

  it('baris guna dengan dokumen dan kerja dipulangkan sekali sahaja melalui mana-mana kunci', async () => {
    const p = await penggunaBaharu()
    const s = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 5, sumber: 'pek', luputPada: null }))!
    expect(await ambilT(p, 2, { dokumenId: 'dok0000000000004', kerjaId: 77 })).toBe(true)
    expect(await pulang(pool, { kunciUnik: 'pulang:dok:dok0000000000004', dokumenId: 'dok0000000000004', kini: KINI })).toBe(true)
    expect(await pulang(pool, { kunciUnik: 'pulang:kerja:77', kerjaId: 77, kini: KINI })).toBe(false)
    expect(await baki(s)).toBe(5)
  })

  it('pulang dokumen tidak memulangkan blok yang diambil untuk dokumen itu', async () => {
    const p = await penggunaBaharu()
    const s = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 5, sumber: 'pek', luputPada: null }))!
    const b = (await beriKantung(pool, { penggunaId: p, unit: 'blok', jumlah: 10, sumber: 'percuma', luputPada: null }))!
    expect(await ambilT(p, 1, { dokumenId: 'dok0000000000005' })).toBe(true)
    expect(await transaksi(pool, (c) => ambil(c, { penggunaId: p, unit: 'blok', jumlah: 1, dokumenId: 'dok0000000000005', kerjaId: 88, kini: KINI }))).toBe(true)
    expect(await pulang(pool, { kunciUnik: 'pulang:dok:dok0000000000005', dokumenId: 'dok0000000000005', kini: KINI })).toBe(true)
    expect([await baki(s), await baki(b)]).toEqual([5, 9])
    expect(await pulang(pool, { kunciUnik: 'pulang:kerja:88', kerjaId: 88, kini: KINI })).toBe(true)
    expect(await baki(b)).toBe(10)
    expect(await pulang(pool, { kunciUnik: 'pulang:kerja:88', kerjaId: 88, kini: KINI })).toBe(false)
  })

  it('pulang selepas kantung luput masuk kantung pulang 7 hari', async () => {
    const p = await penggunaBaharu()
    const a = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 4, sumber: 'elaun', luputPada: tambahHari(1) }))!
    expect(await ambilT(p, 3, { dokumenId: 'dok0000000000003' })).toBe(true)
    const kemudian = tambahHari(2)
    expect(await pulang(pool, { kunciUnik: 'pulang:dok:dok0000000000003', dokumenId: 'dok0000000000003', kini: kemudian })).toBe(true)
    expect(await baki(a)).toBe(1)
    const baru = await pilih(pool, `SELECT baki, diberi, sumber, luput_pada FROM kantung WHERE pengguna_id=? AND id<>?`, [p, a])
    expect(baru).toHaveLength(1)
    expect(baru[0]!.sumber).toBe('pulang')
    expect(Number(baru[0]!.baki)).toBe(3)
    expect((baru[0]!.luput_pada as Date).getTime()).toBe(kemudian.getTime() + 7 * HARI)
    const b = await bakiSet(pool, p, kemudian)
    expect(b.jumlah).toBe(3)
  })

  it('bawa baki: elaun bulan lalu digunakan dahulu', async () => {
    const p = await penggunaBaharu()
    const lalu = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 30, sumber: 'elaun', luputPada: tambahHari(15) }))!
    const kini = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 30, sumber: 'elaun', luputPada: tambahHari(45) }))!
    await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 25, sumber: 'pek', luputPada: null })
    await beriKantung(pool, { penggunaId: p, unit: 'blok', jumlah: 10, sumber: 'percuma', luputPada: null })
    expect(await ambilT(p, 24)).toBe(true)
    expect(await baki(lalu)).toBe(6)
    expect(await baki(kini)).toBe(30)
    const b = await bakiSet(pool, p, KINI)
    expect(b).toEqual({
      jumlah: 61,
      bulanan: { baki: 30, diberi: 30 },
      dibawa: 6,
      kekal: 25,
      percuma: 0,
      rujukan: 0,
      luputPada: tambahHari(15).toISOString(),
      elaunSeterusnya: null,
      blok: { percumaBaki: 10, berbayar: false },
    })
    expect(await ambilT(p, 8)).toBe(true)
    expect(await baki(lalu)).toBe(0)
    expect(await baki(kini)).toBe(28)
  })

  it('luputkan menulis baris luput dan baki sifar', async () => {
    const p = await penggunaBaharu()
    const a = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 5, sumber: 'elaun', luputPada: KINI }))!
    const b = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 5, sumber: 'elaun', luputPada: tambahHari(1) }))!
    const c = (await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 5, sumber: 'pek', luputPada: null }))!
    expect(await luputkan(pool, KINI)).toBe(1)
    expect([await baki(a), await baki(b), await baki(c)]).toEqual([0, 5, 5])
    const l = await pilih(pool, `SELECT kantung_id, jumlah FROM lejar WHERE pengguna_id=? AND sebab='luput'`, [p])
    expect(l.map((x) => [Number(x.kantung_id), Number(x.jumlah)])).toEqual([[a, -5]])
    expect(await luputkan(pool, KINI)).toBe(0)
    // Baki dan sejarah sepadan.
    const s = await satu(pool, 'SELECT SUM(jumlah) AS j FROM lejar WHERE kantung_id=?', [a])
    expect(Number(s!.j)).toBe(0)
  })

  it('beriKantung dengan kunci sama hanya sekali', async () => {
    const p = await penggunaBaharu()
    const a = await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 25, sumber: 'pek', luputPada: null, kunciUnik: 'pek:1', rujukan: '1' })
    const b = await beriKantung(pool, { penggunaId: p, unit: 'set', jumlah: 25, sumber: 'pek', luputPada: null, kunciUnik: 'pek:1', rujukan: '1' })
    expect(a).toBeTypeOf('number')
    expect(b).toBeNull()
    const n = await satu(pool, `SELECT COUNT(*) AS n FROM lejar WHERE pengguna_id=? AND sebab='beri' AND jumlah=25`, [p])
    expect(Number(n!.n)).toBe(1)
  })

  it('sediaPercuma memberi 3 set dan 10 blok sekali sahaja', async () => {
    const p = await penggunaBaharu()
    await sediaPercuma(pool, p)
    await sediaPercuma(pool, p)
    const b = await bakiSet(pool, p, KINI)
    expect(b).toEqual({ jumlah: 3, bulanan: null, dibawa: 0, kekal: 3, percuma: 3, rujukan: 0, luputPada: null, elaunSeterusnya: null, blok: { percumaBaki: 10, berbayar: false } })
  })
})

describe('migrasi 002-pelan', () => {
  it('pengguna sedia ada mendapat kantung percuma dan kod rujukan', async () => {
    // Bina semula pangkalan hingga 001 sahaja, tambah pengguna, kemudian jalankan migrasi selebihnya.
    const { MIGRASI } = await import('../src/db/skema.ts')
    const { migrasi } = await import('../src/db/migrasi.ts')
    await laksana(pool, 'SET FOREIGN_KEY_CHECKS=0')
    const jadual = await pilih(pool, `SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()`)
    for (const j of jadual) await laksana(pool, `DROP TABLE \`${j.t}\``)
    await laksana(pool, 'SET FOREIGN_KEY_CHECKS=1')
    const c = await pool.getConnection()
    try {
      for (const s of MIGRASI[0]!.sql) await c.query(s)
      await c.query(`CREATE TABLE migrasi (nama VARCHAR(80) PRIMARY KEY, dijalankan_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3))`)
      await c.query(`INSERT INTO migrasi (nama) VALUES (?)`, [MIGRASI[0]!.nama])
      await c.query(`INSERT INTO pengguna (google_id, emel, nama, tahun) VALUES ('g-lama-1','a@contoh.my','A', JSON_ARRAY()), ('g-lama-2','b@contoh.my','B', JSON_ARRAY())`)
    } finally {
      c.release()
    }
    expect(await migrasi(pool)).toContain('002-pelan')
    const pg = await pilih(pool, 'SELECT id, kod_rujukan FROM pengguna ORDER BY id')
    expect(pg).toHaveLength(2)
    for (const u of pg) {
      expect(u.kod_rujukan).toMatch(/^[A-Z0-9]{8}$/)
      expect(await bakiSet(pool, u.id, KINI)).toMatchObject({ jumlah: 3, kekal: 3, blok: { percumaBaki: 10 } })
      // sediaPercuma selepas migrasi tidak memberi dua kali.
      await sediaPercuma(pool, u.id)
      expect((await bakiSet(pool, u.id, KINI)).jumlah).toBe(3)
    }
    expect(pg[0]!.kod_rujukan).not.toBe(pg[1]!.kod_rujukan)
    const beri = await satu(pool, `SELECT COUNT(*) AS n, SUM(jumlah) AS j FROM lejar WHERE sebab='beri'`)
    expect([Number(beri!.n), Number(beri!.j)]).toEqual([4, 26])
  })
})
