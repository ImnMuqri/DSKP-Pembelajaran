import type { Pool } from 'mysql2/promise'
import { json, laksana, pilih, satu, transaksi } from '../db/pangkalan.ts'

export const MAKS_CUBAAN = 3
/** Lorong emel: 4 cubaan, dengan penangguhan 1, 10 dan 60 minit antara cubaan (gangguan Resend yang singkat tidak menghilangkan e-mel). */
export const PENANGGUHAN_EMEL_MINIT = [1, 10, 60]
export const maksCubaan = (lorong: Lorong) => (lorong === 'emel' ? PENANGGUHAN_EMEL_MINIT.length + 1 : MAKS_CUBAAN)
/** Kerja yang tidak berdenyut selama ini dianggap pekerjanya telah mati. */
export const MINIT_TERGANTUNG = 5

export type Lorong = 'jana' | 'eksport' | 'emel'
export interface Kerja {
  id: number
  /** Null bagi kerja emel. */
  dokumen_id: string | null
  jenis: 'jana' | 'jana_blok' | 'eksport' | 'emel'
  lorong: Lorong
  muatan: Record<string, any>
  cubaan: number
  dicipta_pada: Date
}

/** Kesan sampingan apabila kerja gagal buat kali terakhir (kuota dipulangkan, dokumen ditanda gagal). */
export type KesanGagal = (k: Kerja, ralat: string) => Promise<void>

const keKerja = (b: Record<string, any>): Kerja => ({ ...b, muatan: json(b.muatan) }) as Kerja

/** Tuntut kerja tertua dalam lorong. SKIP LOCKED membolehkan beberapa pekerja berjalan serentak. */
export async function tuntut(pool: Pool, lorong: Lorong): Promise<Kerja | null> {
  return transaksi(pool, async (c) => {
    const b = await satu(c, `SELECT * FROM kerja WHERE lorong=? AND status='queued' AND (tidak_sebelum IS NULL OR tidak_sebelum <= NOW(3)) ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`, [lorong])
    if (!b) return null
    await laksana(c, `UPDATE kerja SET status='running', cubaan=cubaan+1, dikunci_pada=NOW(3) WHERE id=?`, [b.id])
    return keKerja({ ...b, cubaan: b.cubaan + 1 })
  })
}

export async function denyut(pool: Pool, id: number) {
  await laksana(pool, `UPDATE kerja SET dikunci_pada=NOW(3) WHERE id=? AND status='running'`, [id])
}

export async function tandaSelesai(pool: Pool, id: number) {
  await laksana(pool, `UPDATE kerja SET status='done', ralat=NULL WHERE id=? AND status='running'`, [id])
}

/**
 * Cuba semula atau gagalkan. Peralihan ke "failed" ialah kemas kini bersyarat, jadi kesan
 * sampingan berjalan tepat sekali walaupun pekerja dan sapuan pemulihan berlumba.
 */
export async function tandaGagal(pool: Pool, k: Kerja, ralat: string, kesan: KesanGagal, kekal = false): Promise<'cuba_semula' | 'gagal'> {
  const r = ralat.slice(0, 500)
  if (!kekal && k.cubaan < maksCubaan(k.lorong)) {
    const minit = k.lorong === 'emel' ? PENANGGUHAN_EMEL_MINIT[k.cubaan - 1] ?? null : null
    await laksana(
      pool,
      `UPDATE kerja SET status='queued', ralat=?, dikunci_pada=NULL, tidak_sebelum=${minit === null ? 'NULL' : 'NOW(3) + INTERVAL ? MINUTE'} WHERE id=? AND status='running'`,
      minit === null ? [r, k.id] : [r, minit, k.id],
    )
    return 'cuba_semula'
  }
  const h = await laksana(pool, `UPDATE kerja SET status='failed', ralat=? WHERE id=? AND status='running'`, [r, k.id])
  if (h.affectedRows === 1) await kesan(k, r)
  return 'gagal'
}

/** Kerja yang tergantung (pekerja mati) dibariskan semula, atau digagalkan jika cubaan sudah habis. */
export async function pulihTergantung(pool: Pool, kesan: KesanGagal): Promise<number> {
  const lama = await pilih(pool, `SELECT * FROM kerja WHERE status='running' AND dikunci_pada < NOW(3) - INTERVAL ? MINUTE`, [MINIT_TERGANTUNG])
  for (const b of lama) {
    const k = keKerja(b)
    if (k.cubaan >= maksCubaan(k.lorong)) {
      const h = await laksana(pool, `UPDATE kerja SET status='failed', ralat='Pekerja berhenti semasa memproses.' WHERE id=? AND status='running' AND dikunci_pada=?`, [k.id, b.dikunci_pada])
      if (h.affectedRows === 1) await kesan(k, 'Pekerja berhenti semasa memproses.')
    } else {
      await laksana(pool, `UPDATE kerja SET status='queued', dikunci_pada=NULL WHERE id=? AND status='running' AND dikunci_pada=?`, [k.id, b.dikunci_pada])
    }
  }
  return lama.length
}
