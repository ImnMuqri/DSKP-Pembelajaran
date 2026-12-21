import type { Pool } from 'mysql2/promise'
import { laksana, pilih } from './pangkalan.ts'
import { MIGRASI } from './skema.ts'

/** Jalankan migrasi yang belum dijalankan. Selamat dipanggil berulang kali. */
export async function migrasi(pool: Pool): Promise<string[]> {
  await laksana(pool, `CREATE TABLE IF NOT EXISTS migrasi (nama VARCHAR(80) PRIMARY KEY, dijalankan_pada DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3))`)
  const sudah = new Set((await pilih(pool, 'SELECT nama FROM migrasi')).map((b) => b.nama as string))
  const baharu: string[] = []
  for (const m of MIGRASI) {
    if (sudah.has(m.nama)) continue
    // DDL MySQL tidak boleh dibatalkan, jadi setiap migrasi mesti kecil dan dijalankan sekali.
    for (const s of m.sql) await laksana(pool, s)
    await laksana(pool, 'INSERT INTO migrasi (nama) VALUES (?)', [m.nama])
    baharu.push(m.nama)
  }
  return baharu
}
