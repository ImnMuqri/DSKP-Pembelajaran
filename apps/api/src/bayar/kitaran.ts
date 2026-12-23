import type { Pool } from 'mysql2/promise'
import { VERSI_HARGA_PELANCARAN, hargaSen, labelProduk, type Produk } from '@bahan/kongsi'
import { cubaSemulaBuntu, laksana, pilih, satu, transaksi, type Baris } from '../db/pangkalan.ts'
import type { Konfig } from '../konfig.ts'
import { luputkan } from '../lejar.ts'
import { RalatCaj, type PintuBayar } from './pintu.ts'
import { beriElaunTerlaku, kait, rujukanBayar, tunaikan } from './tunai.ts'

const HARI = 86400_000
/** Satu percubaan semula, 3 hari selepas caj gagal. */
export const HARI_CUBA_SEMULA = 3
/** Peringatan dimasukkan ke dalam baris sekian hari sebelum pembaharuan automatik atau pas prabayar tamat. */
export const HARI_PERINGATAN = 7
/** Checkout kad yang dibuka dalam tempoh ini dianggap masih boleh dibayar: sapuan tidak mengecaj tempoh yang sama. */
export const MINIT_CHECKOUT = 30
/**
 * Bayaran `menunggu` yang sudah ada belian CHIP disemak semula dengan CHIP selepas sekian minit (panggilan balik biasanya
 * sudah tiba) dan sehingga sekian jam (selepas itu admin menyemaknya dengan POST admin/pembayaran/:id/semak).
 */
export const MINIT_SEMAK_AWAL = 5
export const JAM_SEMAK = 48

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
  /** Bayaran yang panggilan baliknya tidak tiba, dipenuhi oleh sapuan selepas menyemak semula dengan CHIP. */
  pulih: number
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
  const hasil: HasilSapuan = { elaun: 0, caj: 0, gagal: 0, tamat: 0, luput: 0, peringatan: 0, pulih: 0 }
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

  await langkah('semak_chip', async () => {
    // Panggilan balik yang tidak tiba (API terhenti, CHIP berhenti mencuba, kunci tandatangan salah): ambil semula belian
    // daripada CHIP dan tunaikan melalui jalan yang sama dengan panggilan balik (semakan id, rujukan, amaun dan status;
    // selamat diulang). Dahulu sebelum caj, supaya kad baharu yang sudah dibayar tidak dicaj lagi oleh token.
    const sql = `SELECT id, chip_id FROM pembayaran WHERE status='menunggu' AND chip_id IS NOT NULL AND dicipta_pada <= ? AND dicipta_pada > ? ORDER BY id`
    const baris = await ids(sql, [new Date(kini.getTime() - MINIT_SEMAK_AWAL * 60_000), new Date(kini.getTime() - JAM_SEMAK * 3600_000)])
    await setiap('semak_chip', baris, async (b) => {
      if ((await tunaikan(ktx, String(b.chip_id), kini)) === 'dibayar') hasil.pulih++
    })
  })

  await langkah('elaun', async () => {
    // Elaun bulan baharu dalam tempoh yang sudah dibayar sahaja (elaun_seterusnya < tamat_pada). Elaun tempoh auto yang baharu
    // diberi apabila caj berjaya, bukan di sini.
    const sql = `SELECT id FROM langganan WHERE status IN ('aktif','batal') AND elaun_n < bulan_dibayar AND elaun_seterusnya <= ?`
    await setiap('elaun', await ids(sql, [kini]), async (l) => {
      hasil.elaun += await beriElaun(ktx.pool, Number(l.id), kini)
    })
  })

  await langkah('caj', async () => {
    await setiap('caj', await ids(`SELECT * FROM langganan WHERE cara='auto' AND status='aktif' AND tamat_pada <= ?`, [kini]), async (l) => {
      if (await kadTerbuka(ktx.pool, l)) return
      const r = await cajPembaharuan(ktx, l, kini, false)
      if (r === 'dibayar') hasil.caj++
      else if (r === 'gagal' && (await gagalPertama(ktx.pool, l, kini))) hasil.gagal++
    })
  })

  await langkah('cuba_semula', async () => {
    await setiap('cuba_semula', await ids(`SELECT * FROM langganan WHERE cara='auto' AND status='gagal_bayar' AND cuba_semula_pada <= ?`, [kini]), async (l) => {
      if (await kadTerbuka(ktx.pool, l)) return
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

/** Satu langganan: elaun yang sudah sampai masanya, dalam satu transaksi (lihat beriElaunTerlaku). */
const beriElaun = (pool: Pool, id: number, kini: Date) => transaksi(pool, (c) => beriElaunTerlaku(c, id, kini))

/** Ada checkout kad (POST /v1/langganan/kad) yang belum dibayar bagi tempoh ini dan masih baharu. */
async function kadTerbuka(pool: Pool, l: Baris): Promise<boolean> {
  return Boolean(
    await satu(
      pool,
      `SELECT 1 ada FROM pembayaran WHERE langganan_id=? AND jenis='pembaharuan' AND kunci_unik IS NULL AND status='menunggu'
        AND chip_id IS NOT NULL AND mula_pada=? AND dicipta_pada > NOW(3) - INTERVAL ? MINUTE LIMIT 1`,
      [l.id, l.tamat_pada, MINIT_CHECKOUT],
    ),
  )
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
