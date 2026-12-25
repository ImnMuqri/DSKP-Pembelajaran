import { PELAN, PERCUMA, type BakiSet, type Bulan, type IdPelan, type Pengguna, type Produk, type RingkasanPelan } from '@bahan/kongsi'
import { RalatApi } from './api.ts'

/** Wang sentiasa sebagai "RM14.90". Sen ialah integer, jadi tiada pembundaran. */
export const rm = (sen: number): string => `RM${Math.floor(sen / 100)}.${String(sen % 100).padStart(2, '0')}`

/** Kos AI yang kecil dan tidak bulat: tiga tempat perpuluhan di bawah RM1. */
export const rmHalus = (sen: number): string => `RM${(sen / 100).toFixed(sen < 100 ? 3 : 2)}`

const BULAN_PENDEK = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis']

/** "22 Jan 2027" mengikut waktu Malaysia (UTC+8), atau "22 Jan" jika `pendek`. */
export function tarikhBM(iso: string, pendek = false): string {
  const d = new Date(new Date(iso).getTime() + 8 * 3_600_000)
  const s = `${d.getUTCDate()} ${BULAN_PENDEK[d.getUTCMonth()]}`
  return pendek ? s : `${s} ${d.getUTCFullYear()}`
}

/** Produk daripada `?produk=cikgu_plus|pek&cara=auto|prabayar&bulan=1|3|12`. Yang tidak sah atau belum tersedia ialah null. */
export function produkDariQuery(q: URLSearchParams): Produk | null {
  const p = q.get('produk')
  if (p === 'pek') return { jenis: 'pek' }
  if (p !== 'cikgu_plus' && p !== 'ibu_bapa_plus') return null
  if (!PELAN[p].tersedia) return null
  const cara = q.get('cara') ?? 'auto'
  if (cara === 'auto') return { jenis: 'pelan', pelan: p, cara: 'auto' }
  if (cara !== 'prabayar') return null
  const bulan = Number(q.get('bulan'))
  return bulan === 1 || bulan === 3 || bulan === 12 ? { jenis: 'pelan', pelan: p, cara: 'prabayar', bulan } : null
}

export function keQueryProduk(p: Produk): URLSearchParams {
  if (p.jenis === 'pek') return new URLSearchParams({ produk: 'pek' })
  const q = new URLSearchParams({ produk: p.pelan, cara: p.cara })
  if (p.cara === 'prabayar') q.set('bulan', String(p.bulan))
  return q
}

/**
 * Teks meter. Tajuk ialah set pelan bulan ini (bulanan + dibawa). Pek kredit dan rujukan di dalam cip.
 * Akaun percuma (tiada pelan atau pek berbayar) menunjukkan "x daripada 3".
 */
export function teksMeter(b: BakiSet, _pelan: RingkasanPelan | null): { tajuk: string; cip: string[] } {
  const rujukan = b.rujukan > 0 ? [`Rujukan ${b.rujukan}`] : []
  if (!b.bulanan && !b.blok.berbayar) {
    // Hanya kantung percuma dikira terhadap "daripada 3". Rujukan dan pemberian lain ialah cip berasingan.
    const lain = b.kekal - b.percuma - b.rujukan
    return { tajuk: `${b.percuma} daripada ${PERCUMA.set} set percuma`, cip: [...rujukan, ...(lain > 0 ? [`Set lain ${lain}`] : [])] }
  }
  const pek = `Pek kredit ${b.kekal - b.rujukan}`
  if (!b.bulanan) return { tajuk: `${b.jumlah} set lagi`, cip: [pek, ...rujukan] }
  return {
    tajuk: `${b.bulanan.baki + b.dibawa} set lagi bulan ini`,
    cip: [`Bulanan ${b.bulanan.baki}/${b.bulanan.diberi}`, `Dibawa ${b.dibawa}`, pek, ...rujukan],
  }
}

/** Boleh jana `kos` set sekarang: baki set mencukupi dan had keselamatan harian belum dilepasi. */
export const bolehJana = (p: Pick<Pengguna, 'baki' | 'hadHarian'>, kos: number): boolean =>
  p.baki.jumlah >= kos && p.hadHarian.guna + kos <= p.hadHarian.had

export type KodKuota = 'set_habis' | 'blok_habis' | 'had_harian'
/** Kod ralat kuota daripada API (402 set_habis / blok_habis, 429 had_harian), atau null. */
export function kodKuota(e: unknown): KodKuota | null {
  if (!(e instanceof RalatApi)) return null
  const k = e.data.kod
  return (e.status === 402 && (k === 'set_habis' || k === 'blok_habis')) || (e.status === 429 && k === 'had_harian') ? k : null
}

export const NAMA_PELAN = (id: IdPelan) => PELAN[id].nama

/** POST /v1/pembayaran/sebut-harga: harga yang akan dicaj (dengan promo), tarikh mula, notis rantaian dan caj seterusnya (auto). */
export interface SebutHarga {
  amaunSen: number
  mulaPada: string
  nota: string | null
  seterusnyaSen: number | null
  seterusnyaPada: string | null
}

/** Ayat caj bulanan pada halaman bayar, daripada sebut harga sebenar (bukan tarikh hari ini). */
export function teksCajBulanan(s: SebutHarga, kini: number = Date.now()): string {
  const hb = new Date(new Date(s.seterusnyaPada ?? s.mulaPada).getTime() + 8 * 3_600_000).getUTCDate()
  const kemudian = `kemudian ${rm(s.seterusnyaSen ?? s.amaunSen)} pada ${hb}hb setiap bulan.`
  // Bermula kemudian: pas semasa atau tempoh yang sudah dibayar belum tamat. Bayaran tetap diambil hari ini.
  if (new Date(s.mulaPada).getTime() > kini + 60_000) return `Dibayar hari ini. Bulan pertama bermula ${tarikhBM(s.mulaPada)}, ${kemudian}`
  if (s.seterusnyaSen !== null && s.amaunSen !== s.seterusnyaSen) return `${rm(s.amaunSen)} hari ini untuk bulan pertama, ${kemudian}`
  return `Hari ini, ${kemudian}`
}

export interface KatalogPelan {
  versiHarga: string
  pengasasBaki: number
  elaunBulanan: number
  pek: { set: number; hargaSen: number }
  pelan: Record<IdPelan, { nama: string; tersedia: boolean; autoSen: number; prabayarSen: Record<Bulan, number> }>
}
export interface Rujukan { kod: string; pautan: string; sertai: number; bonus: number }
export interface ItemBayar {
  id: number; status: 'menunggu' | 'dibayar' | 'gagal' | 'dipulangkan'; produk: Produk; amaunSen: number
  resit: string | null; nota: string | null; kaedah: string | null; dibayarPada: string | null; dicipta: string
}
export interface ItemBayarAdmin {
  id: number; penggunaId: number; emel: string; status: string; jenis: string; produk: Produk; amaunSen: number; kodPromo: string | null
  resit: string | null; nota: string | null; dibayarPada: string | null; dipulangkanPada: string | null; diciptaPada: string
}
