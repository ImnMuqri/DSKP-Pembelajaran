import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { SkemaDokumen, adalahSoalan, semuaBlok, type DokumenPenuh, type Pengguna } from '@bahan/kongsi'
import { laksana, pilih, satu } from '../src/db/pangkalan.ts'
import { beriKantung } from '../src/lejar.ts'
import { MAKS_CUBAAN, pulihTergantung, tuntut } from '../src/pekerja/baris.ts'
import { kesanGagal, prosesSatu, type KonteksPekerja } from '../src/pekerja/gelung.ts'
import { penulisContoh } from '../src/pekerja/penulis-contoh.ts'
import type { Penulis } from '../src/pekerja/penulis.ts'
import { muatKamus } from '../src/pekerja/penyemak.ts'
import { ralatStruktur } from '../src/pekerja/resepi.ts'
import { PERMINTAAN, aplikasiUjian, kosongkanPengguna, sediaPangkalan } from './bantu.ts'

let pool: Pool
let app: FastifyInstance
let masuk: (emel: string) => Promise<{ sesi: string }>
const kamus = muatKamus(join(import.meta.dirname, '../../../data/bahasa/perkataan.txt'))
const senyap = { info() {}, warn() {}, error() {} }

function konteks(penulis: Penulis = penulisContoh()): KonteksPekerja {
  return { pool, pintu: undefined as never, konfig: undefined as never, storan: undefined as never, penulis, kamus, versiPrompt: 'ujian123', log: senyap }
}

beforeAll(async () => {
  pool = await sediaPangkalan()
  ;({ app, masuk } = await aplikasiUjian(pool))
})
afterAll(async () => {
  await app?.close()
  await pool?.end()
})
beforeEach(async () => kosongkanPengguna(pool))

async function cipta(body: object = PERMINTAAN, emel = 'p@x.my') {
  const { sesi } = await masuk(emel)
  const r = await app.inject({ method: 'POST', url: '/v1/generations', cookies: { sesi }, payload: body })
  if (r.statusCode !== 201) throw new Error(r.body)
  return { sesi, id: r.json<{ id: string }>().id }
}
const dapat = async (sesi: string, id: string) => (await app.inject({ method: 'GET', url: `/v1/generations/${id}`, cookies: { sesi } })).json<DokumenPenuh>()
const saya = async (sesi: string) => (await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).json<Pengguna>()
const kuota = async (sesi: string) => (await saya(sesi)).hadHarian

const SEMUA_JENIS = [
  { nama: 'lembaran kerja', body: PERMINTAAN },
  { nama: 'lembaran kerja latihan dipilih', body: { ...PERMINTAAN, kemahiran: 5, sp: ['5.1.1'], pilihan: { ...PERMINTAAN.pilihan, bilSoalan: 10, latihan: ['objektif', 'isi_kosong', 'padanan'] } } },
  { nama: 'bahan mengajar petikan', body: { ...PERMINTAAN, jenis: 'bahan_mengajar', pilihan: { subjenis: 'petikan_bacaan' } } },
  { nama: 'bahan mengajar puisi', body: { ...PERMINTAAN, jenis: 'bahan_mengajar', kemahiran: 4, sp: ['4.1.1'], pilihan: { subjenis: 'puisi' } } },
  { nama: 'bahan mengajar mendengar', body: { ...PERMINTAAN, jenis: 'bahan_mengajar', kemahiran: 1, sp: ['1.1.2'], pilihan: { subjenis: 'aktiviti_mendengar' } } },
  { nama: 'modul (rangka)', body: { ...PERMINTAAN, jenis: 'modul_latihan', tema: ['Kekeluargaan', 'Kebersihan dan Kesihatan'], pilihan: { latihanSetema: 2, kulit: true } } },
  { nama: 'pentaksiran pendek', body: { ...PERMINTAAN, jenis: 'soalan_pentaksiran', pilihan: { tp: [3, 1], format: 'objektif', bilSoalan: 6 } } },
  { nama: 'pentaksiran panjang (rangka)', body: { ...PERMINTAAN, tahun: 3, kemahiran: 3, sp: ['3.2.1'], jenis: 'soalan_pentaksiran', pilihan: { tp: [1, 2, 4], format: 'subjektif', bilSoalan: 14 } } },
]

describe('janaan', () => {
  for (const { nama, body } of SEMUA_JENIS) {
    it(`menjana ${nama} yang sah`, async () => {
      const { sesi, id } = await cipta(body)
      expect(await prosesSatu(konteks(), 'jana')).toBe(true)
      const d = await dapat(sesi, id)
      expect(d.status, d.ralat ?? '').toBe('done')
      expect(SkemaDokumen.safeParse(d.kandungan).success).toBe(true)
      expect(ralatStruktur(d.permintaan, d.kandungan!)).toEqual([])
      expect(d).toMatchObject({ model: 'contoh', versi: 1, peringkat: null })
      const soalan = semuaBlok(d.kandungan!).filter((b) => adalahSoalan(b.jenis))
      expect(d.semakan!.disahkan.length).toBeGreaterThan(0)
      expect(d.semakan!.disahkan.every((x) => soalan.some((b) => b.id === x))).toBe(true)
      const b = await satu(pool, 'SELECT versi_prompt, kandungan_asal, mula_pada, siap_pada FROM dokumen WHERE id=?', [id])
      expect(b).toMatchObject({ versi_prompt: 'ujian123' })
      expect(b!.kandungan_asal).toEqual(d.kandungan)
      expect(b!.siap_pada.getTime()).toBeGreaterThanOrEqual(b!.mula_pada.getTime())
      expect((await satu(pool, 'SELECT status FROM kerja WHERE dokumen_id=?', [id]))!.status).toBe('done')
    })
  }

  it('lorong kosong memulangkan false', async () => {
    expect(await prosesSatu(konteks(), 'jana')).toBe(false)
  })

  it('peringkat sebenar ditulis semasa menjana', async () => {
    const { sesi, id } = await cipta()
    const dilihat: (string | null)[] = []
    const asal = penulisContoh()
    const pemerhati: Penulis = {
      ...asal,
      bahagian: async (k, r) => {
        dilihat.push((await dapat(sesi, id)).peringkat)
        return asal.bahagian(k, r)
      },
      jawab: async (k, s, b) => {
        dilihat.push((await dapat(sesi, id)).peringkat)
        return asal.jawab(k, s, b)
      },
    }
    await prosesSatu(konteks(pemerhati), 'jana')
    expect(dilihat).toEqual(['bahagian', 'semakan'])
  })

  it('jawapan yang tidak dapat disahkan ditulis semula, kemudian menjadi amaran', async () => {
    const { sesi, id } = await cipta()
    const asal = penulisContoh()
    let tulisSemula = 0
    const keliru: Penulis = {
      ...asal,
      blok: async (k, b, p) => (tulisSemula++, asal.blok(k, b, p)),
      // Penyemak sentiasa tidak bersetuju dengan soalan pertama.
      jawab: async (k, s, b) => (await asal.jawab(k, s, b)).map((j, i) => (i === 0 && j.id === 'k1' ? { ...j, jawapan: 'tiada' } : j)),
    }
    await prosesSatu(konteks(keliru), 'jana')
    const d = await dapat(sesi, id)
    expect(d.status).toBe('done')
    expect(tulisSemula).toBe(2)
    expect(d.semakan!.disahkan).not.toContain('k1')
    expect(d.semakan!.amaran.some((a) => a.blokId === 'k1' && a.mesej.includes('tidak dapat disahkan'))).toBe(true)
  })
})

describe('kegagalan dan pemulihan', () => {
  const rosak = (): Penulis => ({ ...penulisContoh(), bahagian: async () => { throw new Error('API tidak tersedia') } })

  it('dicuba semula, kemudian gagal dan kuota dipulangkan sekali', async () => {
    const { sesi, id } = await cipta()
    expect((await kuota(sesi)).guna).toBe(1)
    expect((await saya(sesi)).baki.jumlah).toBe(2)
    await laksana(pool, 'UPDATE penggunaan SET kiraan = kiraan + 1') // guna lain, supaya pemulangan berganda kelihatan
    for (let i = 1; i < MAKS_CUBAAN; i++) {
      await prosesSatu(konteks(rosak()), 'jana')
      const d = await dapat(sesi, id)
      expect(d.status).toBe('queued')
      expect((await kuota(sesi)).guna).toBe(2)
    }
    await prosesSatu(konteks(rosak()), 'jana')
    const d = await dapat(sesi, id)
    expect(d.status).toBe('failed')
    expect(d.ralat).toContain('Kuota cikgu tidak digunakan')
    expect(d.ralat).not.toContain('API')
    expect((await kuota(sesi)).guna).toBe(1)
    expect((await saya(sesi)).baki.jumlah).toBe(3)
    const k = await satu(pool, 'SELECT status, cubaan, ralat FROM kerja WHERE dokumen_id=?', [id])
    expect(k).toMatchObject({ status: 'failed', cubaan: 3, ralat: 'API tidak tersedia' })
    // Sapuan pemulihan selepas itu tidak memulangkan kuota sekali lagi.
    await kesanGagal({ pool })({ id: 0, dokumen_id: id, jenis: 'jana' } as never, 'x')
    expect((await kuota(sesi)).guna).toBe(1)
    expect((await saya(sesi)).baki.jumlah).toBe(3)
  })

  it('janaan gagal memulangkan set ke kantung asal', async () => {
    const { sesi, id } = await cipta(PERMINTAAN, 'asal@x.my')
    const p = await satu(pool, 'SELECT id FROM pengguna WHERE emel=?', ['asal@x.my'])
    // Kantung yang luput lebih awal digunakan dahulu; set percuma kekal tidak disentuh.
    const luput = new Date(Date.now() + 3600_000)
    await beriKantung(pool, { penggunaId: p!.id, unit: 'set', jumlah: 5, sumber: 'elaun', luputPada: luput })
    const { id: id2 } = (await app.inject({ method: 'POST', url: '/v1/generations', cookies: { sesi }, payload: PERMINTAAN })).json<{ id: string }>()
    const gunaDari = await satu(pool, `SELECT k.sumber, k.id FROM lejar l JOIN kantung k ON k.id=l.kantung_id WHERE l.dokumen_id=? AND l.sebab='guna'`, [id2])
    expect(gunaDari!.sumber).toBe('elaun')
    expect((await saya(sesi)).baki.jumlah).toBe(6)
    for (let i = 0; i < MAKS_CUBAAN; i++) await prosesSatu(konteks(rosak()), 'jana')
    // Dua dokumen gagal (yang pertama di hadapan baris, yang kedua kemudian).
    expect((await dapat(sesi, id)).status).toBe('failed')
    await laksana(pool, `UPDATE kerja SET cubaan=? WHERE dokumen_id=?`, [MAKS_CUBAAN, id2])
    for (let i = 0; i < MAKS_CUBAAN; i++) await prosesSatu(konteks(rosak()), 'jana')
    expect((await dapat(sesi, id2)).status).toBe('failed')
    expect((await saya(sesi)).baki.jumlah).toBe(8)
    const asal = await satu(pool, 'SELECT baki FROM kantung WHERE id=?', [gunaDari!.id])
    expect(Number(asal!.baki)).toBe(5)
    expect((await satu(pool, `SELECT COUNT(*) n FROM lejar WHERE sebab='pulang'`))!.n).toBe(2)
  })

  it('kerja yang terhenti pada cubaan terakhir ditanda gagal dan kuota dipulangkan tepat sekali', async () => {
    const { sesi, id } = await cipta()
    const k = await tuntut(pool, 'jana')
    await cipta() // dokumen kedua (masih beratur) supaya pemulangan berganda kelihatan
    expect(k!.dokumen_id).toBe(id)
    // Pekerja mati semasa cubaan terakhir.
    await laksana(pool, `UPDATE kerja SET cubaan=?, dikunci_pada=NOW(3) - INTERVAL 10 MINUTE WHERE id=?`, [MAKS_CUBAAN, k!.id])
    await Promise.all([pulihTergantung(pool, kesanGagal({ pool })), pulihTergantung(pool, kesanGagal({ pool }))])
    await pulihTergantung(pool, kesanGagal({ pool }))
    expect((await dapat(sesi, id)).status).toBe('failed')
    expect((await kuota(sesi)).guna).toBe(1)
    expect((await saya(sesi)).baki.jumlah).toBe(2) // satu set dipulangkan, dokumen kedua masih beratur
  })

  it('dokumen yang sudah siap tidak dipulangkan set atau kiraan harian apabila kesan gagal dipanggil', async () => {
    const { sesi, id } = await cipta()
    await prosesSatu(konteks(), 'jana')
    expect((await dapat(sesi, id)).status).toBe('done')
    await kesanGagal({ pool })({ id: 0, dokumen_id: id, jenis: 'jana' } as never, 'x')
    expect((await saya(sesi)).baki.jumlah).toBe(2)
    expect((await kuota(sesi)).guna).toBe(1)
    expect((await dapat(sesi, id)).status).toBe('done')
    expect((await satu(pool, `SELECT COUNT(*) n FROM lejar WHERE sebab='pulang'`))!.n).toBe(0)
  })

  it('kerja terhenti sebelum cubaan terakhir dibariskan semula', async () => {
    const { id } = await cipta()
    const k = await tuntut(pool, 'jana')
    await laksana(pool, `UPDATE kerja SET dikunci_pada=NOW(3) - INTERVAL 10 MINUTE WHERE id=?`, [k!.id])
    expect(await pulihTergantung(pool, kesanGagal({ pool }))).toBe(1)
    expect((await satu(pool, 'SELECT status FROM kerja WHERE id=?', [k!.id]))!.status).toBe('queued')
    expect(await prosesSatu(konteks(), 'jana')).toBe(true)
    expect((await satu(pool, 'SELECT status FROM dokumen WHERE id=?', [id]))!.status).toBe('done')
  })

  it('kerja yang masih berdenyut tidak disentuh', async () => {
    await cipta()
    await tuntut(pool, 'jana')
    expect(await pulihTergantung(pool, kesanGagal({ pool }))).toBe(0)
  })

  it('dua pekerja serentak menuntut kerja berlainan', async () => {
    await cipta(PERMINTAAN, 'a1@x.my')
    await cipta(PERMINTAAN, 'a2@x.my')
    const [a, b, c] = await Promise.all([tuntut(pool, 'jana'), tuntut(pool, 'jana'), tuntut(pool, 'jana')])
    const id = [a, b, c].filter(Boolean).map((x) => x!.id)
    expect(id).toHaveLength(2)
    expect(new Set(id).size).toBe(2)
    expect(await tuntut(pool, 'eksport')).toBeNull()
  })
})

describe('blok yang melanggar had', () => {
  /** Penulis yang merosakkan blok pertama setiap dokumen, dan mengira panggilan. */
  function penulisRosak(rosakkan: (b: Record<string, unknown>) => void, baiki = true) {
    const asal = penulisContoh()
    const kira = { bahagian: 0, blok: 0, sebab: [] as string[] }
    const w: Penulis = {
      ...asal,
      bahagian: async (k, r) => {
        kira.bahagian++
        const s = await asal.bahagian(k, r)
        rosakkan(s[0]!.blok[0]!)
        return s
      },
      blok: async (k, b, p) => {
        kira.blok++
        kira.sebab.push(...(p.sebab ?? []))
        const baru = await asal.blok(k, b, p)
        if (!baiki) rosakkan(baru)
        return baru
      },
    }
    return { w, kira }
  }
  const markahMelampau = (b: Record<string, unknown>) => { b.markah = 99 }

  it('hanya blok itu ditulis semula, bukan seluruh dokumen', async () => {
    const { sesi, id } = await cipta()
    const { w, kira } = penulisRosak(markahMelampau)
    await prosesSatu(konteks(w), 'jana')
    expect((await dapat(sesi, id)).status).toBe('done')
    expect(kira.bahagian).toBe(1)
    expect(kira.blok).toBe(1)
    expect(kira.sebab.join()).toContain('markah')
  })

  it('kod SP dengan awalan "SP" dibersihkan tanpa panggilan AI tambahan', async () => {
    const { sesi, id } = await cipta()
    const { w, kira } = penulisRosak((b) => { b.sp = (b.sp as string[]).map((x) => `SP ${x}`) })
    await prosesSatu(konteks(w), 'jana')
    const d = await dapat(sesi, id)
    expect(d.status).toBe('done')
    expect(semuaBlok(d.kandungan!)[0]!.sp[0]).toMatch(/^\d\.\d+\.\d+$/)
    expect(kira).toMatchObject({ bahagian: 1, blok: 0 })
  })

  it('blok yang kekal rosak menggagalkan cubaan, dengan nilai sebenar dalam log', async () => {
    await cipta()
    const { w, kira } = penulisRosak(markahMelampau, false)
    const log: object[] = []
    await prosesSatu({ ...konteks(w), log: { ...senyap, warn: (o: object) => { log.push(o) } } }, 'jana')
    expect(kira.blok).toBe(2)
    expect(JSON.stringify(log)).toContain('"nilai":"99"')
    expect((await satu(pool, 'SELECT status FROM kerja'))!.status).toBe('queued')
  })
})

describe('kos AI', () => {
  const guna = { langkah: 'bahagian' as const, model: 'claude-sonnet-5-5', input: 1000, cacheTulis: 0, cacheBaca: 0, output: 9800, pemikiran: 5000 } // USD 0.10
  const berbayar = (): Penulis => {
    const asal = penulisContoh()
    return {
      ...asal,
      bahagian: async (k, r) => { await k.catat!(guna); return asal.bahagian(k, r) },
      blok: async (k, b, p) => { await k.catat!({ ...guna, langkah: 'blok' }); return asal.blok(k, b, p) },
    }
  }
  const kos = async (sesi: string) => (await app.inject({ method: 'GET', url: '/v1/admin/kos', cookies: { sesi } }))

  it('dicatat setiap kerja dan diringkaskan untuk admin sahaja', async () => {
    const { sesi, id } = await cipta(PERMINTAAN, 'kos@x.my')
    await prosesSatu(konteks(berbayar()), 'jana')
    const blok = semuaBlok((await dapat(sesi, id)).kandungan!).find((b) => adalahSoalan(b.jenis))!
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/${blok.id}/regenerate`, cookies: { sesi }, payload: {} })
    await prosesSatu(konteks(berbayar()), 'jana')
    // Bahan kedua gagal pada setiap cubaan: tiada set siap, tetapi kosnya tetap dikira.
    await cipta(PERMINTAAN, 'kos@x.my')
    const gagal: Penulis = { ...penulisContoh(), bahagian: async (k) => { await k.catat!(guna); throw new Error('gagal') } }
    for (let i = 0; i < MAKS_CUBAAN; i++) await prosesSatu(konteks(gagal), 'jana')

    expect((await kos(sesi)).statusCode).toBe(403)
    await laksana(pool, `UPDATE pengguna SET peranan='admin' WHERE emel='kos@x.my'`)
    const r = (await kos(sesi)).json()
    const seCall = 0.1 * r.kadarMyr * 100
    expect(r.jenis).toHaveLength(1)
    expect(r.jenis[0]).toMatchObject({ jenis: 'lembaran_kerja', siap: 1, gagal: 1, set: 1 })
    expect(r.seSetSen).toBeCloseTo(seCall * (1 + MAKS_CUBAAN))
    expect(r.janaSemula.bil).toBe(1)
    expect(r.janaSemula.purataSen).toBeCloseTo(seCall)
    expect(r.jumlahSen).toBeCloseTo(seCall * (2 + MAKS_CUBAAN))
    expect(r.tanpaHarga).toBe(0)
    expect(r.dokumen).toHaveLength(2)

    // Kos kekal selepas guru memadam bahannya.
    await app.inject({ method: 'DELETE', url: `/v1/generations/${id}`, cookies: { sesi } })
    const lepas = (await kos(sesi)).json()
    expect(lepas.seSetSen).toBeCloseTo(r.seSetSen)
    expect(lepas.dokumen.find((d: { id: string }) => d.id === id).tajuk).toBeNull()
  })

  it('kegagalan mencatat tidak menggagalkan janaan', async () => {
    const { sesi, id } = await cipta()
    const asal = penulisContoh()
    const w: Penulis = { ...asal, bahagian: async (k, r) => { await k.catat!({ ...guna, model: 'x'.repeat(200) }); return asal.bahagian(k, r) } }
    await prosesSatu(konteks(w), 'jana')
    expect((await dapat(sesi, id)).status).toBe('done')
  })
})

describe('jana semula blok', () => {
  async function siapDijana() {
    const { sesi, id } = await cipta()
    await prosesSatu(konteks(), 'jana')
    return { sesi, id, d: await dapat(sesi, id) }
  }

  it('hanya blok itu berubah, versi naik, nota dihantar sebagai data', async () => {
    const { sesi, id, d } = await siapDijana()
    const sasaran = semuaBlok(d.kandungan!).find((b) => adalahSoalan(b.jenis))!
    let notaDiterima: string | undefined
    const asal = penulisContoh()
    const w: Penulis = { ...asal, blok: async (k, b, p) => ((notaDiterima = p.nota), asal.blok(k, b, p)) }
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/${sasaran.id}/regenerate`, cookies: { sesi }, payload: { nota: 'Lebih mudah' } })
    expect(await prosesSatu(konteks(w), 'jana')).toBe(true)
    const baru = await dapat(sesi, id)
    expect(notaDiterima).toBe('Lebih mudah')
    expect(baru.versi).toBe(2)
    expect(baru.blokMenunggu).toEqual([])
    const lain = (x: DokumenPenuh) => semuaBlok(x.kandungan!).filter((b) => b.id !== sasaran.id)
    expect(lain(baru)).toEqual(lain(d))
    expect(semuaBlok(baru.kandungan!).find((b) => b.id === sasaran.id)).not.toEqual(sasaran)
    expect((await satu(pool, 'SELECT kandungan_asal FROM dokumen WHERE id=?', [id]))!.kandungan_asal).toEqual(d.kandungan)
  })

  it('suntingan guru semasa blok dijana tidak hilang, dan simpanan lama ditolak', async () => {
    const { sesi, id, d } = await siapDijana()
    const [s1, s2] = semuaBlok(d.kandungan!).filter((b) => adalahSoalan(b.jenis))
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/${s1!.id}/regenerate`, cookies: { sesi }, payload: {} })
    const asal = penulisContoh()
    const w: Penulis = {
      ...asal,
      blok: async (k, b, p) => {
        // Guru menyimpan suntingan pada blok lain semasa penulis sedang bekerja.
        const sunting = structuredClone(d.kandungan!)
        const t = semuaBlok(sunting).find((x) => x.id === s2!.id)! as { sp: string[] }
        t.sp = ['2.1.1']
        ;(semuaBlok(sunting).find((x) => x.id === s2!.id) as Record<string, unknown>).markah = 5
        const r = await app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: { sesi }, payload: { versi: 1, kandungan: sunting } })
        expect(r.statusCode).toBe(200)
        return asal.blok(k, b, p)
      },
    }
    await prosesSatu(konteks(w), 'jana')
    const akhir = await dapat(sesi, id)
    expect(akhir.versi).toBe(3)
    expect(semuaBlok(akhir.kandungan!).find((b) => b.id === s2!.id)!.markah).toBe(5)
    expect(semuaBlok(akhir.kandungan!).find((b) => b.id === s1!.id)).not.toEqual(s1)
    const lama = await app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: { sesi }, payload: { versi: 2, kandungan: d.kandungan } })
    expect(lama.statusCode).toBe(409)
  })

  it('blok yang dipadam guru semasa menunggu: tiada perubahan', async () => {
    const { sesi, id, d } = await siapDijana()
    const s1 = semuaBlok(d.kandungan!).find((b) => adalahSoalan(b.jenis))!
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/${s1.id}/regenerate`, cookies: { sesi }, payload: {} })
    const tanpa = { bahagian: d.kandungan!.bahagian.map((s) => ({ ...s, blok: s.blok.filter((b) => b.id !== s1.id) })) }
    await app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: { sesi }, payload: { versi: 1, kandungan: tanpa } })
    await prosesSatu(konteks(), 'jana')
    const akhir = await dapat(sesi, id)
    expect(akhir.versi).toBe(2)
    expect(akhir.kandungan).toEqual(tanpa)
  })

  it('kegagalan muktamad memulangkan had blok akaun berbayar', async () => {
    const { sesi, id, d } = await siapDijana()
    const p = await satu(pool, 'SELECT id FROM pengguna')
    await beriKantung(pool, { penggunaId: p!.id, unit: 'set', jumlah: 10, sumber: 'pek', luputPada: null })
    const s1 = semuaBlok(d.kandungan!).find((b) => adalahSoalan(b.jenis))!
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/${s1.id}/regenerate`, cookies: { sesi }, payload: {} })
    expect((await satu(pool, 'SELECT kiraan_blok FROM penggunaan'))!.kiraan_blok).toBe(1)
    const rosak: Penulis = { ...penulisContoh(), blok: async () => { throw new Error('gagal') } }
    for (let i = 0; i < MAKS_CUBAAN; i++) await prosesSatu(konteks(rosak), 'jana')
    expect((await satu(pool, 'SELECT kiraan_blok FROM penggunaan'))!.kiraan_blok).toBe(0)
    expect((await dapat(sesi, id)).kandungan).toEqual(d.kandungan)
    expect((await pilih(pool, `SELECT status FROM kerja WHERE jenis='jana_blok'`))[0]!.status).toBe('failed')
  })

  it('akaun percuma jana semula blok guna kantung blok; gagal dipulangkan', async () => {
    const { sesi, id, d } = await siapDijana()
    const s1 = semuaBlok(d.kandungan!).find((b) => adalahSoalan(b.jenis))!
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/${s1.id}/regenerate`, cookies: { sesi }, payload: {} })
    expect((await saya(sesi)).baki.blok.percumaBaki).toBe(9)
    expect((await satu(pool, 'SELECT kiraan_blok FROM penggunaan'))!.kiraan_blok).toBe(0)
    const rosak: Penulis = { ...penulisContoh(), blok: async () => { throw new Error('gagal') } }
    for (let i = 0; i < MAKS_CUBAAN; i++) await prosesSatu(konteks(rosak), 'jana')
    expect((await saya(sesi)).baki.blok.percumaBaki).toBe(10)
    // Panggilan kesan berulang tidak memulangkan dua kali.
    const k = (await satu(pool, `SELECT id, dokumen_id, jenis, muatan, dicipta_pada FROM kerja WHERE jenis='jana_blok'`))!
    await kesanGagal({ pool })({ ...k, muatan: k.muatan } as never, 'x')
    expect((await saya(sesi)).baki.blok.percumaBaki).toBe(10)
    expect((await satu(pool, `SELECT COUNT(*) n FROM lejar WHERE sebab='pulang'`))!.n).toBe(1)
  })
})
