import { z } from 'zod'
import { HURUF, SkemaBlok, type Blok, type JenisBlok, type Permintaan } from '@bahan/kongsi'

/** Semua yang penulis perlu tahu tentang satu permintaan. */
export interface KonteksJana {
  permintaan: Permintaan
  sk: { kod: string; tajuk: string }[]
  sp: { kod: string; pernyataan: string; butiran: string[] }[]
  /** Deskriptor TP bagi kemahiran ini. */
  tp: { tahap: number; pernyataan: string }[]
  tema: { nama: string; situasi: string[] }[]
  blokDibenarkan: JenisBlok[]
  /** Pembetulan yang admin luluskan daripada laporan guru. Dipatuhi dalam setiap bahan. */
  pembetulan?: string[]
}

export interface RangkaBahagian {
  tajuk: string
  tema: string | null
  jenisBlok: JenisBlok[]
  bilSoalan: number
  sp: string[]
  tp: number[]
}

/** Bahagian seperti yang ditulis oleh penulis, sebelum id diberi dan sebelum disahkan. */
export interface BahagianMentah { tajuk: string; arahan: string; tema: string | null; blok: Record<string, unknown>[] }

export interface SoalanTanpaJawapan { id: string; jenis: JenisBlok; [k: string]: unknown }
export interface JawapanPenyemak { id: string; jawapan: string }

export interface Penulis {
  /** Nama model, disimpan pada dokumen. "contoh" untuk kandungan sampel. */
  model: string
  rangka(k: KonteksJana): Promise<RangkaBahagian[]>
  /** Tanpa rangka: seluruh dokumen. Dengan rangka: hanya bahagian itu. */
  bahagian(k: KonteksJana, rangka: RangkaBahagian | null): Promise<BahagianMentah[]>
  /** Tulis semula satu blok dengan jenis yang sama. */
  blok(k: KonteksJana, blok: Blok, panduan: { nota?: string; sebab?: string[] }): Promise<Record<string, unknown>>
  /** Jawab soalan tanpa melihat jawapan asal. `bahan` ialah blok kandungan yang dirujuk soalan. */
  jawab(k: KonteksJana, soalan: SoalanTanpaJawapan[], bahan: Blok[]): Promise<JawapanPenyemak[]>
}

// Bentuk ringkas untuk output berstruktur: tiada had panjang, kerana pengesahan ketat dibuat selepas ini.
const s = z.string()
const ss = z.array(z.string())
const MEDAN_AI: Record<JenisBlok, z.ZodRawShape> = {
  petikan: { tajuk: s, teks: s, genre: z.enum(['cerita', 'surat', 'berita', 'notis']) },
  dialog: { baris: z.array(z.object({ watak: s, ucapan: s })) },
  puisi: { bentuk: z.enum(['pantun_2_kerat', 'pantun_4_kerat', 'syair', 'lagu', 'sajak']), baris: ss, maksud: s },
  kad_imbasan: { kad: z.array(z.object({ perkataan: s, sukuKata: ss })) },
  nota: { tajuk: s, penerangan: s, contoh: ss },
  jadual: { kepala: ss, baris: z.array(ss) },
  skrip_guru: { teks: s },
  objektif: { soalan: s, pilihan: ss, jawapan: z.enum(HURUF) },
  isi_kosong: { ayat: s, bankPerkataan: ss, jawapan: ss },
  padanan: { kiri: ss, kanan: ss, jawapan: z.array(z.number().int()) },
  betul_salah: { pernyataan: s, jawapan: z.boolean() },
  susun: { unit: z.enum(['suku_kata', 'perkataan', 'ayat']), item: ss, jawapan: ss },
  pecah_suku_kata: { perkataan: s, jawapan: ss },
  jawapan_pendek: { soalan: s, jawapan: s, kataKunci: ss },
  bina_ayat: { perkataan: s, jawapan: s },
  penulisan: { arahan: s, panduan: ss, kriteria: ss },
  tugasan_lisan: { aktiviti: s, rangsangan: s, kriteria: ss },
}

export function skemaBlokAi(jenis: JenisBlok[]) {
  const pilihan = jenis.map((j) => z.object({
    jenis: z.literal(j), sp: ss, tp: z.number().int().nullable(), markah: z.number().int().nullable(), ...MEDAN_AI[j],
  }))
  return pilihan.length === 1 ? pilihan[0]! : z.union(pilihan as unknown as [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]])
}

export const skemaBahagianAi = (jenis: JenisBlok[]) => z.object({
  bahagian: z.array(z.object({ tajuk: s, arahan: s, tema: s.nullable(), blok: z.array(skemaBlokAi(jenis)) })),
})

export const skemaRangkaAi = (jenis: JenisBlok[]) => z.object({
  bahagian: z.array(z.object({
    tajuk: s, tema: s.nullable(), jenisBlok: z.array(z.enum(jenis as [JenisBlok, ...JenisBlok[]])),
    bilSoalan: z.number().int(), sp: ss, tp: z.array(z.number().int()),
  })),
})

export const SkemaJawapanAi = z.object({ jawapan: z.array(z.object({ id: s, jawapan: s })) })

/** Medan jawapan yang dibuang sebelum soalan dihantar kepada penyemak. */
const MEDAN_JAWAPAN = new Set(['jawapan', 'kataKunci', 'kriteria', 'sp', 'tp', 'markah', 'imej'])
export const tanpaJawapan = (b: Blok): SoalanTanpaJawapan =>
  Object.fromEntries(Object.entries(b).filter(([k]) => !MEDAN_JAWAPAN.has(k))) as SoalanTanpaJawapan

/** Beri id dan sahkan blok mentah. Ralat zod dilempar kepada pemanggil. */
export function sahkanBlok(mentah: Record<string, unknown>, id: string): Blok {
  return SkemaBlok.parse({ ...mentah, id, imej: null })
}
