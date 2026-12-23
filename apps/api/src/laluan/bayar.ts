import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import { HAD_PENGASAS, PEK, PELAN, ELAUN_BULANAN, SkemaProduk, VERSI_HARGA_PELANCARAN, hargaSen, labelProduk, type Produk } from '@bahan/kongsi'
import { langgananSemasa, ringkasanPelan } from '../bayar/akaun.ts'
import { hargakan, tarikhBM } from '../bayar/harga.ts'
import type { PintuBayar } from '../bayar/pintu.ts'
import { MINIT_CHECKOUT, produkPembaharuan } from '../bayar/kitaran.ts'
import { rujukanBayar, tunaikan } from '../bayar/tunai.ts'
import type { PoolConnection } from 'mysql2/promise'
import { json, laksana, pilih, satu, type Sambungan } from '../db/pangkalan.ts'
import { RalatHttp, tiada, type Konteks } from '../http.ts'
import { perluSesi } from './auth.ts'

/** Checkout yang sama (pengguna, produk, promo) dalam tempoh ini dipulangkan semula, bukan dicipta baharu. */
const MINIT_SEMULA = MINIT_CHECKOUT

const rm = (sen: number) => `RM${(sen / 100).toFixed(2)}`
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
/** Mesej ralat CHIP boleh memuatkan e-mel pelanggan: jangan log e-mel. */
const tanpaEmel = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/[^\s"'<>,:]+@[^\s"'<>,]+/g, '***').slice(0, 300)

type PintuPalsu = PintuBayar & { tanda(id: string, hasil: 'paid' | 'error'): void }
const palsu = (p: PintuBayar): p is PintuPalsu => typeof (p as Partial<PintuPalsu>).tanda === 'function'

const SkemaBeli = z.object({ produk: SkemaProduk, kodPromo: z.string().trim().min(1).max(40).optional() })

export function laluanBayar(app: FastifyInstance, ktx: Konteks) {
  const { pool, konfig } = ktx
  const urlSelesai = (id: number | string) => `${konfig.urlWeb}/bayar/selesai/?id=${id}`

  function ringkas(b: Record<string, any>) {
    return {
      id: Number(b.id), status: b.status as string, produk: json<Produk>(b.produk), amaunSen: Number(b.jumlah_sen),
      resit: (b.no_resit as string | null) ?? null, nota: (b.nota as string | null) ?? null,
      kaedah: (b.kaedah as string | null) ?? null, dibayarPada: b.dibayar_pada ? new Date(b.dibayar_pada).toISOString() : null,
      dicipta: new Date(b.dicipta_pada).toISOString(),
    }
  }

  app.get('/v1/rujukan', async (req) => {
    const p = perluSesi(req)
    const [u, sertai, bonus] = await Promise.all([
      satu(pool, 'SELECT kod_rujukan FROM pengguna WHERE id=?', [p.id]),
      satu(pool, 'SELECT COUNT(*) n FROM pengguna WHERE dirujuk_oleh=?', [p.id]),
      satu(pool, `SELECT COUNT(*) n FROM kantung WHERE pengguna_id=? AND sumber='rujukan' AND kunci_unik LIKE 'rujukan:%:b'`, [p.id]),
    ])
    const kod = (u?.kod_rujukan as string | null) ?? ''
    return { kod, pautan: `${konfig.urlWeb}/?ruj=${kod}`, sertai: Number(sertai?.n ?? 0), bonus: Number(bonus?.n ?? 0) }
  })

  app.get('/v1/pelan', async (req) => {
    const semasa = req.pengguna ? await langgananSemasa(pool, req.pengguna.id) : null
    const versi = semasa?.pengasas && semasa.versi_harga && PELAN.cikgu_plus.harga[semasa.versi_harga] ? (semasa.versi_harga as string) : VERSI_HARGA_PELANCARAN
    const { n } = (await satu(pool, 'SELECT COUNT(*) n FROM pengasas'))!
    const pelan = Object.fromEntries(
      Object.entries(PELAN).map(([id, p]) => {
        const h = p.harga[versi] ?? p.harga[VERSI_HARGA_PELANCARAN]!
        return [id, { nama: p.nama, tersedia: p.tersedia, autoSen: h.autoSen, prabayarSen: h.prabayarSen }]
      }),
    )
    return { versiHarga: versi, pengasasBaki: Math.max(0, HAD_PENGASAS - Number(n)), elaunBulanan: ELAUN_BULANAN, pek: PEK, pelan }
  })

  /** Satu permintaan bayar pada satu masa bagi setiap pengguna. */
  async function denganKunci<T>(penggunaId: number, fn: (c: PoolConnection) => Promise<T>): Promise<T> {
    const c = await pool.getConnection()
    try {
      const [[kunci]] = (await c.query(`SELECT GET_LOCK(?, 10) ok`, [`bayar:${penggunaId}`])) as unknown as [[{ ok: number | null }]]
      if (kunci?.ok !== 1) throw new RalatHttp(503, 'Sila cuba lagi sebentar.')
      try {
        return await fn(c)
      } finally {
        await c.query('SELECT RELEASE_LOCK(?)', [`bayar:${penggunaId}`]).catch(() => {})
      }
    } finally {
      c.release()
    }
  }

  /** Cipta belian CHIP bagi baris `pembayaran` yang baharu dicipta. Jika gagal, baris (tanpa id CHIP) dibuang. */
  async function mulakanBayar(
    c: PoolConnection, log: { error(o: object, m?: string): void }, id: number,
    a: { amaunSen: number; emel: string; produk: Produk; simpanKad: boolean },
  ) {
    try {
      const belian = await ktx.pintu.ciptaBelian({
        rujukan: rujukanBayar(id), amaunSen: a.amaunSen, emel: a.emel, produk: labelProduk(a.produk), simpanKad: a.simpanKad,
        urlBerjaya: urlSelesai(id), urlGagal: urlSelesai(id), urlPanggilan: `${konfig.urlApi}/v1/chip/callback`,
      })
      await laksana(c, 'UPDATE pembayaran SET chip_id=?, respons_chip=? WHERE id=?', [belian.id, JSON.stringify({ urlBayar: belian.urlBayar }), id])
      return { id, urlBayar: belian.urlBayar }
    } catch (e) {
      await laksana(c, 'DELETE FROM pembayaran WHERE id=? AND chip_id IS NULL', [id]).catch(() => {})
      log.error({ mesej: tanpaEmel(e) }, 'Belian CHIP tidak dapat dicipta')
      throw new RalatHttp(502, 'Pembayaran tidak dapat dimulakan sekarang. Sila cuba lagi.')
    }
  }

  /** Checkout yang sama (produk, promo) yang belum dibayar dan masih baharu: dipulangkan semula, bukan dicipta baharu. */
  const checkoutSama = (c: Sambungan, penggunaId: number, produk: Produk, kod: string | undefined) =>
    satu(
      c,
      `SELECT id, respons_chip, jumlah_sen FROM pembayaran WHERE pengguna_id=? AND status='menunggu' AND chip_id IS NOT NULL
        AND produk = CAST(? AS JSON) AND kod_promo <=> ? AND dicipta_pada > NOW(3) - INTERVAL ? MINUTE ORDER BY id DESC LIMIT 1`,
      [penggunaId, JSON.stringify(produk), kod ?? null, MINIT_SEMULA],
    )

  app.post('/v1/pembayaran', async (req) => {
    const p = perluSesi(req)
    const { produk, kodPromo } = SkemaBeli.parse(req.body)
    const kod = kodPromo?.toUpperCase()
    // Klik dua kali: satu permintaan pada satu masa bagi setiap pengguna, supaya yang kedua nampak checkout yang pertama.
    return denganKunci(p.id, async (c) => {
      const sama = await checkoutSama(c, p.id, produk, kod)
      const urlSama = sama && json<{ urlBayar?: string }>(sama.respons_chip)?.urlBayar
      if (sama && urlSama) return { id: Number(sama.id), urlBayar: urlSama }

      const harga = await hargakan(c, p.id, produk, kod)
      const h = await laksana(
        c,
        `INSERT INTO pembayaran (pengguna_id, produk, jenis, jumlah_sen, kod_promo, nota, versi_harga, mula_pada) VALUES (?,?,?,?,?,?,?,?)`,
        [p.id, JSON.stringify(produk), produk.jenis, harga.amaunSen, kod ?? null, harga.nota, harga.versiHarga, harga.mulaPada],
      )
      return mulakanBayar(c, req.log, h.insertId, {
        amaunSen: harga.amaunSen, emel: p.emel, produk, simpanKad: produk.jenis === 'pelan' && produk.cara === 'auto',
      })
    })
  })

  /**
   * Sebut harga tanpa kesan sampingan: harga yang akan dicaj (termasuk promo), bila tempoh bermula, notis rantaian (cth.
   * auto-baharu dihentikan), dan bagi auto, caj seterusnya. Peraturan dan ralat 409 sama dengan POST /v1/pembayaran.
   */
  app.post('/v1/pembayaran/sebut-harga', async (req) => {
    const p = perluSesi(req)
    const { produk, kodPromo } = SkemaBeli.parse(req.body)
    const kod = kodPromo?.toUpperCase()
    // Kembali daripada checkout promo yang belum selesai: POST /v1/pembayaran memulangkan checkout itu, jadi sebut harganya
    // (semakan promo kini akan menolaknya sebagai "belum selesai"). Tarikh dikira tanpa promo; promo tidak mengubahnya.
    const sama = kod ? await checkoutSama(pool, p.id, produk, kod) : undefined
    const h = await hargakan(pool, p.id, produk, sama ? undefined : kod)
    const auto = produk.jenis === 'pelan' && produk.cara === 'auto'
    return {
      amaunSen: sama ? Number(sama.jumlah_sen) : h.amaunSen, mulaPada: h.mulaPada.toISOString(), nota: h.nota,
      seterusnyaSen: auto ? hargaSen(produk, h.versiHarga) : null,
      seterusnyaPada: auto && h.tamatPada ? h.tamatPada.toISOString() : null,
    }
  })

  /** Langganan bulanan auto yang belum tamat (termasuk yang lepas tempoh tetapi belum disapu). */
  const langgananAuto = (c: Sambungan, penggunaId: number) =>
    satu(c, `SELECT * FROM langganan WHERE pengguna_id=? AND cara='auto' AND status IN ('aktif','gagal_bayar','batal') ORDER BY tamat_pada DESC, id DESC LIMIT 1`, [penggunaId])

  app.post('/v1/langganan/batal', async (req) => {
    const p = perluSesi(req)
    const l = await langgananAuto(pool, p.id)
    if (!l) throw new RalatHttp(409, 'Anda tiada langganan bulanan untuk dibatalkan.')
    if (l.status !== 'batal') {
      await laksana(pool, `UPDATE langganan SET status='batal', dibatalkan_pada=NOW(3), cuba_semula_pada=NULL WHERE id=? AND status IN ('aktif','gagal_bayar')`, [l.id])
    }
    return ringkasanPelan((await satu(pool, 'SELECT * FROM langganan WHERE id=?', [l.id]))!)
  })

  /**
   * Kad baharu: belian berbayar biasa dengan simpan kad (CHIP tidak mengesahkan simpan kad tanpa caj). Semasa gagal_bayar ia
   * ialah pembayaran pembaharuan tempoh itu; jika tidak, ia membayar tempoh seterusnya awal, bermula pada hujung tempoh semasa.
   * Kedua-duanya baris `pembaharuan` pada tempoh yang bermula di tamat_pada; tunaikan menyambungnya.
   */
  app.post('/v1/langganan/kad', async (req) => {
    const p = perluSesi(req)
    return denganKunci(p.id, async (c) => {
      const l = await langgananAuto(c, p.id)
      if (!l) throw new RalatHttp(409, 'Anda tiada langganan bulanan.')
      if (l.status === 'batal') throw new RalatHttp(409, 'Langganan bulanan anda telah dibatalkan. Mulakan langganan baharu untuk menukar kad.')
      const sama = await satu(
        c,
        `SELECT id, respons_chip FROM pembayaran WHERE langganan_id=? AND jenis='pembaharuan' AND kunci_unik IS NULL AND status='menunggu'
          AND chip_id IS NOT NULL AND mula_pada=? AND dicipta_pada > NOW(3) - INTERVAL ? MINUTE ORDER BY id DESC LIMIT 1`,
        [l.id, l.tamat_pada, MINIT_SEMULA],
      )
      const urlSama = sama && json<{ urlBayar?: string }>(sama.respons_chip)?.urlBayar
      if (sama && urlSama) return { id: Number(sama.id), urlBayar: urlSama }

      const { produk, versi, amaunSen } = produkPembaharuan(l)
      const h = await laksana(
        c,
        `INSERT INTO pembayaran (pengguna_id, langganan_id, produk, jenis, jumlah_sen, versi_harga, mula_pada) VALUES (?,?,?, 'pembaharuan', ?,?,?)`,
        [p.id, l.id, JSON.stringify(produk), amaunSen, versi, l.tamat_pada],
      )
      return mulakanBayar(c, req.log, h.insertId, { amaunSen, emel: p.emel, produk, simpanKad: true })
    })
  })

  app.get<{ Params: { id: string } }>('/v1/pembayaran/:id', async (req) => {
    const p = perluSesi(req)
    const id = Number(req.params.id)
    const b = Number.isSafeInteger(id) ? await satu(pool, 'SELECT * FROM pembayaran WHERE id=? AND pengguna_id=?', [id, p.id]) : undefined
    if (!b) throw tiada()
    return ringkas(b)
  })

  app.get('/v1/pembayaran', async (req) => {
    const p = perluSesi(req)
    const baris = await pilih(pool, `SELECT * FROM pembayaran WHERE pengguna_id=? AND status <> 'menunggu' ORDER BY id DESC LIMIT 100`, [p.id])
    return baris.map(ringkas)
  })

  app.get<{ Params: { no: string } }>('/v1/resit/:no', async (req, reply) => {
    const p = perluSesi(req)
    const b = await satu(
      pool,
      `SELECT b.*, u.nama, u.emel FROM pembayaran b JOIN pengguna u ON u.id = b.pengguna_id WHERE b.no_resit=? AND b.status IN ('dibayar','dipulangkan')`,
      [req.params.no.slice(0, 20)],
    )
    if (!b || (b.pengguna_id !== p.id && p.peranan !== 'admin')) throw tiada()
    return halamanResit(reply, b)
  })

  function halamanResit(reply: FastifyReply, b: Record<string, any>) {
    const produk = json<Produk>(b.produk)
    const { nama, ssm } = konfig.perniagaan
    const baris = (k: string, v: string) => `<tr><th>${k}</th><td>${v}</td></tr>`
    const html = `<!doctype html>
<html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Resit ${esc(b.no_resit)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:560px;margin:2rem auto;padding:0 1rem;color:#1a1a1a}
h1{font-size:1.4rem;margin:0}p{margin:.2rem 0;color:#555}table{width:100%;border-collapse:collapse;margin-top:1.5rem}
th{text-align:left;font-weight:500;color:#555;padding:.4rem 0;width:35%}td{padding:.4rem 0}.jumlah td{font-weight:700;font-size:1.2rem}
@media print{body{margin:0}}</style></head><body>
<h1>${esc(nama)}</h1><p>No. SSM: ${esc(ssm)}</p>
<table>
${baris('No. resit', esc(b.no_resit))}
${baris('Tarikh', esc(tarikhBM(new Date(b.dibayar_pada))))}
${baris('Pelanggan', `${esc(b.nama)} (${esc(b.emel)})`)}
${baris('Perkara', esc(labelProduk(produk)))}
${b.nota ? baris('Nota', esc(b.nota)) : ''}
${b.kaedah ? baris('Kaedah', esc(b.kaedah)) : ''}
<tr class="jumlah"><th>Jumlah</th><td>${esc(rm(Number(b.jumlah_sen)))}</td></tr>
</table>
<p style="margin-top:2rem">Terima kasih kerana menyokong ${esc(nama)}.</p>
</body></html>`
    return reply.header('content-type', 'text/html; charset=utf-8').header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'").header('cache-control', 'private, no-store').send(html)
  }

  // Panggilan balik CHIP: badan mentah diperlukan untuk menyemak tandatangan, jadi pengurai JSON hanya di sini.
  app.register(async (sub) => {
    sub.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, badan, selesai) => selesai(null, badan))
    sub.post('/v1/chip/callback', async (req, reply) => {
      const mentah = req.body as Buffer
      const tanda = req.headers['x-signature']
      if (!Buffer.isBuffer(mentah) || !ktx.pintu.sahkanPanggilan(mentah, typeof tanda === 'string' ? tanda : undefined)) {
        // Hanya id CHIP (jika berbentuk id) dilog: badan tidak dipercayai dan boleh memuatkan e-mel. Sapuan pekerja masih
        // memenuhi bayaran ini dengan menyemak semula CHIP.
        let chipId: string | undefined
        try {
          const i = Buffer.isBuffer(mentah) ? (JSON.parse(mentah.toString('utf8')) as { id?: unknown })?.id : undefined
          if (typeof i === 'string' && /^[\w-]{1,64}$/.test(i)) chipId = i
        } catch {
          chipId = undefined
        }
        req.log.warn({ chipId }, 'Tandatangan panggilan balik CHIP tidak sah')
        throw new RalatHttp(401, 'Tandatangan tidak sah.')
      }
      let id: unknown
      try {
        id = (JSON.parse(mentah.toString('utf8')) as { id?: unknown })?.id
      } catch {
        id = undefined
      }
      // Hanya id digunakan; tunaikan mengambil semula belian daripada CHIP. Selepas pengesahan, sentiasa 200.
      if (typeof id === 'string' && id.length > 0 && id.length <= 64) {
        try {
          await tunaikan(ktx, id)
        } catch (e) {
          // Ralat dalaman atau sementara: 500 supaya CHIP cuba lagi. Hanya id CHIP dilog (mesej boleh memuatkan e-mel).
          req.log.error({ chipId: id, kod: (e as { code?: string })?.code }, 'Tunai panggilan balik CHIP gagal')
          throw e
        }
      }
      return reply.code(200).send({ ok: true })
    })
  })

  // Pembangunan sahaja: tiada kunci CHIP, bukan produksi, dan pintu ialah yang palsu.
  if (!konfig.chip && !konfig.produksi && palsu(ktx.pintu)) {
    const pintu = ktx.pintu
    app.get<{ Params: { id: string }; Querystring: { hasil?: string } }>('/v1/bayar/palsu/:id', async (req, reply) => {
      const { id } = req.params
      const b = /^[\w-]{1,64}$/.test(id) ? await satu(pool, 'SELECT id, jumlah_sen, produk FROM pembayaran WHERE chip_id=?', [id]) : undefined
      if (!b) throw tiada()
      const hasil = req.query.hasil
      if (hasil !== 'paid' && hasil !== 'error') {
        return reply.header('content-type', 'text/html; charset=utf-8').send(`<!doctype html>
<html lang="ms"><head><meta charset="utf-8"><title>Bayar (palsu)</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:420px;margin:3rem auto;padding:0 1rem}a{display:inline-block;margin:.5rem .5rem 0 0;padding:.6rem 1.2rem;border-radius:8px;background:#1a1a1a;color:#fff;text-decoration:none}a.gagal{background:#b00020}</style></head><body>
<h1>Bayar (pembangunan)</h1><p>${esc(labelProduk(json<Produk>(b.produk)))}: ${esc(rm(Number(b.jumlah_sen)))}</p>
<a href="?hasil=paid">Bayar</a><a class="gagal" href="?hasil=error">Gagal</a></body></html>`)
      }
      pintu.tanda(id, hasil)
      await tunaikan(ktx, id)
      return reply.redirect(urlSelesai(Number(b.id)))
    })
  }
}
