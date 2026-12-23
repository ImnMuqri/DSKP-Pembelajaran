import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { JENIS, PELAN, hargaSen, type Jenis, type Produk } from '@bahan/kongsi'
import { catatPulang } from '../bayar/pulang.ts'
import { tunaikan } from '../bayar/tunai.ts'
import { beriKantung } from '../lejar.ts'
import { json, laksana, pilih, satu } from '../db/pangkalan.ts'
import { muatDokumen } from '../dokumen.ts'
import { RalatHttp, tiada, type Konteks } from '../http.ts'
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

  const NOTA = z.string().trim().min(1).max(200)

  // E-mel pengguna dipaparkan kepada admin sahaja dan tidak dilog.
  app.get('/v1/admin/pembayaran', async (req) => {
    perluAdmin(req)
    const { halaman } = z.object({ halaman: z.coerce.number().int().min(1).default(1) }).parse(req.query)
    const baris = await pilih(pool, `SELECT b.*, p.emel FROM pembayaran b JOIN pengguna p ON p.id = b.pengguna_id
      ORDER BY b.dicipta_pada DESC, b.id DESC LIMIT 50 OFFSET ?`, [(halaman - 1) * 50])
    const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null)
    return {
      item: baris.map((b) => ({
        id: Number(b.id), penggunaId: Number(b.pengguna_id), emel: b.emel as string, status: b.status as string, jenis: b.jenis as string,
        produk: json<Produk>(b.produk), amaunSen: Number(b.jumlah_sen), kodPromo: (b.kod_promo as string | null) ?? null,
        resit: (b.no_resit as string | null) ?? null, nota: (b.nota as string | null) ?? null,
        dibayarPada: iso(b.dibayar_pada), dipulangkanPada: iso(b.dipulangkan_pada), diciptaPada: iso(b.dicipta_pada),
      })),
      halaman,
    }
  })

  app.post('/v1/admin/kantung', async (req) => {
    const admin = perluAdmin(req)
    const b = z.object({ penggunaId: z.number().int().positive(), jumlah: z.number().int().min(1).max(1000), nota: NOTA }).strict().parse(req.body)
    if (!(await satu(pool, 'SELECT 1 ada FROM pengguna WHERE id=?', [b.penggunaId]))) throw new RalatHttp(404, 'Pengguna tidak dijumpai.')
    const id = await beriKantung(pool, {
      penggunaId: b.penggunaId, unit: 'set', jumlah: b.jumlah, sumber: 'admin', luputPada: null, rujukan: `admin:${admin.id}`, nota: b.nota,
    })
    return { kantungId: id }
  })

  // Rekod pemulangan yang sudah dibuat di papan pemuka CHIP; tiada panggilan ke CHIP.
  app.post<{ Params: { id: string } }>('/v1/admin/pembayaran/:id/pulang', async (req) => {
    perluAdmin(req)
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params)
    const { nota } = z.object({ nota: NOTA }).strict().parse(req.body)
    return catatPulang(pool, id, nota)
  })

  // Panggilan balik tidak tiba: ambil semula belian daripada CHIP dan tunaikan melalui jalan panggilan balik (semakan id,
  // rujukan, amaun dan status; selamat diulang). Tidak pernah memberi apa-apa tanpa belian CHIP yang dibayar.
  app.post<{ Params: { id: string } }>('/v1/admin/pembayaran/:id/semak', async (req) => {
    perluAdmin(req)
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params)
    const b = await satu(pool, 'SELECT chip_id FROM pembayaran WHERE id=?', [id])
    if (!b) throw new RalatHttp(404, 'Bayaran tidak dijumpai.')
    if (!b.chip_id) throw new RalatHttp(409, 'Bayaran ini tiada belian CHIP untuk disemak.')
    await tunaikan(ktx, String(b.chip_id))
    const s = (await satu(pool, 'SELECT status FROM pembayaran WHERE id=?', [id]))!
    return { id, status: s.status as string }
  })

  app.post('/v1/admin/kod-promo', async (req, reply) => {
    perluAdmin(req)
    const b = z.object({
      kod: z.string().trim().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/),
      pelan: z.enum(Object.keys(PELAN) as [keyof typeof PELAN, ...(keyof typeof PELAN)[]]),
      hargaSen: z.number().int().positive(),
      // Spesifikasi: setiap kod ada tarikh tamat dan had guna.
      tamatPada: z.iso.datetime(),
      hadGuna: z.number().int().positive(),
    }).strict().parse(req.body)
    const pelan = PELAN[b.pelan]
    if (!pelan.tersedia) throw new RalatHttp(400, `${pelan.nama} belum tersedia.`)
    // Had atas: harga katalog bulanan pelan itu (versi semasa), supaya salah taip tidak mengecaj guru lebih daripada harga biasa.
    const katalog = hargaSen({ jenis: 'pelan', pelan: b.pelan, cara: 'auto' })
    if (b.hargaSen > katalog) throw new RalatHttp(400, `Harga promo tidak boleh melebihi harga biasa RM${(katalog / 100).toFixed(2)}.`)
    if (new Date(b.tamatPada).getTime() <= Date.now()) throw new RalatHttp(400, 'Tarikh tamat mesti pada masa hadapan.')
    const kod = b.kod.toUpperCase()
    try {
      const h = await laksana(pool, 'INSERT INTO kod_promo (kod, pelan, harga_bulan_pertama_sen, tamat_pada, had_guna) VALUES (?,?,?,?,?)', [
        kod, b.pelan, b.hargaSen, new Date(b.tamatPada), b.hadGuna,
      ])
      return reply.send({ id: h.insertId, kod })
    } catch (e) {
      if ((e as { code?: string })?.code === 'ER_DUP_ENTRY') throw new RalatHttp(409, 'Kod promo ini sudah wujud.')
      throw e
    }
  })

  app.get<{ Params: { id: string } }>('/v1/admin/generations/:id', async (req) => {
    perluAdmin(req)
    const d = await muatDokumen(pool, req.params.id, null)
    if (!d) throw tiada()
    return d
  })
}
