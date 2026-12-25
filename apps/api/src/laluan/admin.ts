import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { JENIS, PELAN, hargaSen, type Jenis, type Produk } from '@bahan/kongsi'
import { SYARAT_SEMASA, langgananSemasa } from '../bayar/akaun.ts'
import { catatPulang } from '../bayar/pulang.ts'
import { tunaikan } from '../bayar/tunai.ts'
import { bakiSet, beriKantung } from '../lejar.ts'
import { json, laksana, pilih, satu } from '../db/pangkalan.ts'
import { muatDokumen } from '../dokumen.ts'
import { HAD_PEMBETULAN } from '../pekerja/pembetulan.ts'
import { ralatRingkas } from '../pekerja/ralat-ringkas.ts'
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

  // Kos AI daripada token sebenar. Kos seset = semua kos jana (termasuk percubaan gagal) dibahagi set yang siap.
  app.get('/v1/admin/kos', async (req) => {
    perluAdmin(req)
    const { hari } = z.object({ hari: z.coerce.number().int().min(1).max(365).default(30) }).parse(req.query)
    const sen = (mikroUsd: unknown) => (Number(mikroUsd ?? 0) * ktx.konfig.kadarMyr) / 1e4
    const bahagi = (a: number, b: number) => (b ? a / b : null)
    const sejak = 'g.dicipta_pada >= NOW(3) - INTERVAL ? DAY'
    // Satu baris setiap dokumen dahulu, supaya set tidak dikira sekali bagi setiap panggilan. Bahan yang dipadam sudah siap.
    const jenis = await pilih(pool, `SELECT x.jenis_dokumen jenis, SUM(x.kos) kos, SUM(x.siap) siap, SUM(x.gagal) gagal, SUM(IF(x.siap, x.bil_set, 0)) bil_set
      FROM (SELECT g.dokumen_id, g.jenis_dokumen, MAX(g.bil_set) bil_set, SUM(g.kos_mikro_usd) kos,
          COALESCE(MAX(d.status) = 'done', 1) siap, COALESCE(MAX(d.status) = 'failed', 0) gagal
        FROM guna_ai g LEFT JOIN dokumen d ON d.id = g.dokumen_id
        WHERE g.jenis_kerja = 'jana' AND ${sejak} GROUP BY g.dokumen_id, g.jenis_dokumen) x
      GROUP BY x.jenis_dokumen`, [hari])
    const langkah = await pilih(pool, `SELECT g.langkah, g.model, COUNT(*) panggilan, SUM(g.input) input, SUM(g.cache_tulis + g.cache_baca) cache,
        SUM(g.output) output, SUM(g.pemikiran) pemikiran, SUM(g.kos_mikro_usd) kos, SUM(g.kos_mikro_usd IS NULL) tanpa_harga
      FROM guna_ai g WHERE ${sejak} GROUP BY g.langkah, g.model ORDER BY kos DESC`, [hari])
    const semula = await satu(pool, `SELECT COUNT(DISTINCT g.kerja_id) bil, SUM(g.kos_mikro_usd) kos FROM guna_ai g WHERE g.jenis_kerja = 'jana_blok' AND ${sejak}`, [hari])
    const dokumen = await pilih(pool, `SELECT g.dokumen_id id, g.jenis_dokumen jenis, MAX(d.tajuk) tajuk, MAX(g.bil_set) bil_set, COUNT(*) panggilan,
        SUM(g.kos_mikro_usd) kos, MAX(g.dicipta_pada) pada
      FROM guna_ai g LEFT JOIN dokumen d ON d.id = g.dokumen_id WHERE g.jenis_kerja = 'jana' AND ${sejak}
      GROUP BY g.dokumen_id, g.jenis_dokumen ORDER BY pada DESC LIMIT 20`, [hari])
    const jumlah = (b: typeof jenis, k: string) => b.reduce((n, x) => n + Number(x[k] ?? 0), 0)
    return {
      kadarMyr: ktx.konfig.kadarMyr,
      jumlahSen: sen(jumlah(langkah, 'kos')),
      tanpaHarga: jumlah(langkah, 'tanpa_harga'),
      seSetSen: bahagi(sen(jumlah(jenis, 'kos')), jumlah(jenis, 'bil_set')),
      jenis: jenis.map((j) => ({
        jenis: j.jenis as Jenis, siap: Number(j.siap), gagal: Number(j.gagal), set: Number(j.bil_set), kosSen: sen(j.kos), seSetSen: bahagi(sen(j.kos), Number(j.bil_set)),
      })),
      janaSemula: { bil: Number(semula?.bil ?? 0), kosSen: sen(semula?.kos), purataSen: bahagi(sen(semula?.kos), Number(semula?.bil ?? 0)) },
      langkah: langkah.map((l) => ({
        langkah: l.langkah as string, model: l.model as string, panggilan: Number(l.panggilan), input: Number(l.input), cache: Number(l.cache),
        output: Number(l.output), pemikiran: Number(l.pemikiran), kosSen: sen(l.kos),
      })),
      dokumen: dokumen.map((d) => ({
        id: d.id as string, tajuk: (d.tajuk as string | null) ?? null, jenis: d.jenis as Jenis, set: Number(d.bil_set), panggilan: Number(d.panggilan),
        kosSen: sen(d.kos), pada: new Date(d.pada).toISOString(),
      })),
    }
  })

  app.get('/v1/admin/feedback', async (req) => {
    perluAdmin(req)
    const { halaman, status } = z.object({
      halaman: z.coerce.number().int().min(1).default(1), status: z.enum(['baru', 'selesai']).default('baru'),
    }).parse(req.query)
    const baris = await pilih(pool, `SELECT m.id, m.dokumen_id, m.blok_id, m.penilaian, m.komen, m.dicipta_pada, m.selesai_pada, d.tajuk, d.jenis, p.emel,
        (SELECT b.teks FROM pembetulan b WHERE b.maklum_balas_id = m.id ORDER BY b.id DESC LIMIT 1) pembetulan
      FROM maklum_balas m JOIN dokumen d ON d.id = m.dokumen_id JOIN pengguna p ON p.id = m.pengguna_id
      WHERE (m.penilaian = -1 OR m.komen IS NOT NULL) AND m.selesai_pada IS ${status === 'baru' ? '' : 'NOT '}NULL
      ORDER BY m.dicipta_pada DESC, m.id DESC LIMIT 50 OFFSET ?`, [(halaman - 1) * 50])
    return {
      item: baris.map((b) => ({
        id: b.id, dokumenId: b.dokumen_id, blokId: b.blok_id, penilaian: b.penilaian, komen: b.komen,
        tajuk: b.tajuk, jenis: b.jenis, emel: b.emel, diciptaPada: new Date(b.dicipta_pada).toISOString(),
        selesaiPada: b.selesai_pada ? new Date(b.selesai_pada).toISOString() : null, pembetulan: b.pembetulan ?? null,
      })),
      halaman,
    }
  })

  // Tandakan laporan selesai. Dengan `pembetulan`, teks itu (disunting admin) dimasukkan ke dalam setiap prompt jana selepas ini.
  app.post<{ Params: { id: string } }>('/v1/admin/feedback/:id/selesai', async (req) => {
    const admin = perluAdmin(req)
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params)
    const { pembetulan } = z.object({ pembetulan: z.string().trim().min(3).max(300).optional() }).strict().parse(req.body ?? {})
    const r = await laksana(pool, 'UPDATE maklum_balas SET selesai_pada=NOW(3) WHERE id=? AND selesai_pada IS NULL', [id])
    if (!r.affectedRows) {
      if (!(await satu(pool, 'SELECT 1 ada FROM maklum_balas WHERE id=?', [id]))) throw new RalatHttp(404, 'Laporan tidak dijumpai.')
      throw new RalatHttp(409, 'Laporan ini sudah selesai.')
    }
    if (pembetulan) await laksana(pool, 'INSERT INTO pembetulan (teks, maklum_balas_id, dicipta_oleh) VALUES (?,?,?)', [pembetulan, id, admin.id])
    return { ok: true }
  })

  app.get('/v1/admin/pembetulan', async (req) => {
    perluAdmin(req)
    const baris = await pilih(pool, `SELECT b.id, b.teks, b.aktif, b.dicipta_pada, b.maklum_balas_id, p.emel oleh
      FROM pembetulan b LEFT JOIN pengguna p ON p.id = b.dicipta_oleh ORDER BY b.aktif DESC, b.id DESC LIMIT 200`)
    return {
      item: baris.map((b) => ({
        id: b.id, teks: b.teks, aktif: Boolean(b.aktif), maklumBalasId: b.maklum_balas_id, oleh: b.oleh ?? null,
        diciptaPada: new Date(b.dicipta_pada).toISOString(),
      })),
      had: HAD_PEMBETULAN,
    }
  })

  app.post('/v1/admin/pembetulan', async (req) => {
    const admin = perluAdmin(req)
    const { teks } = z.object({ teks: z.string().trim().min(3).max(300) }).strict().parse(req.body)
    const r = await laksana(pool, 'INSERT INTO pembetulan (teks, dicipta_oleh) VALUES (?,?)', [teks, admin.id])
    return { id: r.insertId }
  })

  app.post<{ Params: { id: string } }>('/v1/admin/pembetulan/:id', async (req) => {
    perluAdmin(req)
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params)
    const b = z.object({ aktif: z.boolean().optional(), teks: z.string().trim().min(3).max(300).optional() }).strict()
      .refine((x) => x.aktif !== undefined || x.teks !== undefined, 'Tiada perubahan.').parse(req.body)
    const r = await laksana(pool, 'UPDATE pembetulan SET aktif=COALESCE(?, aktif), teks=COALESCE(?, teks) WHERE id=?', [
      b.aktif === undefined ? null : Number(b.aktif), b.teks ?? null, id,
    ])
    if (!r.affectedRows) throw new RalatHttp(404, 'Pembetulan tidak dijumpai.')
    return { ok: true }
  })

  const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null)

  /** Ringkasan pengguna untuk senarai dan butiran. Baki set dan pelan dikira seperti di akaun guru. */
  const ringkasan = async (syarat: string, nilai: unknown[], ekor = '') => {
    const kini = new Date()
    const baris = await pilih(pool, `SELECT p.id, p.nama, p.emel, p.sekolah, p.tahun, p.peranan, p.onboarding_pada, p.dicipta_pada,
        (SELECT COUNT(*) FROM dokumen d WHERE d.pengguna_id = p.id) dokumen,
        (SELECT MAX(d.dicipta_pada) FROM dokumen d WHERE d.pengguna_id = p.id) dokumen_terakhir,
        (SELECT MAX(s.dicipta_pada) FROM sesi s WHERE s.pengguna_id = p.id) log_masuk_terakhir,
        (SELECT COALESCE(SUM(k.baki), 0) FROM kantung k WHERE k.pengguna_id = p.id AND k.unit = 'set' AND (k.luput_pada IS NULL OR k.luput_pada > ?)) baki_set,
        (SELECT l.pelan FROM langganan l WHERE l.pengguna_id = p.id AND ${SYARAT_SEMASA} ORDER BY l.tamat_pada DESC, l.id DESC LIMIT 1) pelan
      FROM pengguna p ${syarat} ${ekor}`, [kini, kini, ...nilai])
    return baris.map((b) => ({
      id: Number(b.id), nama: b.nama as string, emel: b.emel as string, sekolah: (b.sekolah as string | null) ?? null,
      tahun: json<number[]>(b.tahun), peranan: b.peranan as 'guru' | 'admin', profilLengkap: b.onboarding_pada !== null,
      pelan: (b.pelan as string | null) ?? null, bakiSet: Number(b.baki_set), dokumen: Number(b.dokumen),
      dokumenTerakhir: iso(b.dokumen_terakhir), logMasukTerakhir: iso(b.log_masuk_terakhir), diciptaPada: iso(b.dicipta_pada)!,
    }))
  }

  // Senarai pengguna: carian nama, e-mel atau sekolah.
  app.get('/v1/admin/pengguna', async (req) => {
    perluAdmin(req)
    const { halaman, cari } = z.object({ halaman: z.coerce.number().int().min(1).default(1), cari: z.string().trim().max(100).default('') }).parse(req.query)
    const corak = `%${cari.replace(/[\\%_]/g, (h) => `\\${h}`)}%`
    const tapis = cari ? 'WHERE p.nama LIKE ? OR p.emel LIKE ? OR p.sekolah LIKE ?' : ''
    const nilaiTapis = cari ? [corak, corak, corak] : []
    const item = await ringkasan(tapis, [...nilaiTapis, (halaman - 1) * 50], 'ORDER BY p.dicipta_pada DESC, p.id DESC LIMIT 50 OFFSET ?')
    const jumlah = await satu(pool, `SELECT COUNT(*) n FROM pengguna p ${tapis}`, nilaiTapis)
    return { item, jumlah: Number(jumlah?.n ?? 0), halaman }
  })

  // Butiran satu pengguna: ringkasan, pelan, kantung yang masih ada, bahan terkini dan semua pembayaran.
  app.get<{ Params: { id: string } }>('/v1/admin/pengguna/:id', async (req) => {
    perluAdmin(req)
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params)
    const [p] = await ringkasan('WHERE p.id = ?', [id])
    if (!p) throw new RalatHttp(404, 'Pengguna tidak dijumpai.')
    const kini = new Date()
    const l = await langgananSemasa(pool, id, kini)
    const baki = await bakiSet(pool, id, kini)
    const kantung = await pilih(pool, `SELECT id, unit, sumber, diberi, baki, luput_pada, nota, dicipta_pada FROM kantung
      WHERE pengguna_id=? AND (luput_pada IS NULL OR luput_pada > ?) ORDER BY dicipta_pada DESC, id DESC`, [id, kini])
    const dokumen = await pilih(pool, `SELECT id, tajuk, jenis, tahun, status, dicipta_pada FROM dokumen WHERE pengguna_id=?
      ORDER BY dicipta_pada DESC LIMIT 50`, [id])
    const bayar = await pilih(pool, `SELECT id, produk, jumlah_sen, status, no_resit, kod_promo, dibayar_pada, dicipta_pada FROM pembayaran
      WHERE pengguna_id=? ORDER BY dicipta_pada DESC, id DESC`, [id])
    return {
      pengguna: p,
      langganan: l ? { pelan: l.pelan as string, cara: l.cara as string, status: l.status as string, tamatPada: iso(l.tamat_pada) } : null,
      blokBaki: baki.blok.percumaBaki,
      kantung: kantung.map((k) => ({
        id: Number(k.id), unit: k.unit as 'set' | 'blok', sumber: k.sumber as string, diberi: Number(k.diberi), baki: Number(k.baki),
        luputPada: iso(k.luput_pada), nota: (k.nota as string | null) ?? null, diciptaPada: iso(k.dicipta_pada)!,
      })),
      dokumen: dokumen.map((d) => ({ id: d.id as string, tajuk: d.tajuk as string, jenis: d.jenis as Jenis, tahun: Number(d.tahun), status: d.status as string, diciptaPada: iso(d.dicipta_pada)! })),
      pembayaran: bayar.map((b) => ({
        id: Number(b.id), produk: json<Produk>(b.produk), amaunSen: Number(b.jumlah_sen), status: b.status as string,
        resit: (b.no_resit as string | null) ?? null, kodPromo: (b.kod_promo as string | null) ?? null, dibayarPada: iso(b.dibayar_pada), diciptaPada: iso(b.dicipta_pada)!,
      })),
    }
  })

  // Kerja yang gagal (jana, jana semula blok, eksport) dengan sebab teknikal; guru hanya melihat mesej mesra.
  app.get('/v1/admin/gagal', async (req) => {
    perluAdmin(req)
    const { halaman } = z.object({ halaman: z.coerce.number().int().min(1).default(1) }).parse(req.query)
    const baris = await pilih(pool, `SELECT k.id, k.jenis, k.ralat, k.cubaan, k.dikemas_pada, d.id dokumen_id, d.tajuk, d.jenis jenis_dokumen,
        p.id pengguna_id, p.emel
      FROM kerja k JOIN dokumen d ON d.id = k.dokumen_id JOIN pengguna p ON p.id = d.pengguna_id
      WHERE k.status = 'failed' ORDER BY k.dikemas_pada DESC, k.id DESC LIMIT 50 OFFSET ?`, [(halaman - 1) * 50])
    return {
      item: baris.map((b) => ({
        id: Number(b.id), jenis: b.jenis as 'jana' | 'jana_blok' | 'eksport', ralat: b.ralat ? ralatRingkas(b.ralat as string) : null, cubaan: Number(b.cubaan),
        pada: iso(b.dikemas_pada)!, dokumenId: b.dokumen_id as string, tajuk: b.tajuk as string, jenisDokumen: b.jenis_dokumen as Jenis,
        penggunaId: Number(b.pengguna_id), emel: b.emel as string,
      })),
      halaman,
    }
  })

  // Tukar peranan. Admin tidak boleh menukar peranan sendiri, supaya tidak terkunci keluar daripada halaman admin.
  app.post<{ Params: { id: string } }>('/v1/admin/pengguna/:id/peranan', async (req) => {
    const admin = perluAdmin(req)
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params)
    const { peranan } = z.object({ peranan: z.enum(['guru', 'admin']) }).strict().parse(req.body)
    if (id === admin.id) throw new RalatHttp(400, 'Anda tidak boleh menukar peranan sendiri.')
    const h = await laksana(pool, 'UPDATE pengguna SET peranan=? WHERE id=?', [peranan, id])
    if (!h.affectedRows) throw new RalatHttp(404, 'Pengguna tidak dijumpai.')
    return { id, peranan }
  })

  const NOTA = z.string().trim().min(1).max(200)

  // E-mel pengguna dipaparkan kepada admin sahaja dan tidak dilog.
  app.get('/v1/admin/pembayaran', async (req) => {
    perluAdmin(req)
    const { halaman } = z.object({ halaman: z.coerce.number().int().min(1).default(1) }).parse(req.query)
    const baris = await pilih(pool, `SELECT b.*, p.emel FROM pembayaran b JOIN pengguna p ON p.id = b.pengguna_id
      ORDER BY b.dicipta_pada DESC, b.id DESC LIMIT 50 OFFSET ?`, [(halaman - 1) * 50])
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
    const b = z.object({
      penggunaId: z.number().int().positive().optional(), emel: z.string().trim().toLowerCase().email().max(254).optional(),
      jumlah: z.number().int().min(1).max(1000), nota: NOTA,
    }).strict().refine((x) => (x.penggunaId === undefined) !== (x.emel === undefined), 'Beri sama ada ID atau emel pengguna.').parse(req.body)
    const sasaran = b.emel !== undefined
      ? await satu(pool, 'SELECT id FROM pengguna WHERE LOWER(emel)=?', [b.emel])
      : await satu(pool, 'SELECT id FROM pengguna WHERE id=?', [b.penggunaId])
    if (!sasaran) throw new RalatHttp(404, b.emel !== undefined ? 'Tiada pengguna dengan emel ini.' : 'Pengguna tidak dijumpai.')
    const id = await beriKantung(pool, {
      penggunaId: Number(sasaran.id), unit: 'set', jumlah: b.jumlah, sumber: 'admin', luputPada: null, rujukan: `admin:${admin.id}`, nota: b.nota,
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

  // kiraan_guna naik hanya apabila belian dengan kod itu dibayar (tunai.ts).
  app.get('/v1/admin/kod-promo', async (req) => {
    perluAdmin(req)
    const kini = Date.now()
    const baris = await pilih(pool, `SELECT k.id, k.kod, k.pelan, k.harga_bulan_pertama_sen, k.tamat_pada, k.had_guna, k.kiraan_guna, k.dicipta_pada
      FROM kod_promo k ORDER BY k.dicipta_pada DESC, k.id DESC`)
    return {
      item: baris.map((k) => {
        const tamat = iso(k.tamat_pada)
        const guna = Number(k.kiraan_guna)
        const had = k.had_guna === null ? null : Number(k.had_guna)
        return {
          id: Number(k.id), kod: k.kod as string, pelan: k.pelan as string, hargaSen: Number(k.harga_bulan_pertama_sen),
          tamatPada: tamat, hadGuna: had, kiraanGuna: guna, diciptaPada: iso(k.dicipta_pada)!,
          aktif: (tamat === null || new Date(tamat).getTime() > kini) && (had === null || guna < had),
        }
      }),
    }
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
