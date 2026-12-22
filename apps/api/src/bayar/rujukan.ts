import type { Pool } from 'mysql2/promise'
import { satu, transaksi } from '../db/pangkalan.ts'
import { beriKantung } from '../lejar.ts'

/** Bonus rujukan maksimum bagi seorang perujuk dalam satu bulan kalendar Malaysia. */
export const HAD_RUJUKAN_SEBULAN = 20

const MYT = 8 * 3600_000

/** Awal bulan Malaysia yang memuatkan `kini`, dan awal bulan berikutnya, sebagai masa UTC. */
export function sempadanBulan(kini: Date): { dari: Date; hingga: Date } {
  const t = new Date(kini.getTime() + MYT)
  const y = t.getUTCFullYear()
  const m = t.getUTCMonth()
  return { dari: new Date(Date.UTC(y, m, 1) - MYT), hingga: new Date(Date.UTC(y, m + 1, 1) - MYT) }
}

/**
 * Selepas dokumen pertama pengguna yang dirujuk siap: +1 set kepada setiap pihak, tidak luput. Kunci `rujukan:<dirujuk>:a`
 * (pihak dirujuk) dan `:b` (perujuk) menjadikannya sekali sahaja. Had 20 sebulan dikira di bawah kunci baris perujuk, jadi
 * dokumen pertama yang serentak tidak boleh melebihinya; pihak dirujuk tetap diberi apabila perujuk sudah dihadkan.
 * Pulangkan true jika bonus diberi kali ini.
 */
export async function beriBonusRujukan(pool: Pool, penggunaId: number, kini: Date = new Date()): Promise<boolean> {
  const p = await satu(pool, 'SELECT dirujuk_oleh FROM pengguna WHERE id=?', [penggunaId])
  if (!p?.dirujuk_oleh || Number(p.dirujuk_oleh) === penggunaId) return false
  const perujuk = Number(p.dirujuk_oleh)
  if (!(await satu(pool, `SELECT 1 ada FROM dokumen WHERE pengguna_id=? AND status='done' LIMIT 1`, [penggunaId]))) return false
  if (await satu(pool, 'SELECT 1 ada FROM kantung WHERE kunci_unik=?', [`rujukan:${penggunaId}:a`])) return false

  return transaksi(pool, async (c) => {
    // Kunci perujuk dahulu: pemberian serentak bagi perujuk yang sama beratur di sini.
    if (!(await satu(c, 'SELECT id FROM pengguna WHERE id=? FOR UPDATE', [perujuk]))) return false
    const a = await beriKantung(c, {
      penggunaId, unit: 'set', jumlah: 1, sumber: 'rujukan', luputPada: null, kunciUnik: `rujukan:${penggunaId}:a`, rujukan: `pengguna:${perujuk}`,
    })
    if (a === null) return false
    const { dari, hingga } = sempadanBulan(kini)
    const n = (await satu(
      c,
      `SELECT COUNT(*) n FROM kantung WHERE pengguna_id=? AND sumber='rujukan' AND kunci_unik LIKE 'rujukan:%:b' AND dicipta_pada >= ? AND dicipta_pada < ?`,
      [perujuk, dari, hingga],
    ))!.n
    if (Number(n) < HAD_RUJUKAN_SEBULAN) {
      await beriKantung(c, {
        penggunaId: perujuk, unit: 'set', jumlah: 1, sumber: 'rujukan', luputPada: null, kunciUnik: `rujukan:${penggunaId}:b`, rujukan: `pengguna:${penggunaId}`,
      })
    }
    return true
  })
}
