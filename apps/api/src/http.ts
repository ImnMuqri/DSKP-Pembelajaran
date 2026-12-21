import type { Pool } from 'mysql2/promise'
import type { Konfig } from './konfig.ts'
import type { Storan } from './storan.ts'

export interface Konteks {
  pool: Pool
  konfig: Konfig
  storan: Storan
}

/** Ralat yang dipaparkan kepada pengguna. Mesej dalam BM, ringkas. */
export class RalatHttp extends Error {
  constructor(public status: number, message: string, public tambahan: Record<string, unknown> = {}) {
    super(message)
  }
}
export const tiada = () => new RalatHttp(404, 'Dokumen tidak dijumpai.')
export const kuotaHabis = () => new RalatHttp(429, 'Had harian dicapai. Cuba lagi esok.')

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
