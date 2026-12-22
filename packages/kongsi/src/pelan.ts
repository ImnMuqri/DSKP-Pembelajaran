import { z } from 'zod'

export type IdPelan = 'cikgu_plus' | 'ibu_bapa_plus'
export type Cara = 'auto' | 'prabayar'
export type Bulan = 1 | 3 | 12

export type Produk =
  | { jenis: 'pelan'; pelan: IdPelan; cara: 'auto' }
  | { jenis: 'pelan'; pelan: IdPelan; cara: 'prabayar'; bulan: Bulan }
  | { jenis: 'pek' }

export const SkemaProduk = z.union([
  z.object({ jenis: z.literal('pelan'), pelan: z.enum(['cikgu_plus', 'ibu_bapa_plus']), cara: z.literal('auto') }),
  z.object({
    jenis: z.literal('pelan'),
    pelan: z.enum(['cikgu_plus', 'ibu_bapa_plus']),
    cara: z.literal('prabayar'),
    bulan: z.union([z.literal(1), z.literal(3), z.literal(12)]),
  }),
  z.object({ jenis: z.literal('pek') }),
])

export const VERSI_HARGA_PELANCARAN = '2026-12'
export const ELAUN_BULANAN = 30
export const PEK = { set: 25, hargaSen: 2000 }
export const PERCUMA = { set: 3, blok: 10 }
export const HAD_PENGASAS = 1000

export const PELAN: Record<
  IdPelan,
  { nama: string; tersedia: boolean; harga: Record<string, { autoSen: number; prabayarSen: Record<Bulan, number> }> }
> = {
  cikgu_plus: {
    nama: 'Cikgu Plus',
    tersedia: true,
    harga: { [VERSI_HARGA_PELANCARAN]: { autoSen: 1490, prabayarSen: { 1: 1490, 3: 3990, 12: 13900 } } },
  },
  ibu_bapa_plus: {
    nama: 'Ibu Bapa Plus',
    tersedia: false,
    harga: { [VERSI_HARGA_PELANCARAN]: { autoSen: 1990, prabayarSen: { 1: 1990, 3: 5490, 12: 18900 } } },
  },
}

/** Harga dalam sen bagi satu produk pada versi senarai harga tertentu (lalai: yang semasa). */
export function hargaSen(p: Produk, versi: string = VERSI_HARGA_PELANCARAN): number {
  if (p.jenis === 'pek') return PEK.hargaSen
  const senarai = PELAN[p.pelan].harga[versi]
  if (!senarai) throw new Error(`Versi harga tidak dikenali: ${versi}`)
  return p.cara === 'auto' ? senarai.autoSen : senarai.prabayarSen[p.bulan]
}

export function labelProduk(p: Produk): string {
  if (p.jenis === 'pek') return `Pek kredit · ${PEK.set} set`
  return `${PELAN[p.pelan].nama} · ${p.cara === 'auto' ? 'bulanan' : `${p.bulan} bulan`}`
}

export interface BakiSet {
  jumlah: number
  bulanan: { baki: number; diberi: number } | null
  dibawa: number
  kekal: number
  /** Sebahagian daripada `kekal`: baki kantung percuma (daftar) dan kantung rujukan. Selebihnya pek kredit atau pemberian admin. */
  percuma: number
  rujukan: number
  luputPada: string | null
  elaunSeterusnya: string | null
  blok: { percumaBaki: number; berbayar: boolean }
}

export interface RingkasanPelan {
  pelan: IdPelan
  cara: Cara
  status: 'aktif' | 'batal' | 'gagal_bayar' | 'tamat'
  tamatPada: string
  pengasas: boolean
  hargaSen: number
  kadAkhir4: string | null
}
