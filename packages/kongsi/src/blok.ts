import { z } from 'zod'

const teks = (maks = 600) => z.string().trim().min(1).max(maks)
export const KOD_SP = /^[1-5]\.\d{1,2}\.\d{1,2}$/

const asas = {
  id: z.string().min(1).max(40),
  sp: z.array(z.string().regex(KOD_SP)).min(1).max(6),
  tp: z.number().int().min(1).max(6).nullable().default(null),
  markah: z.number().int().min(1).max(30).nullable().default(null),
  /** Slot imej disimpan kosong sehingga pendekatan imej dipilih. */
  imej: z.null().default(null),
}

/** Tanda ruang kosong dalam ayat. */
export const TANDA_KOSONG = '___'
export const bilKosong = (ayat: string) => ayat.split(TANDA_KOSONG).length - 1

export const HURUF = ['A', 'B', 'C', 'D'] as const

/** Medan khusus setiap blok. Digunakan juga untuk membina skema keluaran AI. */
export const MEDAN_BLOK = {
  petikan: { tajuk: teks(120), teks: teks(3000), genre: z.enum(['cerita', 'surat', 'berita', 'notis']) },
  dialog: { baris: z.array(z.object({ watak: teks(40), ucapan: teks(300) })).min(2).max(20) },
  puisi: { bentuk: z.enum(['pantun_2_kerat', 'pantun_4_kerat', 'syair', 'lagu', 'sajak']), baris: z.array(teks(160)).min(2).max(24), maksud: teks(600) },
  kad_imbasan: { kad: z.array(z.object({ perkataan: teks(40), sukuKata: z.array(teks(12)).min(1).max(8) })).min(1).max(12) },
  nota: { tajuk: teks(120), penerangan: teks(1200), contoh: z.array(teks(240)).max(10) },
  jadual: { kepala: z.array(teks(80)).min(2).max(5), baris: z.array(z.array(teks(160))).min(1).max(15) },
  skrip_guru: { teks: teks(2000) },
  objektif: { soalan: teks(), pilihan: z.array(teks(200)).length(4), jawapan: z.enum(HURUF) },
  isi_kosong: { ayat: teks(), bankPerkataan: z.array(teks(40)).max(10), jawapan: z.array(teks(60)).min(1).max(5) },
  padanan: { kiri: z.array(teks(160)).min(2).max(8), kanan: z.array(teks(160)).min(2).max(8), jawapan: z.array(z.number().int().min(1).max(8)).min(2).max(8) },
  betul_salah: { pernyataan: teks(), jawapan: z.boolean() },
  susun: { unit: z.enum(['suku_kata', 'perkataan', 'ayat']), item: z.array(teks(200)).min(2).max(12), jawapan: z.array(teks(200)).min(2).max(12) },
  pecah_suku_kata: { perkataan: teks(40), jawapan: z.array(teks(12)).min(1).max(8) },
  jawapan_pendek: { soalan: teks(), jawapan: teks(600), kataKunci: z.array(teks(80)).min(1).max(6) },
  bina_ayat: { perkataan: teks(60), jawapan: teks(300) },
  penulisan: { arahan: teks(), panduan: z.array(teks(240)).min(1).max(8), kriteria: z.array(teks(240)).min(1).max(8) },
  tugasan_lisan: { aktiviti: teks(), rangsangan: teks(800), kriteria: z.array(teks(240)).min(1).max(8) },
} as const satisfies Record<string, z.ZodRawShape>

export type JenisBlok = keyof typeof MEDAN_BLOK
export const JENIS_BLOK = Object.keys(MEDAN_BLOK) as JenisBlok[]

export const SkemaBlok = z.discriminatedUnion('jenis', [
  z.object({ jenis: z.literal('petikan'), ...asas, ...MEDAN_BLOK.petikan }),
  z.object({ jenis: z.literal('dialog'), ...asas, ...MEDAN_BLOK.dialog }),
  z.object({ jenis: z.literal('puisi'), ...asas, ...MEDAN_BLOK.puisi }),
  z.object({ jenis: z.literal('kad_imbasan'), ...asas, ...MEDAN_BLOK.kad_imbasan }),
  z.object({ jenis: z.literal('nota'), ...asas, ...MEDAN_BLOK.nota }),
  z.object({ jenis: z.literal('jadual'), ...asas, ...MEDAN_BLOK.jadual }),
  z.object({ jenis: z.literal('skrip_guru'), ...asas, ...MEDAN_BLOK.skrip_guru }),
  z.object({ jenis: z.literal('objektif'), ...asas, ...MEDAN_BLOK.objektif }),
  z.object({ jenis: z.literal('isi_kosong'), ...asas, ...MEDAN_BLOK.isi_kosong }),
  z.object({ jenis: z.literal('padanan'), ...asas, ...MEDAN_BLOK.padanan }),
  z.object({ jenis: z.literal('betul_salah'), ...asas, ...MEDAN_BLOK.betul_salah }),
  z.object({ jenis: z.literal('susun'), ...asas, ...MEDAN_BLOK.susun }),
  z.object({ jenis: z.literal('pecah_suku_kata'), ...asas, ...MEDAN_BLOK.pecah_suku_kata }),
  z.object({ jenis: z.literal('jawapan_pendek'), ...asas, ...MEDAN_BLOK.jawapan_pendek }),
  z.object({ jenis: z.literal('bina_ayat'), ...asas, ...MEDAN_BLOK.bina_ayat }),
  z.object({ jenis: z.literal('penulisan'), ...asas, ...MEDAN_BLOK.penulisan }),
  z.object({ jenis: z.literal('tugasan_lisan'), ...asas, ...MEDAN_BLOK.tugasan_lisan }),
])
export type Blok = z.infer<typeof SkemaBlok>
export type BlokIkut<K extends JenisBlok> = Extract<Blok, { jenis: K }>

const samaIsi = (a: string[], c: string[]) => {
  const s = (x: string[]) => x.map((y) => y.trim().toLowerCase()).sort().join('\u0000')
  return s(a) === s(c)
}
const rapat = (s: string) => s.replace(/[\s-]/g, '').toLowerCase()

/** Peraturan dalaman blok yang tidak dapat dinyatakan oleh bentuk skema semata-mata. */
export function ralatBlok(blok: Blok): string[] {
  const r: string[] = []
  switch (blok.jenis) {
    case 'objektif':
      if (new Set(blok.pilihan.map((p) => p.trim().toLowerCase())).size !== 4) r.push('Pilihan jawapan mesti berbeza.')
      break
    case 'isi_kosong': {
      const n = bilKosong(blok.ayat)
      if (n === 0) r.push(`Ayat mesti mempunyai ruang kosong "${TANDA_KOSONG}".`)
      else if (n !== blok.jawapan.length) r.push('Bilangan jawapan tidak sama dengan bilangan ruang kosong.')
      const bank = blok.bankPerkataan.map((x) => x.toLowerCase())
      if (bank.length && blok.jawapan.some((j) => !bank.includes(j.toLowerCase()))) r.push('Jawapan mesti ada dalam bank perkataan.')
      break
    }
    case 'padanan':
      if (blok.jawapan.length !== blok.kiri.length) r.push('Setiap item kiri mesti ada pasangan.')
      if (new Set(blok.jawapan).size !== blok.jawapan.length) r.push('Setiap pasangan mesti unik.')
      if (blok.jawapan.some((j) => j > blok.kanan.length)) r.push('Pasangan merujuk item yang tiada.')
      break
    case 'susun':
      if (!samaIsi(blok.item, blok.jawapan)) r.push('Item dan jawapan mesti mengandungi unsur yang sama.')
      else if (blok.item.join('\u0000') === blok.jawapan.join('\u0000')) r.push('Item mesti dikocok.')
      break
    case 'pecah_suku_kata':
      if (rapat(blok.jawapan.join('')) !== rapat(blok.perkataan)) r.push('Suku kata tidak membentuk perkataan asal.')
      break
    case 'kad_imbasan':
      for (const k of blok.kad) if (rapat(k.sukuKata.join('')) !== rapat(k.perkataan)) r.push(`Suku kata "${k.perkataan}" tidak sepadan.`)
      break
    case 'jadual':
      if (blok.baris.some((x) => x.length !== blok.kepala.length)) r.push('Bilangan lajur setiap baris mesti sama dengan kepala jadual.')
      break
  }
  return r
}

export const SkemaBahagian = z.object({
  id: z.string().min(1).max(40),
  tajuk: teks(120),
  arahan: z.string().trim().max(400),
  tema: z.string().max(80).nullable().default(null),
  blok: z.array(SkemaBlok).max(40),
})
export type Bahagian = z.infer<typeof SkemaBahagian>

export const SkemaDokumen = z.object({ bahagian: z.array(SkemaBahagian).max(20) }).superRefine((d, ctx) => {
  const ids = new Set<string>()
  for (const x of d.bahagian.flatMap((s) => [s.id, ...s.blok.map((y) => y.id)])) {
    if (ids.has(x)) ctx.addIssue({ code: 'custom', message: `Id berulang: ${x}` })
    ids.add(x)
  }
})
export type Dokumen = z.infer<typeof SkemaDokumen>

export const semuaBlok = (d: Dokumen): Blok[] => d.bahagian.flatMap((s) => s.blok)
