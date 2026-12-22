/** Bentuk data API yang dikongsi oleh pelayan dan web. */
import type { Dokumen } from './blok.ts'
import type { BakiSet, RingkasanPelan } from './pelan.ts'
import type { Jenis, NoKemahiran, Peringkat } from './malar.ts'
import type { Permintaan } from './permintaan.ts'

export interface SpKurikulum { kod: string; pernyataan: string; butiran: string[]; kak: boolean }
export interface SkKurikulum { kod: string; tajuk: string; kemahiran: NoKemahiran; sp: SpKurikulum[]; tp: { tahap: number; pernyataan: string }[] }
export interface TemaKurikulum { nama: string; susunan: number; situasi: string[]; sp: string[] }
export interface PokokKurikulum { versi: string; subjek: string; tahun: number; sk: SkKurikulum[]; tema: TemaKurikulum[] }

export interface Pengguna {
  id: number
  nama: string
  emel: string
  sekolah: string | null
  tahun: number[]
  peranan: 'guru' | 'admin'
  sudahOnboarding: boolean
  baki: BakiSet
  /** Langganan semasa, atau null untuk akaun tanpa pelan. */
  pelan: RingkasanPelan | null
  kodRujukan: string
  /** Had keselamatan harian: bilangan set yang dijana hari ini. */
  hadHarian: { had: number; guna: number }
}

export type StatusDokumen = 'queued' | 'running' | 'done' | 'failed'
export interface Semakan {
  /** Id blok soalan yang jawapannya disahkan oleh penyemak. */
  disahkan: string[]
  amaran: { blokId: string; mesej: string }[]
}
export interface RingkasanDokumen {
  id: string
  jenis: Jenis
  tajuk: string
  tahun: number
  tema: string[]
  status: StatusDokumen
  diciptaPada: string
  dikemasPada: string
}
export interface DokumenPenuh extends RingkasanDokumen {
  permintaan: Permintaan
  kandungan: Dokumen | null
  /** Naik setiap kali kandungan berubah. Suntingan daripada versi lama ditolak. */
  versi: number
  peringkat: Peringkat | null
  butiranPeringkat: string | null
  ralat: string | null
  semakan: Semakan | null
  model: string | null
  sekolah: string | null
  sp: { kod: string; pernyataan: string }[]
  /** Blok yang sedang dijana semula. */
  blokMenunggu: string[]
}
export interface SenaraiDokumen { item: RingkasanDokumen[]; jumlah: number; halaman: number; saizHalaman: number }

export type FormatFail = 'pdf' | 'docx'
export type Salinan = 'murid' | 'guru'

export interface PerbezaanKurikulum {
  tahun: number
  versi: string
  subjek: string
  tambah: string[]
  ubah: { kod: string; lama: string; baharu: string }[]
  tiadaDalamFail: string[]
  sama: number
}
