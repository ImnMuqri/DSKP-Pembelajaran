import { pintuPalsu } from '../src/bayar/palsu.ts'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { adalahSoalan, semuaBlok, type DokumenPenuh } from '@bahan/kongsi'
import { satu } from '../src/db/pangkalan.ts'
import { prosesSatu, type KonteksPekerja } from '../src/pekerja/gelung.ts'
import { penulisContoh } from '../src/pekerja/penulis-contoh.ts'
import { muatKamus } from '../src/pekerja/penyemak.ts'
import { renderDocx } from '../src/render/docx.ts'
import { pengendaliEksport } from '../src/render/eksport.ts'
import { PemaparPdf } from '../src/render/pdf.ts'
import { storanTempatan } from '../src/storan.ts'
import { PERMINTAAN, aplikasiUjian, konfigUjian, kosongkanPengguna, sediaPangkalan } from './bantu.ts'

let pool: Pool
let app: FastifyInstance
let masuk: (emel: string) => Promise<{ sesi: string }>
let ktx: KonteksPekerja
const pdf = new PemaparPdf()
const KELUARAN = process.env.FOLDER_KELUARAN_UJIAN

beforeAll(async () => {
  pool = await sediaPangkalan()
  const konfig = konfigUjian()
  const storan = storanTempatan(mkdtempSync(join(tmpdir(), 'render-')), konfig)
  const { binaAplikasi } = await import('../src/aplikasi.ts')
  app = await binaAplikasi({ pool, konfig, storan, pintu: pintuPalsu(konfig.urlApi) })
  ;({ masuk } = await aplikasiUjian(pool))
  ktx = {
    pool, konfig, pintu: pintuPalsu(konfig.urlApi), storan, penulis: penulisContoh(), versiPrompt: 'ujian', log: { info() {}, warn() {}, error() {} },
    kamus: muatKamus(join(import.meta.dirname, '../../../data/bahasa/perkataan.txt')),
    eksport: pengendaliEksport(pdf),
  }
}, 120_000)
afterAll(async () => {
  await pdf.tutup()
  await app?.close()
  await pool?.end()
})
beforeEach(async () => kosongkanPengguna(pool))

async function dokumenSiap(body: object = PERMINTAAN) {
  const { sesi } = await masuk('r@x.my')
  await app.inject({ method: 'PATCH', url: '/v1/me', cookies: { sesi }, payload: { sekolah: 'SK Taman Melati' } })
  const { id } = (await app.inject({ method: 'POST', url: '/v1/generations', cookies: { sesi }, payload: body })).json<{ id: string }>()
  await prosesSatu(ktx, 'jana')
  const d = (await app.inject({ method: 'GET', url: `/v1/generations/${id}`, cookies: { sesi } })).json<DokumenPenuh>()
  expect(d.status).toBe('done')
  return { sesi, d, meta: { permintaan: d.permintaan, sekolah: d.sekolah, sp: d.sp } }
}

const xmlDocx = (buf: Buffer) => strFromU8(unzipSync(new Uint8Array(buf))['word/document.xml']!)
const teksDocx = (xml: string) => [...xml.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join('')
const bilHalamanPdf = (buf: Buffer) => (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length

describe('DOCX', () => {
  it('salinan murid tanpa jawapan, salinan guru dengan jawapan, tag dan skema', async () => {
    const { d, meta } = await dokumenSiap()
    const objektif = { ...PERMINTAAN, kemahiran: 5, sp: ['5.1.1'], pilihan: { ...PERMINTAAN.pilihan, latihan: ['objektif', 'isi_kosong'] } }
    const o = await dokumenSiap(objektif)
    const muridXml = xmlDocx(await renderDocx(o.d.kandungan!, o.meta, 'murid'))
    const murid = teksDocx(muridXml)
    const guruXml = xmlDocx(await renderDocx(o.d.kandungan!, o.meta, 'guru'))
    const guru = teksDocx(guruXml)
    expect(murid).toContain('LEMBARAN KERJA BAHASA MELAYU · TAHUN 1')
    expect(murid).toContain('SK TAMAN MELATI')
    expect(murid).toContain('Nama:')
    const isi = semuaBlok(o.d.kandungan!).find((b) => b.jenis === 'isi_kosong')!
    if (isi.jenis !== 'isi_kosong') throw new Error()
    // Bank perkataan memang menyenaraikan jawapan; yang tidak boleh ada ialah jawapan dalam ruang kosong.
    expect(murid).toContain('______________')
    expect(muridXml).not.toContain('<w:i/>')
    expect(murid).not.toContain('Skema jawapan')
    expect(murid).not.toContain('[SP')
    expect(guru).toContain(isi.jawapan[0])
    expect(guru).toContain('Skema jawapan')
    expect(guru).toContain('[SP 5.1.1')
    // Jawapan guru tebal condong; nombor soalan menggunakan penomboran Word, bukan teks.
    expect(guruXml).toMatch(/<w:b\/>[\s\S]{0,80}<w:i\/>/)
    expect(guruXml).toContain('<w:numPr>')
    expect(guruXml).toContain('Century Gothic')
    // Saiz teks Tahun 1 ialah 18 pt (36 setengah-mata).
    const gaya = strFromU8(unzipSync(new Uint8Array(await renderDocx(d.kandungan!, meta, 'murid')))['word/styles.xml']!)
    expect(gaya).toContain('w:val="36"')
    const kaki = Object.entries(unzipSync(new Uint8Array(await renderDocx(d.kandungan!, meta, 'murid')))).find(([n]) => n.startsWith('word/footer'))!
    expect(strFromU8(kaki[1])).toContain('Rujukan: DSKP KSSR (Semakan 2017) Bahasa Melayu SK Tahun 1')
  })

  it('skrip guru hanya dalam salinan guru; ringkasan TP untuk pentaksiran', async () => {
    const mendengar = await dokumenSiap({ ...PERMINTAAN, jenis: 'bahan_mengajar', kemahiran: 1, sp: ['1.1.2'], pilihan: { subjenis: 'aktiviti_mendengar' } })
    expect(teksDocx(xmlDocx(await renderDocx(mendengar.d.kandungan!, mendengar.meta, 'murid')))).not.toContain('Skrip guru')
    expect(teksDocx(xmlDocx(await renderDocx(mendengar.d.kandungan!, mendengar.meta, 'guru')))).toContain('Skrip guru')
    const t = await dokumenSiap({ ...PERMINTAAN, jenis: 'soalan_pentaksiran', pilihan: { tp: [1, 3], format: 'objektif', bilSoalan: 6 } })
    const guru = teksDocx(xmlDocx(await renderDocx(t.d.kandungan!, t.meta, 'guru')))
    expect(guru).toContain('Ringkasan Tahap Penguasaan')
    expect(guru).toContain('Markah: _____ / 12')
  })
})

describe('PDF', () => {
  it('A4, Andika terbenam, halaman dibahagi, guru lebih panjang', async () => {
    const { d, meta } = await dokumenSiap({ ...PERMINTAAN, pilihan: { ...PERMINTAAN.pilihan, bilSoalan: 20 } })
    const murid = await pdf.render(d.kandungan!, meta, 'murid')
    const guru = await pdf.render(d.kandungan!, meta, 'guru')
    expect(murid.pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(murid.pdf.toString('latin1')).toContain('Andika')
    expect(murid.halaman).toBeGreaterThan(1)
    expect(bilHalamanPdf(murid.pdf)).toBe(murid.halaman)
    expect(guru.halaman).toBeGreaterThan(murid.halaman)
    expect(semuaBlok(d.kandungan!).filter((b) => adalahSoalan(b.jenis))).toHaveLength(20)
    if (KELUARAN) {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(join(KELUARAN, 'murid.pdf'), murid.pdf)
      writeFileSync(join(KELUARAN, 'guru.pdf'), guru.pdf)
    }
  }, 60_000)

  it('modul dengan kulit: setiap tema bermula pada halaman baharu', async () => {
    const { d, meta } = await dokumenSiap({ ...PERMINTAAN, jenis: 'modul_latihan', tema: ['Kekeluargaan', 'Kebersihan dan Kesihatan'], pilihan: { latihanSetema: 2, kulit: true } })
    const r = await pdf.render(d.kandungan!, meta, 'murid')
    expect(r.halaman).toBeGreaterThanOrEqual(3)
  }, 60_000)
})

describe('eksport melalui API dan pekerja', () => {
  it('beratur, dipaparkan, kemudian pautan memuat turun fail; dicache selepas itu', async () => {
    const { sesi, d } = await dokumenSiap()
    const minta = (format: string, salinan = 'guru') => app.inject({ method: 'POST', url: `/v1/generations/${d.id}/export`, cookies: { sesi }, payload: { format, salinan } })
    for (const format of ['pdf', 'docx']) {
      expect((await minta(format)).statusCode).toBe(202)
      expect(await prosesSatu(ktx, 'eksport')).toBe(true)
      const r = await minta(format)
      expect(r.statusCode).toBe(200)
      const url = new URL(r.json().url)
      const fail = await app.inject({ method: 'GET', url: url.pathname + url.search })
      expect(fail.statusCode).toBe(200)
      expect(fail.headers['content-disposition']).toContain(`(Guru).${format}`)
      expect(fail.rawPayload.subarray(0, 2).toString()).toBe(format === 'pdf' ? '%P' : 'PK')
    }
    // Fail yang sama digunakan semula: tiada kerja baharu.
    await minta('pdf')
    expect(await prosesSatu(ktx, 'eksport')).toBe(false)
    // Suntingan mengubah hash: fail baharu diperlukan.
    await app.inject({ method: 'PATCH', url: `/v1/generations/${d.id}`, cookies: { sesi }, payload: { tajuk: 'Tajuk Baharu' } })
    expect((await minta('pdf')).statusCode).toBe(202)
    expect((await satu(pool, `SELECT COUNT(*) n FROM fail_eksport WHERE dokumen_id=?`, [d.id]))!.n).toBe(2)
  }, 120_000)
})
