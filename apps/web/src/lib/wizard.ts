/**
 * Keadaan wizard Jana. Ia dicerminkan ke dalam URL supaya permintaan separuh siap kekal selepas muat semula.
 * Semua fungsi di sini tulen, jadi skrin hanya memanggilnya.
 */
import {
  ARAS, BIL_SOALAN, BLOK_SOALAN, FORMAT, HAD_SP, HAD_TEMA_MODUL, JENIS, LATIHAN_SETEMA, SkemaPermintaan, SUBJEK, SUBJENIS,
  TAHUN_TERSEDIA, formatTersedia, soalanDibenarkan, subjenisTersedia,
  type Aras, type Format, type Jenis, type JenisSoalan, type NoKemahiran, type Permintaan, type PokokKurikulum, type Subjenis,
} from '@bahan/kongsi'

export const LANGKAH = ['jenis', 'asas', 'sp', 'pilihan'] as const
export type Langkah = (typeof LANGKAH)[number]

export interface Wizard {
  langkah: Langkah
  jenis: Jenis | null
  tahun: number | null
  tema: string[]
  kemahiran: NoKemahiran | null
  sp: string[]
  bilSoalan: number
  aras: Aras
  /** Kosong bermaksud "Biar Cikgu Aiman pilih". */
  latihan: JenisSoalan[]
  skema: boolean
  kepala: boolean
  subjenis: Subjenis | null
  latihanSetema: number
  kulit: boolean
  tp: number[]
  format: Format
}

const tahunSah = (t: number) => (TAHUN_TERSEDIA as readonly number[]).includes(t)

export function wizardAwal(tahunProfil: number[] = []): Wizard {
  return {
    langkah: 'jenis', jenis: null, tahun: tahunProfil.find(tahunSah) ?? null, tema: [], kemahiran: null, sp: [],
    bilSoalan: 10, aras: 'sederhana', latihan: [], skema: true, kepala: true,
    subjenis: null, latihanSetema: 2, kulit: true, tp: [1, 2, 3], format: 'campuran',
  }
}

// ---- URL ----

const senarai = (s: string | null) => (s ? s.split(',').filter(Boolean) : [])
const nombor = (s: string | null) => (s === null || s === '' ? NaN : Number(s))
const had = (n: number, min: number, maks: number, lalai: number) => (Number.isFinite(n) ? Math.min(maks, Math.max(min, Math.round(n))) : lalai)
const daripada = <T extends string>(senarai: readonly T[], s: string | null): T | null => (senarai as readonly string[]).includes(s ?? '') ? (s as T) : null

export function keQuery(w: Wizard): URLSearchParams {
  const q = new URLSearchParams()
  q.set('langkah', w.langkah)
  if (w.jenis) q.set('jenis', w.jenis)
  if (w.tahun) q.set('tahun', String(w.tahun))
  if (w.tema.length) q.set('tema', w.tema.join('|'))
  if (w.kemahiran) q.set('kemahiran', String(w.kemahiran))
  if (w.sp.length) q.set('sp', w.sp.join(','))
  q.set('bil', String(w.bilSoalan))
  q.set('aras', w.aras)
  if (w.latihan.length) q.set('latihan', w.latihan.join(','))
  q.set('skema', w.skema ? '1' : '0')
  q.set('kepala', w.kepala ? '1' : '0')
  if (w.subjenis) q.set('subjenis', w.subjenis)
  q.set('setema', String(w.latihanSetema))
  q.set('kulit', w.kulit ? '1' : '0')
  q.set('tp', w.tp.join(','))
  q.set('format', w.format)
  return q
}

export function dariQuery(q: URLSearchParams): Wizard {
  const a = wizardAwal()
  const tahun = nombor(q.get('tahun'))
  const k = nombor(q.get('kemahiran'))
  const tp = [...new Set(senarai(q.get('tp')).map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6))].sort()
  return {
    langkah: daripada(LANGKAH, q.get('langkah')) ?? 'jenis',
    jenis: daripada(JENIS, q.get('jenis')),
    tahun: tahunSah(tahun) ? tahun : null,
    tema: (q.get('tema') ?? '').split('|').map((s) => s.trim()).filter((s) => s && s.length <= 80).slice(0, HAD_TEMA_MODUL),
    kemahiran: Number.isInteger(k) && k >= 1 && k <= 5 ? (k as NoKemahiran) : null,
    sp: [...new Set(senarai(q.get('sp')).filter((s) => /^[1-5]\.\d{1,2}\.\d{1,2}$/.test(s)))].slice(0, 6),
    bilSoalan: had(nombor(q.get('bil')), BIL_SOALAN.min, BIL_SOALAN.maks, a.bilSoalan),
    aras: daripada(ARAS, q.get('aras')) ?? a.aras,
    latihan: [...new Set(senarai(q.get('latihan')).filter((s): s is JenisSoalan => (BLOK_SOALAN as readonly string[]).includes(s)))].slice(0, 3),
    skema: q.get('skema') !== '0',
    kepala: q.get('kepala') !== '0',
    subjenis: daripada(Object.keys(SUBJENIS) as Subjenis[], q.get('subjenis')),
    latihanSetema: had(nombor(q.get('setema')), LATIHAN_SETEMA.min, LATIHAN_SETEMA.maks, a.latihanSetema),
    kulit: q.get('kulit') !== '0',
    tp: tp.length ? tp : a.tp,
    format: daripada(FORMAT, q.get('format')) ?? a.format,
  }
}

// ---- Perubahan ----

export interface Hasil { w: Wizard; notis?: string }

/** Menukar pilihan dan membuang pilihan lain yang tidak lagi sah, dengan notis ringkas. */
export function ubah(w: Wizard, p: Partial<Omit<Wizard, 'langkah'>>): Hasil {
  let x: Wizard = { ...w, ...p }
  const notis: string[] = []
  if (p.tahun !== undefined && p.tahun !== w.tahun) {
    if (w.sp.length || w.tema.length) notis.push(`Pilihan tema dan SP dikosongkan kerana Tahun ${p.tahun} mempunyai SP dan tema sendiri.`)
    x = { ...x, sp: [], tema: [] }
  }
  if (p.kemahiran !== undefined && p.kemahiran !== w.kemahiran) {
    const kekal = x.sp.filter((s) => s.startsWith(`${p.kemahiran}.`))
    if (kekal.length !== x.sp.length) notis.push('SP yang bukan daripada kemahiran ini telah dibuang.')
    x = { ...x, sp: kekal }
  }
  const jenis = x.jenis
  if (jenis) {
    if (jenis !== 'modul_latihan' && x.tema.length > 1) x = { ...x, tema: x.tema.slice(0, 1) }
    const maks = HAD_SP[jenis].maks
    if (x.sp.length > maks) {
      notis.push(`Hanya ${maks} SP pertama dikekalkan.`)
      x = { ...x, sp: x.sp.slice(0, maks) }
    }
  }
  return { w: selarasPilihan(x), notis: notis.length ? notis.join(' ') : undefined }
}

/** Pilihan langkah 6 yang bergantung pada kemahiran dan Tahun. */
function selarasPilihan(w: Wizard): Wizard {
  if (!w.kemahiran || !w.tahun) return w
  const latihan = soalanDibenarkan(w.kemahiran, w.tahun)
  const subjenis = subjenisTersedia(w.kemahiran, w.tahun)
  const format = formatTersedia(w.kemahiran, w.tahun)
  return {
    ...w,
    latihan: w.latihan.filter((l) => latihan.includes(l)),
    subjenis: w.subjenis && subjenis.includes(w.subjenis) ? w.subjenis : (subjenis[0] ?? null),
    format: format.includes(w.format) ? w.format : (format[0] ?? w.format),
  }
}

/** Membuang tema dan SP yang tiada dalam kurikulum Tahun ini (contohnya daripada URL lama). */
export function selaras(w: Wizard, pokok: PokokKurikulum): Hasil {
  const tema = w.tema.filter((t) => pokok.tema.some((x) => x.nama === t))
  const ada = new Set(pokok.sk.filter((sk) => sk.kemahiran === w.kemahiran).flatMap((sk) => sk.sp.map((s) => s.kod)))
  const sp = w.sp.filter((s) => ada.has(s))
  const buang = w.tema.length - tema.length + w.sp.length - sp.length
  return { w: selarasPilihan({ ...w, tema, sp }), notis: buang ? 'Beberapa pilihan lama tiada dalam kurikulum dan telah dibuang.' : undefined }
}

export const spDisyorkan = (pokok: PokokKurikulum, tema: string[]) =>
  new Set(pokok.tema.filter((t) => tema.includes(t.nama)).flatMap((t) => t.sp))

export function bolehTerus(w: Wizard, langkah: Langkah): boolean {
  if (!w.jenis) return false
  if (langkah === 'jenis') return true
  const maksTema = w.jenis === 'modul_latihan' ? HAD_TEMA_MODUL : 1
  if (!w.tahun || !w.kemahiran || w.tema.length < 1 || w.tema.length > maksTema) return false
  if (langkah === 'asas') return true
  const h = HAD_SP[w.jenis]
  if (w.sp.length < h.min || w.sp.length > h.maks) return false
  if (langkah === 'sp') return true
  return binaPermintaan(w).success
}

/** Langkah terjauh yang boleh dibuka berdasarkan pilihan semasa. */
export function langkahTerjauh(w: Wizard): Langkah {
  if (!bolehTerus(w, 'jenis')) return 'jenis'
  if (!bolehTerus(w, 'asas')) return 'asas'
  if (!bolehTerus(w, 'sp')) return 'sp'
  return 'pilihan'
}

export function binaPermintaan(w: Wizard) {
  const asas = { subjek: SUBJEK, tahun: w.tahun ?? 0, kemahiran: w.kemahiran ?? 0, tema: w.tema, sp: w.sp }
  const pilihan = {
    lembaran_kerja: { bilSoalan: w.bilSoalan, aras: w.aras, latihan: w.latihan, skema: w.skema, kepala: w.kepala },
    bahan_mengajar: { subjenis: w.subjenis },
    modul_latihan: { latihanSetema: w.latihanSetema, kulit: w.kulit },
    soalan_pentaksiran: { tp: w.tp, format: w.format, bilSoalan: w.bilSoalan },
  }
  return SkemaPermintaan.safeParse({ jenis: w.jenis, ...asas, pilihan: w.jenis ? pilihan[w.jenis] : {} })
}

/** "Jana lagi dengan tetapan sama": buka wizard di langkah pilihan dengan tetapan permintaan lama. */
export function dariPermintaan(p: Permintaan): Wizard {
  const w: Wizard = { ...wizardAwal(), langkah: 'pilihan', jenis: p.jenis, tahun: p.tahun, tema: [...p.tema], kemahiran: p.kemahiran, sp: [...p.sp] }
  switch (p.jenis) {
    case 'lembaran_kerja': return { ...w, ...p.pilihan, latihan: [...p.pilihan.latihan] }
    case 'bahan_mengajar': return { ...w, subjenis: p.pilihan.subjenis }
    case 'modul_latihan': return { ...w, latihanSetema: p.pilihan.latihanSetema, kulit: p.pilihan.kulit }
    case 'soalan_pentaksiran': return { ...w, tp: [...p.pilihan.tp], format: p.pilihan.format, bilSoalan: p.pilihan.bilSoalan }
  }
}
