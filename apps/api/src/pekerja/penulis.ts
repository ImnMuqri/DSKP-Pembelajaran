import { z } from 'zod'
import { MEDAN_BLOK, SkemaBlok, type Blok, type JenisBlok, type Permintaan } from '@bahan/kongsi'

import type { GunaAi } from './guna-ai.ts'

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
  /** Dipanggil selepas setiap panggilan AI, termasuk yang ditolak atau terpotong, kerana ia tetap dibayar. */
  catat?: (g: GunaAi) => Promise<void>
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

const s = z.string()
const teksAi = (maks: number) => z.string().describe(`Paling banyak ${maks} aksara.`)

/**
 * Bentuk satu medan untuk output berstruktur, diterbitkan daripada skema pengesahan sebenar supaya kedua-duanya tidak
 * boleh bercanggah. API tidak menguatkuasakan had panjang, jadi had ditulis sebagai huraian untuk model; pengesahan
 * ketat dibuat selepas ini dalam `sahkanBlok`.
 */
function medanAi(x: z.ZodType): z.ZodType {
  if (x instanceof z.ZodString) return x.maxLength === null ? s : teksAi(x.maxLength)
  if (x instanceof z.ZodNumber) return z.number().int().describe(`${x.minValue} hingga ${x.maxValue}.`)
  if (x instanceof z.ZodArray) {
    let minimum = 0
    let maximum: number | undefined
    for (const c of x.def.checks ?? []) {
      const d = c._zod.def as { check: string; minimum?: number; maximum?: number; length?: number }
      if (d.check === 'min_length') minimum = d.minimum!
      else if (d.check === 'max_length') maximum = d.maximum
      else if (d.check === 'length_equals') minimum = maximum = d.length!
    }
    const senarai = z.array(medanAi(x.element as z.ZodType))
    return maximum === undefined ? senarai : senarai.describe(minimum === maximum ? `Tepat ${maximum} item.` : `${minimum} hingga ${maximum} item.`)
  }
  if (x instanceof z.ZodObject) return z.object(bentukAi(x.shape))
  return x
}
const bentukAi = (bentuk: z.ZodRawShape): z.ZodRawShape =>
  Object.fromEntries(Object.entries(bentuk).map(([nama, x]) => [nama, medanAi(x as z.ZodType)]))

/** Hanya kod SP dalam permintaan boleh dikembalikan; senarai nilai dikuatkuasakan oleh API. */
const spAi = (sp: string[]) => z.array(z.enum(sp as [string, ...string[]]))

export function skemaBlokAi(jenis: JenisBlok[], sp: string[]) {
  const pilihan = jenis.map((j) => z.object({
    jenis: z.literal(j), sp: spAi(sp),
    tp: z.number().int().nullable().describe('1 hingga 6, atau null.'),
    markah: z.number().int().nullable().describe('1 hingga 30, atau null.'),
    ...bentukAi(MEDAN_BLOK[j]),
  }))
  return pilihan.length === 1 ? pilihan[0]! : z.union(pilihan as unknown as [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]])
}

export const skemaBahagianAi = (jenis: JenisBlok[], sp: string[]) => z.object({
  bahagian: z.array(z.object({ tajuk: teksAi(120), arahan: teksAi(400), tema: s.nullable(), blok: z.array(skemaBlokAi(jenis, sp)) })),
})

export const skemaRangkaAi = (jenis: JenisBlok[], sp: string[]) => z.object({
  bahagian: z.array(z.object({
    tajuk: teksAi(120), tema: s.nullable(), jenisBlok: z.array(z.enum(jenis as [JenisBlok, ...JenisBlok[]])),
    bilSoalan: z.number().int(), sp: spAi(sp), tp: z.array(z.number().int()),
  })),
})

export const SkemaJawapanAi = z.object({ jawapan: z.array(z.object({ id: s, jawapan: s })) })

/** Medan jawapan yang dibuang sebelum soalan dihantar kepada penyemak. */
const MEDAN_JAWAPAN = new Set(['jawapan', 'kataKunci', 'kriteria', 'sp', 'tp', 'markah', 'imej'])
export const tanpaJawapan = (b: Blok): SoalanTanpaJawapan =>
  Object.fromEntries(Object.entries(b).filter(([k]) => !MEDAN_JAWAPAN.has(k))) as SoalanTanpaJawapan

/** "SP 5.1.1" atau "5.1.1 Kata nama" menjadi "5.1.1". Nilai tanpa kod dibiarkan supaya pengesahan menolaknya. */
const kodSpBersih = (x: unknown) => (typeof x === 'string' ? (/(?<![\d.])[1-5]\.\d{1,2}\.\d{1,2}(?![\d.]*\d)/.exec(x)?.[0] ?? x) : x)

/** Beri id dan sahkan blok mentah. Ralat zod dilempar kepada pemanggil. */
export function sahkanBlok(mentah: Record<string, unknown>, id: string): Blok {
  return SkemaBlok.parse({ ...mentah, sp: Array.isArray(mentah.sp) ? mentah.sp.map(kodSpBersih) : mentah.sp, id, imej: null })
}
