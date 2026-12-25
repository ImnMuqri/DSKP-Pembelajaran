import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  JENIS, KEMAHIRAN, SkemaDokumen, SkemaPermintaan, kosKuota, semuaBlok, tajukAutomatik,
  type DokumenPenuh, type SenaraiDokumen,
} from '@bahan/kongsi'
import { cubaSemulaBuntu, json, laksana, pilih, satu, transaksi } from '../db/pangkalan.ts'
import { langgananSemasa, statusAkaun } from '../bayar/akaun.ts'
import { hashEksport, idBaharu, keRingkasan, muatDokumen, namaFail } from '../dokumen.ts'
import { RalatHttp, blokHabis, kuotaHabis, setHabis, tiada, type Konteks } from '../http.ts'
import { ambil } from '../lejar.ts'
import { ambilKuota, hariIni, sediaBarisKuota } from '../kuota.ts'
import { perluSesi } from './auth.ts'

const SAAT_PAUTAN = 300
class TiadaSet extends Error {}
const SkemaEksport = z.object({ format: z.enum(['pdf', 'docx']), salinan: z.enum(['murid', 'guru']) })

export function laluanDokumen(app: FastifyInstance, ktx: Konteks) {
  const { pool, konfig } = ktx

  async function milik(id: string, penggunaId: number): Promise<DokumenPenuh> {
    const d = await muatDokumen(pool, id, penggunaId)
    if (!d) throw tiada()
    return d
  }
  const siap = (d: DokumenPenuh) => {
    if (d.status !== 'done' || !d.kandungan) throw new RalatHttp(409, 'Dokumen ini belum siap.')
    return d.kandungan
  }

  app.post('/v1/generations', async (req, reply) => {
    const p = perluSesi(req)
    const minta = SkemaPermintaan.parse(req.body)
    // Setiap SP mesti wujud dalam Tahun dan kemahiran yang dipilih.
    const sp = await pilih(pool, `SELECT sp.id, sp.kod FROM standard_pembelajaran sp JOIN standard_kandungan sk ON sk.id = sp.sk_id
      WHERE sk.subjek=? AND sk.tahun=? AND sk.kemahiran=? AND sp.kod IN (?)`, [minta.subjek, minta.tahun, minta.kemahiran, minta.sp])
    const ada = new Set(sp.map((s) => s.kod))
    const salah = minta.sp.filter((k) => !ada.has(k))
    if (salah.length) throw new RalatHttp(400, `SP ${salah.join(', ')} bukan SP ${KEMAHIRAN[minta.kemahiran]} Tahun ${minta.tahun}.`)
    const tema = await pilih(pool, 'SELECT nama FROM tema WHERE subjek=? AND tahun=? AND nama IN (?)', [minta.subjek, minta.tahun, minta.tema])
    if (tema.length !== minta.tema.length) throw new RalatHttp(400, 'Tema tidak dijumpai untuk Tahun ini.')

    const kos = kosKuota(minta)
    const tarikh = hariIni()
    await sediaBarisKuota(pool, p.id, tarikh)
    const id = idBaharu()
    try {
      // Had harian dahulu, kemudian set daripada lejar; kedua-duanya dibatalkan bersama jika salah satu gagal.
      await cubaSemulaBuntu(() => transaksi(pool, async (c) => {
        if (!(await ambilKuota(c, p.id, kos, konfig.hadHarian, 'kiraan', tarikh))) throw kuotaHabis()
        await laksana(c, `INSERT INTO dokumen (id, pengguna_id, jenis, tajuk, tahun, tema, permintaan, kos_kuota, tarikh_kuota)
          VALUES (?,?,?,?,?,?,?,?,?)`, [
          id, p.id, minta.jenis, tajukAutomatik(minta), minta.tahun, JSON.stringify(minta.tema), JSON.stringify(minta), kos, tarikh,
        ])
        if (!(await ambil(c, { penggunaId: p.id, unit: 'set', jumlah: kos, dokumenId: id }))) throw new TiadaSet()
        for (const s of sp) await laksana(c, 'INSERT INTO dokumen_sp (dokumen_id, sp_id) VALUES (?,?)', [id, s.id])
        await laksana(c, `INSERT INTO kerja (dokumen_id, jenis, lorong, muatan) VALUES (?, 'jana', 'jana', JSON_OBJECT())`, [id])
      }))
    } catch (e) {
      if (!(e instanceof TiadaSet)) throw e
      const l = await langgananSemasa(pool, p.id)
      const seterusnya = l?.elaun_seterusnya && new Date(l.elaun_seterusnya).getTime() > Date.now() ? new Date(l.elaun_seterusnya).toISOString() : null
      throw setHabis(seterusnya)
    }
    return reply.code(201).send({ id })
  })

  app.get('/v1/generations', async (req): Promise<SenaraiDokumen> => {
    const p = perluSesi(req)
    const q = z.object({
      halaman: z.coerce.number().int().min(1).default(1),
      saiz: z.coerce.number().int().min(1).max(50).default(24),
      jenis: z.enum(JENIS).optional(),
      tahun: z.coerce.number().int().min(1).max(6).optional(),
      tema: z.string().max(80).optional(),
      cari: z.string().trim().max(100).optional(),
    }).parse(req.query)
    const syarat = ['pengguna_id=?']
    const nilai: unknown[] = [p.id]
    if (q.jenis) syarat.push('jenis=?'), nilai.push(q.jenis)
    if (q.tahun) syarat.push('tahun=?'), nilai.push(q.tahun)
    if (q.tema) syarat.push('JSON_CONTAINS(tema, JSON_QUOTE(?))'), nilai.push(q.tema)
    if (q.cari) syarat.push('tajuk LIKE ?'), nilai.push(`%${q.cari.replace(/[\\%_]/g, (x) => `\\${x}`)}%`)
    const di = syarat.join(' AND ')
    const jumlah = Number((await satu(pool, `SELECT COUNT(*) n FROM dokumen WHERE ${di}`, nilai))!.n)
    const baris = await pilih(pool, `SELECT id, jenis, tajuk, tahun, tema, status, dicipta_pada, dikemas_pada FROM dokumen WHERE ${di}
      ORDER BY dikemas_pada DESC, id LIMIT ? OFFSET ?`, [...nilai, q.saiz, (q.halaman - 1) * q.saiz])
    return { item: baris.map(keRingkasan), jumlah, halaman: q.halaman, saizHalaman: q.saiz }
  })

  app.get<{ Params: { id: string } }>('/v1/generations/:id', async (req) => milik(req.params.id, perluSesi(req).id))

  const SkemaSunting = z.object({
    tajuk: z.string().trim().min(1).max(160).optional(),
    versi: z.number().int().min(0).optional(),
    kandungan: z.unknown().optional(),
  }).strict().refine((b) => b.tajuk !== undefined || b.kandungan !== undefined, 'Tiada perubahan.')

  app.patch<{ Params: { id: string } }>('/v1/generations/:id', async (req) => {
    const p = perluSesi(req)
    const b = SkemaSunting.parse(req.body)
    const d = await milik(req.params.id, p.id)
    if (b.kandungan === undefined) {
      await laksana(pool, 'UPDATE dokumen SET tajuk=? WHERE id=? AND pengguna_id=?', [b.tajuk, d.id, p.id])
      return { versi: d.versi }
    }
    if (b.versi === undefined) throw new RalatHttp(400, 'Versi diperlukan untuk menyimpan kandungan.')
    const kandungan = SkemaDokumen.parse(b.kandungan)
    siap(d)
    // Kunci optimis: suntingan daripada versi lama (tab lain, atau sebelum blok dijana semula) ditolak.
    const h = await laksana(pool, `UPDATE dokumen SET kandungan=?, versi=versi+1, tajuk=COALESCE(?, tajuk)
      WHERE id=? AND pengguna_id=? AND versi=? AND status='done'`, [JSON.stringify(kandungan), b.tajuk ?? null, d.id, p.id, b.versi])
    if (h.affectedRows !== 1) {
      const semasa = (await satu(pool, 'SELECT versi FROM dokumen WHERE id=?', [d.id]))!.versi
      throw new RalatHttp(409, 'Dokumen telah berubah di tempat lain. Muat semula untuk melihat versi terkini.', { versi: semasa })
    }
    return { versi: b.versi + 1 }
  })

  app.post<{ Params: { id: string } }>('/v1/generations/:id/duplicate', async (req, reply) => {
    const p = perluSesi(req)
    const d = await milik(req.params.id, p.id)
    siap(d)
    const id = idBaharu()
    await transaksi(pool, async (c) => {
      await laksana(c, `INSERT INTO dokumen (id, pengguna_id, jenis, tajuk, tahun, tema, permintaan, kandungan, kandungan_asal, versi, status,
          semakan, model, versi_prompt, kos_kuota, kuota_dipulangkan, mula_pada, siap_pada)
        SELECT ?, pengguna_id, jenis, LEFT(CONCAT('Salinan ', tajuk), 160), tahun, tema, permintaan, kandungan, kandungan_asal, 1, 'done',
          semakan, model, versi_prompt, 0, FALSE, mula_pada, siap_pada
        FROM dokumen WHERE id=? AND pengguna_id=?`, [id, d.id, p.id])
      await laksana(c, 'INSERT INTO dokumen_sp (dokumen_id, sp_id) SELECT ?, sp_id FROM dokumen_sp WHERE dokumen_id=?', [id, d.id])
    })
    return reply.code(201).send({ id })
  })

  app.delete<{ Params: { id: string } }>('/v1/generations/:id', async (req, reply) => {
    const p = perluSesi(req)
    const d = await milik(req.params.id, p.id)
    await laksana(pool, 'DELETE FROM dokumen WHERE id=? AND pengguna_id=?', [d.id, p.id])
    await ktx.storan.padamAwalan(d.id).catch((e) => req.log.error(e, 'gagal memadam fail dokumen'))
    return reply.code(204).send()
  })

  app.post<{ Params: { id: string; blokId: string } }>('/v1/generations/:id/blocks/:blokId/regenerate', async (req, reply) => {
    const p = perluSesi(req)
    const { nota } = z.object({ nota: z.string().trim().max(500).optional() }).strict().parse(req.body ?? {})
    const d = await milik(req.params.id, p.id)
    const kandungan = siap(d)
    if (!semuaBlok(kandungan).some((b) => b.id === req.params.blokId)) throw new RalatHttp(404, 'Blok tidak dijumpai.')
    await sediaBarisKuota(pool, p.id)
    // Akaun berbayar: had blok harian. Akaun percuma: kantung blok dalam lejar.
    const { berbayar } = await statusAkaun(pool, p.id)
    await cubaSemulaBuntu(() => transaksi(pool, async (c) => {
      // Kunci baris dokumen supaya dua permintaan untuk blok yang sama tidak kedua-duanya beratur.
      await satu(c, 'SELECT id FROM dokumen WHERE id=? FOR UPDATE', [d.id])
      const sedang = await pilih(c, `SELECT muatan FROM kerja WHERE dokumen_id=? AND jenis='jana_blok' AND status IN ('queued','running')`, [d.id])
      if (sedang.some((k) => json<{ blokId: string }>(k.muatan).blokId === req.params.blokId)) throw new RalatHttp(409, 'Blok ini sedang dijana semula.')
      if (berbayar && !(await ambilKuota(c, p.id, 1, konfig.hadBlok, 'kiraan_blok'))) throw new RalatHttp(429, 'Had jana semula hari ini dicapai. Cuba lagi esok.')
      const muatan = { blokId: req.params.blokId, ...(nota ? { nota } : {}), ...(berbayar ? {} : { dariLejar: true }) }
      const h = await laksana(c, `INSERT INTO kerja (dokumen_id, jenis, lorong, muatan) VALUES (?, 'jana_blok', 'jana', ?)`, [d.id, JSON.stringify(muatan)])
      if (!berbayar && !(await ambil(c, { penggunaId: p.id, unit: 'blok', jumlah: 1, kerjaId: h.insertId }))) throw blokHabis()
    }))
    return reply.code(202).send({ menunggu: true })
  })

  async function statusEksport(d: DokumenPenuh, format: 'pdf' | 'docx', salinan: 'murid' | 'guru') {
    const hash = hashEksport(d, format, salinan)
    const fail = await satu(pool, 'SELECT kunci FROM fail_eksport WHERE dokumen_id=? AND format=? AND salinan=? AND hash=?', [d.id, format, salinan, hash])
    if (fail) return { hash, hasil: { url: await ktx.storan.pautan(fail.kunci, namaFail(d.tajuk, format, salinan), SAAT_PAUTAN) } }
    const k = await satu(pool, `SELECT status, ralat FROM kerja WHERE dokumen_id=? AND jenis='eksport' AND kunci_unik=? ORDER BY id DESC LIMIT 1`, [d.id, hash])
    if (!k) return { hash, hasil: { tiada: true } }
    if (k.status === 'failed') return { hash, hasil: { gagal: true, ralat: 'Fail tidak dapat disediakan. Sila cuba lagi.' } }
    return { hash, hasil: { menunggu: true } }
  }

  app.get<{ Params: { id: string } }>('/v1/generations/:id/export', async (req) => {
    const p = perluSesi(req)
    const { format, salinan } = SkemaEksport.parse(req.query)
    const d = await milik(req.params.id, p.id)
    siap(d)
    return (await statusEksport(d, format, salinan)).hasil
  })

  app.post<{ Params: { id: string } }>('/v1/generations/:id/export', async (req, reply) => {
    const p = perluSesi(req)
    const { format, salinan } = SkemaEksport.parse(req.body)
    const d = await milik(req.params.id, p.id)
    siap(d)
    const { hash, hasil } = await statusEksport(d, format, salinan)
    if ('url' in hasil) return hasil
    await transaksi(pool, async (c) => {
      await satu(c, 'SELECT id FROM dokumen WHERE id=? FOR UPDATE', [d.id])
      const ada = await satu(c, `SELECT id FROM kerja WHERE dokumen_id=? AND jenis='eksport' AND kunci_unik=? AND status IN ('queued','running')`, [d.id, hash])
      if (!ada) {
        await laksana(c, `INSERT INTO kerja (dokumen_id, jenis, lorong, muatan, kunci_unik) VALUES (?, 'eksport', 'eksport', ?, ?)`, [
          d.id, JSON.stringify({ format, salinan, hash }), hash,
        ])
      }
    })
    return reply.code(202).send({ menunggu: true })
  })

  // Penilaian terakhir guru untuk keseluruhan bahan, supaya butang kekal terpilih selepas muat semula.
  app.get<{ Params: { id: string } }>('/v1/generations/:id/feedback', async (req) => {
    const p = perluSesi(req)
    const d = await milik(req.params.id, p.id)
    const r = await satu(pool, 'SELECT penilaian FROM maklum_balas WHERE dokumen_id=? AND pengguna_id=? AND blok_id IS NULL AND penilaian IS NOT NULL ORDER BY id DESC LIMIT 1', [d.id, p.id])
    return { penilaian: r ? Number(r.penilaian) : null }
  })

  app.post<{ Params: { id: string } }>('/v1/generations/:id/feedback', async (req, reply) => {
    const p = perluSesi(req)
    const b = z.object({
      penilaian: z.union([z.literal(1), z.literal(-1)]).optional(),
      blokId: z.string().min(1).max(40).optional(),
      komen: z.string().trim().min(1).max(1000).optional(),
    }).strict().refine((x) => x.penilaian !== undefined || x.komen !== undefined, 'Beri penilaian atau komen.').parse(req.body ?? {})
    const d = await milik(req.params.id, p.id)
    await laksana(pool, 'INSERT INTO maklum_balas (dokumen_id, pengguna_id, blok_id, penilaian, komen) VALUES (?,?,?,?,?)', [
      d.id, p.id, b.blokId ?? null, b.penilaian ?? null, b.komen ?? null,
    ])
    return reply.code(201).send({ ok: true })
  })
}
