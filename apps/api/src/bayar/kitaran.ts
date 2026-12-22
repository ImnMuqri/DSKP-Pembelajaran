import type { Pool } from 'mysql2/promise'
import { ELAUN_BULANAN, VERSI_HARGA_PELANCARAN, hargaSen, labelProduk, type Produk } from '@bahan/kongsi'
import { cubaSemulaBuntu, laksana, pilih, satu, transaksi, type Baris } from '../db/pangkalan.ts'
import type { Konfig } from '../konfig.ts'
import { hariIni } from '../kuota.ts'
import { beriKantung, luputkan } from '../lejar.ts'
import { tambahBulan } from './harga.ts'
import { RalatCaj, type PintuBayar } from './pintu.ts'
import { kait, rujukanBayar, tunaikan } from './tunai.ts'

const HARI = 86400_000
/** Satu percubaan semula, 3 hari selepas caj gagal. */
export const HARI_CUBA_SEMULA = 3
/** Peringatan dimasukkan ke dalam baris sekian hari sebelum pembaharuan automatik atau pas prabayar tamat. */
export const HARI_PERINGATAN = 7
/** Elaun yang tertinggal (sapuan terhenti lama) dikejar paling banyak sebanyak ini dalam satu sapuan. */
const KEJAR_MAKSIMA = 24

export interface KonteksSapuan {
  pool: Pool
  pintu: PintuBayar
  konfig: Pick<Konfig, 'urlApi'>
  log?: { error(o: object, m?: string): void }
}
export interface HasilSapuan {
  elaun: number
  caj: number
  gagal: number
  tamat: number
  luput: number
  peringatan: number
}

const kodRalat = (e: unknown) => (e as { code?: string })?.code ?? (e instanceof Error ? e.name : 'ralat')

/** Produk satu tempoh pembaharuan bagi langganan auto, dan harganya (harga terkunci pengasas, jika ada). */
export function produkPembaharuan(l: Baris): { produk: Produk; amaunSen: number; versi: string } {
  const produk: Produk = { jenis: 'pelan', pelan: l.pelan, cara: 'auto' }
  const versi = (l.versi_harga as string | null) ?? VERSI_HARGA_PELANCARAN
  return { produk, versi, amaunSen: l.pengasas && l.harga_kunci_sen != null ? Number(l.harga_kunci_sen) : hargaSen(produk, versi) }
}

/**
 * Sapuan kitaran langganan. Setiap langkah selamat diulang atau bertindih (kunci unik, kunci baris, syarat pada UPDATE),
 * dan langkah atau langganan yang gagal tidak menghentikan yang lain. `kini` boleh disuntik untuk ujian.
 */
export async function sapuan(ktx: KonteksSapuan, kini: Date = new Date()): Promise<HasilSapuan> {
  const hasil: HasilSapuan = { elaun: 0, caj: 0, gagal: 0, tamat: 0, luput: 0, peringatan: 0 }
  const langkah = async (nama: string, fn: () => Promise<void>) => {
    try {
      await fn()
    } catch (e) {
      // Jangan log badan CHIP atau e-mel: hanya nama langkah dan kod ralat.
      ktx.log?.error({ langkah: nama, kod: kodRalat(e) }, 'sapuan langganan gagal')
    }
  }
  /** Satu langganan satu masa: ralat pada satu tidak menghalang yang lain. */
  const setiap = async (nama: string, senarai: Baris[], fn: (l: Baris) => Promise<void>) => {
    for (const l of senarai) await langkah(`${nama}:${l.id}`, () => fn(l))
  }
  const ids = (sql: string, nilai: unknown[]) => pilih(ktx.pool, sql, nilai)

  await langkah('elaun', async () => {
    // Elaun bulan baharu dalam tempoh yang sudah dibayar sahaja (elaun_seterusnya < tamat_pada). Elaun tempoh auto yang baharu
    // diberi apabila caj berjaya, bukan di sini.
    const sql = `SELECT id FROM langganan WHERE status IN ('aktif','batal') AND elaun_seterusnya <= ? AND elaun_seterusnya < tamat_pada`
    await setiap('elaun', await ids(sql, [kini]), async (l) => {
      hasil.elaun += await beriElaun(ktx.pool, Number(l.id), kini)
    })
  })

  await langkah('caj', async () => {
    await setiap('caj', await ids(`SELECT * FROM langganan WHERE cara='auto' AND status='aktif' AND tamat_pada <= ?`, [kini]), async (l) => {
      const r = await cajPembaharuan(ktx, l, kini, false)
      if (r === 'dibayar') hasil.caj++
      else if (r === 'gagal' && (await gagalPertama(ktx.pool, l, kini))) hasil.gagal++
    })
  })

  await langkah('cuba_semula', async () => {
    await setiap('cuba_semula', await ids(`SELECT * FROM langganan WHERE cara='auto' AND status='gagal_bayar' AND cuba_semula_pada <= ?`, [kini]), async (l) => {
      const r = await cajPembaharuan(ktx, l, kini, true)
      if (r === 'dibayar') hasil.caj++
      else if (r === 'gagal') hasil.tamat += await tamatkanGagal(ktx.pool, l)
    })
  })

  await langkah('tamat', async () => {
    // Pembatalan dan pas prabayar yang sudah lepas tempoh. Jurang memutuskan rantaian: pengasas hilang (nombor tidak diguna semula).
    const h = await laksana(
      ktx.pool,
      `UPDATE langganan SET status='tamat', cuba_semula_pada=NULL, pengasas=FALSE, harga_kunci_sen=NULL
        WHERE tamat_pada <= ? AND (status='batal' OR (status='aktif' AND cara='prabayar'))`,
      [kini],
    )
    hasil.tamat += h.affectedRows
  })

  await langkah('luput', async () => {
    hasil.luput = await cubaSemulaBuntu(() => luputkan(ktx.pool, kini), 5)
  })

  await langkah('peringatan', async () => {
    const sql = `SELECT id FROM langganan WHERE status='aktif' AND tamat_pada > ? AND tamat_pada <= ? AND (peringatan_untuk IS NULL OR peringatan_untuk <> tamat_pada)`
    await setiap('peringatan', await ids(sql, [kini, new Date(kini.getTime() + HARI_PERINGATAN * HARI)]), async (l) => {
      hasil.peringatan += await peringatkan(ktx.pool, Number(l.id), kini)
    })
  })

  return hasil
}

/** Beri elaun bulanan yang sudah sampai masanya (dan yang tertinggal), kunci unik setiap bulan. Pulangkan bilangan kantung baharu. */
async function beriElaun(pool: Pool, id: number, kini: Date): Promise<number> {
  return transaksi(pool, async (c) => {
    const l = await satu(c, `SELECT * FROM langganan WHERE id=? AND status IN ('aktif','batal') FOR UPDATE`, [id])
    if (!l?.elaun_seterusnya) return 0
    const tamat = new Date(l.tamat_pada).getTime()
    let e = new Date(l.elaun_seterusnya)
    let baharu = 0
    for (let i = 0; i < KEJAR_MAKSIMA && e.getTime() <= kini.getTime() && e.getTime() < tamat; i++) {
      const k = await beriKantung(c, {
        penggunaId: Number(l.pengguna_id), unit: 'set', jumlah: ELAUN_BULANAN, sumber: 'elaun', luputPada: tambahBulan(e, 2),
        kunciUnik: `elaun:${id}:${hariIni(e).slice(0, 7)}`, rujukan: `langganan:${id}`,
      })
      if (k !== null) baharu++
      e = tambahBulan(e, 1)
    }
    await laksana(c, 'UPDATE langganan SET elaun_seterusnya=? WHERE id=?', [e, id])
    return baharu
  })
}

type HasilCaj = 'dibayar' | 'gagal' | 'tergantung'

/**
 * Caj satu tempoh pembaharuan melalui token. Baris `pembayaran` berkunci `pembaharuan:<langganan>:<tamat tempoh>` (percubaan
 * semula: akhiran `:ulang`) dicipta SEBELUM CHIP dipanggil dan hanya pencipta barisnya yang mengecaj, kerana CHIP tiada kunci
 * idempotensi. Id CHIP disimpan sebaik sahaja diketahui, sebelum apa-apa lagi boleh gagal. Pemenuhan melalui tunaikan, jalan yang
 * sama dengan panggilan balik, jadi caj segerak dan panggilan balik kemudian memenuhi sekali sahaja.
 */
async function cajPembaharuan(ktx: KonteksSapuan, l: Baris, kini: Date, ulang: boolean): Promise<HasilCaj> {
  const tamat = new Date(l.tamat_pada)
  const kunci = `pembaharuan:${l.id}:${tamat.toISOString()}${ulang ? ':ulang' : ''}`
  const { produk, versi, amaunSen } = produkPembaharuan(l)
  const baris = await transaksi(ktx.pool, async (c) => {
    const semasa = await satu(c, 'SELECT status, tamat_pada FROM langganan WHERE id=? FOR UPDATE', [l.id])
    if (!semasa || semasa.status !== l.status || new Date(semasa.tamat_pada).getTime() !== tamat.getTime()) return null
    const h = await laksana(
      c,
      `INSERT IGNORE INTO pembayaran (pengguna_id, langganan_id, produk, jenis, jumlah_sen, kunci_unik, versi_harga, mula_pada)
        VALUES (?,?,?, 'pembaharuan', ?,?,?,?)`,
      [l.pengguna_id, l.id, JSON.stringify(produk), amaunSen, kunci, versi, tamat],
    )
    const b = (await satu(c, 'SELECT id, status, chip_id FROM pembayaran WHERE kunci_unik=?', [kunci]))!
    return { baru: h.affectedRows === 1, id: Number(b.id), status: b.status as string, chipId: (b.chip_id as string | null) ?? null }
  })
  if (!baris) return 'tergantung'
  const id = baris.id
  if (!baris.baru) {
    // Sapuan terdahulu sudah mencuba tempoh ini: jangan caj semula, hanya rekonsiliasi.
    if (baris.status === 'dibayar') return 'dibayar'
    if (baris.status === 'gagal') return 'gagal'
    return baris.chipId ? rekonsiliasi(ktx, id, baris.chipId, kini) : 'tergantung'
  }
  const pengguna = await satu(ktx.pool, 'SELECT emel FROM pengguna WHERE id=?', [l.pengguna_id])
  if (!l.token_chip || !pengguna) return gagalkanBaris(ktx.pool, id)
  try {
    const b = await ktx.pintu.caj(String(l.token_chip), {
      rujukan: rujukanBayar(id), amaunSen, produk: labelProduk(produk), emel: String(pengguna.emel), urlPanggilan: `${ktx.konfig.urlApi}/v1/chip/callback`,
    })
    await laksana(ktx.pool, 'UPDATE pembayaran SET chip_id=? WHERE id=?', [b.id, id])
    return rekonsiliasi(ktx, id, b.id, kini)
  } catch (e) {
    if (e instanceof RalatCaj) {
      await laksana(ktx.pool, 'UPDATE pembayaran SET chip_id=? WHERE id=? AND chip_id IS NULL', [e.idBelian, id])
      return rekonsiliasi(ktx, id, e.idBelian, kini)
    }
    // Ralat sebelum belian dicipta di CHIP (tiada apa-apa dicaj) atau ralat kami sendiri.
    ktx.log?.error({ langkah: 'caj', langganan: Number(l.id), kod: kodRalat(e) }, 'caj pembaharuan gagal')
    return gagalkanBaris(ktx.pool, id)
  }
}

async function gagalkanBaris(pool: Pool, id: number): Promise<HasilCaj> {
  await laksana(pool, `UPDATE pembayaran SET status='gagal' WHERE id=? AND status='menunggu'`, [id])
  return 'gagal'
}

/** Semak belian CHIP bagi satu baris: dibayar (dipenuhi oleh tunaikan), gagal muktamad, atau masih tergantung. */
async function rekonsiliasi(ktx: KonteksSapuan, id: number, chipId: string, kini: Date): Promise<HasilCaj> {
  if ((await tunaikan(ktx, chipId, kini)) === 'dibayar') return 'dibayar'
  const b = await ktx.pintu.dapatBelian(chipId)
  // Caj token tidak mempunyai checkout untuk dicuba semula: 'error' juga muktamad.
  if (['cancelled', 'expired', 'error'].includes(b.status)) return gagalkanBaris(ktx.pool, id)
  return 'tergantung'
}

/** Caj gagal kali pertama: gagal_bayar, faedah kekal, percubaan semula 3 hari kemudian. Pulangkan benar jika peralihan ini yang berlaku. */
async function gagalPertama(pool: Pool, l: Baris, kini: Date): Promise<boolean> {
  return transaksi(pool, async (c) => {
    const cubaSemulaPada = new Date(kini.getTime() + HARI_CUBA_SEMULA * HARI)
    const h = await laksana(
      c,
      `UPDATE langganan SET status='gagal_bayar', cuba_semula_pada=? WHERE id=? AND status='aktif' AND tamat_pada=?`,
      [cubaSemulaPada, l.id, l.tamat_pada],
    )
    if (h.affectedRows !== 1) return false
    await kait.gagalBayar(c, { langgananId: Number(l.id), penggunaId: Number(l.pengguna_id), cubaSemulaPada })
    return true
  })
}

/** Percubaan semula gagal juga: tamat, dan rantaian terputus (pengasas hilang). */
async function tamatkanGagal(pool: Pool, l: Baris): Promise<number> {
  const h = await laksana(
    pool,
    `UPDATE langganan SET status='tamat', cuba_semula_pada=NULL, pengasas=FALSE, harga_kunci_sen=NULL WHERE id=? AND status='gagal_bayar' AND tamat_pada=?`,
    [l.id, l.tamat_pada],
  )
  return h.affectedRows
}

/** Masukkan peringatan 7 hari ke dalam baris (melalui kait) dan catat tempoh yang sudah diperingatkan, dalam satu transaksi. */
async function peringatkan(pool: Pool, id: number, kini: Date): Promise<number> {
  return transaksi(pool, async (c) => {
    const l = await satu(c, `SELECT * FROM langganan WHERE id=? AND status='aktif' FOR UPDATE`, [id])
    const tamat = l && new Date(l.tamat_pada)
    if (!l || !tamat || tamat <= kini || tamat.getTime() > kini.getTime() + HARI_PERINGATAN * HARI) return 0
    if (l.peringatan_untuk && new Date(l.peringatan_untuk).getTime() === tamat.getTime()) return 0
    await kait.peringatan(c, { langgananId: id, penggunaId: Number(l.pengguna_id), jenis: l.cara, tamatPada: tamat })
    await laksana(c, 'UPDATE langganan SET peringatan_untuk=? WHERE id=?', [tamat, id])
    return 1
  })
}
