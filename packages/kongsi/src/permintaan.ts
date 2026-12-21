import { z } from 'zod'
import {
  ARAS, BIL_SOALAN, BLOK_SOALAN, FORMAT, HAD_SP, HAD_TEMA_MODUL, KEMAHIRAN, LABEL_JENIS, LATIHAN_SETEMA, SUBJEK, SUBJENIS,
  TAHUN_TERSEDIA, formatTersedia, soalanDibenarkan, subjenisTersedia,
  type Jenis, type NoKemahiran,
} from './malar.ts'

const asas = {
  subjek: z.literal(SUBJEK).default(SUBJEK),
  tahun: z.number().int().refine((t) => (TAHUN_TERSEDIA as readonly number[]).includes(t), 'Tahun ini belum tersedia.'),
  kemahiran: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  tema: z.array(z.string().min(1).max(80)).min(1).max(HAD_TEMA_MODUL),
  sp: z.array(z.string().max(10)).min(1).max(6),
}
const bil = z.number().int().min(BIL_SOALAN.min).max(BIL_SOALAN.maks)

const bentuk = z.discriminatedUnion('jenis', [
  z.object({
    jenis: z.literal('lembaran_kerja'), ...asas,
    pilihan: z.object({
      bilSoalan: bil,
      aras: z.enum(ARAS),
      /** Kosong bermaksud "Biar Cikgu Aiman pilih". */
      latihan: z.array(z.enum(BLOK_SOALAN)).max(3, 'Pilih paling banyak 3 jenis latihan.'),
      skema: z.boolean(),
      kepala: z.boolean(),
    }),
  }),
  z.object({
    jenis: z.literal('bahan_mengajar'), ...asas,
    pilihan: z.object({ subjenis: z.enum(['petikan_bacaan', 'kad_imbasan', 'nota_tatabahasa', 'aktiviti_mendengar', 'puisi']) }),
  }),
  z.object({
    jenis: z.literal('modul_latihan'), ...asas,
    pilihan: z.object({ latihanSetema: z.number().int().min(LATIHAN_SETEMA.min).max(LATIHAN_SETEMA.maks), kulit: z.boolean() }),
  }),
  z.object({
    jenis: z.literal('soalan_pentaksiran'), ...asas,
    pilihan: z.object({ tp: z.array(z.number().int().min(1).max(6)).min(1).max(6), format: z.enum(FORMAT), bilSoalan: bil }),
  }),
])

export const SkemaPermintaan = bentuk.superRefine((p, ctx) => {
  const salah = (path: string[], message: string) => ctx.addIssue({ code: 'custom', path, message })
  const had = HAD_SP[p.jenis]
  const nama = KEMAHIRAN[p.kemahiran]
  if (new Set(p.sp).size !== p.sp.length) salah(['sp'], 'SP berulang.')
  if (p.sp.length < had.min || p.sp.length > had.maks) salah(['sp'], `${LABEL_JENIS[p.jenis]} memerlukan ${had.min} hingga ${had.maks} SP.`)
  if (new Set(p.tema).size !== p.tema.length) salah(['tema'], 'Tema berulang.')
  if (p.jenis !== 'modul_latihan' && p.tema.length !== 1) salah(['tema'], 'Pilih satu tema sahaja.')
  if (p.jenis === 'lembaran_kerja') {
    const ok: readonly string[] = soalanDibenarkan(p.kemahiran, p.tahun)
    if (p.pilihan.latihan.some((l) => !ok.includes(l))) salah(['pilihan', 'latihan'], `Jenis latihan tidak sesuai untuk ${nama}, Tahun ${p.tahun}.`)
  }
  if (p.jenis === 'bahan_mengajar' && !subjenisTersedia(p.kemahiran, p.tahun).includes(p.pilihan.subjenis)) {
    salah(['pilihan', 'subjenis'], `Jenis bahan ini tidak sesuai untuk ${nama}, Tahun ${p.tahun}.`)
  }
  if (p.jenis === 'soalan_pentaksiran') {
    if (!formatTersedia(p.kemahiran, p.tahun).includes(p.pilihan.format)) salah(['pilihan', 'format'], `Format ini tidak tersedia untuk ${nama}.`)
    if (new Set(p.pilihan.tp).size !== p.pilihan.tp.length) salah(['pilihan', 'tp'], 'TP berulang.')
    if (p.pilihan.tp.length > p.pilihan.bilSoalan) salah(['pilihan', 'bilSoalan'], 'Bilangan soalan mesti sekurang-kurangnya sama dengan bilangan TP.')
  }
})
export type Permintaan = z.infer<typeof SkemaPermintaan>
export type PermintaanIkut<J extends Jenis> = Extract<Permintaan, { jenis: J }>

/** Dokumen panjang dijana secara rangka dahulu, kemudian setiap bahagian. */
export const perluRangka = (p: Permintaan) =>
  p.jenis === 'modul_latihan' || (p.jenis === 'soalan_pentaksiran' && p.pilihan.bilSoalan > 12)

/** Modul dan pentaksiran panjang memerlukan lebih banyak panggilan AI. */
export function kosKuota(p: Permintaan): number {
  if (p.jenis === 'modul_latihan') return Math.max(2, p.tema.length)
  return perluRangka(p) ? 2 : 1
}

export function tajukAutomatik(p: Permintaan): string {
  const j = { lembaran_kerja: 'Lembaran Kerja', bahan_mengajar: 'Bahan Mengajar', modul_latihan: 'Modul Latihan', soalan_pentaksiran: 'Soalan Pentaksiran' }[p.jenis]
  let topik: string = KEMAHIRAN[p.kemahiran as NoKemahiran]
  if (p.jenis === 'bahan_mengajar') topik = SUBJENIS[p.pilihan.subjenis].label
  else if (p.jenis === 'modul_latihan') topik = p.tema.length === 1 ? p.tema[0]! : `${p.tema.length} Tema`
  else if (p.jenis === 'lembaran_kerja' && p.pilihan.latihan.length === 1 && p.pilihan.latihan[0] === 'pecah_suku_kata') topik = 'Suku Kata'
  return `${j} · ${topik} · T${p.tahun}`
}
