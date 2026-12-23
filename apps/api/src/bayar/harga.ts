import { PEK, PELAN, VERSI_HARGA_PELANCARAN, hargaSen, type Produk } from '@bahan/kongsi'
import { pilih, satu, type Sambungan } from '../db/pangkalan.ts'
import { RalatHttp } from '../http.ts'
import { langgananSemasa } from './akaun.ts'

const HARI = 86400_000
/** Auto-baharu boleh bermula semasa pas prabayar hanya dalam tempoh ini sebelum pas tamat. */
export const HARI_AUTO_AWAL = 7

export interface Harga {
  amaunSen: number
  versiHarga: string
  /** Harga pengasas terpakai: pengguna ini pengasas dan rantaiannya berterusan. */
  pengasas: boolean
  mulaPada: Date
  /** Hujung tempoh pertama yang dibayar, sama seperti yang ditetapkan oleh pemenuhan (null bagi pek). Bagi auto: caj seterusnya. */
  tamatPada: Date | null
  promoId: number | null
  nota: string | null
}

/** Tambah bulan kalendar (UTC); hari dikurangkan ke hujung bulan jika perlu (31 Jan + 1 bulan = 28/29 Feb). */
export function tambahBulan(d: Date, n: number): Date {
  const t = new Date(d.getTime())
  const hari = t.getUTCDate()
  t.setUTCDate(1)
  t.setUTCMonth(t.getUTCMonth() + n)
  const akhir = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()
  t.setUTCDate(Math.min(hari, akhir))
  return t
}

const BULAN_BM = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember']
/** Tarikh Malaysia (UTC+8), cth. "3 Januari 2027". */
export function tarikhBM(d: Date): string {
  const m = new Date(d.getTime() + 8 * 3600_000)
  return `${m.getUTCDate()} ${BULAN_BM[m.getUTCMonth()]} ${m.getUTCFullYear()}`
}

/**
 * Harga dan permulaan satu pembelian, dengan peraturan satu rantaian langganan bagi setiap pengguna:
 * - auto semasa pas prabayar aktif: hanya dalam 7 hari terakhir, dan bermula pada tamat pas;
 * - prabayar semasa auto aktif: auto dibatalkan dan pas bermula pada tamat tempoh berbayar;
 * - prabayar semasa pas aktif: memanjangkan tarikh tamat;
 * - harga pengasas (senarai pelancaran) jika pengguna pengasas dan rantaiannya berterusan;
 * - promo hanya untuk auto, tidak bersama harga pengasas, sekali seorang.
 * Selain itu melontar RalatHttp(409) dengan sebab dalam BM.
 */
export async function hargakan(db: Sambungan, penggunaId: number, p: Produk, kodPromo?: string, kini: Date = new Date()): Promise<Harga> {
  if (p.jenis === 'pek') {
    if (kodPromo) throw new RalatHttp(409, 'Kod promo hanya untuk langganan bulanan auto-baharu.')
    return { amaunSen: PEK.hargaSen, versiHarga: VERSI_HARGA_PELANCARAN, pengasas: false, mulaPada: kini, tamatPada: null, promoId: null, nota: null }
  }
  if (!PELAN[p.pelan].tersedia) throw new RalatHttp(409, `${PELAN[p.pelan].nama} belum tersedia.`)

  const semasa = await langgananSemasa(db, penggunaId, kini)
  if (semasa && semasa.pelan !== p.pelan) {
    throw new RalatHttp(409, 'Anda sudah melanggan pelan lain. Pertukaran pelan berkuat kuasa pada tempoh seterusnya.')
  }
  const pengasas = Boolean(semasa?.pengasas)
  const versiHarga = pengasas && semasa!.versi_harga && PELAN[p.pelan].harga[semasa!.versi_harga] ? (semasa!.versi_harga as string) : VERSI_HARGA_PELANCARAN

  const bulan = p.cara === 'auto' ? 1 : p.bulan
  let mulaPada = kini
  let tamatPada = tambahBulan(kini, bulan)
  let nota: string | null = null
  if (semasa) {
    const tamat = new Date(semasa.tamat_pada)
    // Sama seperti lunaskan: tempoh yang belum tamat disambung dari sauhnya; yang sudah lepas (belum disapu) ditutup dan
    // pembelian ini bermula sekarang.
    if (tamat > kini) {
      mulaPada = tamat
      tamatPada = tambahBulan(new Date(semasa.jangkar_pada), Number(semasa.bulan_dibayar) + bulan)
    }
    if (p.cara === 'auto') {
      if (semasa.status === 'gagal_bayar') throw new RalatHttp(409, 'Bayaran bulanan anda gagal. Kemas kini kad di Pelan saya untuk menyambung.')
      if (semasa.cara === 'auto' && semasa.status !== 'batal') throw new RalatHttp(409, 'Anda sudah melanggan bulanan.')
      if (semasa.cara === 'prabayar' && tamat.getTime() - kini.getTime() > HARI_AUTO_AWAL * HARI) {
        throw new RalatHttp(409, `Langganan bulanan boleh dimulakan dalam ${HARI_AUTO_AWAL} hari terakhir pas anda sahaja.`)
      }
      nota = `Bermula ${tarikhBM(mulaPada)}.`
    } else {
      nota = semasa.cara === 'auto' && semasa.status !== 'batal'
        ? `Auto-baharu akan dihentikan. Pas bermula ${tarikhBM(mulaPada)}.`
        : `Bermula ${tarikhBM(mulaPada)}.`
    }
  }

  let amaunSen = hargaSen(p, versiHarga)
  let promoId: number | null = null
  if (kodPromo) {
    if (p.cara !== 'auto') throw new RalatHttp(409, 'Kod promo hanya untuk langganan bulanan auto-baharu.')
    if (pengasas) throw new RalatHttp(409, 'Kod promo tidak boleh digabungkan dengan harga pengasas.')
    const k = await satu(db, 'SELECT * FROM kod_promo WHERE kod=?', [kodPromo.trim().toUpperCase()])
    if (!k) throw new RalatHttp(409, 'Kod promo tidak sah.')
    if (k.pelan !== p.pelan) throw new RalatHttp(409, 'Kod promo ini bukan untuk pelan ini.')
    if (k.tamat_pada && new Date(k.tamat_pada).getTime() <= kini.getTime()) throw new RalatHttp(409, 'Kod promo telah tamat tempoh.')
    if (await satu(db, 'SELECT 1 ada FROM kod_promo_guna WHERE kod_promo_id=? AND pengguna_id=?', [k.id, penggunaId])) {
      throw new RalatHttp(409, 'Anda sudah menggunakan kod promo ini.')
    }
    // Checkout yang belum selesai (di bawah 30 minit) mengira sebagai penggunaan, supaya kod tidak melebihi had.
    const belum = `SELECT pengguna_id FROM pembayaran WHERE kod_promo=? AND status='menunggu' AND chip_id IS NOT NULL AND dicipta_pada > NOW(3) - INTERVAL 30 MINUTE`
    const tertunda = await pilih(db, belum, [k.kod])
    if (tertunda.some((t) => Number(t.pengguna_id) === penggunaId)) throw new RalatHttp(409, 'Anda sudah ada pembayaran dengan kod ini yang belum selesai.')
    if (k.had_guna !== null && Number(k.kiraan_guna) + tertunda.length >= Number(k.had_guna)) throw new RalatHttp(409, 'Kod promo telah habis digunakan.')
    amaunSen = Number(k.harga_bulan_pertama_sen)
    promoId = Number(k.id)
  }
  return { amaunSen, versiHarga, pengasas, mulaPada, tamatPada, promoId, nota }
}
