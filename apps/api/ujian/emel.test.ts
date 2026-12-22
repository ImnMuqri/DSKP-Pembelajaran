import type { FastifyInstance } from 'fastify'
import type { Pool } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Produk } from '@bahan/kongsi'
import { barisEmel } from '../src/emel/baris.ts'
import { penghantarLog, penghantarResend, type Penghantar } from '../src/emel/resend.ts'
import { binaEmel, type Templat } from '../src/emel/templat.ts'
import { kait } from '../src/bayar/tunai.ts'
import { laksana, pilih, satu, transaksi } from '../src/db/pangkalan.ts'
import { bacaKonfig } from '../src/konfig.ts'
import { prosesSatu, type KonteksPekerja, type Log } from '../src/pekerja/gelung.ts'
import { aplikasiUjian, kosongkanPengguna, konfigUjian, sediaPangkalan } from './bantu.ts'

let pool: Pool
let app: FastifyInstance
let pintu: Awaited<ReturnType<typeof aplikasiUjian>>['pintu']
let masuk: (emel: string, nama?: string) => Promise<{ sesi: string }>

const PEK: Produk = { jenis: 'pek' }
const AUTO: Produk = { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' }
const senyap: Log = { info() {}, warn() {}, error() {} }

beforeAll(async () => {
  pool = await sediaPangkalan()
  ;({ app, pintu, masuk } = await aplikasiUjian(pool))
})
afterAll(async () => {
  await app?.close()
  await pool?.end()
})
beforeEach(async () => {
  await kosongkanPengguna(pool)
})

const idPengguna = async (emel: string) => Number((await satu(pool, 'SELECT id FROM pengguna WHERE emel=?', [emel]))!.id)
const kerjaEmel = () => pilih(pool, `SELECT * FROM kerja WHERE lorong='emel' ORDER BY id`)
const templatKerja = async () => (await kerjaEmel()).map((k) => (typeof k.muatan === 'string' ? JSON.parse(k.muatan) : k.muatan).templat as string)

async function bayar(sesi: string, produk: Produk): Promise<number> {
  const r = await app.inject({ method: 'POST', url: '/v1/pembayaran', cookies: { sesi }, payload: { produk } })
  expect(r.statusCode, r.body).toBe(200)
  const { id } = r.json<{ id: number }>()
  const c = String((await satu(pool, 'SELECT chip_id FROM pembayaran WHERE id=?', [id]))!.chip_id)
  pintu.tanda(c, 'paid')
  const cb = () => app.inject({ method: 'POST', url: '/v1/chip/callback', headers: { 'content-type': 'application/json', 'x-signature': 'palsu' }, payload: JSON.stringify({ id: c, status: 'paid' }) })
  expect((await cb()).statusCode).toBe(200)
  expect((await cb()).statusCode).toBe(200)
  return id
}

function ktx(penghantar: Penghantar, log: Log = senyap): KonteksPekerja {
  return { pool, pintu: undefined as never, konfig: konfigUjian({ urlWeb: 'https://web.contoh', urlApi: 'https://api.contoh' }), storan: undefined as never, penulis: { model: 'x' } as never, kamus: undefined as never, versiPrompt: 'u', log, penghantar }
}

describe('barisan e-mel', () => {
  it('bayar pek beratur satu emel resit, sekali walaupun panggilan balik diulang', async () => {
    const { sesi } = await masuk('pek@contoh.my')
    const id = await bayar(sesi, PEK)
    const k = await kerjaEmel()
    expect(k).toHaveLength(1)
    expect(k[0]!).toMatchObject({ jenis: 'emel', dokumen_id: null, status: 'queued', kunci_unik: `emel:resit:${id}` })
    expect(await templatKerja()).toEqual(['resit'])
  })

  it('beli pelan baharu: resit dan selamat datang; kunci unik mengabaikan pendua', async () => {
    const { sesi } = await masuk('plus@contoh.my')
    const id = await bayar(sesi, AUTO)
    expect((await templatKerja()).sort()).toEqual(['resit', 'selamat_plus'])
    const p = await idPengguna('plus@contoh.my')
    await transaksi(pool, async (c) => {
      await barisEmel(c, { penggunaId: p, templat: 'resit', data: {}, kunciUnik: `emel:resit:${id}` })
    })
    expect(await kerjaEmel()).toHaveLength(2)
  })

  it('lanjutan pas: resit lagi tetapi tiada selamat datang kali kedua', async () => {
    const { sesi } = await masuk('lanjut@contoh.my')
    const pas: Produk = { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 1 }
    await bayar(sesi, pas)
    await bayar(sesi, pas)
    expect((await templatKerja()).sort()).toEqual(['resit', 'resit', 'selamat_plus'])
  })

  it('kait peringatan dan gagalBayar beratur templat yang betul, sekali bagi setiap tempoh', async () => {
    await masuk('kait@contoh.my')
    const p = await idPengguna('kait@contoh.my')
    const l = (await laksana(pool, `INSERT INTO langganan (pengguna_id, pelan, cara, status, mula_pada, tamat_pada, jangkar_pada, bulan_dibayar, elaun_n, elaun_seterusnya, versi_harga, harga_sen)
      VALUES (?, 'cikgu_plus', 'auto', 'aktif', NOW(3), '2027-01-22 00:00:00', NOW(3), 1, 1, NOW(3), '2026-12', 1490)`, [p])).insertId
    const tamat = new Date('2027-01-22T00:00:00Z')
    for (let i = 0; i < 2; i++) {
      await transaksi(pool, async (c) => {
        await kait.peringatan(c, { langgananId: l, penggunaId: p, jenis: 'auto', tamatPada: tamat })
        await kait.peringatan(c, { langgananId: l, penggunaId: p, jenis: 'prabayar', tamatPada: new Date('2027-02-22T00:00:00Z') })
        await kait.gagalBayar(c, { langgananId: l, penggunaId: p, cubaSemulaPada: new Date('2027-01-25T00:00:00Z') })
      })
    }
    const k = await kerjaEmel()
    expect(k.map((x) => x.kunci_unik).sort()).toEqual([`emel:kad_gagal:${l}:2027-01-22`, `emel:pas_tamat:${l}:2027-02-22`, `emel:peringatan_pembaharuan:${l}:2027-01-22`].sort())
  })

  it('pekerja menghantar ke e-mel semasa pengguna dan menanda selesai', async () => {
    const { sesi } = await masuk('lama@contoh.my')
    await bayar(sesi, PEK)
    await laksana(pool, `UPDATE pengguna SET emel='baru@contoh.my' WHERE id=?`, [await idPengguna('lama@contoh.my')])
    const dihantar: { ke: string; subjek: string; kunci?: string }[] = []
    const h: Penghantar = { async hantar(ke, e, kunci) { dihantar.push({ ke, subjek: e.subjek, kunci }) } }
    expect(await prosesSatu(ktx(h), 'emel')).toBe(true)
    expect(dihantar).toHaveLength(1)
    expect(dihantar[0]!.ke).toBe('baru@contoh.my')
    expect(dihantar[0]!.subjek).toMatch(/^Resit anda: Pek kredit, RM20/)
    expect((await kerjaEmel())[0]!.status).toBe('done')
  })

  const gagalDengan = (status: number): Penghantar => ({
    async hantar() {
      throw Object.assign(new Error(`Resend menolak e-mel (HTTP ${status}).`), { code: `resend_${status}`, kekal: status >= 400 && status < 500 && status !== 429 })
    },
  })
  const bolehLagi = () => laksana(pool, `UPDATE kerja SET tidak_sebelum = NOW(3) - INTERVAL 1 SECOND WHERE lorong='emel' AND status='queued'`)

  it('429 atau 5xx dicuba semula kemudian (1, 10, 60 minit), bukan serta-merta; 4 cubaan, ralat tanpa e-mel', async () => {
    const { sesi } = await masuk('gagal@contoh.my')
    await bayar(sesi, PEK)
    const amaran: object[] = []
    const log: Log = { info() {}, error() {}, warn: (o) => { amaran.push(o) } }
    const h = gagalDengan(503)
    expect(await prosesSatu(ktx(h, log), 'emel')).toBe(true)
    // Tidak dituntut semula serta-merta.
    expect(await prosesSatu(ktx(h, log), 'emel')).toBe(false)
    let k = (await kerjaEmel())[0]!
    expect(k.status).toBe('queued')
    const saat = async () => Number((await satu(pool, 'SELECT TIMESTAMPDIFF(SECOND, NOW(3), tidak_sebelum) s FROM kerja WHERE id=?', [k.id]))!.s)
    expect(await saat()).toBeGreaterThan(50)
    expect(await saat()).toBeLessThanOrEqual(60)
    await bolehLagi()
    await prosesSatu(ktx(h, log), 'emel')
    expect(await saat()).toBeGreaterThan(9 * 60)
    await bolehLagi()
    await prosesSatu(ktx(h, log), 'emel')
    expect(await saat()).toBeGreaterThan(59 * 60)
    await bolehLagi()
    await prosesSatu(ktx(h, log), 'emel')
    k = (await kerjaEmel())[0]!
    expect(k.status).toBe('failed')
    expect(k.cubaan).toBe(4)
    expect(JSON.stringify(amaran)).not.toContain('gagal@contoh.my')
    expect(String(k.ralat)).not.toContain('@')
  })

  it('422 gagal serta-merta tanpa cuba semula', async () => {
    const { sesi } = await masuk('tetap@contoh.my')
    await bayar(sesi, PEK)
    await prosesSatu(ktx(gagalDengan(422)), 'emel')
    const k = (await kerjaEmel())[0]!
    expect(k.status).toBe('failed')
    expect(k.cubaan).toBe(1)
  })

  it('pas_tamat menunjukkan bulan pas terkini: 1 bulan kemudian lanjutan 3 bulan memaparkan 3', async () => {
    const { sesi } = await masuk('bulan@contoh.my')
    const p = await idPengguna('bulan@contoh.my')
    await bayar(sesi, { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 1 })
    await bayar(sesi, { jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 3 })
    const l = await satu(pool, 'SELECT id, tamat_pada FROM langganan WHERE pengguna_id=?', [p])
    await transaksi(pool, (c) => kait.peringatan(c, { langgananId: Number(l!.id), penggunaId: p, jenis: 'prabayar', tamatPada: new Date(l!.tamat_pada) }))
    const k = (await kerjaEmel()).find((x) => x.kunci_unik.startsWith('emel:pas_tamat'))!
    const m = typeof k.muatan === 'string' ? JSON.parse(k.muatan) : k.muatan
    expect(m.data.bulan).toBe(3)
    expect(binaEmel('pas_tamat', m.data, { urlWeb: '', urlApi: '', nama: 'B', ssm: '' }).teks).toContain('prabayar 3 bulan')
  })
})

describe('penghantar', () => {
  it('tanpa kunci Resend emel ditulis ke log', async () => {
    expect(bacaKonfig({ NODE_ENV: 'test' } as NodeJS.ProcessEnv).resend).toBeNull()
    const baris: { o: Record<string, unknown>; m?: string }[] = []
    const h = penghantarLog({ info: (o, m) => baris.push({ o: o as Record<string, unknown>, m }), warn() {}, error() {} })
    await h.hantar('cikgu@contoh.my', { subjek: 'Subjek', html: '<p>x</p>', teks: 'badan teks' }, 'emel-kerja-9', 'resit')
    expect(baris).toHaveLength(1)
    expect(baris[0]!.o).toMatchObject({ kunci: 'emel-kerja-9', templat: 'resit', subjek: 'Subjek' })
    const mentah = JSON.stringify(baris)
    expect(mentah).not.toContain('cikgu@contoh.my')
    expect(mentah).not.toContain('badan teks')
  })

  it('Resend: POST /emails dengan bearer, medan from/to/subject/html/text dan Idempotency-Key', async () => {
    const panggilan: { url: string; init: RequestInit }[] = []
    const f = (async (url: string, init: RequestInit) => {
      panggilan.push({ url, init })
      return new Response(JSON.stringify({ id: 'abc' }), { status: 200 })
    }) as unknown as typeof fetch
    await penghantarResend({ kunci: 're_kunci', dari: 'Bahan Cikgu <bil@contoh.my>' }, f).hantar('a@contoh.my', { subjek: 'S', html: '<b>h</b>', teks: 't' }, 'emel-kerja-7')
    expect(panggilan[0]!.url).toBe('https://api.resend.com/emails')
    const h = panggilan[0]!.init.headers as Record<string, string>
    expect(h.authorization).toBe('Bearer re_kunci')
    expect(h['idempotency-key']).toBe('emel-kerja-7')
    expect(panggilan[0]!.init.method).toBe('POST')
    expect(JSON.parse(panggilan[0]!.init.body as string)).toEqual({ from: 'Bahan Cikgu <bil@contoh.my>', to: ['a@contoh.my'], subject: 'S', html: '<b>h</b>', text: 't' })
  })

  it('Resend: respons ralat melempar tanpa e-mel penerima dalam mesej', async () => {
    const f = (async () => new Response(JSON.stringify({ message: 'invalid to a@contoh.my' }), { status: 422 })) as unknown as typeof fetch
    const e = await penghantarResend({ kunci: 'k', dari: 'd' }, f).hantar('a@contoh.my', { subjek: 'S', html: 'h', teks: 't' }).catch((x) => x as Error)
    expect(e).toBeInstanceOf(Error)
    expect((e as Error).message).toContain('422')
    expect((e as Error).message).not.toContain('@')
  })
})

describe('templat', () => {
  const RUANG = { urlWeb: 'https://web.contoh', urlApi: 'https://api.contoh', nama: 'Bahan Cikgu', ssm: '123456-X' }
  const CONTOH: Record<Templat, Record<string, string | number>> = {
    resit: { noResit: 'BC-2026-000123', tarikh: '22 Disember 2026', tajuk: 'Cikgu Plus', perkara: 'Cikgu Plus · bulanan', kaedah: 'Kad berakhir 1234', jumlahSen: 1490, seterusnyaSen: 1490, seterusnyaTarikh: '22 Januari 2027' },
    selamat_plus: { pelan: 'Cikgu Plus', hargaSen: 1490, pengasas: 1 },
    peringatan_pembaharuan: { pelan: 'Cikgu Plus', tarikh: '22 Januari 2027', jumlahSen: 1490, kad: '1234', baki: 9, bulanDibawa: 'Februari' },
    pas_tamat: { pelan: 'Cikgu Plus', tarikh: '29 Disember 2026', bulan: 3, sen3: 3990, sen12: 13900, jimat12Sen: 3980 },
    kad_gagal: { pelan: 'Cikgu Plus', jumlahSen: 1490, kad: '1234', tarikh: '29 Disember 2026' },
  }
  const SEMUA = Object.keys(CONTOH) as Templat[]

  it('setiap templat ada subjek dan teks BM tanpa {placeholder} yang tertinggal', () => {
    for (const t of SEMUA) {
      const e = binaEmel(t, CONTOH[t], RUANG)
      expect(e.subjek.length, t).toBeGreaterThan(5)
      expect(e.teks.length, t).toBeGreaterThan(40)
      for (const s of [e.subjek, e.teks, e.html]) {
        expect(s, t).not.toMatch(/[{}]|undefined|NaN|null|\[object/)
      }
      expect(e.html).toContain('lang="ms"')
    }
    expect(binaEmel('resit', CONTOH.resit, RUANG).subjek).toBe('Resit anda: Cikgu Plus, RM14.90')
    expect(binaEmel('peringatan_pembaharuan', CONTOH.peringatan_pembaharuan, RUANG).subjek).toBe('Cikgu Plus diperbaharui pada 22 Januari')
    expect(binaEmel('pas_tamat', CONTOH.pas_tamat, RUANG).subjek).toBe('Pas Cikgu Plus tamat pada 29 Disember')
    expect(binaEmel('kad_gagal', CONTOH.kad_gagal, RUANG).subjek).toBe('Pembayaran tidak berjaya')
    expect(binaEmel('selamat_plus', CONTOH.selamat_plus, RUANG).subjek).toBe('Selamat datang ke Cikgu Plus')
  })

  it('data pengguna dilepaskan dalam HTML', () => {
    const e = binaEmel('selamat_plus', { ...CONTOH.selamat_plus, pelan: '<script>x</script>' }, RUANG)
    expect(e.html).not.toContain('<script>')
  })
})
