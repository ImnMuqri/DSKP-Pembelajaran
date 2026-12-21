import type { JenisBlok } from './blok.ts'

export const JENIS = ['lembaran_kerja', 'bahan_mengajar', 'modul_latihan', 'soalan_pentaksiran'] as const
export type Jenis = (typeof JENIS)[number]

export const LABEL_JENIS: Record<Jenis, string> = {
  lembaran_kerja: 'Lembaran kerja',
  bahan_mengajar: 'Bahan mengajar',
  modul_latihan: 'Modul latihan',
  soalan_pentaksiran: 'Soalan pentaksiran',
}

export type NoKemahiran = 1 | 2 | 3 | 4 | 5
export const KEMAHIRAN: Record<NoKemahiran, string> = {
  1: 'Mendengar dan Bertutur',
  2: 'Membaca',
  3: 'Menulis',
  4: 'Seni Bahasa',
  5: 'Tatabahasa',
}
export const SENARAI_KEMAHIRAN: NoKemahiran[] = [1, 2, 3, 4, 5]

export const TAHUN_TERSEDIA = [1, 2, 3] as const
export type Tahun = (typeof TAHUN_TERSEDIA)[number]
export const SUBJEK = 'BM_SK'
export const VERSI_KURIKULUM = 'KSSR2017'

export const RUJUKAN_PENUH =
  'Rujukan: Dokumen Standard Kurikulum dan Pentaksiran (DSKP) KSSR Semakan 2017, Bahagian Pembangunan Kurikulum, Kementerian Pendidikan Malaysia.'
export const rujukanCetak = (tahun: number) =>
  `Rujukan: DSKP KSSR (Semakan 2017) Bahasa Melayu SK Tahun ${tahun}, BPK, KPM`

/** Blok yang menuntut jawapan murid. Yang lain ialah blok kandungan. */
export const BLOK_SOALAN = [
  'objektif', 'isi_kosong', 'padanan', 'betul_salah', 'susun', 'pecah_suku_kata',
  'jawapan_pendek', 'bina_ayat', 'penulisan', 'tugasan_lisan',
] as const satisfies readonly JenisBlok[]
export type JenisSoalan = (typeof BLOK_SOALAN)[number]
export const adalahSoalan = (j: JenisBlok): j is JenisSoalan => (BLOK_SOALAN as readonly string[]).includes(j)

/** Soalan yang jawapannya disemak oleh penyemak AI. Yang lain dinilai sendiri oleh guru. */
export const BLOK_DISEMAK: readonly JenisBlok[] = [
  'objektif', 'isi_kosong', 'padanan', 'betul_salah', 'susun', 'pecah_suku_kata', 'jawapan_pendek',
]

export const LABEL_BLOK: Record<JenisBlok, string> = {
  petikan: 'Petikan',
  dialog: 'Dialog',
  puisi: 'Puisi',
  kad_imbasan: 'Kad imbasan',
  nota: 'Nota',
  jadual: 'Jadual',
  skrip_guru: 'Skrip guru',
  objektif: 'Baca dan pilih jawapan',
  isi_kosong: 'Isi tempat kosong',
  padanan: 'Padankan',
  betul_salah: 'Betul atau salah',
  susun: 'Susun suku kata atau perkataan',
  pecah_suku_kata: 'Pecah suku kata',
  jawapan_pendek: 'Jawapan pendek',
  bina_ayat: 'Bina ayat',
  penulisan: 'Penulisan',
  tugasan_lisan: 'Tugasan lisan',
}

const BLOK_KEMAHIRAN: Record<NoKemahiran, readonly JenisBlok[]> = {
  1: ['skrip_guru', 'dialog', 'tugasan_lisan', 'objektif', 'jawapan_pendek'],
  2: ['petikan', 'kad_imbasan', 'pecah_suku_kata', 'susun', 'objektif', 'betul_salah', 'jawapan_pendek'],
  3: ['isi_kosong', 'bina_ayat', 'susun', 'penulisan'],
  4: ['puisi', 'padanan', 'isi_kosong', 'jawapan_pendek'],
  5: ['nota', 'jadual', 'isi_kosong', 'objektif', 'padanan', 'betul_salah'],
}

/** Suku kata dan kad imbasan untuk Tahun 1 dan 2 sahaja; penulisan bebas dari Tahun 3. */
export function blokDibenarkan(kemahiran: NoKemahiran, tahun: number): JenisBlok[] {
  return BLOK_KEMAHIRAN[kemahiran].filter((b) => {
    if (b === 'kad_imbasan' || b === 'pecah_suku_kata') return tahun <= 2
    if (b === 'penulisan') return tahun >= 3
    return true
  })
}
export const soalanDibenarkan = (k: NoKemahiran, t: number) => blokDibenarkan(k, t).filter(adalahSoalan)

export const FORMAT = ['objektif', 'subjektif', 'campuran'] as const
export type Format = (typeof FORMAT)[number]
export const LABEL_FORMAT: Record<Format, string> = { objektif: 'Objektif', subjektif: 'Subjektif', campuran: 'Campuran' }
const SOALAN_OBJEKTIF: readonly JenisSoalan[] = ['objektif', 'betul_salah', 'padanan']
export function soalanIkutFormat(k: NoKemahiran, t: number, format: Format): JenisSoalan[] {
  const semua = soalanDibenarkan(k, t)
  if (format === 'campuran') return semua
  return semua.filter((j) => SOALAN_OBJEKTIF.includes(j) === (format === 'objektif'))
}
/** Format yang benar-benar boleh dijana bagi kemahiran ini. Campuran memerlukan kedua-duanya. */
export function formatTersedia(k: NoKemahiran, t: number): Format[] {
  const o = soalanIkutFormat(k, t, 'objektif').length > 0
  const s = soalanIkutFormat(k, t, 'subjektif').length > 0
  return FORMAT.filter((f) => (f === 'objektif' ? o : f === 'subjektif' ? s : o && s))
}

export type Subjenis = 'petikan_bacaan' | 'kad_imbasan' | 'nota_tatabahasa' | 'aktiviti_mendengar' | 'puisi'
export const SUBJENIS: Record<Subjenis, { label: string; huraian: string; kemahiran: readonly NoKemahiran[] }> = {
  // Menulis tiada sub-jenis sendiri, jadi petikan digunakan sebagai rangsangan menulis.
  petikan_bacaan: { label: 'Petikan bacaan', huraian: 'Petikan, kosa kata dan soalan lisan.', kemahiran: [2, 3] },
  kad_imbasan: { label: 'Kad imbasan', huraian: 'Perkataan bersama suku katanya.', kemahiran: [2] },
  nota_tatabahasa: { label: 'Nota tatabahasa', huraian: 'Penerangan, jadual dan contoh.', kemahiran: [5] },
  aktiviti_mendengar: { label: 'Aktiviti mendengar', huraian: 'Skrip bacaan guru dan tugasan lisan.', kemahiran: [1] },
  puisi: { label: 'Puisi', huraian: 'Pantun, syair, sajak atau lagu.', kemahiran: [4] },
}
export function subjenisTersedia(k: NoKemahiran, t: number): Subjenis[] {
  return (Object.keys(SUBJENIS) as Subjenis[]).filter((s) => SUBJENIS[s].kemahiran.includes(k) && (s !== 'kad_imbasan' || t <= 2))
}

export const HAD_SP: Record<Jenis, { min: number; maks: number }> = {
  lembaran_kerja: { min: 1, maks: 3 },
  bahan_mengajar: { min: 1, maks: 2 },
  modul_latihan: { min: 1, maks: 6 },
  soalan_pentaksiran: { min: 1, maks: 6 },
}
export const HAD_TEMA_MODUL = 4
export const BIL_SOALAN = { min: 4, maks: 20 } as const
export const LATIHAN_SETEMA = { min: 2, maks: 3 } as const

export const ARAS = ['mudah', 'sederhana', 'mencabar'] as const
export type Aras = (typeof ARAS)[number]
export const LABEL_ARAS: Record<Aras, { label: string; huraian: string }> = {
  mudah: { label: 'Mudah', huraian: 'Perkataan biasa, arahan pendek.' },
  sederhana: { label: 'Sederhana', huraian: 'Campuran perkataan biasa dan baharu.' },
  mencabar: { label: 'Mencabar', huraian: 'Perkataan lebih panjang, lebih banyak langkah.' },
}

/** Had boleh ukur bagi setiap Tahun, dikongsi oleh prompt, penyemak dan susun atur cetakan. */
export interface ProfilTahun {
  maksPerkataanAyat: number
  maksSukuKata: number
  petikan: { min: number; maks: number }
  /** Saiz teks cetakan (pt). */
  saizTeks: number
  /** Tinggi satu baris jawapan (mm). */
  tinggiBaris: number
  barisJawapan: { jawapan_pendek: number; bina_ayat: number; penulisan: number }
  /** Petak suku kata (mm). */
  petak: { lebar: number; tinggi: number }
}
export const PROFIL_TAHUN: Record<Tahun, ProfilTahun> = {
  1: { maksPerkataanAyat: 8, maksSukuKata: 4, petikan: { min: 20, maks: 50 }, saizTeks: 18, tinggiBaris: 13, barisJawapan: { jawapan_pendek: 1, bina_ayat: 2, penulisan: 6 }, petak: { lebar: 22, tinggi: 13 } },
  2: { maksPerkataanAyat: 12, maksSukuKata: 5, petikan: { min: 45, maks: 90 }, saizTeks: 16, tinggiBaris: 11, barisJawapan: { jawapan_pendek: 1, bina_ayat: 2, penulisan: 8 }, petak: { lebar: 20, tinggi: 12 } },
  3: { maksPerkataanAyat: 16, maksSukuKata: 6, petikan: { min: 80, maks: 150 }, saizTeks: 14, tinggiBaris: 10, barisJawapan: { jawapan_pendek: 2, bina_ayat: 2, penulisan: 12 }, petak: { lebar: 18, tinggi: 11 } },
}
export const profilTahun = (t: number): ProfilTahun => PROFIL_TAHUN[t as Tahun] ?? PROFIL_TAHUN[3]

export const PERINGKAT = ['rangka', 'bahagian', 'semakan'] as const
export type Peringkat = (typeof PERINGKAT)[number]
export const LABEL_PERINGKAT: Record<Peringkat, string> = {
  rangka: 'Menyediakan rangka',
  bahagian: 'Menjana bahagian',
  semakan: 'Menyemak jawapan',
}
