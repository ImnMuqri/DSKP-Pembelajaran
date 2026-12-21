import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { JENIS, type Jenis } from '@bahan/kongsi'
import { pilih, satu } from '../db/pangkalan.ts'
import { muatDokumen } from '../dokumen.ts'
import { tiada, type Konteks } from '../http.ts'
import { importKurikulum } from '../kurikulum.ts'
import { perluAdmin } from './auth.ts'

export function laluanAdmin(app: FastifyInstance, ktx: Konteks) {
  const { pool } = ktx

  app.post('/v1/admin/kurikulum/import', async (req) => {
    perluAdmin(req)
    const b = z.object({ fail: z.unknown(), sahkan: z.boolean() }).parse(req.body)
    return importKurikulum(pool, b.fail, { sahkan: b.sahkan })
  })

  app.get('/v1/admin/usage', async (req) => {
    perluAdmin(req)
    const { hari } = z.object({ hari: z.coerce.number().int().min(1).max(365).default(30) }).parse(req.query)
    // Hari dikira ikut waktu Malaysia, sama seperti kuota.
    const baris = await pilih(pool, `SELECT DATE_FORMAT(dicipta_pada + INTERVAL 8 HOUR, '%Y-%m-%d') tarikh, jenis,
        COUNT(*) jumlah, SUM(status='failed') gagal,
        AVG(CASE WHEN status='done' THEN TIMESTAMPDIFF(MICROSECOND, mula_pada, siap_pada) END) / 1e6 purata
      FROM dokumen WHERE dicipta_pada >= NOW(3) - INTERVAL ? DAY AND kos_kuota > 0
      GROUP BY tarikh, jenis ORDER BY tarikh DESC`, [hari])
    type Hari = { tarikh: string; jumlah: number; gagal: number; ikutJenis: Partial<Record<Jenis, number>>; _w: number; _n: number }
    const ikutHari = new Map<string, Hari>()
    for (const b of baris) {
      const h: Hari = ikutHari.get(b.tarikh) ?? { tarikh: b.tarikh, jumlah: 0, gagal: 0, ikutJenis: {}, _w: 0, _n: 0 }
      h.jumlah += Number(b.jumlah)
      h.gagal += Number(b.gagal)
      h.ikutJenis[b.jenis as Jenis] = Number(b.jumlah)
      const siap = Number(b.jumlah) - Number(b.gagal)
      if (b.purata !== null && siap > 0) (h._w += Number(b.purata) * siap), (h._n += siap)
      ikutHari.set(b.tarikh, h)
    }
    const pengguna = await satu(pool, `SELECT COUNT(*) jumlah, SUM(onboarding_pada IS NOT NULL) onboarding FROM pengguna`)
    return {
      hari: [...ikutHari.values()].map(({ _w, _n, ...h }) => ({ ...h, purataSaat: _n ? Math.round((_w / _n) * 10) / 10 : null })),
      jenis: JENIS,
      pengguna: { jumlah: Number(pengguna?.jumlah ?? 0), onboarding: Number(pengguna?.onboarding ?? 0) },
    }
  })

  app.get('/v1/admin/feedback', async (req) => {
    perluAdmin(req)
    const { halaman } = z.object({ halaman: z.coerce.number().int().min(1).default(1) }).parse(req.query)
    const baris = await pilih(pool, `SELECT m.id, m.dokumen_id, m.blok_id, m.penilaian, m.komen, m.dicipta_pada, d.tajuk, d.jenis, p.emel
      FROM maklum_balas m JOIN dokumen d ON d.id = m.dokumen_id JOIN pengguna p ON p.id = m.pengguna_id
      WHERE m.penilaian = -1 OR m.komen IS NOT NULL
      ORDER BY m.dicipta_pada DESC, m.id DESC LIMIT 50 OFFSET ?`, [(halaman - 1) * 50])
    return {
      item: baris.map((b) => ({
        id: b.id, dokumenId: b.dokumen_id, blokId: b.blok_id, penilaian: b.penilaian, komen: b.komen,
        tajuk: b.tajuk, jenis: b.jenis, emel: b.emel, diciptaPada: new Date(b.dicipta_pada).toISOString(),
      })),
      halaman,
    }
  })

  app.get<{ Params: { id: string } }>('/v1/admin/generations/:id', async (req) => {
    perluAdmin(req)
    const d = await muatDokumen(pool, req.params.id, null)
    if (!d) throw tiada()
    return d
  })
}
