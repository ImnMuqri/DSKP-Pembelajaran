import type { Pool } from 'mysql2/promise'
import { z } from 'zod'
import { KOD_SP, type NoKemahiran, type PerbezaanKurikulum, type PokokKurikulum } from '@bahan/kongsi'
import { json, laksana, pilih, satu, transaksi, type Sambungan } from './db/pangkalan.ts'

const teks = z.string().trim().min(1)
export const SkemaFailKurikulum = z.object({
  versi: z.string().regex(/^[A-Z0-9]{3,20}$/),
  subjek: z.string().regex(/^[A-Z_]{2,20}$/),
  tahun: z.number().int().min(1).max(6),
  sk: z.array(z.object({
    kod: z.string().regex(/^[1-5]\.\d{1,2}$/),
    tajuk: teks.max(300),
    kemahiran: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    sp: z.array(z.object({ kod: z.string().regex(KOD_SP), pernyataan: teks, butiran: z.array(teks).default([]), kak: z.boolean().default(false) })).min(1),
  })).min(1),
  /** Deskriptor TP ikut kemahiran (kunci "1" hingga "5"), enam tahap setiap satu. */
  prestasi: z.record(z.string().regex(/^[1-5]$/), z.array(teks).length(6)),
  tema: z.array(z.object({ susunan: z.number().int(), nama: teks.max(80), situasi: z.array(teks).default([]), sp: z.array(z.string().regex(KOD_SP)) })),
}).superRefine((f, ctx) => {
  const kodSp = new Set<string>()
  for (const sk of f.sk) {
    if (!sk.kod.startsWith(`${sk.kemahiran}.`)) ctx.addIssue({ code: 'custom', message: `SK ${sk.kod} bukan kemahiran ${sk.kemahiran}` })
    for (const sp of sk.sp) {
      if (!sp.kod.startsWith(`${sk.kod}.`)) ctx.addIssue({ code: 'custom', message: `SP ${sp.kod} bukan di bawah SK ${sk.kod}` })
      if (kodSp.has(sp.kod)) ctx.addIssue({ code: 'custom', message: `SP berulang ${sp.kod}` })
      kodSp.add(sp.kod)
    }
    if (!sumberTp(f.prestasi, sk.kemahiran)) ctx.addIssue({ code: 'custom', message: `Tiada deskriptor TP untuk kemahiran ${sk.kemahiran}` })
  }
  for (const t of f.tema) for (const k of t.sp) if (!kodSp.has(k)) ctx.addIssue({ code: 'custom', message: `Tema ${t.nama} merujuk SP tiada ${k}` })
})
export type FailKurikulum = z.infer<typeof SkemaFailKurikulum>

/**
 * DSKP tidak mempunyai jadual TP untuk Seni Bahasa dan Tatabahasa; kedua-duanya ditaksir melalui
 * kemahiran lain. Seni Bahasa memakai deskriptor Membaca dan Tatabahasa memakai deskriptor Menulis.
 */
const GANTI_TP: Partial<Record<NoKemahiran, string>> = { 4: '2', 5: '3' }
function sumberTp(prestasi: Record<string, string[]>, k: NoKemahiran): string[] | undefined {
  return prestasi[String(k)] ?? prestasi[GANTI_TP[k] ?? '']
}

const cache = new Map<string, PokokKurikulum | null>()

export async function importKurikulum(pool: Pool, mentah: unknown, { sahkan }: { sahkan: boolean }): Promise<PerbezaanKurikulum> {
  const f = SkemaFailKurikulum.parse(mentah)
  const sedia = await pilih(pool, `SELECT sp.kod, sp.pernyataan, sp.butiran, sp.kak FROM standard_pembelajaran sp
    JOIN standard_kandungan sk ON sk.id = sp.sk_id WHERE sk.versi=? AND sk.subjek=? AND sk.tahun=?`, [f.versi, f.subjek, f.tahun])
  const lama = new Map(sedia.map((b) => [b.kod as string, b]))
  const beza: PerbezaanKurikulum = { tahun: f.tahun, versi: f.versi, subjek: f.subjek, tambah: [], ubah: [], tiadaDalamFail: [], sama: 0 }
  const dalamFail = new Set<string>()
  for (const sk of f.sk) for (const sp of sk.sp) {
    dalamFail.add(sp.kod)
    const l = lama.get(sp.kod)
    if (!l) beza.tambah.push(sp.kod)
    else if (l.pernyataan !== sp.pernyataan || JSON.stringify(json(l.butiran)) !== JSON.stringify(sp.butiran) || Boolean(l.kak) !== sp.kak) {
      beza.ubah.push({ kod: sp.kod, lama: l.pernyataan, baharu: sp.pernyataan })
    } else beza.sama++
  }
  beza.tiadaDalamFail = [...lama.keys()].filter((k) => !dalamFail.has(k))
  if (!sahkan) return beza

  await transaksi(pool, async (c) => {
    const idSp = new Map<string, number>()
    for (const sk of f.sk) {
      await laksana(c, `INSERT INTO standard_kandungan (versi, subjek, tahun, kemahiran, kod, tajuk) VALUES (?,?,?,?,?,?)
        ON DUPLICATE KEY UPDATE kemahiran=VALUES(kemahiran), tajuk=VALUES(tajuk)`, [f.versi, f.subjek, f.tahun, sk.kemahiran, sk.kod, sk.tajuk])
      const skId = (await satu(c, 'SELECT id FROM standard_kandungan WHERE versi=? AND subjek=? AND tahun=? AND kod=?', [f.versi, f.subjek, f.tahun, sk.kod]))!.id as number
      for (const sp of sk.sp) {
        await laksana(c, `INSERT INTO standard_pembelajaran (sk_id, kod, pernyataan, butiran, kak) VALUES (?,?,?,?,?)
          ON DUPLICATE KEY UPDATE pernyataan=VALUES(pernyataan), butiran=VALUES(butiran), kak=VALUES(kak)`, [skId, sp.kod, sp.pernyataan, JSON.stringify(sp.butiran), sp.kak])
        idSp.set(sp.kod, (await satu(c, 'SELECT id FROM standard_pembelajaran WHERE sk_id=? AND kod=?', [skId, sp.kod]))!.id as number)
      }
      const tp = sumberTp(f.prestasi, sk.kemahiran)!
      for (const [i, p] of tp.entries()) {
        await laksana(c, `INSERT INTO standard_prestasi (sk_id, tahap, pernyataan) VALUES (?,?,?) ON DUPLICATE KEY UPDATE pernyataan=VALUES(pernyataan)`, [skId, i + 1, p])
      }
    }
    for (const t of f.tema) {
      await laksana(c, `INSERT INTO tema (versi, subjek, tahun, susunan, nama, situasi) VALUES (?,?,?,?,?,?)
        ON DUPLICATE KEY UPDATE susunan=VALUES(susunan), situasi=VALUES(situasi)`, [f.versi, f.subjek, f.tahun, t.susunan, t.nama, JSON.stringify(t.situasi)])
      const temaId = (await satu(c, 'SELECT id FROM tema WHERE versi=? AND subjek=? AND tahun=? AND nama=?', [f.versi, f.subjek, f.tahun, t.nama]))!.id
      await laksana(c, 'DELETE FROM tema_sp WHERE tema_id=?', [temaId])
      for (const k of t.sp) await laksana(c, 'INSERT INTO tema_sp (tema_id, sp_id) VALUES (?,?)', [temaId, idSp.get(k)])
    }
  })
  cache.clear()
  return beza
}

/** Pokok penuh satu Tahun. Dicache dalam proses kerana jarang berubah. */
export async function muatPokok(db: Sambungan, subjek: string, tahun: number): Promise<PokokKurikulum | null> {
  const kunci = `${subjek}/${tahun}`
  if (cache.has(kunci)) return cache.get(kunci)!
  const sk = await pilih(db, `SELECT id, versi, kod, tajuk, kemahiran FROM standard_kandungan WHERE subjek=? AND tahun=?
    ORDER BY kemahiran, CAST(SUBSTRING_INDEX(kod,'.',-1) AS UNSIGNED)`, [subjek, tahun])
  if (!sk.length) {
    cache.set(kunci, null)
    return null
  }
  const ids = sk.map((s) => s.id)
  const sp = await pilih(db, `SELECT sk_id, kod, pernyataan, butiran, kak FROM standard_pembelajaran WHERE sk_id IN (?)
    ORDER BY sk_id, CAST(SUBSTRING_INDEX(kod,'.',-1) AS UNSIGNED)`, [ids])
  const tp = await pilih(db, 'SELECT sk_id, tahap, pernyataan FROM standard_prestasi WHERE sk_id IN (?) ORDER BY sk_id, tahap', [ids])
  const tema = await pilih(db, `SELECT t.id, t.nama, t.susunan, t.situasi, sp.kod FROM tema t
    LEFT JOIN tema_sp ts ON ts.tema_id = t.id LEFT JOIN standard_pembelajaran sp ON sp.id = ts.sp_id
    WHERE t.subjek=? AND t.tahun=? ORDER BY t.susunan, sp.kod`, [subjek, tahun])
  const temaIkut = new Map<number, PokokKurikulum['tema'][number]>()
  for (const t of tema) {
    if (!temaIkut.has(t.id)) temaIkut.set(t.id, { nama: t.nama, susunan: t.susunan, situasi: json(t.situasi), sp: [] })
    if (t.kod) temaIkut.get(t.id)!.sp.push(t.kod)
  }
  const pokok: PokokKurikulum = {
    versi: sk[0]!.versi,
    subjek,
    tahun,
    sk: sk.map((s) => ({
      kod: s.kod, tajuk: s.tajuk, kemahiran: s.kemahiran,
      sp: sp.filter((p) => p.sk_id === s.id).map((p) => ({ kod: p.kod, pernyataan: p.pernyataan, butiran: json(p.butiran), kak: Boolean(p.kak) })),
      tp: tp.filter((p) => p.sk_id === s.id).map((p) => ({ tahap: p.tahap, pernyataan: p.pernyataan })),
    })),
    tema: [...temaIkut.values()],
  }
  cache.set(kunci, pokok)
  return pokok
}
