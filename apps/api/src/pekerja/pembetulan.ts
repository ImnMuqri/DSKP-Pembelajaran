import type { Pool } from 'mysql2/promise'
import { pilih } from '../db/pangkalan.ts'

/** Paling banyak pembetulan aktif (terbaharu dahulu) yang dimasukkan ke dalam prompt, supaya prompt tidak membesar tanpa had. */
export const HAD_PEMBETULAN = 60

/** Pembetulan aktif yang admin luluskan daripada laporan guru, lama dahulu supaya susunan prompt stabil. */
export async function muatPembetulan(pool: Pool): Promise<string[]> {
  const baris = await pilih(pool, 'SELECT teks FROM pembetulan WHERE aktif=1 ORDER BY id DESC LIMIT ?', [HAD_PEMBETULAN])
  return baris.map((b) => String(b.teks)).reverse()
}
