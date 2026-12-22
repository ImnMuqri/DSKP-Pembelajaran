import type { Pool } from 'mysql2/promise'
import type { PintuBayar } from './bayar/pintu.ts'
import type { Konfig } from './konfig.ts'
import type { Storan } from './storan.ts'

export interface Konteks {
  pool: Pool
  konfig: Konfig
  storan: Storan
  pintu: PintuBayar
}

/** Ralat yang dipaparkan kepada pengguna. Mesej dalam BM, ringkas. */
export class RalatHttp extends Error {
  constructor(public status: number, message: string, public tambahan: Record<string, unknown> = {}) {
    super(message)
  }
}
export const tiada = () => new RalatHttp(404, 'Dokumen tidak dijumpai.')
export const kuotaHabis = () => new RalatHttp(429, 'Had harian dicapai. Cuba lagi esok.', { kod: 'had_harian' })
export const setHabis = (elaunSeterusnya: string | null) => new RalatHttp(402, 'Set anda sudah habis.', { kod: 'set_habis', elaunSeterusnya })
export const blokHabis = () => new RalatHttp(402, 'Blok percuma anda sudah habis.', { kod: 'blok_habis' })

export interface PenggunaSesi {
  id: number
  nama: string
  emel: string
  sekolah: string | null
  tahun: number[]
  peranan: 'guru' | 'admin'
  onboarding_pada: Date | null
}

declare module 'fastify' {
  interface FastifyRequest {
    pengguna: PenggunaSesi | null
  }
}
