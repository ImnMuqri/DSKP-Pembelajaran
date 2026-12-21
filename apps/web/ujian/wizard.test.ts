import { describe, expect, it } from 'vitest'
import type { Permintaan, PokokKurikulum } from '@bahan/kongsi'
import {
  binaPermintaan, bolehTerus, dariPermintaan, dariQuery, keQuery, selaras, spDisyorkan, ubah, wizardAwal,
} from '../src/lib/wizard.ts'

const pokok: PokokKurikulum = {
  versi: 'KSSR2017', subjek: 'BM_SK', tahun: 1,
  sk: [
    { kod: '2.1', tajuk: 'Asas membaca', kemahiran: 2, tp: [], sp: [
      { kod: '2.1.1', pernyataan: 'Membaca suku kata', butiran: [], kak: false },
      { kod: '2.1.2', pernyataan: 'Membaca perkataan', butiran: [], kak: false },
    ] },
    { kod: '3.1', tajuk: 'Asas menulis', kemahiran: 3, tp: [], sp: [{ kod: '3.1.1', pernyataan: 'Menulis huruf', butiran: [], kak: false }] },
  ],
  tema: [
    { nama: 'Kekeluargaan', susunan: 1, situasi: [], sp: ['2.1.1'] },
    { nama: 'Keselamatan', susunan: 2, situasi: [], sp: ['3.1.1'] },
  ],
}

describe('wizard', () => {
  it('prefills Tahun from the first available Tahun in the profile', () => {
    expect(wizardAwal([5, 2, 3]).tahun).toBe(2)
    expect(wizardAwal([5]).tahun).toBeNull()
  })

  it('round-trips through the query string', () => {
    let w = ubah(wizardAwal([1]), { jenis: 'soalan_pentaksiran' }).w
    w = { ...w, langkah: 'pilihan', tema: ['Kekeluargaan'], kemahiran: 2, sp: ['2.1.1', '2.1.2'], tp: [2, 4], format: 'objektif', bilSoalan: 9 }
    expect(dariQuery(keQuery(w))).toEqual(w)
  })

  it('ignores garbage in the query string', () => {
    const w = dariQuery(new URLSearchParams('jenis=x&tahun=9&kemahiran=7&sp=a,2.1.1&bil=999&langkah=zz'))
    expect(w.jenis).toBeNull()
    expect(w.tahun).toBeNull()
    expect(w.kemahiran).toBeNull()
    expect(w.sp).toEqual(['2.1.1'])
    expect(w.bilSoalan).toBe(20)
    expect(w.langkah).toBe('jenis')
  })

  it('clears SPs of another kemahiran when kemahiran changes, with a notice', () => {
    const w = { ...wizardAwal([1]), jenis: 'lembaran_kerja' as const, kemahiran: 2 as const, sp: ['2.1.1'] }
    const r = ubah(w, { kemahiran: 3 })
    expect(r.w.sp).toEqual([])
    expect(r.notis).toMatch(/SP/)
    expect(ubah(w, { kemahiran: 2 }).notis).toBeUndefined()
  })

  it('clears SPs and tema when Tahun changes', () => {
    const w = { ...wizardAwal([1]), jenis: 'lembaran_kerja' as const, kemahiran: 2 as const, tema: ['Kekeluargaan'], sp: ['2.1.1'] }
    const r = ubah(w, { tahun: 2 })
    expect(r.w.sp).toEqual([])
    expect(r.w.tema).toEqual([])
    expect(r.notis).toBeDefined()
  })

  it('keeps one tema when leaving modul latihan and trims SPs to the new limit', () => {
    const w = { ...wizardAwal([1]), jenis: 'modul_latihan' as const, kemahiran: 2 as const, tema: ['A', 'B'], sp: ['2.1.1', '2.1.2', '2.1.3', '2.1.4'] }
    const r = ubah(w, { jenis: 'bahan_mengajar' })
    expect(r.w.tema).toEqual(['A'])
    expect(r.w.sp).toEqual(['2.1.1', '2.1.2'])
  })

  it('selaras drops tema and SPs the curriculum does not have, and options the kemahiran does not allow', () => {
    const w = {
      ...wizardAwal([1]), jenis: 'lembaran_kerja' as const, kemahiran: 2 as const,
      tema: ['Hilang'], sp: ['2.1.1', '2.9.9'], latihan: ['pecah_suku_kata', 'bina_ayat'] as const,
    }
    const r = selaras({ ...w, latihan: [...w.latihan] }, pokok)
    expect(r.w.tema).toEqual([])
    expect(r.w.sp).toEqual(['2.1.1'])
    expect(r.w.latihan).toEqual(['pecah_suku_kata'])
  })

  it('marks SPs mapped to the chosen tema as recommended', () => {
    expect([...spDisyorkan(pokok, ['Kekeluargaan'])]).toEqual(['2.1.1'])
  })

  it('gates each step on its own choices', () => {
    let w = wizardAwal([1])
    expect(bolehTerus(w, 'jenis')).toBe(false)
    w = ubah(w, { jenis: 'lembaran_kerja' }).w
    expect(bolehTerus(w, 'jenis')).toBe(true)
    expect(bolehTerus(w, 'asas')).toBe(false)
    w = { ...w, tema: ['Kekeluargaan'], kemahiran: 2 }
    expect(bolehTerus(w, 'asas')).toBe(true)
    expect(bolehTerus(w, 'sp')).toBe(false)
    w = { ...w, sp: ['2.1.1', '2.1.2', '2.1.3', '2.1.4'] }
    expect(bolehTerus(w, 'sp')).toBe(false)
    w = { ...w, sp: ['2.1.1'] }
    expect(bolehTerus(w, 'sp')).toBe(true)
  })

  it('builds a request the API schema accepts, and refuses an incomplete one', () => {
    let w = ubah(wizardAwal([1]), { jenis: 'lembaran_kerja' }).w
    expect(binaPermintaan(w).success).toBe(false)
    w = { ...w, tema: ['Kekeluargaan'], kemahiran: 2, sp: ['2.1.1'] }
    const r = binaPermintaan(w)
    expect(r.success).toBe(true)
    if (r.success) expect(r.data).toMatchObject({ jenis: 'lembaran_kerja', tahun: 1, pilihan: { bilSoalan: 10, aras: 'sederhana', latihan: [] } })
  })

  it('reopens a previous request at the options step', () => {
    const p: Permintaan = { jenis: 'bahan_mengajar', subjek: 'BM_SK', tahun: 2, kemahiran: 2, tema: ['Keselamatan'], sp: ['2.1.1'], pilihan: { subjenis: 'kad_imbasan' } }
    const w = dariPermintaan(p)
    expect(w.langkah).toBe('pilihan')
    expect(w.subjenis).toBe('kad_imbasan')
    const r = binaPermintaan(w)
    expect(r.success && r.data).toEqual(p)
  })
})
