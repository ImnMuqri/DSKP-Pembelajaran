import type { Pool } from 'mysql2/promise'
import { laksana, satu, transaksi, type Sambungan } from './db/pangkalan.ts'

/** Hari kuota ialah hari kalendar Malaysia (UTC+8). */
export function hariIni(masa = new Date()): string {
  return new Date(masa.getTime() + 8 * 3600_000).toISOString().slice(0, 10)
}

type Lajur = 'kiraan' | 'kiraan_blok'

/**
 * Cipta baris hari ini di luar transaksi. INSERT IGNORE serentak di dalam transaksi boleh
 * menyebabkan kebuntuan (dua kunci kongsi menunggu kunci eksklusif).
 */
export async function sediaBarisKuota(pool: Pool, penggunaId: number, tarikh = hariIni()) {
  await laksana(pool, 'INSERT IGNORE INTO penggunaan (pengguna_id, tarikh) VALUES (?, ?)', [penggunaId, tarikh])
}

/**
 * Panggil sediaBarisKuota dahulu. Ambil `kos` unit kuota secara atom. Kemas kini bersyarat dijalankan di bawah kunci baris,
 * jadi dua permintaan serentak di hujung had tidak boleh kedua-duanya lepas.
 */
export async function ambilKuota(c: Sambungan, penggunaId: number, kos: number, had: number, lajur: Lajur = 'kiraan', tarikh = hariIni()): Promise<boolean> {
  if (kos > had) return false
  const h = await laksana(c, `UPDATE penggunaan SET ${lajur} = ${lajur} + ? WHERE pengguna_id=? AND tarikh=? AND ${lajur} + ? <= ?`, [kos, penggunaId, tarikh, kos, had])
  return h.affectedRows === 1
}

export async function gunaHariIni(db: Sambungan, penggunaId: number, tarikh = hariIni()) {
  const b = await satu(db, 'SELECT kiraan, kiraan_blok FROM penggunaan WHERE pengguna_id=? AND tarikh=?', [penggunaId, tarikh])
  return { guna: Number(b?.kiraan ?? 0), gunaBlok: Number(b?.kiraan_blok ?? 0) }
}

/**
 * Pulangkan kuota dokumen yang gagal. Bendera pada dokumen ditukar dengan kemas kini bersyarat
 * dalam transaksi yang sama, jadi kuota dipulangkan tepat sekali walaupun dipanggil berulang.
 */
export async function pulangKuota(pool: Pool, dokumenId: string): Promise<boolean> {
  return transaksi(pool, async (c) => {
    const h = await laksana(c, 'UPDATE dokumen SET kuota_dipulangkan = TRUE WHERE id=? AND kuota_dipulangkan = FALSE AND kos_kuota > 0', [dokumenId])
    if (h.affectedRows !== 1) return false
    const d = (await satu(c, 'SELECT pengguna_id, kos_kuota, tarikh_kuota FROM dokumen WHERE id=?', [dokumenId]))!
    await laksana(c, 'UPDATE penggunaan SET kiraan = GREATEST(0, kiraan - ?) WHERE pengguna_id=? AND tarikh=?', [d.kos_kuota, d.pengguna_id, d.tarikh_kuota])
    return true
  })
}

/** Jana semula blok yang gagal memulangkan satu unit had blok. */
export async function pulangKuotaBlok(db: Sambungan, penggunaId: number, tarikh: string) {
  await laksana(db, 'UPDATE penggunaan SET kiraan_blok = GREATEST(0, kiraan_blok - 1) WHERE pengguna_id=? AND tarikh=?', [penggunaId, tarikh])
}
