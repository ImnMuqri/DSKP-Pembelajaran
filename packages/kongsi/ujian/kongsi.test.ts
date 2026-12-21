import { describe, expect, it } from 'vitest'
import {
  SENARAI_KEMAHIRAN, SkemaPermintaan, bahagiHalaman, blokDibenarkan, formatTersedia, kosKuota, pecahSukuKata, ralatBlok, subjenisTersedia,
  tajukAutomatik, type Blok,
} from '../src/index.ts'

const lk = {
  jenis: 'lembaran_kerja', tahun: 1, kemahiran: 2, tema: ['Kekeluargaan'], sp: ['2.1.1'],
  pilihan: { bilSoalan: 10, aras: 'sederhana', latihan: [], skema: true, kepala: true },
}
const asas = { id: 'b', sp: ['2.1.1'], tp: null, markah: null, imej: null }

describe('peraturan blok', () => {
  it('ikut Tahun', () => {
    expect(blokDibenarkan(2, 1)).toContain('pecah_suku_kata')
    expect(blokDibenarkan(2, 3)).not.toContain('kad_imbasan')
    expect(blokDibenarkan(3, 2)).not.toContain('penulisan')
    expect(blokDibenarkan(3, 3)).toContain('penulisan')
  })
  it('setiap kemahiran dan Tahun ada format dan sub-jenis', () => {
    for (const t of [1, 2, 3]) for (const k of SENARAI_KEMAHIRAN) {
      expect(formatTersedia(k, t).length).toBeGreaterThan(0)
      expect(subjenisTersedia(k, t).length).toBeGreaterThan(0)
    }
    expect(formatTersedia(3, 1)).toEqual(['subjektif'])
  })
  it('mengesan blok yang tidak konsisten', () => {
    const r = (x: object) => ralatBlok({ ...asas, ...x } as Blok).length
    expect(r({ jenis: 'isi_kosong', ayat: 'Ibu ___ nasi.', bankPerkataan: ['masak', 'cuci'], jawapan: ['masak'] })).toBe(0)
    expect(r({ jenis: 'isi_kosong', ayat: 'Ibu ___ nasi.', bankPerkataan: ['cuci'], jawapan: ['masak'] })).toBe(1)
    expect(r({ jenis: 'susun', unit: 'suku_kata', item: ['a', 'tuk'], jawapan: ['a', 'tuk'] })).toBe(1)
    expect(r({ jenis: 'susun', unit: 'suku_kata', item: ['tuk', 'a'], jawapan: ['a', 'tuk'] })).toBe(0)
    expect(r({ jenis: 'pecah_suku_kata', perkataan: 'ibu', jawapan: ['i', 'ba'] })).toBe(1)
    expect(r({ jenis: 'padanan', kiri: ['a', 'b'], kanan: ['c', 'd'], jawapan: [2, 2] })).toBe(1)
  })
})

describe('permintaan', () => {
  it('menerima yang sah, menolak yang tidak', () => {
    const ok = (x: object) => SkemaPermintaan.safeParse({ ...lk, ...x }).success
    expect(ok({})).toBe(true)
    expect(ok({ tahun: 4 })).toBe(false)
    expect(ok({ sp: ['2.1.1', '2.1.2', '2.2.1', '2.3.1'] })).toBe(false)
    expect(ok({ tema: ['A', 'B'] })).toBe(false)
    expect(ok({ pilihan: { ...lk.pilihan, latihan: ['bina_ayat'] } })).toBe(false)
    expect(ok({ pilihan: { ...lk.pilihan, bilSoalan: 21 } })).toBe(false)
  })
  it('kos kuota dan tajuk', () => {
    expect(kosKuota(SkemaPermintaan.parse(lk))).toBe(1)
    const m = SkemaPermintaan.parse({ ...lk, jenis: 'modul_latihan', tema: ['A', 'B', 'C'], pilihan: { latihanSetema: 2, kulit: true } })
    expect(kosKuota(m)).toBe(3)
    expect(tajukAutomatik(m)).toBe('Modul Latihan · 3 Tema · T1')
    expect(tajukAutomatik(SkemaPermintaan.parse({ ...lk, pilihan: { ...lk.pilihan, latihan: ['pecah_suku_kata'] } }))).toBe('Lembaran Kerja · Suku Kata · T1')
  })
})

describe('pecahSukuKata', () => {
  it.each([
    ['ibu', 'i-bu'], ['bapa', 'ba-pa'], ['kakak', 'ka-kak'], ['adik', 'a-dik'], ['atuk', 'a-tuk'], ['bunga', 'bu-nga'], ['nyanyi', 'nya-nyi'],
    ['pantai', 'pan-tai'], ['pulau', 'pu-lau'], ['sekolah', 'se-ko-lah'], ['daun', 'da-un'], ['buah', 'bu-ah'], ['tangkai', 'tang-kai'],
    ['mangga', 'mang-ga'], ['syarikat', 'sya-ri-kat'], ['dua', 'du-a'], ['cat', 'cat'], ['main', 'ma-in'], ['air', 'a-ir'],
  ])('%s', (k, j) => expect(pecahSukuKata(k).join('-')).toBe(j))
})

describe('bahagiHalaman', () => {
  it('kekalkan petikan dengan soalan pertama', () => {
    expect(bahagiHalaman([{ tinggi: 60 }, { tinggi: 30, ikutSeterusnya: true }, { tinggi: 30 }], 100)).toEqual([[0], [1, 2]])
    expect(bahagiHalaman([{ tinggi: 40 }, { tinggi: 40 }, { tinggi: 40 }], 100)).toEqual([[0, 1], [2]])
  })
  it('halaman paksaan, item gergasi dan dokumen kosong', () => {
    expect(bahagiHalaman([{ tinggi: 10 }, { tinggi: 10, mulaHalaman: true }], 100)).toEqual([[0], [1]])
    expect(bahagiHalaman([{ tinggi: 10 }, { tinggi: 300, ikutSeterusnya: true }, { tinggi: 20 }], 100)).toEqual([[0], [1], [2]])
    expect(bahagiHalaman([], 100)).toEqual([[]])
  })
})
