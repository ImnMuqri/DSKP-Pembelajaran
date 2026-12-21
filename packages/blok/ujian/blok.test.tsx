import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { JENIS_BLOK, SkemaPermintaan, type Blok, type Dokumen, type Salinan } from '@bahan/kongsi'
import { AliranUkur, binaAliran, ringkasanTp, teksJawapan, type MetaCetak } from '../src/index.ts'

const a = { sp: ['2.1.1'], tp: null, markah: null, imej: null }
/** Satu contoh setiap jenis. Teks JWB menandakan maklumat yang tidak boleh sampai kepada murid. */
const CONTOH: Record<string, object> = {
  petikan: { tajuk: 'Hari Lahir', teks: 'Hari ini hari lahir Mei Ling.', genre: 'cerita' },
  dialog: { baris: [{ watak: 'Ravi', ucapan: 'Selamat pagi.' }, { watak: 'Siti', ucapan: 'Selamat pagi, Ravi.' }] },
  puisi: { bentuk: 'pantun_2_kerat', baris: ['Satu', 'Dua'], maksud: 'JWB maksud' },
  kad_imbasan: { kad: [{ perkataan: 'ibu', sukuKata: ['i', 'bu'] }] },
  nota: { tajuk: 'Nota', penerangan: 'Penerangan', contoh: ['Contoh'] },
  jadual: { kepala: ['A', 'B'], baris: [['1', '2']] },
  skrip_guru: { teks: 'JWB skrip' },
  objektif: { soalan: 'Apa?', pilihan: ['w', 'x', 'y', 'z'], jawapan: 'C' },
  isi_kosong: { ayat: 'Ibu ___ nasi.', bankPerkataan: [], jawapan: ['JWB memasak'] },
  padanan: { kiri: ['a', 'b'], kanan: ['c', 'd'], jawapan: [2, 1] },
  betul_salah: { pernyataan: 'Langit biru.', jawapan: true },
  susun: { unit: 'suku_kata', item: ['tuk', 'a'], jawapan: ['a', 'tuk'] },
  pecah_suku_kata: { perkataan: 'bapa', jawapan: ['JWBba', 'pa'] },
  jawapan_pendek: { soalan: 'Siapa?', jawapan: 'JWB Ali', kataKunci: ['JWB Ali'] },
  bina_ayat: { perkataan: 'sapu', jawapan: 'JWB Ali menyapu.' },
  penulisan: { arahan: 'Tulis.', panduan: ['Bila'], kriteria: ['JWB idea'] },
  tugasan_lisan: { aktiviti: 'Cerita', rangsangan: 'Keluarga', kriteria: ['JWB jelas'] },
}
const blok = JENIS_BLOK.map((jenis) => ({ ...a, id: `b-${jenis}`, jenis, ...CONTOH[jenis] }) as Blok)
const dok: Dokumen = { bahagian: [{ id: 's1', tajuk: 'Bahagian A', arahan: 'Jawab semua.', tema: null, blok }] }
const meta: MetaCetak = {
  permintaan: SkemaPermintaan.parse({ jenis: 'lembaran_kerja', tahun: 1, kemahiran: 2, tema: ['Kekeluargaan'], sp: ['2.1.1'], pilihan: { bilSoalan: 10, aras: 'mudah', latihan: [], skema: true, kepala: true } }),
  sekolah: 'SK Taman Melati', sp: [{ kod: '2.1.1', pernyataan: 'Membaca' }],
}
const lukis = (s: Salinan, m = meta) => renderToStaticMarkup(<AliranUkur item={binaAliran(dok, m, s)} tahun={1} />)

describe('kelas CSS', () => {
  it('kelas luar blok tidak berkongsi nama dengan kelas isi, supaya bingkai dan susun atur tidak berganda', () => {
    const html = lukis('guru')
    expect(html.match(/class="bk-petikan"/g)).toHaveLength(1)
    for (const j of JENIS_BLOK) expect(html, j).not.toContain(`class="bk bk-${j}"`)
  })
})

describe('salinan murid dan guru', () => {
  it('murid tidak pernah melihat jawapan, skrip atau tag SP', () => {
    const html = lukis('murid')
    expect(html).not.toContain('JWB')
    expect(html).not.toContain('SP 2.1.1')
    expect(html).not.toContain('Skema jawapan')
    expect(html).not.toContain('atuk')
    expect(html).toContain('SK Taman Melati')
    expect(html).toContain('Nama:')
  })
  it('guru melihat semuanya', () => {
    const html = lukis('guru')
    for (const x of ['JWB maksud', 'JWB skrip', 'JWB memasak', 'JWBba', 'JWB jelas', 'SP 2.1.1', 'Skema jawapan', 'atuk']) expect(html).toContain(x)
  })
  it('skema boleh dimatikan', () => {
    const p = meta.permintaan
    if (p.jenis !== 'lembaran_kerja') throw new Error()
    expect(lukis('guru', { ...meta, permintaan: { ...p, pilihan: { ...p.pilihan, skema: false } } })).not.toContain('Skema jawapan')
  })
})

it('teksJawapan dan ringkasan TP', () => {
  expect(teksJawapan(blok.find((b) => b.jenis === 'objektif')!)).toBe('C. y')
  expect(teksJawapan(blok.find((b) => b.jenis === 'padanan')!)).toBe('a → d; b → c')
  const q = blok.filter((b) => b.jenis === 'objektif' || b.jenis === 'susun').map((b, i) => ({ ...b, tp: i + 1, markah: 2 }))
  expect(ringkasanTp({ bahagian: [{ ...dok.bahagian[0]!, blok: q }] })).toEqual([{ tp: 1, soalan: ['A1'], markah: 2 }, { tp: 2, soalan: ['A2'], markah: 2 }])
})
