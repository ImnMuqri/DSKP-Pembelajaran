import { pintuPalsu } from '../src/bayar/palsu.ts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { DokumenPenuh, PokokKurikulum, Pengguna, SenaraiDokumen } from '@bahan/kongsi'
import { laksana, pilih, satu } from '../src/db/pangkalan.ts'
import { importKurikulum } from '../src/kurikulum.ts'
import { beriKantung } from '../src/lejar.ts'
import { pulangKuota } from '../src/kuota.ts'
import { muatPembetulan } from '../src/pekerja/pembetulan.ts'
import { KANDUNGAN, PERMINTAAN, aplikasiUjian, bacaFailKurikulum, kosongkanPengguna, sediaPangkalan, siapkan } from './bantu.ts'

let pool: Pool
let app: FastifyInstance
let masuk: (emel: string, nama?: string) => Promise<{ sesi: string }>
/** Had harian tinggi supaya hanya baki set yang menghalang. */
let besar: Awaited<ReturnType<typeof aplikasiUjian>>

beforeAll(async () => {
  pool = await sediaPangkalan()
  ;({ app, masuk } = await aplikasiUjian(pool))
  besar = await aplikasiUjian(pool, { hadHarian: 15 })
})
afterAll(async () => {
  await besar?.app.close()
  await app?.close()
  await pool?.end()
})
beforeEach(async () => kosongkanPengguna(pool))

const cipta = (sesi: string, body: unknown = PERMINTAAN, a: FastifyInstance = app) =>
  a.inject({ method: 'POST', url: '/v1/generations', cookies: { sesi }, payload: body as object })
const baki = async (sesi: string, a: FastifyInstance = app) => (await a.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).json<Pengguna>()
const beriPek = async (emel: string, jumlah = 10) => {
  const { sesi } = await masuk(emel)
  const p = await satu(pool, 'SELECT id FROM pengguna WHERE emel=?', [emel])
  await beriKantung(pool, { penggunaId: p!.id, unit: 'set', jumlah, sumber: 'pek', luputPada: null })
  return sesi
}

describe('kurikulum', () => {
  it('memulangkan pokok penuh tanpa sesi', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/kurikulum/BM_SK/1' })
    expect(r.statusCode).toBe(200)
    expect(r.headers['cache-control']).toContain('public')
    const p = r.json<PokokKurikulum>()
    expect(p.versi).toBe('KSSR2017')
    expect(p.sk.length).toBe(14)
    expect(p.sk.flatMap((s) => s.sp).length).toBe(29)
    expect(p.tema.length).toBe(6)
    expect(p.tema[0]!.sp).toContain('2.1.1')
    const sk1 = p.sk.find((s) => s.kod === '1.1')!
    expect(sk1.sp[0]!.butiran).toContain('vokal')
    // Seni Bahasa memakai deskriptor TP Membaca.
    const fail = bacaFailKurikulum(1)
    const seni = p.sk.find((s) => s.kemahiran === 4)!
    expect(seni.tp.map((t) => t.pernyataan)).toEqual(fail.prestasi['2'])
    expect(seni.tp.map((t) => t.tahap)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('404 untuk Tahun yang tiada', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/kurikulum/BM_SK/5' })).statusCode).toBe(404)
  })

  it('import berulang tidak menduplikasi dan melaporkan perbezaan', async () => {
    const fail = bacaFailKurikulum(2)
    const p1 = await importKurikulum(pool, fail, { sahkan: false })
    expect(p1.tambah).toEqual([])
    expect(p1.ubah).toEqual([])
    expect(p1.sama).toBe(33)
    const ubah = structuredClone(fail)
    ubah.sk[0].sp[0].pernyataan = 'Pernyataan baharu'
    ubah.sk[0].sp.push({ kod: '1.1.9', pernyataan: 'SP tambahan', butiran: [], kak: false })
    const p2 = await importKurikulum(pool, ubah, { sahkan: false })
    expect(p2.tambah).toEqual(['1.1.9'])
    expect(p2.ubah.map((u) => u.kod)).toEqual([fail.sk[0].sp[0].kod])
    // Pratonton tidak mengubah apa-apa.
    expect((await importKurikulum(pool, fail, { sahkan: false })).sama).toBe(33)
  })
})

describe('auth dan profil', () => {
  it('401 tanpa sesi, kemudian me selepas log masuk', async () => {
    expect((await app.inject({ method: 'GET', url: '/v1/auth/me' })).statusCode).toBe(401)
    const { sesi } = await masuk('a@moe-dl.edu.my', 'Cikgu Aminah')
    const r = await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })
    expect(r.statusCode).toBe(200)
    const p = r.json<Pengguna>()
    expect(p).toMatchObject({ nama: 'Cikgu Aminah', emel: 'a@moe-dl.edu.my', peranan: 'guru', sudahOnboarding: false, tahun: [] })
    expect(p.hadHarian).toEqual({ had: 3, guna: 0 })
    expect(p.pelan).toBeNull()
    expect(p.kodRujukan).toMatch(/^[A-HJ-NP-Z2-9]{8}$/)
  })

  it('pengguna baharu mendapat 3 set dan 10 blok percuma', async () => {
    const { sesi } = await masuk('percuma@x.my')
    const p = (await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).json<Pengguna>()
    expect(p.baki.jumlah).toBe(3)
    expect(p.baki.kekal).toBe(3)
    expect(p.baki.blok).toEqual({ percumaBaki: 10, berbayar: false })
    // Log masuk semula tidak memberi lagi.
    await masuk('percuma@x.my')
    const lagi = (await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).json<Pengguna>()
    expect(lagi.baki.jumlah).toBe(3)
    expect(lagi.kodRujukan).toBe(p.kodRujukan)
  })

  it('kuki sesi disimpan sebagai hash sahaja', async () => {
    const { sesi } = await masuk('b@x.my')
    const b = await pilih(pool, 'SELECT token_hash FROM sesi')
    expect(b.map((x) => x.token_hash)).not.toContain(sesi)
  })

  it('logout menamatkan sesi', async () => {
    const { sesi } = await masuk('c@x.my')
    expect((await app.inject({ method: 'POST', url: '/v1/auth/logout', cookies: { sesi } })).statusCode).toBe(204)
    expect((await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).statusCode).toBe(401)
  })

  it('PATCH me mengemas kini profil dan onboarding', async () => {
    const { sesi } = await masuk('d@x.my')
    const r = await app.inject({ method: 'PATCH', url: '/v1/me', cookies: { sesi }, payload: { nama: 'Cikgu D', sekolah: 'SK Taman Melati', tahun: [1, 2], onboarding: true } })
    expect(r.statusCode).toBe(200)
    expect(r.json<Pengguna>()).toMatchObject({ nama: 'Cikgu D', sekolah: 'SK Taman Melati', tahun: [1, 2], sudahOnboarding: true })
    const salah = await app.inject({ method: 'PATCH', url: '/v1/me', cookies: { sesi }, payload: { tahun: [7] } })
    expect(salah.statusCode).toBe(400)
  })

  it('laluan dev dimatikan apabila devLogin palsu', async () => {
    const lain = await aplikasiUjian(pool, { devLogin: false })
    expect((await lain.app.inject({ method: 'GET', url: '/v1/auth/dev?emel=x@x.my' })).statusCode).toBe(404)
    await lain.app.close()
  })

  it('auth/google mengalih ke Google dengan state', async () => {
    const lain = await aplikasiUjian(pool, { google: { id: 'id-ujian', rahsia: 'r' } })
    const r = await lain.app.inject({ method: 'GET', url: '/v1/auth/google?kembali=/jana' })
    expect(r.statusCode).toBe(302)
    const u = new URL(r.headers.location as string)
    expect(u.host).toBe('accounts.google.com')
    expect(u.searchParams.get('scope')).toBe('openid email profile')
    expect(u.searchParams.get('state')).toBeTruthy()
    expect(r.cookies.find((c) => c.name === 'oauth')?.httpOnly).toBe(true)
    // State yang tidak sepadan ditolak.
    const cb = await lain.app.inject({ method: 'GET', url: '/v1/auth/google/callback?code=x&state=salah', cookies: { oauth: 'lain' } })
    expect(cb.statusCode).toBe(400)
    await lain.app.close()
  })
})

describe('mencipta dokumen dan kuota', () => {
  it('mencipta dokumen, SP, kerja dan mengira kuota', async () => {
    const { sesi } = await masuk('e@x.my')
    const r = await cipta(sesi)
    expect(r.statusCode).toBe(201)
    const { id } = r.json<{ id: string }>()
    expect(id).toMatch(/^[A-Za-z0-9_-]{16}$/)
    const d = await satu(pool, 'SELECT * FROM dokumen WHERE id=?', [id])
    expect(d).toMatchObject({ status: 'queued', jenis: 'lembaran_kerja', tajuk: 'Lembaran Kerja · Membaca · T1', kos_kuota: 1 })
    expect((await pilih(pool, 'SELECT * FROM dokumen_sp WHERE dokumen_id=?', [id])).length).toBe(1)
    const k = await pilih(pool, 'SELECT * FROM kerja WHERE dokumen_id=?', [id])
    expect(k).toHaveLength(1)
    expect(k[0]).toMatchObject({ jenis: 'jana', lorong: 'jana', status: 'queued' })
    const me = (await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).json<Pengguna>()
    expect(me.hadHarian).toEqual({ had: 3, guna: 1 })
    expect(me.baki.jumlah).toBe(2)
    const l = await pilih(pool, `SELECT jumlah, sebab FROM lejar WHERE dokumen_id=?`, [id])
    expect(l).toEqual([{ jumlah: -1, sebab: 'guna' }])
  })

  it('menolak SP daripada kemahiran lain, tema tiada dan permintaan rosak', async () => {
    const { sesi } = await masuk('f@x.my')
    expect((await cipta(sesi, { ...PERMINTAAN, sp: ['3.1.1'] })).statusCode).toBe(400)
    expect((await cipta(sesi, { ...PERMINTAAN, sp: ['2.9.9'] })).statusCode).toBe(400)
    expect((await cipta(sesi, { ...PERMINTAAN, tema: ['Angkasa Lepas'] })).statusCode).toBe(400)
    expect((await cipta(sesi, { ...PERMINTAAN, tahun: 4 })).statusCode).toBe(400)
    expect((await cipta(sesi, { jenis: 'x' })).statusCode).toBe(400)
    const me = (await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).json<Pengguna>()
    expect(me.hadHarian.guna).toBe(0)
    expect(me.baki.jumlah).toBe(3)
  })

  it('dua permintaan serentak di hujung kuota: hanya satu lepas', async () => {
    const { sesi } = await masuk('g@x.my')
    expect((await cipta(sesi)).statusCode).toBe(201)
    expect((await cipta(sesi)).statusCode).toBe(201)
    const hasil = await Promise.all([cipta(sesi), cipta(sesi), cipta(sesi)])
    expect(hasil.map((r) => r.statusCode).sort()).toEqual([201, 429, 429])
    expect(hasil.find((r) => r.statusCode === 429)!.json().ralat).toContain('Had harian dicapai')
    expect((await pilih(pool, 'SELECT * FROM dokumen')).length).toBe(3)
  })

  it('set keempat ditolak 402 set_habis', async () => {
    const { sesi } = await besar.masuk('empat@x.my')
    for (let i = 0; i < 3; i++) expect((await cipta(sesi, PERMINTAAN, besar.app)).statusCode).toBe(201)
    const r = await cipta(sesi, PERMINTAAN, besar.app)
    expect(r.statusCode).toBe(402)
    expect(r.json()).toEqual({ ralat: 'Set anda sudah habis.', kod: 'set_habis', elaunSeterusnya: null })
    expect(await pilih(pool, 'SELECT id FROM dokumen')).toHaveLength(3)
    // Penolakan tidak menggunakan had harian.
    expect((await baki(sesi, besar.app)).hadHarian.guna).toBe(3)
  })

  it('had harian dicapai walaupun set masih ada: 429 had_harian', async () => {
    const kecil = await aplikasiUjian(pool, { hadHarian: 1 })
    const { sesi } = await kecil.masuk('had@x.my')
    const p = await satu(pool, 'SELECT id FROM pengguna WHERE emel=?', ['had@x.my'])
    await beriKantung(pool, { penggunaId: p!.id, unit: 'set', jumlah: 10, sumber: 'pek', luputPada: null })
    expect((await cipta(sesi, PERMINTAAN, kecil.app)).statusCode).toBe(201)
    const r = await cipta(sesi, PERMINTAAN, kecil.app)
    expect(r.statusCode).toBe(429)
    expect(r.json()).toMatchObject({ kod: 'had_harian', ralat: 'Had harian dicapai. Cuba lagi esok.' })
    expect((await baki(sesi, kecil.app)).baki.jumlah).toBe(12)
    await kecil.app.close()
  })

  it('dua permintaan serentak dengan baki 1: satu 201, satu 402', async () => {
    const { sesi } = await besar.masuk('satu@x.my')
    for (let i = 0; i < 2; i++) expect((await cipta(sesi, PERMINTAAN, besar.app)).statusCode).toBe(201)
    const hasil = await Promise.all([cipta(sesi, PERMINTAAN, besar.app), cipta(sesi, PERMINTAAN, besar.app)])
    expect(hasil.map((r) => r.statusCode).sort()).toEqual([201, 402])
    expect(await pilih(pool, 'SELECT id FROM dokumen')).toHaveLength(3)
    expect((await baki(sesi, besar.app)).baki.jumlah).toBe(0)
  })

  it('permintaan serentak pada hari baharu tidak buntu', async () => {
    const { sesi } = await masuk('g2@x.my')
    const hasil = await Promise.all([cipta(sesi), cipta(sesi), cipta(sesi), cipta(sesi), cipta(sesi)])
    expect(hasil.map((r) => r.statusCode).sort()).toEqual([201, 201, 201, 429, 429])
  })

  it('kos lebih daripada baki ditolak', async () => {
    const { sesi } = await besar.masuk('h@x.my')
    const modul = { ...PERMINTAAN, jenis: 'modul_latihan', tema: ['Kekeluargaan', 'Kebersihan dan Kesihatan', 'Sekolah Saya', 'Kawan Saya'].slice(0, 2), sp: ['2.1.1'], pilihan: { latihanSetema: 2, kulit: true } }
    expect((await cipta(sesi, modul, besar.app)).statusCode).toBe(201) // kos 2
    const habis = await cipta(sesi, modul, besar.app)
    expect(habis.statusCode).toBe(402)
    expect(habis.json()).toMatchObject({ kod: 'set_habis', elaunSeterusnya: null })
    expect((await cipta(sesi, PERMINTAAN, besar.app)).statusCode).toBe(201) // kos 1, baki 1
    expect((await baki(sesi, besar.app)).baki.jumlah).toBe(0)
  })

  it('kuota dipulangkan tepat sekali', async () => {
    const { sesi } = await masuk('i@x.my')
    await cipta(sesi) // dokumen kedua supaya pemulangan berganda tidak disembunyikan oleh had sifar
    const { id } = (await cipta(sesi)).json<{ id: string }>()
    expect(await pulangKuota(pool, id)).toBe(true)
    expect(await pulangKuota(pool, id)).toBe(false)
    await Promise.all([pulangKuota(pool, id), pulangKuota(pool, id)])
    const me = (await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).json<Pengguna>()
    expect(me.hadHarian.guna).toBe(1)
  })
})

describe('dokumen', () => {
  async function dokumenSiap(emel = 'j@x.my') {
    const { sesi } = await masuk(emel)
    const { id } = (await cipta(sesi)).json<{ id: string }>()
    await siapkan(pool, id)
    return { sesi, id }
  }

  it('GET memulangkan dokumen penuh', async () => {
    const { sesi, id } = await dokumenSiap()
    const r = await app.inject({ method: 'GET', url: `/v1/generations/${id}`, cookies: { sesi } })
    expect(r.statusCode).toBe(200)
    const d = r.json<DokumenPenuh>()
    expect(d).toMatchObject({ id, status: 'done', versi: 1, tahun: 1, tema: ['Kekeluargaan'], blokMenunggu: [] })
    expect(d.kandungan).toEqual(KANDUNGAN)
    expect(d.sp).toEqual([{ kod: '2.1.1', pernyataan: expect.any(String) }])
    expect(d.permintaan.jenis).toBe('lembaran_kerja')
  })

  it('dokumen guru lain sentiasa 404', async () => {
    const { id } = await dokumenSiap('pemilik@x.my')
    const { sesi } = await masuk('orang-lain@x.my')
    const c = { sesi }
    const r = await Promise.all([
      app.inject({ method: 'GET', url: `/v1/generations/${id}`, cookies: c }),
      app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: c, payload: { tajuk: 'x' } }),
      app.inject({ method: 'POST', url: `/v1/generations/${id}/duplicate`, cookies: c }),
      app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/s1/regenerate`, cookies: c, payload: {} }),
      app.inject({ method: 'POST', url: `/v1/generations/${id}/export`, cookies: c, payload: { format: 'pdf', salinan: 'murid' } }),
      app.inject({ method: 'POST', url: `/v1/generations/${id}/feedback`, cookies: c, payload: { penilaian: -1 } }),
      app.inject({ method: 'DELETE', url: `/v1/generations/${id}`, cookies: c }),
    ])
    expect(r.map((x) => x.statusCode)).toEqual([404, 404, 404, 404, 404, 404, 404])
    expect(await satu(pool, 'SELECT id FROM dokumen WHERE id=?', [id])).toBeTruthy()
  })

  it('PATCH dengan versi lama ditolak, tajuk sahaja tidak', async () => {
    const { sesi, id } = await dokumenSiap()
    const baharu = structuredClone(KANDUNGAN)
    ;(baharu.bahagian[0]!.blok[0] as { soalan: string }).soalan = 'Siapakah yang memasak nasi?'
    const ok = await app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: { sesi }, payload: { versi: 1, kandungan: baharu } })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toEqual({ versi: 2 })
    const lama = await app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: { sesi }, payload: { versi: 1, kandungan: KANDUNGAN } })
    expect(lama.statusCode).toBe(409)
    expect(lama.json().versi).toBe(2)
    const tajuk = await app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: { sesi }, payload: { tajuk: 'Lembaran Keluarga' } })
    expect(tajuk.statusCode).toBe(200)
    const d = await satu(pool, 'SELECT tajuk, versi, kandungan, kandungan_asal FROM dokumen WHERE id=?', [id])
    expect(d).toMatchObject({ tajuk: 'Lembaran Keluarga', versi: 2 })
    expect(d!.kandungan.bahagian[0].blok[0].soalan).toBe('Siapakah yang memasak nasi?')
    expect(d!.kandungan_asal).toEqual(KANDUNGAN)
  })

  it('PATCH menolak kandungan rosak dan versi hilang', async () => {
    const { sesi, id } = await dokumenSiap()
    const rosak = { bahagian: [{ id: 'b1', tajuk: 'A', arahan: '', blok: [{ jenis: 'objektif', id: 's1', sp: ['2.1.1'], soalan: 'x', pilihan: ['a'], jawapan: 'A' }] }] }
    expect((await app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: { sesi }, payload: { versi: 1, kandungan: rosak } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: { sesi }, payload: { kandungan: KANDUNGAN } })).statusCode).toBe(400)
  })

  it('senarai pustaka dengan penapis dan halaman', async () => {
    const { sesi } = await masuk('k@x.my')
    for (let i = 0; i < 3; i++) await cipta(sesi)
    const lain = await masuk('l@x.my')
    await cipta(lain.sesi)
    const r = await app.inject({ method: 'GET', url: '/v1/generations?saiz=2', cookies: { sesi } })
    const s = r.json<SenaraiDokumen>()
    expect(s.jumlah).toBe(3)
    expect(s.item).toHaveLength(2)
    expect(s.item[0]).toMatchObject({ jenis: 'lembaran_kerja', tahun: 1, tema: ['Kekeluargaan'], status: 'queued' })
    const tapis = await app.inject({ method: 'GET', url: '/v1/generations?jenis=modul_latihan', cookies: { sesi } })
    expect(tapis.json<SenaraiDokumen>().jumlah).toBe(0)
    const tema = await app.inject({ method: 'GET', url: `/v1/generations?tema=${encodeURIComponent('Kekeluargaan')}&tahun=1&cari=membaca`, cookies: { sesi } })
    expect(tema.json<SenaraiDokumen>().jumlah).toBe(3)
  })

  it('gandakan dan padam', async () => {
    const { sesi, id } = await dokumenSiap()
    const g = await app.inject({ method: 'POST', url: `/v1/generations/${id}/duplicate`, cookies: { sesi } })
    expect(g.statusCode).toBe(201)
    const salinan = g.json<{ id: string }>().id
    const d = (await app.inject({ method: 'GET', url: `/v1/generations/${salinan}`, cookies: { sesi } })).json<DokumenPenuh>()
    expect(d.tajuk).toMatch(/^Salinan /)
    expect(d.kandungan).toEqual(KANDUNGAN)
    expect(d.sp.map((x) => x.kod)).toEqual(['2.1.1'])
    const me = (await app.inject({ method: 'GET', url: '/v1/auth/me', cookies: { sesi } })).json<Pengguna>()
    expect(me.hadHarian.guna).toBe(1)
    expect(me.baki.jumlah).toBe(2)
    expect((await app.inject({ method: 'DELETE', url: `/v1/generations/${id}`, cookies: { sesi } })).statusCode).toBe(204)
    expect((await app.inject({ method: 'GET', url: `/v1/generations/${id}`, cookies: { sesi } })).statusCode).toBe(404)
  })

  it('jana semula blok: beratur, kelihatan sebagai menunggu, tidak boleh berganda', async () => {
    const { sesi, id } = await dokumenSiap()
    const url = `/v1/generations/${id}/blocks/s1/regenerate`
    const r = await app.inject({ method: 'POST', url, cookies: { sesi }, payload: { nota: 'Lebih mudah' } })
    expect(r.statusCode).toBe(202)
    const d = (await app.inject({ method: 'GET', url: `/v1/generations/${id}`, cookies: { sesi } })).json<DokumenPenuh>()
    expect(d.blokMenunggu).toEqual(['s1'])
    expect((await app.inject({ method: 'POST', url, cookies: { sesi }, payload: {} })).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/tiada/regenerate`, cookies: { sesi }, payload: {} })).statusCode).toBe(404)
    const nota = await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/s2/regenerate`, cookies: { sesi }, payload: { nota: 'x'.repeat(501) } })
    expect(nota.statusCode).toBe(400)
    const k = await satu(pool, `SELECT muatan FROM kerja WHERE jenis='jana_blok'`)
    expect(k!.muatan).toEqual({ blokId: 's1', nota: 'Lebih mudah', dariLejar: true })
  })

  it('jana semula blok akaun berbayar ada had harian sendiri dan tidak menyentuh kantung blok', async () => {
    const sesi = await beriPek('berbayar@x.my')
    const { id } = (await cipta(sesi)).json<{ id: string }>()
    await siapkan(pool, id)
    for (let i = 0; i < 5; i++) {
      expect((await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/s${(i % 2) + 1}/regenerate`, cookies: { sesi }, payload: {} })).statusCode).toBe(202)
      await laksana(pool, `UPDATE kerja SET status='done' WHERE jenis='jana_blok'`)
    }
    const r = await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/s1/regenerate`, cookies: { sesi }, payload: {} })
    expect(r.statusCode).toBe(429)
    expect(r.json().ralat).toContain('jana semula')
    const me = await baki(sesi)
    expect(me.baki.blok).toEqual({ percumaBaki: 10, berbayar: true })
  })

  it('akaun percuma jana semula blok guna kantung blok', async () => {
    const { sesi, id } = await dokumenSiap('blokp@x.my')
    for (let i = 0; i < 6; i++) {
      const r = await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/s${(i % 2) + 1}/regenerate`, cookies: { sesi }, payload: {} })
      expect(r.statusCode).toBe(202)
      await laksana(pool, `UPDATE kerja SET status='done' WHERE jenis='jana_blok'`)
    }
    // Melebihi had harian blok tidak menghalang akaun percuma; kantung blok yang menentukan.
    expect((await baki(sesi)).baki.blok.percumaBaki).toBe(4)
    expect((await satu(pool, 'SELECT kiraan_blok FROM penggunaan'))!.kiraan_blok).toBe(0)
    const k = await satu(pool, `SELECT id, muatan FROM kerja WHERE jenis='jana_blok' ORDER BY id DESC LIMIT 1`)
    expect(k!.muatan).toMatchObject({ dariLejar: true })
    expect(await pilih(pool, `SELECT jumlah FROM lejar WHERE kerja_id=? AND sebab='guna'`, [k!.id])).toEqual([{ jumlah: -1 }])
  })

  it('kantung blok percuma habis: 402 blok_habis', async () => {
    const { sesi, id } = await dokumenSiap('blokh@x.my')
    await laksana(pool, `UPDATE kantung SET baki=0 WHERE unit='blok'`)
    const r = await app.inject({ method: 'POST', url: `/v1/generations/${id}/blocks/s1/regenerate`, cookies: { sesi }, payload: {} })
    expect(r.statusCode).toBe(402)
    expect(r.json()).toMatchObject({ kod: 'blok_habis' })
    expect(await pilih(pool, `SELECT id FROM kerja WHERE jenis='jana_blok'`)).toHaveLength(0)
  })

  it('eksport: beratur sekali, kemudian pautan apabila fail ada', async () => {
    const { sesi, id } = await dokumenSiap()
    const minta = () => app.inject({ method: 'POST', url: `/v1/generations/${id}/export`, cookies: { sesi }, payload: { format: 'pdf', salinan: 'guru' } })
    const a = await minta()
    expect(a.statusCode).toBe(202)
    expect(a.json()).toEqual({ menunggu: true })
    await minta()
    const k = await pilih(pool, `SELECT * FROM kerja WHERE jenis='eksport'`)
    expect(k).toHaveLength(1)
    expect(k[0]).toMatchObject({ lorong: 'eksport' })
    expect(k[0]!.muatan).toMatchObject({ format: 'pdf', salinan: 'guru' })
    // Pekerja menyimpan fail dengan hash yang sama.
    await laksana(pool, `INSERT INTO fail_eksport (dokumen_id, format, salinan, hash, kunci) VALUES (?, 'pdf', 'guru', ?, ?)`, [id, k[0]!.muatan.hash, `${id}/x.pdf`])
    const b = await minta()
    expect(b.statusCode).toBe(200)
    expect(b.json().url).toContain('/v1/fail?')
    expect((await app.inject({ method: 'POST', url: `/v1/generations/${id}/export`, cookies: { sesi }, payload: { format: 'xls', salinan: 'guru' } })).statusCode).toBe(400)
  })

  it('eksport kegagalan pekerja dilaporkan', async () => {
    const { sesi, id } = await dokumenSiap()
    const minta = () => app.inject({ method: 'POST', url: `/v1/generations/${id}/export`, cookies: { sesi }, payload: { format: 'docx', salinan: 'murid' } })
    await minta()
    const status = () => app.inject({ method: 'GET', url: `/v1/generations/${id}/export?format=docx&salinan=murid`, cookies: { sesi } })
    expect((await status()).json()).toEqual({ menunggu: true })
    await laksana(pool, `UPDATE kerja SET status='failed', ralat='rosak' WHERE jenis='eksport'`)
    expect((await status()).json()).toMatchObject({ gagal: true })
    const r = await minta()
    expect(r.statusCode).toBe(202)
    expect((await pilih(pool, `SELECT * FROM kerja WHERE jenis='eksport'`)).length).toBe(2)
  })

  it('dokumen belum siap tidak boleh disunting, dieksport atau digandakan', async () => {
    const { sesi } = await masuk('m@x.my')
    const { id } = (await cipta(sesi)).json<{ id: string }>()
    expect((await app.inject({ method: 'PATCH', url: `/v1/generations/${id}`, cookies: { sesi }, payload: { versi: 0, kandungan: KANDUNGAN } })).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: `/v1/generations/${id}/export`, cookies: { sesi }, payload: { format: 'pdf', salinan: 'murid' } })).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: `/v1/generations/${id}/duplicate`, cookies: { sesi } })).statusCode).toBe(409)
  })

  it('maklum balas disimpan', async () => {
    const { sesi, id } = await dokumenSiap()
    expect((await app.inject({ method: 'POST', url: `/v1/generations/${id}/feedback`, cookies: { sesi }, payload: { penilaian: -1, blokId: 's1', komen: 'Jawapan salah' } })).statusCode).toBe(201)
    expect((await app.inject({ method: 'POST', url: `/v1/generations/${id}/feedback`, cookies: { sesi }, payload: {} })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: `/v1/generations/${id}/feedback`, cookies: { sesi }, payload: { penilaian: 5 } })).statusCode).toBe(400)
    const m = await pilih(pool, 'SELECT * FROM maklum_balas')
    expect(m).toHaveLength(1)
    expect(m[0]).toMatchObject({ blok_id: 's1', penilaian: -1, komen: 'Jawapan salah' })
  })

  it('penilaian keseluruhan terakhir dipulangkan untuk muat semula', async () => {
    const { sesi, id } = await dokumenSiap()
    const baca = async () => (await app.inject({ method: 'GET', url: `/v1/generations/${id}/feedback`, cookies: { sesi } })).json()
    expect(await baca()).toEqual({ penilaian: null })
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/feedback`, cookies: { sesi }, payload: { penilaian: 1 } })
    expect(await baca()).toEqual({ penilaian: 1 })
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/feedback`, cookies: { sesi }, payload: { penilaian: -1 } })
    // Laporan satu soalan dan komen sahaja tidak menukar penilaian keseluruhan.
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/feedback`, cookies: { sesi }, payload: { penilaian: 1, blokId: 's1', komen: 'x' } })
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/feedback`, cookies: { sesi }, payload: { komen: 'y' } })
    expect(await baca()).toEqual({ penilaian: -1 })
    const lain = await masuk('orang.lain.nilai@x.my')
    expect((await app.inject({ method: 'GET', url: `/v1/generations/${id}/feedback`, cookies: lain })).statusCode).toBe(404)
  })
})

describe('admin', () => {
  it('guru ditolak, admin dibenarkan', async () => {
    const guru = await masuk('guru@x.my')
    expect((await app.inject({ method: 'GET', url: '/v1/admin/usage', cookies: guru })).statusCode).toBe(403)
    const admin = await masuk('admin@x.my')
    await laksana(pool, `UPDATE pengguna SET peranan='admin' WHERE emel='admin@x.my'`)
    const { id } = (await cipta(guru.sesi)).json<{ id: string }>()
    await siapkan(pool, id)
    await app.inject({ method: 'POST', url: `/v1/generations/${id}/feedback`, cookies: guru, payload: { penilaian: -1, blokId: 's2', komen: 'Salah eja' } })

    const u = await app.inject({ method: 'GET', url: '/v1/admin/usage', cookies: admin })
    expect(u.statusCode).toBe(200)
    expect(u.json().hari[0]).toMatchObject({ jumlah: 1, gagal: 0, ikutJenis: { lembaran_kerja: 1 } })

    const f = await app.inject({ method: 'GET', url: '/v1/admin/feedback', cookies: admin })
    expect(f.json().item[0]).toMatchObject({ dokumenId: id, blokId: 's2', komen: 'Salah eja', penilaian: -1, selesaiPada: null })

    // Selesai dengan pembetulan: laporan pindah ke senarai selesai dan pembetulan aktif masuk ke prompt.
    const mId = f.json().item[0].id
    const selesai = (payload: object) => app.inject({ method: 'POST', url: `/v1/admin/feedback/${mId}/selesai`, cookies: admin, payload })
    expect((await app.inject({ method: 'POST', url: `/v1/admin/feedback/${mId}/selesai`, cookies: guru, payload: {} })).statusCode).toBe(403)
    expect((await selesai({ pembetulan: 'Eja "mempamerkan", bukan "memamerkan".' })).statusCode).toBe(200)
    expect((await selesai({})).statusCode).toBe(409)
    expect((await app.inject({ method: 'POST', url: '/v1/admin/feedback/999999/selesai', cookies: admin, payload: {} })).statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: '/v1/admin/feedback', cookies: admin })).json().item).toEqual([])
    const sudah = (await app.inject({ method: 'GET', url: '/v1/admin/feedback?status=selesai', cookies: admin })).json().item
    expect(sudah[0]).toMatchObject({ id: mId, pembetulan: 'Eja "mempamerkan", bukan "memamerkan".' })
    expect(await muatPembetulan(pool)).toEqual(['Eja "mempamerkan", bukan "memamerkan".'])

    const senarai = (await app.inject({ method: 'GET', url: '/v1/admin/pembetulan', cookies: admin })).json()
    expect(senarai.item[0]).toMatchObject({ aktif: true, maklumBalasId: mId, oleh: 'admin@x.my' })
    await app.inject({ method: 'POST', url: '/v1/admin/pembetulan', cookies: admin, payload: { teks: 'Guna "di sini", bukan "disini".' } })
    expect((await app.inject({ method: 'POST', url: `/v1/admin/pembetulan/${senarai.item[0].id}`, cookies: admin, payload: { aktif: false } })).statusCode).toBe(200)
    expect(await muatPembetulan(pool)).toEqual(['Guna "di sini", bukan "disini".'])
    expect((await app.inject({ method: 'POST', url: '/v1/admin/pembetulan/999999', cookies: admin, payload: { aktif: true } })).statusCode).toBe(404)

    const d = await app.inject({ method: 'GET', url: `/v1/admin/generations/${id}`, cookies: admin })
    expect(d.statusCode).toBe(200)
    expect(d.json<DokumenPenuh>().kandungan).toEqual(KANDUNGAN)

    const pratonton = await app.inject({ method: 'POST', url: '/v1/admin/kurikulum/import', cookies: admin, payload: { fail: bacaFailKurikulum(3), sahkan: false } })
    expect(pratonton.statusCode).toBe(200)
    expect(pratonton.json()).toMatchObject({ tahun: 3, sama: 34, tambah: [] })
    const rosak = await app.inject({ method: 'POST', url: '/v1/admin/kurikulum/import', cookies: admin, payload: { fail: { tahun: 3 }, sahkan: true } })
    expect(rosak.statusCode).toBe(400)
  })

  it('senarai pengguna, carian, dan tukar peranan', async () => {
    const guru = await masuk('cikgu.senarai@x.my', 'Cikgu Senarai')
    const admin = await masuk('admin.senarai@x.my')
    await laksana(pool, `UPDATE pengguna SET peranan='admin' WHERE emel='admin.senarai@x.my'`)
    expect((await app.inject({ method: 'GET', url: '/v1/admin/pengguna', cookies: guru })).statusCode).toBe(403)

    const r = await app.inject({ method: 'GET', url: '/v1/admin/pengguna?cari=senarai', cookies: admin })
    expect(r.statusCode).toBe(200)
    const b = r.json<{ item: { id: number; emel: string; peranan: string; bakiSet: number; pelan: string | null; dokumen: number; logMasukTerakhir: string | null }[]; jumlah: number }>()
    expect(b.jumlah).toBe(2)
    const c = b.item.find((x) => x.emel === 'cikgu.senarai@x.my')!
    expect(c).toMatchObject({ peranan: 'guru', pelan: null, dokumen: 0 })
    expect(c.bakiSet).toBeGreaterThanOrEqual(0)
    expect(c.logMasukTerakhir).not.toBeNull()
    // % dalam carian ialah teks biasa, bukan kad liar.
    expect((await app.inject({ method: 'GET', url: '/v1/admin/pengguna?cari=%25', cookies: admin })).json().jumlah).toBe(0)

    const naik = await app.inject({ method: 'POST', url: `/v1/admin/pengguna/${c.id}/peranan`, cookies: admin, payload: { peranan: 'admin' } })
    expect(naik.json()).toEqual({ id: c.id, peranan: 'admin' })
    expect((await app.inject({ method: 'GET', url: '/v1/admin/usage', cookies: guru })).statusCode).toBe(200)
    await app.inject({ method: 'POST', url: `/v1/admin/pengguna/${c.id}/peranan`, cookies: admin, payload: { peranan: 'guru' } })
    expect((await app.inject({ method: 'GET', url: '/v1/admin/usage', cookies: guru })).statusCode).toBe(403)

    const diri = b.item.find((x) => x.emel === 'admin.senarai@x.my')!
    expect((await app.inject({ method: 'POST', url: `/v1/admin/pengguna/${diri.id}/peranan`, cookies: admin, payload: { peranan: 'guru' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/v1/admin/pengguna/999999/peranan', cookies: admin, payload: { peranan: 'admin' } })).statusCode).toBe(404)
  })

  it('butiran pengguna, kerja gagal, dan senarai kod promo', async () => {
    const guru = await masuk('cikgu.butiran@x.my', 'Cikgu Butiran')
    const admin = await masuk('admin.butiran@x.my')
    await laksana(pool, `UPDATE pengguna SET peranan='admin' WHERE emel='admin.butiran@x.my'`)
    const g = (await app.inject({ method: 'GET', url: '/v1/admin/pengguna?cari=cikgu.butiran', cookies: admin })).json<{ item: { id: number }[] }>().item[0]!
    const { id: dokumenId } = (await cipta(guru.sesi)).json<{ id: string }>()
    await laksana(pool, `UPDATE kerja SET status='failed', ralat='Had masa model', cubaan=3 WHERE dokumen_id=?`, [dokumenId])
    await app.inject({ method: 'POST', url: '/v1/admin/kantung', cookies: admin, payload: { penggunaId: g.id, jumlah: 5, nota: 'Hadiah ujian' } })
    expect((await app.inject({ method: 'POST', url: '/v1/admin/kantung', cookies: admin, payload: { emel: ' Cikgu.Butiran@X.my ', jumlah: 2, nota: 'Ikut emel' } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: '/v1/admin/kantung', cookies: admin, payload: { emel: 'tiada.sesiapa@x.my', jumlah: 2, nota: 'x' } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: '/v1/admin/kantung', cookies: admin, payload: { emel: 'cikgu.butiran@x.my', penggunaId: g.id, jumlah: 2, nota: 'x' } })).statusCode).toBe(400)

    expect((await app.inject({ method: 'GET', url: `/v1/admin/pengguna/${g.id}`, cookies: guru })).statusCode).toBe(403)
    const b = (await app.inject({ method: 'GET', url: `/v1/admin/pengguna/${g.id}`, cookies: admin })).json()
    expect(b.pengguna).toMatchObject({ id: g.id, emel: 'cikgu.butiran@x.my', dokumen: 1 })
    expect(b.langganan).toBeNull()
    expect(b.dokumen[0]).toMatchObject({ id: dokumenId, jenis: 'lembaran_kerja' })
    expect(b.kantung.find((k: { sumber: string; nota: string }) => k.sumber === 'admin' && k.nota === 'Hadiah ujian')).toMatchObject({ unit: 'set', diberi: 5, baki: 5, luputPada: null })
    expect(b.kantung.find((k: { nota: string }) => k.nota === 'Ikut emel')).toMatchObject({ unit: 'set', diberi: 2 })
    expect(b.pembayaran).toEqual([])
    expect((await app.inject({ method: 'GET', url: '/v1/admin/pengguna/999999', cookies: admin })).statusCode).toBe(404)

    const gagal = (await app.inject({ method: 'GET', url: '/v1/admin/gagal', cookies: admin })).json<{ item: { dokumenId: string }[] }>()
    expect(gagal.item.find((x) => x.dokumenId === dokumenId)).toMatchObject({ jenis: 'jana', ralat: 'Had masa model', cubaan: 3, emel: 'cikgu.butiran@x.my' })

    const tamat = new Date(Date.now() + 7 * 86400_000).toISOString()
    await app.inject({ method: 'POST', url: '/v1/admin/kod-promo', cookies: admin, payload: { kod: 'senarai1', pelan: 'cikgu_plus', hargaSen: 100, tamatPada: tamat, hadGuna: 2 } })
    const promo = (await app.inject({ method: 'GET', url: '/v1/admin/kod-promo', cookies: admin })).json<{ item: { kod: string }[] }>()
    expect(promo.item.find((k) => k.kod === 'SENARAI1')).toMatchObject({ pelan: 'cikgu_plus', hargaSen: 100, hadGuna: 2, kiraanGuna: 0, aktif: true })
  })
})

describe('fail', () => {
  it('pautan bertandatangan berfungsi dan tamat', async () => {
    const { app: a, konfig } = await aplikasiUjian(pool)
    const { storanTempatan } = await import('../src/storan.ts')
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const st = storanTempatan(mkdtempSync(join(tmpdir(), 'st-')), konfig)
    await st.simpan('d1/a.pdf', Buffer.from('%PDF-ujian'), 'application/pdf')
    const app2 = await (await import('../src/aplikasi.ts')).binaAplikasi({ pool, konfig, storan: st, pintu: pintuPalsu(konfig.urlApi) })
    const url = new URL(await st.pautan('d1/a.pdf', 'a.pdf', 60))
    const r = await app2.inject({ method: 'GET', url: url.pathname + url.search })
    expect(r.statusCode).toBe(200)
    expect(r.body).toBe('%PDF-ujian')
    expect(r.headers['content-disposition']).toContain('a.pdf')
    const rosak = url.pathname + url.search.replace(/t=[^&]+/, 't=AAAA')
    expect((await app2.inject({ method: 'GET', url: rosak })).statusCode).toBe(403)
    const tamat = new URL(await st.pautan('d1/a.pdf', 'a.pdf', -1))
    expect((await app2.inject({ method: 'GET', url: tamat.pathname + tamat.search })).statusCode).toBe(403)
    await a.close()
    await app2.close()
  })
})
